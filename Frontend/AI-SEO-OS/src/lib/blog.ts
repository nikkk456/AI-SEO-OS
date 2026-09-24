/**
 * blog.ts — loads the markdown articles in /content/blog at build time.
 *
 * Design notes
 * ------------
 * - Articles are plain .md files with a flat `key: value` frontmatter block.
 *   Flat-only is deliberate: it needs no YAML dependency, and everything that
 *   would want nesting (the FAQ) is better off as real visible content.
 *
 * - The FAQ is NOT duplicated in frontmatter. It is parsed out of the article's
 *   own "## FAQ" section, where each "### Question" heading and the prose under
 *   it become one Question/Answer pair. One source of truth: what a reader sees
 *   is exactly what goes into FAQPage schema, so the two can never drift — and
 *   drift is what gets structured data flagged as spam.
 *
 * - Vite inlines every article into the bundle via import.meta.glob(eager), so
 *   the prerender step and the browser read the identical objects.
 */

export interface BlogPost {
  slug: string;
  title: string;
  /**
   * Optional shorter title for the <title> tag only. The H1 can stay long and
   * descriptive for readers while the search result stays under ~65 chars,
   * which is where Google truncates. Falls back to `title`.
   */
  seoTitle?: string;
  description: string;
  datePublished: string;
  dateModified: string;
  author: string;
  category: string;
  keywords: string[];
  /** Markdown body with the frontmatter block stripped. */
  body: string;
  readingMinutes: number;
  faqs: { question: string; answer: string }[];
  /** Set `draft: true` in frontmatter to keep a post out of the build. */
  draft: boolean;
}

/** Parse the leading `---` frontmatter block. Flat `key: value` pairs only. */
function parseFrontmatter(raw: string): { data: Record<string, string>; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw);
  if (!match) return { data: {}, body: raw };

  const data: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    // Strip matching wrapping quotes, which writers add out of habit.
    const value = line.slice(idx + 1).trim().replace(/^(['"])([\s\S]*)\1$/, '$2');
    if (key) data[key] = value;
  }
  return { data, body: raw.slice(match[0].length) };
}

/**
 * Pull Q&A pairs out of the article's "## FAQ" section.
 * Each "### ..." inside it is a question; the prose until the next heading is
 * the answer. Returns [] when the article has no FAQ section.
 */
function extractFaqs(body: string): { question: string; answer: string }[] {
  const start = /^##\s+FAQ\s*$/m.exec(body);
  if (!start) return [];

  // Everything after the "## FAQ" heading, cut at the next h2 (h3s are the
  // questions themselves, so they must survive the cut).
  let region = body.slice(start.index + start[0].length);
  const nextH2 = /^##\s+(?!#)/m.exec(region);
  if (nextH2) region = region.slice(0, nextH2.index);

  const faqs: { question: string; answer: string }[] = [];
  const blocks = region.split(/^###\s+/m).slice(1);

  for (const block of blocks) {
    const newline = block.indexOf('\n');
    if (newline === -1) continue;
    const question = block.slice(0, newline).trim();
    const answer = block
      .slice(newline + 1)
      // Flatten markdown emphasis and links so the schema carries clean prose.
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[*_`]/g, '')
      .split(/\n\s*\n/)[0]
      .trim()
      .replace(/\s+/g, ' ');
    if (question && answer) faqs.push({ question, answer });
  }
  return faqs;
}

/** ~220 wpm, the usual reading speed for technical prose. */
function readingMinutes(body: string): number {
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}

function toPost(path: string, raw: string): BlogPost {
  const { data, body } = parseFrontmatter(raw);
  const fallbackSlug = path.split('/').pop()!.replace(/\.md$/, '');
  const published = data.datePublished || '1970-01-01';

  return {
    slug: data.slug || fallbackSlug,
    title: data.title || fallbackSlug,
    seoTitle: data.seoTitle || undefined,
    description: data.description || '',
    datePublished: published,
    dateModified: data.dateModified || published,
    author: data.author || 'Nikhil Mishra',
    category: data.category || 'AEO',
    keywords: (data.keywords || '').split(',').map(k => k.trim()).filter(Boolean),
    body,
    readingMinutes: readingMinutes(body),
    faqs: extractFaqs(body),
    draft: data.draft === 'true',
  };
}

const modules = import.meta.glob('/content/blog/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** Every publishable post, newest first. */
export const posts: BlogPost[] = Object.entries(modules)
  .map(([path, raw]) => toPost(path, raw))
  .filter(post => !post.draft)
  .sort((a, b) => b.datePublished.localeCompare(a.datePublished));

export const getPost = (slug: string): BlogPost | undefined =>
  posts.find(p => p.slug === slug);

/** Posts sharing a category, excluding the one being read. Used for internal links. */
export function relatedPosts(post: BlogPost, limit = 3): BlogPost[] {
  const sameCategory = posts.filter(p => p.slug !== post.slug && p.category === post.category);
  const rest = posts.filter(p => p.slug !== post.slug && p.category !== post.category);
  return [...sameCategory, ...rest].slice(0, limit);
}

export const formatDate = (iso: string): string =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC',
  });
