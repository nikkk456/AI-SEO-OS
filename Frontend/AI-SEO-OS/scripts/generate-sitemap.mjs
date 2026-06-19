/**
 * generate-sitemap.mjs
 * ---------------------------------------------------------------------------
 * Generates public/sitemap.xml from the list of PUBLIC, indexable routes.
 *
 * Private / app routes (/admin, /admin/*, /dashboard, /auth, /gsc/callback)
 * are intentionally NOT listed here, so they never appear in sitemap.xml.
 * (They are also blocked in public/robots.txt.)
 *
 * Runs automatically before every `vite build` via the "prebuild" npm script,
 * and can be run on its own with:  node scripts/generate-sitemap.mjs
 * ---------------------------------------------------------------------------
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Canonical site origin (no trailing slash).
const SITE_URL = (process.env.SITE_URL || 'https://opsyra.in').replace(/\/+$/, '');

// Only PUBLIC, indexable pages belong here. Never add /admin, /dashboard,
// /auth or /gsc/* — those must stay out of the sitemap.
const ROUTES = [
  { path: '/',              changefreq: 'weekly',  priority: '1.0' },
  { path: '/aeo-geo',       changefreq: 'monthly', priority: '0.8' },
  { path: '/pricing',       changefreq: 'monthly', priority: '0.8' },
  { path: '/contact',       changefreq: 'yearly',  priority: '0.5' },
  { path: '/terms',         changefreq: 'yearly',  priority: '0.3' },
  { path: '/privacy',       changefreq: 'yearly',  priority: '0.3' },
  { path: '/refund-policy', changefreq: 'yearly',  priority: '0.3' },
];

// Guard: refuse to emit any private path even if accidentally added above.
const BLOCKED = ['/admin', '/dashboard', '/auth', '/gsc'];
const safeRoutes = ROUTES.filter(
  r => !BLOCKED.some(b => r.path === b || r.path.startsWith(`${b}/`)),
);

const lastmod = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

const urls = safeRoutes
  .map(
    r => `  <url>
    <loc>${SITE_URL}${r.path}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>${r.changefreq}</changefreq>
    <priority>${r.priority}</priority>
  </url>`,
  )
  .join('\n');

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;

const outPath = resolve(__dirname, '..', 'public', 'sitemap.xml');
writeFileSync(outPath, xml, 'utf8');
console.log(`✓ sitemap.xml written with ${safeRoutes.length} URLs → ${outPath}`);
