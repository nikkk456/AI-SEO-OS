/**
 * seoHead.ts — turns a SeoMeta into <head> tags.
 *
 * Two consumers, one implementation, so a prerendered page and a client-side
 * route change can never disagree about the canonical or the title:
 *
 *   buildHead(meta)  → an HTML string, injected by scripts/prerender.mjs
 *   applyHead(meta)  → mutates document.head, called by <Seo /> after SPA nav
 *
 * Everything emitted here is marked data-seo="1" so applyHead can clear its own
 * previous output without touching tags owned by index.html or the bundler.
 */
import { DEFAULT_OG_IMAGE, SITE_NAME, absolute, organizationSchema, websiteSchema } from './seo';
import type { SeoMeta } from './seo';

const MANAGED = 'data-seo';

/** Escape text destined for an HTML attribute. */
function attr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Serialise JSON-LD for inline <script>. `<` must be escaped or a "</script>"
 * inside any string value would terminate the block and break the page.
 */
function jsonLd(value: unknown): string {
  return JSON.stringify(value, null, 2)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

/** The sitewide graph plus this page's own nodes, as one @graph document. */
export function schemaGraph(meta: SeoMeta): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@graph': [organizationSchema, websiteSchema, ...(meta.schema ?? [])],
  };
}

interface Tag {
  tag: 'title' | 'meta' | 'link' | 'script';
  attrs: Record<string, string>;
  text?: string;
}

/** The full ordered tag list for a page. */
function tagsFor(meta: SeoMeta): Tag[] {
  const canonical = meta.canonical ?? absolute(meta.path);
  const image = meta.image ?? DEFAULT_OG_IMAGE;
  const robots = meta.noindex
    ? 'noindex, nofollow'
    : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';

  const tags: Tag[] = [
    { tag: 'title', attrs: {}, text: meta.title },
    { tag: 'meta', attrs: { name: 'description', content: meta.description } },
    { tag: 'meta', attrs: { name: 'robots', content: robots } },
    { tag: 'link', attrs: { rel: 'canonical', href: canonical } },

    { tag: 'meta', attrs: { property: 'og:type', content: meta.ogType ?? 'website' } },
    { tag: 'meta', attrs: { property: 'og:site_name', content: SITE_NAME } },
    { tag: 'meta', attrs: { property: 'og:title', content: meta.title } },
    { tag: 'meta', attrs: { property: 'og:description', content: meta.description } },
    { tag: 'meta', attrs: { property: 'og:url', content: canonical } },
    { tag: 'meta', attrs: { property: 'og:image', content: image } },
    { tag: 'meta', attrs: { property: 'og:locale', content: 'en_US' } },

    { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
    { tag: 'meta', attrs: { name: 'twitter:site', content: '@opsyraai' } },
    { tag: 'meta', attrs: { name: 'twitter:creator', content: '@opsyraai' } },
    { tag: 'meta', attrs: { name: 'twitter:title', content: meta.title } },
    { tag: 'meta', attrs: { name: 'twitter:description', content: meta.description } },
    { tag: 'meta', attrs: { name: 'twitter:image', content: image } },
  ];

  if (meta.keywords) {
    tags.splice(2, 0, { tag: 'meta', attrs: { name: 'keywords', content: meta.keywords } });
  }

  tags.push({
    tag: 'script',
    attrs: { type: 'application/ld+json' },
    text: jsonLd(schemaGraph(meta)),
  });

  return tags;
}

/** Render a page's head tags as an HTML string (build time). */
export function buildHead(meta: SeoMeta): string {
  return tagsFor(meta)
    .map(({ tag, attrs, text }) => {
      const rendered = Object.entries(attrs)
        .map(([k, v]) => `${k}="${attr(v)}"`)
        .join(' ');
      const open = [tag, rendered, `${MANAGED}="1"`].filter(Boolean).join(' ');
      if (tag === 'link' || tag === 'meta') return `    <${open} />`;
      // title text is escaped; script text is pre-escaped JSON-LD.
      const body = tag === 'title' ? attr(text ?? '') : text ?? '';
      return `    <${open}>${body}</${tag}>`;
    })
    .join('\n');
}

/** Replace the managed head tags in the live document (client-side nav). */
export function applyHead(meta: SeoMeta): void {
  if (typeof document === 'undefined') return;

  document.head.querySelectorAll(`[${MANAGED}="1"]`).forEach(node => node.remove());
  // index.html ships a static canonical/title for the first paint; once we take
  // over, those unmanaged duplicates have to go or the page carries two.
  document.head.querySelectorAll('link[rel="canonical"]:not([data-seo])').forEach(n => n.remove());

  for (const { tag, attrs, text } of tagsFor(meta)) {
    if (tag === 'title') {
      document.title = text ?? '';
      continue;
    }
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    el.setAttribute(MANAGED, '1');
    if (text !== undefined) el.textContent = text;
    document.head.appendChild(el);
  }
}
