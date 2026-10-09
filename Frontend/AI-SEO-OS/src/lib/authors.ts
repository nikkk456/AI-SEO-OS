/**
 * authors.ts — the people behind the content.
 *
 * Why this is a real registry rather than a name string on each article:
 * every article's `author` field needs to resolve to a person with a page, a
 * role, stated expertise and an external profile that corroborates them. An
 * anonymous or company byline is the weakest possible E-E-A-T signal — our own
 * citability model scores a byline at 10 points, and this is what earns it.
 *
 * For answer engines specifically, attribution is what makes a claim safe to
 * repeat. A statement from a named person with a verifiable LinkedIn profile
 * and a declared specialism is lower-risk to quote than the same sentence from
 * an unattributed page.
 *
 * Everything here must be TRUE. Fabricated credentials are the one E-E-A-T
 * shortcut that actively backfires the moment somebody checks.
 */

export interface Author {
  slug: string;
  name: string;
  /** Job title, shown under the name and used as `jobTitle` in schema. */
  role: string;
  location: string;
  /** Initials for the avatar. */
  initials: string;
  /** One line, used in cards and meta descriptions. */
  short: string;
  /** Opening paragraph of the author page — answer-first, like every other page. */
  lede: string;
  /** Supporting paragraphs. */
  bio: string[];
  /** Feeds `knowsAbout` in Person schema and the expertise chips on the page. */
  expertise: string[];
  languages: { name: string; level: string }[];
  linkedin: string;
  /** Extra corroborating profiles for `sameAs`. */
  sameAs?: string[];
}

export const authors: Author[] = [
  {
    slug: 'nikhil-mishra',
    name: 'Nikhil Mishra',
    role: 'Founder & CEO',
    location: 'Gurgaon, Haryana, India',
    initials: 'NM',
    short:
      'Founder of OPSYRA. Senior software engineer working in generative AI and LLM systems; writes about answer engine optimization and technical SEO.',
    lede:
      'Nikhil Mishra is the founder and CEO of OPSYRA, and a senior software engineer specialising in generative AI and LLM systems. He builds the platform that measures whether AI answer engines cite a website, and writes about the technical faults that quietly make sites unreadable to them.',
    bio: [
      'Nikhil is a senior software engineer by profession, with a background in generative AI, large language model systems and full-stack product development. He has previously worked at Paytm, and is also a co-founder of CricFight.',
      'OPSYRA came out of a straightforward observation while doing search work: almost everything being sold as AI search advice was untested, because almost nobody was checking what the engines actually returned. He built the checking apparatus, a system that runs real buyer queries against live answer engines and records who gets cited, and then turned it into a product.',
      'He writes here mostly about the engineering side of AI search: how crawlers really behave, why client-rendered sites are invisible to them, what structured data does for extraction, and how to measure citations when there is no ranking position to track.',
    ],
    expertise: [
      'Answer Engine Optimization',
      'Generative AI & LLM systems',
      'Technical SEO',
      'Structured data',
      'Full-stack engineering',
      'Product strategy',
    ],
    languages: [
      { name: 'English', level: 'Fluent' },
      { name: 'Hindi', level: 'Native' },
    ],
    linkedin: 'https://www.linkedin.com/in/nikhil-mishra-59904411b/',
    sameAs: ['https://x.com/opsyraai'],
  },
  {
    slug: 'sananda-roy',
    name: 'Sananda Roy',
    role: 'Co-Founder & Head of Marketing',
    location: 'India',
    initials: 'SR',
    short:
      'Co-founder and Head of Marketing at OPSYRA. Content strategist and published author writing on brand voice, SEO content and AI search.',
    lede:
      'Sananda Roy is a co-founder of OPSYRA and its Head of Marketing. A content strategist and published author, she shapes how the product is positioned and writes about the content side of answer engine optimization: how to structure writing so AI engines can quote it and people still want to read it.',
    bio: [
      'Sananda leads marketing at OPSYRA and is a co-founder of the company. She is a published author and content strategist by profession, and also serves as marketing lead at CricFight.',
      'Her focus is the half of AEO that is not technical. Making a page easy for machines to read is solved with structure and schema. Making it worth citing is an editorial problem: original framing, a clear point of view, and prose that answers the question before it explains it. She works on brand voice, audience research and the content strategy that turns an audit into a publishing plan.',
      'She writes here on content structure for answer engines, brand positioning in AI search, and the off-page work (communities, listicles and reviews) that decides which sources engines actually reach for.',
    ],
    expertise: [
      'Content strategy',
      'SEO & AEO writing',
      'Brand voice & positioning',
      'Audience research',
      'Storytelling',
      'Go-to-market',
    ],
    languages: [
      { name: 'English', level: 'Fluent' },
      { name: 'Hindi', level: 'Native' },
      { name: 'Bengali', level: 'Native' },
    ],
    linkedin: 'https://www.linkedin.com/in/sananda-roy-309288188/',
  },
];

export const getAuthor = (slug: string): Author | undefined =>
  authors.find(a => a.slug === slug);

/** Look an author up by the display name used in article frontmatter. */
export const authorByName = (name: string): Author | undefined =>
  authors.find(a => a.name === name);

/** Default attribution when frontmatter names nobody. */
export const DEFAULT_AUTHOR = authors[0];
