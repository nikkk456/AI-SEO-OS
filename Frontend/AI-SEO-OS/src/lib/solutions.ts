/**
 * solutions.ts — category landing pages served at the site root (/ai-visibility-tracker,
 * /answer-engine-optimization-tool, …).
 *
 * These are NOT blog posts and are deliberately kept out of /blog. They target a
 * category term directly — the phrase a buyer types, and the phrase an answer
 * engine has to resolve — so they sit one level from the root, carry a higher
 * sitemap priority, and open by naming OPSYRA as the answer rather than easing
 * into a narrative.
 */
import {
  parseFrontmatter, extractFaqs, splitList, type Faq,
} from './markdownContent';

export interface SolutionPage {
  slug: string;
  /** Category term, used as the H1. */
  title: string;
  /** Shorter form for the <title> tag. */
  seoTitle?: string;
  description: string;
  /** Kicker shown above the H1, e.g. "// AI VISIBILITY". */
  eyebrow: string;
  /** The answer-first paragraph, rendered large under the H1. */
  lede: string;
  keywords: string[];
  dateModified: string;
  body: string;
  faqs: Faq[];
  draft: boolean;
}

function toPage(path: string, raw: string): SolutionPage {
  const { data, body } = parseFrontmatter(raw);
  const fallbackSlug = path.split('/').pop()!.replace(/\.md$/, '');

  return {
    slug: data.slug || fallbackSlug,
    title: data.title || fallbackSlug,
    seoTitle: data.seoTitle || undefined,
    description: data.description || '',
    eyebrow: data.eyebrow || '// OPSYRA',
    lede: data.lede || data.description || '',
    keywords: splitList(data.keywords),
    dateModified: data.dateModified || '1970-01-01',
    body,
    faqs: extractFaqs(body),
    draft: data.draft === 'true',
  };
}

const modules = import.meta.glob('/content/solutions/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

export const solutions: SolutionPage[] = Object.entries(modules)
  .map(([path, raw]) => toPage(path, raw))
  .filter(page => !page.draft)
  .sort((a, b) => a.slug.localeCompare(b.slug));

export const getSolution = (slug: string): SolutionPage | undefined =>
  solutions.find(p => p.slug === slug);
