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
  /** Display price per month (₹) when billed monthly, EXCLUSIVE of GST. */
  monthly: number;
  /** Display price per month (₹) when billed annually, EXCLUSIVE of GST. */
  annual: number;
  /** Total billed once per year (₹) on the annual plan, EXCLUSIVE of GST. */
  annualTotal: number;
  featured: boolean;
  bullets: string[];
  /** Marketing CTA label used on the public pricing page. */
  cta: string;
  /** Rank for upgrade/downgrade comparisons (higher = more expensive). */
  rank: number;
  /** Tier is billed monthly only (no annual plan) — e.g. the Audit Unlock. */
  monthlyOnly?: boolean;
  /**
   * Custom-priced tier sold via a sales conversation (no fixed price, no
   * self-serve Razorpay checkout). The cards render "Custom" and a "Contact
   * sales" CTA instead of a price + checkout button.
   */
  contactSales?: boolean;
}

/* ─────────────────────────────────────────────────────────────────────────
   GST — all displayed prices are EXCLUSIVE of 18% GST. The amount actually
   charged (the Razorpay plan amount) is the gross = base + 18% GST. The public
   pricing page shows "+ GST", and the checkout flows show the full breakdown
   (base + GST = total) before the user pays.
   ───────────────────────────────────────────────────────────────────────── */
export const GST_RATE = 0.18;

/** 18% GST on a base (ex-GST) amount, rounded to the nearest rupee. */
export function gstAmount(base: number): number {
  return Math.round(base * GST_RATE);
}

/** Gross price (base + 18% GST) — this is the Razorpay plan amount charged. */
export function grossWithGst(base: number): number {
  return base + gstAmount(base);
}

export const PLAN_TIERS: PlanTierInfo[] = [
  {
    id: 'audit',
    name: 'Audit',
    tagline: 'See your full AI-readiness report — every page, scored and explained.',
    monthly: 1499,
    annual: 1499,
    annualTotal: 17988,
    featured: false,
    rank: 1,
    monthlyOnly: true,
    bullets: [
      'Full AEO audit — all pages',
      'Per-page citability scores',
      'Zone Matrix + Citation Gaps',
      'AI Visibility report (1 run / period)',
      'PDF report export',
      '30-day access',
    ],
    cta: 'Unlock Audit',
  },
  {
    id: 'starter',
    name: 'Starter',
    tagline: 'For solo founders and small sites getting started with AEO.',
    monthly: 3499,
    annual: 2799,
    annualTotal: 33588,
    featured: false,
    rank: 2,
    bullets: [
      'Up to 500 pages crawled',
      '30-day automatic recrawl',
      '5 AI articles per month',
      'AI Visibility — 2 engines',
      'PDF report export',
      'Email support',
    ],
    cta: 'Get Started',
  },
  {
    // Internal id stays `pro` (DB plan_tier, Razorpay plan settings, entitlements
    // all key on it); only the public-facing name is "Growth".
    id: 'pro',
    name: 'Growth',
    tagline: 'For growing teams that need deeper analysis and faster cadence.',
    monthly: 8499,
    annual: 6799,
    annualTotal: 81588,
    featured: true,
    rank: 3,
    bullets: [
      'Up to 1,500 pages per site',
      '14-day automatic recrawl',
      '20 AI articles per month',
      'AI Visibility — all 3 engines',
      'SEO strategy engine',
      'PDF report export',
      'Priority email support',
    ],
    cta: 'Start Growth',
  },
  {
    // Internal id stays `agency`; the public-facing name is "PRO". Custom-priced
    // — no fixed amount and no self-serve checkout; sold via the contact form.
    id: 'agency',
    name: 'PRO',
    tagline: 'For agencies managing multiple client sites at scale.',
    monthly: 0,
    annual: 0,
    annualTotal: 0,
    featured: false,
    rank: 4,
    contactSales: true,
    bullets: [
      'Multiple websites tracked',
      'Up to 2,000 pages per site',
      'Weekly recrawl — 7-day cadence',
      'Unlimited AI article generation',
      'Custom content briefs',
      'AI Visibility — all 3 engines',
      'PDF report export',
      'Dedicated support + API access',
    ],
    cta: 'Contact Sales',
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
