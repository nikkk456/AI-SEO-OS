/**
 * Tier entitlements — frontend mirror of modules/billing/entitlements.py.
 *
 * The backend is the security boundary (its require_feature guards return 403);
 * this is purely for UX — deciding which tabs/sections to render vs. blur behind
 * the upgrade CTA. Keep TIER_RANK + FEATURE_MIN_TIER in sync with the backend.
 */
import type { AuthUser, Org } from './api';

export type Tier =
  | 'free' | 'audit' | 'starter' | 'pro'
  /** Legacy id predating the three agency slabs; behaves as Studio. */
  | 'agency'
  | 'agency_studio' | 'agency_pro' | 'agency_network';

export const TIER_RANK: Record<Tier, number> = {
  free: 0,
  audit: 1,
  starter: 2,
  pro: 3,
  agency: 4,            // legacy alias ≈ agency_studio
  agency_studio: 4,
  agency_pro: 5,
  agency_network: 6,
};

/** The multi-client agency plans, ascending. Pricing question only — never
 *  branch behaviour on "is this an agency", branch on tier or role. */
export const AGENCY_TIERS: Tier[] = [
  'agency', 'agency_studio', 'agency_pro', 'agency_network',
];

export function isAgencyTier(tier: Tier): boolean {
  return AGENCY_TIERS.includes(tier);
}

/** Minimum tier per gated feature key. Anything unlisted is 'free'. */
export const FEATURE_MIN_TIER: Record<string, Tier> = {
  // Audit Unlock (rank 1) — the diagnostic dashboard.
  audit_full: 'audit',
  authority: 'audit',
  gaps_view: 'audit',
  // AI Visibility: free accounts can VIEW the measured diagnostic (the hook);
  // the "how to fix it" action plan + manual re-runs stay paid (audit+).
  ai_visibility_view: 'free',
  ai_visibility: 'audit',
  exports: 'audit',
  // Full product (rank 2+) — the "cure".
  intelligence: 'audit',    // pre-computed data, unlocked alongside audit features
  strategy: 'starter',
  calendar: 'starter',
  generation: 'starter',
  competitor: 'starter',
  monitoring: 'starter',
  // Manual on-demand re-crawl / re-analyse. Starter and below only get the
  // automatic background cadence; the button is a Pro+ benefit.
  manual_recrawl: 'pro',
  // Agency-only surfaces (AGENCY_MODE_BUILD_PLAN.md §10).
  agency_portfolio: 'agency_studio',
  clients: 'agency_studio',
  team: 'agency_studio',
  white_label: 'agency_studio',
  client_portal: 'agency_studio',
  pitch_mode: 'agency_studio',
  bulk_actions: 'agency_pro',
  benchmarking: 'agency_pro',
  api_access: 'agency_pro',
};

/**
 * Per-tier cap on content recommendation items (validated gaps, SEO blog
 * recommendations, gap-plan roadmap, topical-authority clusters). null =
 * unlimited. MUST mirror RECOMMENDATION_LIMITS in
 * modules/billing/entitlements.py — the backend is the real enforcement; this
 * is for UI cosmetics (e.g. how many authority clusters to render).
 */
export const RECOMMENDATION_LIMITS: Record<Tier, number | null> = {
  free: 3,
  audit: 3,
  starter: 3,
  pro: 5,
  agency: null,
  agency_studio: null,
  agency_pro: null,
  agency_network: null,
};

/**
 * Per-tier cap on distinct websites. Mirrors WEBSITE_LIMITS in
 * modules/billing/entitlements.py (the backend is the real enforcement). Only
 * the Agency ("PRO") tier may track multiple sites.
 */
export const WEBSITE_LIMITS: Record<Tier, number> = {
  free: 1,
  audit: 1,
  starter: 1,
  pro: 1,
  agency: 10,
  agency_studio: 10,
  agency_pro: 25,
  agency_network: 60,
};

/**
 * Staff seats per organization. Client-portal viewers are NOT counted — they
 * are free and unlimited. Mirrors SEAT_LIMITS in entitlements.py.
 * null = unlimited.
 */
export const SEAT_LIMITS: Record<Tier, number | null> = {
  free: 1,
  audit: 1,
  starter: 1,
  pro: 1,
  agency: 3,
  agency_studio: 3,
  agency_pro: 10,
  agency_network: null,
};

/**
 * Pooled monthly quotas, shared across every client site in the org. Mirrors
 * MONTHLY_QUOTAS in entitlements.py. null = unlimited; a tier absent from this
 * map has no pooled quotas (it uses per-website caps instead).
 */
export type QuotaMetric =
  | 'articles' | 'manual_recrawls' | 'pitch_audits'
  | 'aiv_runs' | 'page_restructures';

export const MONTHLY_QUOTAS: Partial<Record<Tier, Record<QuotaMetric, number | null>>> = {
  agency_studio: {
    articles: 40, manual_recrawls: 20, pitch_audits: 3,
    aiv_runs: 10, page_restructures: 20,
  },
  agency_pro: {
    articles: 120, manual_recrawls: 75, pitch_audits: 15,
    aiv_runs: 50, page_restructures: 60,
  },
  agency_network: {
    articles: 350, manual_recrawls: null, pitch_audits: null,
    aiv_runs: null, page_restructures: null,
  },
};
MONTHLY_QUOTAS.agency = MONTHLY_QUOTAS.agency_studio;

/** Max recommendation items this tier may see (null = unlimited).
 *  Takes a tier, not a user — see {@link sessionTier}. */
export function recommendationLimit(tier: Tier): number | null {
  return RECOMMENDATION_LIMITS[tier] ?? null;
}

/**
 * Effective tier of an ORGANIZATION — the canonical source, because the org is
 * what is billed. Mirrors org_tier() in entitlements.py.
 *
 * Prefer this over effectiveTier(user) wherever the org is in hand (it comes
 * from useAuth()). On an agency account a staff member's own user row does not
 * describe the plan the agency pays for.
 */
export function orgTier(org: Org | null | undefined): Tier {
  const tier = (org?.plan_tier || 'free').toLowerCase();
  if (tier === 'free' || !(tier in TIER_RANK)) return 'free';
  if (org?.subscription_status === 'active') return tier as Tier;
  return 'free';
}

/**
 * Is this workspace paid for? The single answer the paywall asks.
 *
 * It must read the ORGANIZATION, not the user. Billing belongs to the org, and
 * an agency's plan is deliberately NOT mirrored onto its members' user rows —
 * `users` has room for one plan, and mirroring would overwrite a member's own
 * personal account tier (see modules/accounts/orgs.set_plan). Reading the user
 * row instead left an agency that had just PAID staring at "Activate your
 * account", because their user row still said pending_payment.
 *
 * The user row is the fallback for an account with no org (pre-org rows), and
 * disappears with users.subscription_status in Migration C.
 */
export function workspaceActive(
  user: AuthUser | null | undefined, org: Org | null | undefined,
): boolean {
  if (org) return org.subscription_status === 'active';
  return user?.subscription_status === 'active';
}

/**
 * Effective tier of a user, from the dual-written `users` copy.
 * @deprecated Prefer {@link orgTier}. Removed when users.plan_tier is dropped
 * in Migration C (AGENCY_MODE_BUILD_PLAN.md §13).
 */
export function effectiveTier(user: AuthUser | null | undefined): Tier {
  const tier = (user?.plan_tier || 'free').toLowerCase();
  if (tier === 'free' || !(tier in TIER_RANK)) return 'free';
  if (user?.subscription_status === 'active') return tier as Tier;
  return 'free';
}

export function tierRank(tier: Tier): number {
  return TIER_RANK[tier] ?? 0;
}

/**
 * The tier that governs THIS SESSION — the only thing the UI should gate on.
 *
 * The organization is the source of truth, because that is what is billed. An
 * agency's plan is deliberately never copied onto its members' user rows
 * (modules/accounts/orgs.set_plan), so anything reading the user row sees
 * "free" for an agency and locks their client sites behind upsells — for work
 * the agency has already paid for. The user row is the fallback only for
 * accounts with no org, and disappears with users.plan_tier in Migration C.
 *
 * The gates below take a TIER, not a user, so every call site has to say where
 * its answer came from. `tests/test_frontend_gating.py` fails the build if one
 * goes back to reading the user row.
 */
export function sessionTier(
  user: AuthUser | null | undefined, org: Org | null | undefined,
): Tier {
  if (org) return orgTier(org);
  return effectiveTier(user);
}

/** True if `tier` meets the feature's minimum. Pass {@link sessionTier}. */
export function canAccess(tier: Tier, feature: string): boolean {
  const required = FEATURE_MIN_TIER[feature] ?? 'free';
  return tierRank(tier) >= tierRank(required);
}

export function isFree(tier: Tier): boolean {
  return tier === 'free';
}

/** Dashboard tab key → the feature that unlocks it. Tabs not listed are free. */
export const TAB_FEATURE: Record<string, string> = {
  overview: 'free',
  ai_readiness: 'free',     // free shows the teaser; deep sections gate on audit_full
  intelligence: 'intelligence',
  authority: 'authority',
  gaps: 'gaps_view',
  ai_visibility: 'ai_visibility_view',   // free can open it; the fix plan is gated inside
  strategy: 'strategy',
  calendar: 'calendar',
};

export function canAccessTab(tier: Tier, tabKey: string): boolean {
  const feature = TAB_FEATURE[tabKey] ?? 'free';
  if (feature === 'free') return true;
  return canAccess(tier, feature);
}
