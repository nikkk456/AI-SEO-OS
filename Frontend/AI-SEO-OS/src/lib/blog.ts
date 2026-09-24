/**
 * blog.ts — loads the markdown articles in /content/blog at build time.
 *
 * Parsing is shared with the landing pages in content/solutions; see
 * markdownContent.ts for the frontmatter and FAQ rules.
 *
 * Vite inlines every article into the bundle via import.meta.glob(eager), so
 * the prerender step and the browser read the identical objects.
 */
import {
  parseFrontmatter, extractFaqs, readingMinutes, splitList, type Faq,
} from './markdownContent';

export { formatDate } from './markdownContent';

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
  faqs: Faq[];
  /** Set `draft: true` in frontmatter to keep a post out of the build. */
  draft: boolean;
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
    keywords: splitList(data.keywords),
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
