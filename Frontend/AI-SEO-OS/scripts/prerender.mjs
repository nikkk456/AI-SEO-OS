/**
 * prerender.mjs — turns the SPA into real, crawlable HTML.
 *
 * The problem this solves
 * ----------------------
 * Fetching https://opsyra.in/pricing as GPTBot returned 4.7 KB of <head> and
 * ZERO bytes inside <body>. GPTBot, PerplexityBot and ClaudeBot do not execute
 * JavaScript, so a client-rendered SPA is a blank page to every AI answer
 * engine — and an AEO product that answer engines cannot read has no chance of
 * being cited by them.
 *
 * What it does
 * ------------
 *   1. `vite build`              → dist/ (the normal client bundle + template)
 *   2. `vite build --ssr`        → dist-ssg/ (entry-ssg.js, node-loadable)
 *   3. for each public route     → render to HTML, inject per-route <head>,
 *                                  write dist/<route>/index.html
 *   4. emit sitemap.xml, robots.txt and llms.txt from the same route registry
 *
 * The client bundle still boots normally and React replaces this markup on
 * mount, so interactivity is untouched. The prerendered HTML is what crawlers
 * and first paint get.
 *
 * Run: npm run build
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const dist = join(root, 'dist');
const ssgDist = join(root, 'dist-ssg');

const SITE_URL = (process.env.SITE_URL || 'https://opsyra.in').replace(/\/+$/, '');

/**
 * Invoke Vite's JS entry with the current Node binary.
 *
 * Not `npx`: Node 22 on Windows refuses to spawnSync a `.cmd` shim without a
 * shell (EINVAL), and turning the shell on just to work around that invites
 * quoting bugs. Running bin/vite.js directly is shell-free and identical on
 * every platform.
 */
const viteBin = join(root, 'node_modules', 'vite', 'bin', 'vite.js');

const run = (args) =>
  execFileSync(process.execPath, [viteBin, ...args], {
    cwd: root,
    stdio: 'inherit',
    env: process.env,
  });

/* ── 1 + 2. Build both bundles ───────────────────────────────────────────── */
console.log('\n[prerender] building client bundle…');
run(['build']);

console.log('\n[prerender] building SSG bundle…');
rmSync(ssgDist, { recursive: true, force: true });
run([
  'build',
  '--ssr', 'src/entry-ssg.tsx',
  '--outDir', 'dist-ssg',
  '--emptyOutDir',
]);

/* ── 3. Render every route ───────────────────────────────────────────────── */
const entryPath = join(ssgDist, 'entry-ssg.js');
if (!existsSync(entryPath)) {
  console.error(`[prerender] SSG entry missing at ${entryPath}`);
  process.exit(1);
}

const { render, seoRoutes, buildHead } = await import(pathToFileURL(entryPath).href);

const template = readFileSync(join(dist, 'index.html'), 'utf-8');
for (const marker of ['<!--app-head-->', '<!--app-html-->']) {
  if (!template.includes(marker)) {
    console.error(`[prerender] template is missing ${marker} — check index.html`);
    process.exit(1);
  }
}

let rendered = 0;
const failures = [];
const warnings = [];
/** path → rendered body, kept for the internal-link check in 3d. */
const bodies = new Map();

/**
 * Cheap guards against the regressions that are invisible until traffic drops:
 * a page that renders almost nothing, a missing description, or one long enough
 * that Google truncates it mid-sentence in the results.
 */
function lint(meta, textLength) {
  const notes = [];
  if (textLength < 500) notes.push(`only ${textLength} chars of body text`);
  if (!meta.description) notes.push('no meta description');
  else if (meta.description.length > 160) notes.push(`description ${meta.description.length} chars (truncates above ~160)`);
  else if (meta.description.length < 50) notes.push(`description only ${meta.description.length} chars`);
  if (!meta.title) notes.push('no title');
  else if (meta.title.length > 65) notes.push(`title ${meta.title.length} chars (truncates above ~65)`);
  return notes;
}

for (const meta of seoRoutes) {
  try {
    const body = render(meta.path);
    const head = buildHead(meta);

    const html = template
      .replace('<!--app-head-->', head)
      .replace('<!--app-html-->', body);

    // "/" → dist/index.html ; "/blog/x" → dist/blog/x/index.html
    const outDir = meta.path === '/' ? dist : join(dist, meta.path);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, 'index.html'), html, 'utf-8');
    bodies.set(meta.path, body);

    const textLength = body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().length;
    const notes = lint(meta, textLength);
    if (notes.length) warnings.push(`${meta.path}: ${notes.join('; ')}`);

    console.log(
      `[prerender] ${meta.path.padEnd(46)} ${String(textLength).padStart(6)} chars` +
      (notes.length ? `  ⚠ ${notes.join('; ')}` : ''),
    );
    rendered += 1;
  } catch (err) {
    failures.push({ path: meta.path, err });
    console.error(`[prerender] FAILED ${meta.path}:`, err?.message ?? err);
  }
}

/* ── 3b. 404.html ────────────────────────────────────────────────────────── */
/**
 * A real error page for nginx's `error_page 404`. Rendering it through the
 * router's "*" route keeps it on-brand and, more usefully, gives a lost crawler
 * a set of working links back into the site instead of a dead end.
 */
{
  const notFoundMeta = {
    path: '/404',
    title: 'Page not found | OPSYRA',
    description: 'That page does not exist or has moved.',
    noindex: true,
  };
  const html = template
    .replace('<!--app-head-->', buildHead(notFoundMeta))
    .replace('<!--app-html-->', render('/__not_found__'));
  writeFileSync(join(dist, '404.html'), html, 'utf-8');
  console.log('[prerender] 404.html written');
}

/* ── 3c. app.html — the shell for client-rendered app routes ─────────────── */
/**
 * /dashboard, /auth, /admin and friends are private, interactive and must not
 * be indexed. They cannot be served the prerendered homepage (users would see
 * a flash of marketing copy before React takes over), so they get an empty,
 * noindex shell instead. nginx routes those prefixes here.
 */
{
  const appMeta = {
    path: '/app',
    title: 'OPSYRA',
    description: 'OPSYRA application.',
    noindex: true,
  };
  const html = template
    .replace('<!--app-head-->', buildHead(appMeta))
    .replace('<!--app-html-->', '');
  writeFileSync(join(dist, 'app.html'), html, 'utf-8');
  console.log('[prerender] app.html written (noindex shell for app routes)');
}

/* ── 3d. Internal link check ─────────────────────────────────────────────── */
/**
 * Fails the build on two defects that Search Console only reports weeks later:
 *
 *   broken  — an internal href with no page behind it. The footer linked
 *             /blog/profound-alternatives for a fortnight after the page moved
 *             to the root: a 404 on every page of the site.
 *   orphan  — a public route that no other page links to. Both comparison
 *             pages were orphans; Google found them only through the sitemap
 *             and left them "Discovered – currently not indexed", never crawled.
 *
 * APP_ROUTES must match the app-route location in deploy/nginx-opsyra.conf.
 */
{
  const APP_ROUTES = /^\/(dashboard|auth|agency|admin|invite|gsc)(\/|$)/;
  const routePaths = new Set(seoRoutes.map(r => r.path));
  const inbound = new Map(seoRoutes.map(r => [r.path, new Set()]));
  const broken = [];

  const normalise = (href) => {
    let p = href.replace(/^https?:\/\/(www\.)?opsyra\.in/i, '');
    if (!p.startsWith('/') || p.startsWith('//')) return null;   // external
    p = p.split(/[?#]/)[0] || '/';
    return p.length > 1 ? p.replace(/\/+$/, '') : p;
  };

  for (const [from, body] of bodies) {
    for (const [, href] of body.matchAll(/href="([^"]+)"/g)) {
      const to = normalise(href);
      if (to === null) continue;
      if (routePaths.has(to)) {
        if (to !== from) inbound.get(to).add(from);
      } else if (!APP_ROUTES.test(to) && !existsSync(join(dist, to))) {
        broken.push(`${from} → ${href}`);
      }
    }
  }

  const orphans = [...inbound]
    .filter(([path, sources]) => path !== '/' && sources.size === 0)
    .filter(([path]) => !seoRoutes.find(r => r.path === path).noindex)
    .map(([path]) => path);

  for (const b of broken) failures.push({ path: b, err: 'broken internal link' });
  for (const o of orphans) failures.push({ path: o, err: 'orphan: no page links here' });

  console.log(
    `[prerender] internal links — ${broken.length} broken, ${orphans.length} orphan route(s)`,
  );
  for (const b of broken) console.error(`[prerender]   BROKEN ${b}`);
  for (const o of orphans) console.error(`[prerender]   ORPHAN ${o}`);
}

/* ── 4. sitemap.xml ──────────────────────────────────────────────────────── */
const today = new Date().toISOString().slice(0, 10);
const indexable = seoRoutes.filter(r => !r.noindex);

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${indexable
  .map(r => {
    const loc = r.path === '/' ? `${SITE_URL}/` : `${SITE_URL}${r.path}`;
    return [
      '  <url>',
      `    <loc>${loc}</loc>`,
      `    <lastmod>${r.lastmod ?? today}</lastmod>`,
      `    <changefreq>${r.changefreq ?? 'monthly'}</changefreq>`,
      `    <priority>${r.priority ?? '0.5'}</priority>`,
      '  </url>',
    ].join('\n');
  })
  .join('\n')}
</urlset>
`;
writeFileSync(join(dist, 'sitemap.xml'), sitemap, 'utf-8');
console.log(`[prerender] sitemap.xml — ${indexable.length} URLs`);

/* ── 5. llms.txt ─────────────────────────────────────────────────────────── */
/**
 * llms.txt is a plain-text map of the site for AI clients. /llms.txt previously
 * returned 200 with the HTML shell, because nginx falls back to index.html for
 * any unknown path — worse than a 404, since a crawler caches HTML as the file.
 */
const articles = seoRoutes.filter(r => r.path.startsWith('/blog/'));
const pages = seoRoutes.filter(r => !r.path.startsWith('/blog/') && !r.noindex);

const llms = `# OPSYRA

> OPSYRA is an AI SEO and Answer Engine Optimization (AEO) platform. It crawls a
> website, scores every page for AI citability, measures whether answer engines
> such as ChatGPT and Perplexity actually cite it, and returns a prioritised
> twelve-week publishing plan. Built and operated from India; billed in INR.

OPSYRA is spelled O-P-S-Y-R-A and is unrelated to similarly named products such
as Opstra or Opsera.

## Pages

${pages.map(p => `- [${p.title.replace(/\s*\|\s*OPSYRA$/, '')}](${SITE_URL}${p.path === '/' ? '/' : p.path}): ${p.description}`).join('\n')}

## Articles

${articles.length
    ? articles.map(a => `- [${a.title.replace(/\s*\|\s*OPSYRA$/, '')}](${SITE_URL}${a.path}): ${a.description}`).join('\n')
    : '- (none published yet)'}

## Contact

- Email: support@opsyra.in
- Sitemap: ${SITE_URL}/sitemap.xml
`;
writeFileSync(join(dist, 'llms.txt'), llms, 'utf-8');
console.log('[prerender] llms.txt written');

/* ── Done ────────────────────────────────────────────────────────────────── */
rmSync(ssgDist, { recursive: true, force: true });

if (failures.length) {
  console.error(`\n[prerender] ${failures.length} route(s) failed — build is NOT publishable.\n`);
  process.exit(1);
}

if (warnings.length) {
  // Warnings do not fail the build: a short legal-page description is a
  // deliberate choice, not a defect. They are printed so a real regression
  // (a page that suddenly renders nothing) is visible in the deploy log.
  console.warn(`\n[prerender] ${warnings.length} SEO warning(s):`);
  for (const w of warnings) console.warn(`  - ${w}`);
}

console.log(`\n[prerender] done — ${rendered} routes prerendered into dist/\n`);
