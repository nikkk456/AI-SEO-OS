/**
 * markdownContent.ts — shared parsing for every markdown collection on the site.
 *
 * Two collections use it: articles (content/blog) and category landing pages
 * (content/solutions). They render differently but are authored identically, so
 * the frontmatter parser, the FAQ extractor and the reading-time estimate live
 * here once rather than being copied per collection.
 */

export interface Faq {
  question: string;
  answer: string;
}

/** Parse the leading `---` frontmatter block. Flat `key: value` pairs only. */
export function parseFrontmatter(raw: string): { data: Record<string, string>; body: string } {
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
 * Pull Q&A pairs out of a document's "## FAQ" (or "## Frequently asked
 * questions") section. Each "### ..." inside it is a question; the prose until
 * the next heading is the answer.
 *
 * The FAQ is never duplicated into frontmatter. What a reader sees is exactly
 * what goes into FAQPage schema, so the two cannot drift — and drift between
 * markup and visible content is what gets structured data flagged as spam.
 */
export function extractFaqs(body: string): Faq[] {
  const start = /^##\s+(?:FAQ|Frequently asked questions|Frequently Asked Questions)\s*$/im.exec(body);
  if (!start) return [];

  // Everything after the heading, cut at the next h2 (h3s are the questions
  // themselves, so they must survive the cut).
  let region = body.slice(start.index + start[0].length);
  const nextH2 = /^##\s+(?!#)/m.exec(region);
  if (nextH2) region = region.slice(0, nextH2.index);

  const faqs: Faq[] = [];
  for (const block of region.split(/^###\s+/m).slice(1)) {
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
export function readingMinutes(body: string): number {
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}

/** Split a comma-separated frontmatter value into a clean list. */
export function splitList(value: string | undefined): string[] {
  return (value || '').split(',').map(v => v.trim()).filter(Boolean);
}

export const formatDate = (iso: string): string =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC',
  });
