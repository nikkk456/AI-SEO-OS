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
    tagline: 'See your full AI-readiness report: every page, scored and explained.',
    monthly: 1499,
    annual: 1499,
    annualTotal: 17988,
    featured: false,
    rank: 1,
    monthlyOnly: true,
    bullets: [
      'Full AEO audit of every page',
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
      'AI Visibility across 2 engines',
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
      'AI Visibility across all 3 engines',
      'SEO strategy engine',
      'PDF report export',
      'Priority email support',
    ],
    cta: 'Start Growth',
  },
  /* ─────────────────────────────────────────────────────────────────────
     AGENCY SLABS — priced per CLIENT SITE, with seats bundled.
     See AGENCY_MODE_BUILD_PLAN.md §12. The value story against Growth is the
     per-site cost: Growth is ₹8,499 for ONE site; Studio is ₹2,500 per site.

     Studio is self-serve. Agency and Network go through the contact form
     first — at ₹50k+/mo a conversation converts far better than a card form,
     and it is how we learn what agencies actually want.
     ───────────────────────────────────────────────────────────────────── */
  {
    id: 'agency_studio',
    name: 'Studio',
    tagline: 'For boutique agencies running up to 10 client brands.',
    monthly: 24999,
    annual: 19999,
    annualTotal: 239988,
    featured: false,
    rank: 4,
    bullets: [
      '10 client websites',
      '3 team seats + unlimited client logins',
      'White-label: your logo, colour and PDFs',
      'Read-only client portal',
      '40 AI articles/month (pooled)',
      'Portfolio view + attention feed',
      '3 Pitch Mode prospect audits/month',
      'Up to 1,500 pages per site',
    ],
    cta: 'Start Studio',
  },
  {
    id: 'agency_pro',
    name: 'Agency',
    tagline: 'For established agencies with a full client roster.',
    monthly: 49999,
    annual: 39999,
    annualTotal: 479988,
    featured: true,
    rank: 5,
    contactSales: true,
    bullets: [
      '25 client websites',
      '10 team seats + unlimited client logins',
      'Everything in Studio, plus:',
      'Bulk multi-site actions',
      'Cross-client benchmarking',
      '120 AI articles/month (pooled)',
      '15 Pitch Mode audits/month',
      'Read-only API access',
      'Priority support + onboarding call',
    ],
    cta: 'Talk to Sales',
  },
  {
    id: 'agency_network',
    name: 'Network',
    tagline: 'For agency networks and high-volume operators.',
    monthly: 99999,
    annual: 79999,
    annualTotal: 959988,
    featured: false,
    rank: 6,
    contactSales: true,
    bullets: [
      '60 client websites',
      'Unlimited team seats',
      'Everything in Agency, plus:',
      '350 AI articles/month (pooled)',
      'Unlimited Pitch Mode audits',
      'Unlimited manual re-crawls',
      'Up to 5,000 pages per site',
      'Full API + webhooks',
      'Dedicated manager + white-glove migration',
    ],
    cta: 'Talk to Sales',
  },
];

/** Per-client-site cost — the number that makes the agency pitch land. */
export function perSiteCost(plan: PlanTierInfo, annual = false): number | null {
  const sites = AGENCY_SITE_COUNTS[plan.id];
  if (!sites) return null;
  return Math.round((annual ? plan.annual : plan.monthly) / sites);
}

/** Client-site allowance per agency slab. Mirrors WEBSITE_LIMITS. */
export const AGENCY_SITE_COUNTS: Partial<Record<PlanTier, number>> = {
  agency_studio: 10,
  agency_pro: 25,
  agency_network: 60,
};

/** The agency slabs, in display order. */
export const AGENCY_PLANS: PlanTierInfo[] =
  PLAN_TIERS.filter(t => t.id.startsWith('agency'));

/** The single-site plans (free ladder + Growth), in display order. */
export const STANDARD_PLANS: PlanTierInfo[] =
  PLAN_TIERS.filter(t => !t.id.startsWith('agency'));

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
