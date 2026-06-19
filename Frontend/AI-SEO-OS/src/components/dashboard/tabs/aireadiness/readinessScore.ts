/**
 * readinessScore — shared helpers for the AEO Audit tab.
 *
 *   - computeReadinessScore() : single composite "AI Readiness" 0-100 from the
 *                               three audit numbers (citability / trust / schema).
 *   - readinessVerdict()      : plain-English headline + one-line support copy.
 *   - readinessTrend()        : best-effort +/- change since the baseline snapshot.
 *   - SIGNAL_LABELS / QUERY_TYPE_LABELS / humanize() : jargon → plain English.
 *
 * The composite uses the SAME weights as overview/HeroScore.tsx so the number is
 * canonical across tabs:  60% citability · 25% trust (E-E-A-T) · 15% schema.
 */
import type { AiReadinessData } from '../../../../lib/api';

const W_CITABILITY = 0.60;
const W_TRUST = 0.25;
const W_SCHEMA = 0.15;

export interface ReadinessParts {
  citability: number | null; // avg per-page citability
  trust: number | null;      // E-E-A-T site score
  schema: number | null;     // schema coverage %
}

export function readinessParts(ar: AiReadinessData): ReadinessParts {
  return {
    citability: ar.citability_summary?.avg_score ?? null,
    trust: ar.eeat?.score ?? null,
    schema: ar.schema_audit?.summary?.schema_coverage_percent ?? null,
  };
}

/** Weighted composite over whichever parts are present. null if none. */
export function computeReadinessScore(ar: AiReadinessData): number | null {
  const { citability, trust, schema } = readinessParts(ar);
  if (citability == null && trust == null && schema == null) return null;
  let weighted = 0;
  let totalWeight = 0;
  if (citability != null) { weighted += citability * W_CITABILITY; totalWeight += W_CITABILITY; }
  if (trust != null) { weighted += trust * W_TRUST; totalWeight += W_TRUST; }
  if (schema != null) { weighted += schema * W_SCHEMA; totalWeight += W_SCHEMA; }
  return totalWeight > 0 ? Math.round(weighted / totalWeight) : null;
}

export interface Verdict {
  /** Short plain-English headline shown as the hero <h1>. */
  headline: string;
  /** One supporting sentence under the headline. */
  support: string;
}

/**
 * Plain-English verdict derived from the composite score and how many pages are
 * already citation-ready. Avoids jargon — this is what a non-technical client reads first.
 */
export function readinessVerdict(score: number, ar: AiReadinessData): Verdict {
  const cs = ar.citability_summary;
  const ready = cs?.pages_above_80 ?? 0;
  const scored = cs?.pages_scored ?? 0;
  const readyClause = scored > 0
    ? `${ready} of ${scored} ${scored === 1 ? 'page' : 'pages'} can be cited by AI today.`
    : '';

  let headline: string;
  if (score >= 85) headline = "You're AI-ready";
  else if (score >= 70) headline = 'Mostly AI-ready';
  else if (score >= 55) headline = 'Partially AI-ready';
  else if (score >= 40) headline = 'Not yet AI-ready';
  else headline = 'Low AI readiness';

  if (readyClause) headline = `${headline} — ${readyClause}`;

  const support =
    'This score blends how citable your pages are, the trust signals on your site, '
    + 'and your structured-data coverage — the three things that decide whether ChatGPT, '
    + 'Google AI Overviews, and Perplexity quote you.';

  return { headline, support };
}

/**
 * Best-effort trend in the composite readiness since the baseline snapshot.
 * Returns a signed string ("+6" / "-3") for DeltaPill, or null when there is no
 * comparable baseline (e.g. the very first audit, progress === null).
 */
export function readinessTrend(ar: AiReadinessData): string | null {
  const improvements = ar.progress?.improvements;
  if (!improvements) return null;
  // Prefer an explicit readiness/composite metric; fall back to avg citability.
  const keys = ['ai_readiness_score', 'readiness_score', 'composite_score', 'avg_citability', 'citability_avg', 'avg_score'];
  for (const k of keys) {
    const entry = improvements[k];
    if (entry && typeof entry.change === 'string' && entry.change !== 'N/A') {
      return entry.change;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Jargon → plain English
// ---------------------------------------------------------------------------

/** E-E-A-T signal keys (and fix target_signal codes) → client-friendly labels. */
export const SIGNAL_LABELS: Record<string, string> = {
  author_bio: 'Add author bios',
  author_name: 'Show a named author',
  author_byline: 'Show a named author',
  contact_page: 'Add a contact page',
  about_page: 'Add an about page',
  established_date: 'Show when your business was founded',
  founded_date: 'Show when your business was founded',
  organization_schema: 'Add organisation details for search engines',
  social_profiles: 'Link your social profiles',
  outbound_citations: 'Link out to trusted sources',
  authority_links: 'Link out to trusted sources',
  external_reviews: 'Show third-party reviews or ratings',
  testimonials: 'Show customer testimonials',
  certifications: 'Show credentials or certifications',
  privacy_policy: 'Add a privacy policy',
  terms_page: 'Add terms of service',
  freshness: 'Keep content recently updated',
  last_updated: 'Show a “last updated” date',
};

/** Zero-click query_type codes → readable labels. */
export const QUERY_TYPE_LABELS: Record<string, string> = {
  definition: 'Definition query',
  'how-to': 'How-to query',
  how_to: 'How-to query',
  comparison: 'Comparison query',
  list: 'List query',
  factual: 'Factual query',
  informational: 'Informational query',
  navigational: 'Navigational query',
  transactional: 'Transactional query',
  yes_no: 'Yes/No query',
};

/** Generic fallback: snake_case / kebab-case → "Title Case". */
export function humanize(key: string): string {
  return key
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase())
    .trim();
}

export function signalLabel(key: string): string {
  return SIGNAL_LABELS[key] ?? humanize(key);
}

export function queryTypeLabel(key: string): string {
  return QUERY_TYPE_LABELS[key] ?? humanize(key);
}
