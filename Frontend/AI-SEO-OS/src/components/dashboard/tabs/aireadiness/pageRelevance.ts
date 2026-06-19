/**
 * pageRelevance — rank audited pages by what's actually worth fixing.
 *
 * Pure "worst score first" is wrong: a /contact or /privacy page scoring 10 is
 * NOT worth restructuring, while a service or blog page scoring 35 absolutely is.
 *
 * We rank by  priority = businessRelevance × scoreGap  so that pages which both
 * (a) matter to the business and (b) score low float to the top. Utility pages
 * (contact, legal, team, hiring, cart…) sink and can be filtered out entirely.
 *
 * Relevance is derived from the page_classification the crawler already assigns
 * (see modules/classification/classifier.py) plus a few URL fallbacks — so this
 * is a frontend-only ranking with no backend change.
 */
import type { CitabilityPage } from '../../../../lib/api';

/**
 * Business relevance weight (0–1) per page_classification.
 * High  : commercial money pages + citation-target content (blog/faq/guides).
 * Low   : navigational / utility / legal boilerplate.
 */
const RELEVANCE_BY_CLASSIFICATION: Record<string, number> = {
  // Commercial — citation here drives revenue
  service: 1.0,
  solution: 1.0,
  pricing: 1.0,
  feature: 1.0,
  industry: 0.95,
  case_study: 0.95,
  portfolio: 0.9,
  // Informational content — the prime AI-citation targets
  blog: 0.9,
  faq: 0.9,
  resource: 0.9,
  news: 0.8,
  article: 0.9,
  guide: 0.9,
  // Brand / navigational — matters, but not a citation target
  homepage: 0.6,
  about: 0.4,
  // Utility / boilerplate — low AEO value
  team: 0.2,
  contact: 0.15,
  hiring: 0.15,
  legal: 0.1,
  // Unknown
  other: 0.5,
  unknown: 0.5,
};

/** URL substrings that mark a page as utility regardless of classification. */
const UTILITY_URL_PATTERNS = [
  '/privacy', '/terms', '/cookie', '/legal', '/disclaimer',
  '/login', '/signin', '/sign-in', '/register', '/account',
  '/cart', '/checkout', '/wishlist', '/sitemap', '/404',
  '/contact', '/careers', '/jobs', '/unsubscribe',
];

/** Classifications considered low-value utility for the default view. */
const UTILITY_CLASSIFICATIONS = new Set(['contact', 'legal', 'team', 'hiring']);

export function isUtilityPage(page: CitabilityPage): boolean {
  const cls = (page.page_classification || '').toLowerCase();
  if (UTILITY_CLASSIFICATIONS.has(cls)) return true;
  const url = (page.url || '').toLowerCase();
  return UTILITY_URL_PATTERNS.some(p => url.includes(p));
}

export function businessRelevance(page: CitabilityPage): number {
  const cls = (page.page_classification || 'unknown').toLowerCase();
  let weight = RELEVANCE_BY_CLASSIFICATION[cls] ?? 0.5;
  // URL-based utility override always wins (e.g. a "blog" mis-tag on /privacy).
  const url = (page.url || '').toLowerCase();
  if (UTILITY_URL_PATTERNS.some(p => url.includes(p))) {
    weight = Math.min(weight, 0.12);
  }
  return weight;
}

/**
 * Priority 0–1. Higher = fix sooner.
 *   scoreGap  = how far below citation-ready the page is (worse → bigger).
 *   relevance = how much fixing it actually matters to the business.
 */
export function pagePriority(page: CitabilityPage): number {
  const scoreGap = Math.max(0, 100 - (page.citability_score ?? 0)) / 100;
  return businessRelevance(page) * scoreGap;
}

/** Pages sorted by fix-priority (desc). Tie-break: higher relevance, then lower score. */
export function rankPagesByPriority(pages: CitabilityPage[]): CitabilityPage[] {
  return [...pages].sort((a, b) => {
    const d = pagePriority(b) - pagePriority(a);
    if (Math.abs(d) > 1e-6) return d;
    const rd = businessRelevance(b) - businessRelevance(a);
    if (Math.abs(rd) > 1e-6) return rd;
    return (a.citability_score ?? 0) - (b.citability_score ?? 0);
  });
}
