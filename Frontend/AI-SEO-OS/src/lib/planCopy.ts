/**
 * planCopy.ts: what each plan gets you, in plain English, for the public pages
 * (homepage, /pricing and the signup plan picker).
 *
 * Prices live in lib/plans.ts and limits are enforced by
 * modules/billing/entitlements.py. This file only describes them, so every
 * promise here must already be true there. Where the code is more generous
 * than the published plan (for example automatic re-checks), the copy keeps
 * to the published, smaller promise.
 */
import type { PlanTier } from './api';

export interface PlanCopy {
  /** Who the plan is for, one short line. */
  for: string;
  /** One sentence, used in the signup plan picker. */
  summary: string;
  /** The short list shown on plan cards. */
  ticks: string[];
}

export const FREE_COPY: PlanCopy = {
  for: 'See where you stand',
  summary: 'One AI visibility check, your overall AI readiness score and your top 5 pages to fix.',
  ticks: [
    'One AI visibility check on ChatGPT, Gemini and Perplexity',
    'Your overall AI readiness score',
    'Your top 5 pages to fix',
    'Up to 30 pages checked',
  ],
};

export const PLAN_COPY: Partial<Record<PlanTier, PlanCopy>> = {
  audit: {
    for: 'A full check-up for one website',
    summary: 'Every page scored, your biggest opportunities mapped and an AI visibility report.',
    ticks: [
      'Every page scored and explained, up to 500',
      'Your biggest opportunities mapped',
      'AI visibility report with an action plan',
      'PDF report to share',
    ],
  },
  starter: {
    for: 'For founders and small websites',
    summary: 'Up to 500 pages, weekly AI checks on 2 assistants and 5 articles written for you each month.',
    ticks: [
      'Everything in Audit',
      'Weekly AI checks on 2 assistants',
      'A content plan, with 5 articles written for you a month',
      'Your website re-checked every month',
    ],
  },
  pro: {
    for: 'For teams that want to grow faster',
    summary: 'Up to 1,500 pages, weekly AI checks on all 3 assistants and 20 articles written for you each month.',
    ticks: [
      'Everything in Starter, for up to 1,500 pages',
      'Weekly AI checks on all 3 assistants',
      '20 articles written for you a month',
      'Re-checked every 14 days, plus a monthly content strategy',
    ],
  },
  agency_studio: {
    for: 'For agencies with up to 10 clients',
    summary: 'For agencies: 10 client websites, your logo on every report, 3 team seats and 40 articles a month.',
    ticks: [
      '10 client websites and 3 team seats',
      'Your logo and colours on reports',
      'Read-only logins for every client',
      '40 articles a month, shared across clients',
      '3 prospect audits a month for pitching',
    ],
  },
  agency_pro: {
    for: 'For established agencies',
    summary: 'For agencies: 25 client websites, 10 team seats and 120 articles a month.',
    ticks: [
      '25 client websites and 10 team seats',
      'Everything in Studio',
      'Bulk actions and cross-client benchmarks',
      '120 articles a month, plus API access',
      'Priority support and an onboarding call',
    ],
  },
  agency_network: {
    for: 'For agency networks',
    summary: 'For agency networks: 60 client websites, unlimited seats and 350 articles a month.',
    ticks: [
      '60 client websites and unlimited seats',
      'Everything in Agency',
      '350 articles a month, full API and webhooks',
      'Unlimited prospect audits and re-checks',
      'A dedicated manager and full migration help',
    ],
  },
};
