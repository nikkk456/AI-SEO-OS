/**
 * Tier entitlements — frontend mirror of modules/billing/entitlements.py.
 *
 * The backend is the security boundary (its require_feature guards return 403);
 * this is purely for UX — deciding which tabs/sections to render vs. blur behind
 * the upgrade CTA. Keep TIER_RANK + FEATURE_MIN_TIER in sync with the backend.
 */
import type { AuthUser } from './api';

export type Tier = 'free' | 'audit' | 'starter' | 'pro' | 'agency';

export const TIER_RANK: Record<Tier, number> = {
  free: 0,
  audit: 1,
  starter: 2,
  pro: 3,
  agency: 4,
};

/** Minimum tier per gated feature key. Anything unlisted is 'free'. */
export const FEATURE_MIN_TIER: Record<string, Tier> = {
  // Audit Unlock (rank 1) — the diagnostic dashboard.
  audit_full: 'audit',
  authority: 'audit',
  gaps_view: 'audit',
  ai_visibility: 'audit',
  exports: 'audit',
  // Full product (rank 2+) — the "cure".
  intelligence: 'starter',
  strategy: 'starter',
  calendar: 'starter',
  generation: 'starter',
  competitor: 'starter',
  monitoring: 'starter',
};

/** Effective tier of a user. Paid tiers only count while active; free is free. */
export function effectiveTier(user: AuthUser | null | undefined): Tier {
  const tier = (user?.plan_tier || 'free').toLowerCase();
  if (tier === 'free' || !(tier in TIER_RANK)) return 'free';
  if (user?.subscription_status === 'active') return tier as Tier;
  return 'free';
}

export function tierRank(tier: Tier): number {
  return TIER_RANK[tier] ?? 0;
}

/** True if the user's effective tier meets the feature's minimum tier. */
export function canAccess(user: AuthUser | null | undefined, feature: string): boolean {
  const required = FEATURE_MIN_TIER[feature] ?? 'free';
  return tierRank(effectiveTier(user)) >= tierRank(required);
}

export function isFree(user: AuthUser | null | undefined): boolean {
  return effectiveTier(user) === 'free';
}

/** Dashboard tab key → the feature that unlocks it. Tabs not listed are free. */
export const TAB_FEATURE: Record<string, string> = {
  overview: 'free',
  ai_readiness: 'free',     // free shows the teaser; deep sections gate on audit_full
  intelligence: 'intelligence',
  authority: 'authority',
  gaps: 'gaps_view',
  ai_visibility: 'ai_visibility',
  strategy: 'strategy',
  calendar: 'calendar',
};

export function canAccessTab(user: AuthUser | null | undefined, tabKey: string): boolean {
  const feature = TAB_FEATURE[tabKey] ?? 'free';
  if (feature === 'free') return true;
  return canAccess(user, feature);
}
