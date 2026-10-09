/**
 * Heading anchors for markdown pages (articles and product pages).
 *
 * One slug function feeds both the rendered heading ids and the "On this page"
 * list, so a contents link always lands on its heading. It matches the slugs
 * the site has always used, so existing deep links keep working.
 */

/** Stable, linkable id for a heading's text. */
export function slugify(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-');
}

/** The `## ` headings of a markdown body, in order. */
export function tocFrom(body: string): { id: string; text: string }[] {
  return [...body.matchAll(/^##\s+(.+?)\s*$/gm)].map(m => {
    const text = m[1].replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '');
    return { id: slugify(text), text };
  });
}
