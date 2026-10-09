/**
 * pricingFaqs.ts: the /pricing FAQ, rendered on the page and emitted as
 * FAQPage JSON-LD by seoRoutes.ts from this one array.
 *
 * Each answer was checked against what the product actually does:
 *  - prices from lib/plans.ts, exclusive of GST, which checkout adds;
 *  - every paid plan, Audit included, is a Razorpay subscription that renews
 *    until cancelled (modules/billing/razorpay_client.py);
 *  - a plan change starts a new subscription straight away and cancels the old
 *    one (apps/api/routes/billing.py), so there is no "next cycle" downgrade;
 *  - refunds follow the Cancellation & Refund Policy (7 days, discretionary).
 * Copy rules: answer first, name OPSYRA, plain English, no em dashes.
 */
import type { Faq } from './markdownContent';
import { PLAN_TIERS, gstAmount, grossWithGst } from './plans';

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const monthly = (id: string) => PLAN_TIERS.find(t => t.id === id)?.monthly ?? 0;
const GROWTH = monthly('pro');

export const PRICING_FAQS: Faq[] = [
  {
    question: 'Are OPSYRA prices shown with or without GST?',
    answer:
      `Without. Every OPSYRA price is shown before GST. 18% GST is added at checkout, and you see the full amount before you pay. For example, Growth is ${inr(GROWTH)} plus ${inr(gstAmount(GROWTH))} GST, which is ${inr(grossWithGst(GROWTH))} a month in total.`,
  },
  {
    question: 'Is there a free plan?',
    answer:
      'Yes. The OPSYRA free audit costs nothing and needs no card. It includes one AI visibility check on ChatGPT, Gemini and Perplexity, your overall AI readiness score and your top 5 pages to fix, for up to 30 pages. You can upgrade any time.',
  },
  {
    question: 'What is the difference between Audit and Starter?',
    answer:
      'Audit is a full check-up: every page scored and explained, your biggest opportunities mapped, an AI visibility report and a PDF to share. Starter adds the work itself: a content plan, articles written for you every month, weekly AI checks and automatic re-checks of your website.',
  },
  {
    question: 'Do OPSYRA plans renew automatically?',
    answer:
      'Yes. Every paid plan, including Audit, renews automatically at the end of each month or year until you cancel. You can cancel any time from your account or by emailing support@opsyra.in, and you keep access until the end of the period you have paid for.',
  },
  {
    question: 'Can I change my plan later?',
    answer:
      'Yes. You can switch plans any time from your dashboard. The new plan starts as soon as you pay for it, and OPSYRA cancels your previous plan automatically, so you are never billed for two plans at once.',
  },
  {
    question: 'What counts as a page?',
    answer:
      'Any unique page on your website that OPSYRA reads and analyses. Redirects, duplicate copies of the same page and pages on other websites do not count towards your limit.',
  },
  {
    question: 'What if my website has more pages than my plan covers?',
    answer:
      'Nothing extra is charged. OPSYRA checks pages up to your plan’s limit, starting with your most important ones, and you can upgrade any time to include more.',
  },
  {
    question: 'Which AI assistants does OPSYRA check?',
    answer:
      'ChatGPT Search, Perplexity and Google’s Gemini. Starter includes two of them, and Growth and the agency plans include all three. The fixes OPSYRA suggests also help with Google AI Overviews and Microsoft Copilot.',
  },
  {
    question: 'How do I pay?',
    answer:
      'Through Razorpay, using UPI, a debit or credit card, or NetBanking. All OPSYRA payments are in Indian rupees, with GST shown separately before you pay.',
  },
  {
    question: 'Can I get a refund?',
    answer:
      'Plans are paid in advance and are generally not refundable once a billing period has started. OPSYRA refunds duplicate or mistaken charges, and problems on our side that we cannot fix. We may also refund a first purchase if you ask within 7 days and have not really used the service yet. The Cancellation and Refund Policy has the full details.',
  },
  {
    question: 'Does OPSYRA have plans for agencies?',
    answer:
      `Yes. Studio covers 10 client websites for ${inr(monthly('agency_studio'))} a month, Agency covers 25 for ${inr(monthly('agency_pro'))} and Network covers 60 for ${inr(monthly('agency_network'))}, all plus GST. Every agency plan includes your logo on reports, read-only logins for your clients and one view of every website you manage.`,
  },
];
