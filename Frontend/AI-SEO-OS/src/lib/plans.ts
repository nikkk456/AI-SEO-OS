/**
 * Plan catalog — the single source of truth for tier names, prices and
 * feature bullets. Shared by the public PricingPage and the in-dashboard
 * UpgradePlanModal so the two never drift.
 *
 * Prices are display-only (₹/mo). The actual charge is governed by the
 * Razorpay plan ids configured on the backend (tier × period → plan id).
 */
import type { PlanTier } from './api';

export interface PlanTierInfo {
  id: PlanTier;
  name: string;
  tagline: string;
  /** Display price per month (₹) when billed monthly. */
  monthly: number;
  /** Display price per month (₹) when billed annually. */
  annual: number;
  /** Total billed once per year (₹) on the annual plan. */
  annualTotal: number;
  featured: boolean;
  bullets: string[];
  /** Marketing CTA label used on the public pricing page. */
  cta: string;
  /** Rank for upgrade/downgrade comparisons (higher = more expensive). */
  rank: number;
  /** Tier is billed monthly only (no annual plan) — e.g. the Audit Unlock. */
  monthlyOnly?: boolean;
}

export const PLAN_TIERS: PlanTierInfo[] = [
  {
    id: 'audit',
    name: 'Audit Unlock',
    tagline: 'See your full AI-readiness report — every page, scored and explained.',
    monthly: 1999,
    annual: 1999,
    annualTotal: 23988,
    featured: false,
    rank: 1,
    monthlyOnly: true,
    bullets: [
      'Full AEO audit — all pages',
      'Per-page citability scores',
      'Zone Matrix + Citation Gaps',
      'AI Visibility report (1 run / period)',
      'PDF + CSV export',
      '30-day access',
    ],
    cta: 'Unlock Audit',
  },
  {
    id: 'starter',
    name: 'Starter',
    tagline: 'For solo founders and small sites getting started with AEO.',
    monthly: 3299,
    annual: 2599,
    annualTotal: 31188,
    featured: false,
    rank: 2,
    bullets: [
      '1 website tracked',
      'Up to 500 pages crawled',
      '30-day automatic recrawl',
      '5 AI articles per month',
      'AI Visibility — 2 engines',
      'Email support',
    ],
    cta: 'Get Started',
  },
  {
    id: 'pro',
    name: 'Pro',
    tagline: 'For growing teams that need deeper analysis and faster cadence.',
    monthly: 8299,
    annual: 6599,
    annualTotal: 79188,
    featured: true,
    rank: 3,
    bullets: [
      '3 websites tracked',
      'Up to 1,000 pages per site',
      '14-day automatic recrawl',
      '20 AI articles per month',
      'AI Visibility — all 3 engines',
      'SEO strategy engine',
      'Priority email support',
    ],
    cta: 'Start Pro',
  },
  {
    id: 'agency',
    name: 'Agency',
    tagline: 'For agencies managing multiple client sites at scale.',
    monthly: 22999,
    annual: 18999,
    annualTotal: 227988,
    featured: false,
    rank: 4,
    bullets: [
      '10 websites tracked',
      'Up to 2,000 pages per site',
      'Weekly recrawl — 7-day cadence',
      'Unlimited AI article generation',
      'Custom content briefs',
      'AI Visibility — all 3 engines',
      'Dedicated support + API access',
    ],
    cta: 'Start Agency',
  },
];

/** Look up a tier by id (e.g. the user's current plan_tier). */
export function planByTier(tier: string | null | undefined): PlanTierInfo | undefined {
  if (!tier) return undefined;
  return PLAN_TIERS.find(t => t.id === tier);
}

/** Rank of a tier id, or 0 for "Free"/unknown — so Free < starter < pro < agency. */
export function tierRank(tier: string | null | undefined): number {
  return planByTier(tier)?.rank ?? 0;
}

/**
 * Action label for moving from the user's current tier to a target tier:
 * Upgrade (target costs more), Downgrade (less), or Switch (same rank but a
 * different billing period). Free users always see "Upgrade".
 */
export function changeLabel(currentTier: string | null | undefined, target: PlanTierInfo): string {
  const cur = tierRank(currentTier);
  if (target.rank > cur) return 'Upgrade';
  if (target.rank < cur) return 'Downgrade';
  return 'Switch billing';
}
