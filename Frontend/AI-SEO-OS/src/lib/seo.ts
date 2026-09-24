/**
 * seo.ts — the single source of truth for every public page's search metadata.
 *
 * Why this file exists
 * --------------------
 * The site is a client-rendered SPA served by an nginx `try_files ... /index.html`
 * fallback. That meant every route returned the SAME index.html, so /pricing,
 * /aeo-geo and /contact all shipped `<link rel="canonical" href="https://opsyra.in/">`
 * — each one telling Google "I am a duplicate of the homepage". Six of our seven
 * indexable URLs were asking to be dropped from the index.
 *
 * Every entry here is consumed twice:
 *   1. At BUILD time by scripts/prerender.mjs, which writes a real per-route
 *      index.html with these tags baked into <head> and the React tree rendered
 *      into <body>. This is what Googlebot, GPTBot, PerplexityBot and ClaudeBot
 *      actually read — none of the AI crawlers execute JavaScript.
 *   2. At RUN time by <Seo />, so in-app navigation keeps the tab title and
 *      social tags honest after a client-side route change.
 *
 * Keep the two in sync by never hardcoding a title in a page component.
 */

export const SITE_URL = 'https://opsyra.in';
export const SITE_NAME = 'OPSYRA';
export const DEFAULT_OG_IMAGE = `${SITE_URL}/Logo.png`;

/** The author every editorial page is attributed to (E-E-A-T). */
export const AUTHOR = {
  name: 'Nikhil Mishra',
  jobTitle: 'Founder',
  url: `${SITE_URL}/authors/nikhil-mishra`,
  sameAs: [
    'https://www.linkedin.com/company/opsyra/',
    'https://x.com/opsyraai',
  ],
} as const;

export interface SeoMeta {
  /** Route path, leading slash, no trailing slash (except "/"). */
  path: string;
  title: string;
  description: string;
  /** Overrides the canonical if this page should point elsewhere. */
  canonical?: string;
  keywords?: string;
  ogType?: 'website' | 'article';
  image?: string;
  /** Extra JSON-LD nodes emitted on this page, on top of the sitewide graph. */
  schema?: Record<string, unknown>[];
  /** Keep out of the index (used for thin/utility pages). */
  noindex?: boolean;
  /** Sitemap hints. */
  changefreq?: 'daily' | 'weekly' | 'monthly' | 'yearly';
  priority?: string;
  /**
   * Sitemap <lastmod>. Articles set it from their dateModified; static pages
   * leave it unset and the build stamps today. A lastmod that moves on every
   * deploy for a page that did not change trains crawlers to ignore the field.
   */
  lastmod?: string;
}

export const absolute = (path: string): string =>
  path === '/' ? `${SITE_URL}/` : `${SITE_URL}${path}`;

/* ---------------------------------------------------------------------------
 * Sitewide JSON-LD graph. Emitted on every page.
 *
 * The Organization node is the entity-building workhorse: Google currently
 * autocorrects "OPSYRA" to "OPSTRA" because nothing corroborates the name.
 * `alternateName` + a hard `@id` + sameAs profiles is how we start claiming it.
 * ------------------------------------------------------------------------- */
export const ORGANIZATION_ID = `${SITE_URL}/#organization`;
export const WEBSITE_ID = `${SITE_URL}/#website`;

export const organizationSchema: Record<string, unknown> = {
  '@type': 'Organization',
  '@id': ORGANIZATION_ID,
  name: 'OPSYRA',
  alternateName: ['Opsyra', 'OPSYRA AI', 'Opsyra.in'],
  url: `${SITE_URL}/`,
  logo: {
    '@type': 'ImageObject',
    url: `${SITE_URL}/Logo.png`,
    caption: 'OPSYRA',
  },
  description:
    'OPSYRA is an AI SEO and Answer Engine Optimization (AEO) platform that audits a website, measures whether AI engines actually cite it, and returns a prioritised publishing plan.',
  email: 'support@opsyra.in',
  foundingDate: '2026',
  areaServed: 'Worldwide',
  knowsAbout: [
    'Answer Engine Optimization',
    'Generative Engine Optimization',
    'Search Engine Optimization',
    'AI Overviews',
    'Structured data',
    'Topical authority',
  ],
  contactPoint: {
    '@type': 'ContactPoint',
    email: 'support@opsyra.in',
    contactType: 'customer support',
    availableLanguage: ['English'],
  },
  sameAs: [
    'https://www.linkedin.com/company/opsyra/',
    'https://x.com/opsyraai',
    'https://www.instagram.com/opsyra.in',
    'https://www.facebook.com/profile.php?id=61591154635569',
  ],
};

export const websiteSchema: Record<string, unknown> = {
  '@type': 'WebSite',
  '@id': WEBSITE_ID,
  name: 'OPSYRA',
  url: `${SITE_URL}/`,
  publisher: { '@id': ORGANIZATION_ID },
  inLanguage: 'en',
};

/** The product itself, so "OPSYRA" can resolve as a SoftwareApplication. */
export const softwareSchema: Record<string, unknown> = {
  '@type': 'SoftwareApplication',
  '@id': `${SITE_URL}/#software`,
  name: 'OPSYRA',
  applicationCategory: 'BusinessApplication',
  applicationSubCategory: 'SEO Software',
  operatingSystem: 'Web',
  url: `${SITE_URL}/`,
  publisher: { '@id': ORGANIZATION_ID },
  description:
    'AI SEO and Answer Engine Optimization platform. Crawls a site, scores every page for AI citability, measures real citations in ChatGPT and Perplexity, and returns a 12-week content roadmap.',
  featureList: [
    'AI citability scoring for every page',
    'Measured AI visibility across ChatGPT, Perplexity and Google AI Overviews',
    'AEO Zone Matrix and topical authority scoring',
    'Content gap analysis',
    '12-week content roadmap with keyword data',
    'Schema markup detection and generation',
  ],
  offers: {
    '@type': 'Offer',
    priceCurrency: 'INR',
    price: '1499',
    availability: 'https://schema.org/InStock',
    url: `${SITE_URL}/pricing`,
  },
};

/** Breadcrumbs for any non-home page. */
export function breadcrumbSchema(
  trail: { name: string; path: string }[],
): Record<string, unknown> {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((crumb, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: crumb.name,
      item: absolute(crumb.path),
    })),
  };
}

/** FAQPage node — the highest-value schema for AI answer extraction. */
export function faqSchema(
  faqs: { question: string; answer: string }[],
): Record<string, unknown> {
  return {
    '@type': 'FAQPage',
    mainEntity: faqs.map(f => ({
      '@type': 'Question',
      name: f.question,
      acceptedAnswer: { '@type': 'Answer', text: f.answer },
    })),
  };
}
