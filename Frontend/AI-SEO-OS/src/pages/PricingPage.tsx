/**
 * /pricing: every plan, what it includes, and what it costs with and without GST.
 *
 * Content rules: prices come from lib/plans.ts (exclusive of GST, as checkout
 * is), plan descriptions from lib/planCopy.ts, and the comparison table only
 * states what modules/billing/entitlements.py actually grants. Where the code
 * is more generous than the published plan, the table keeps to the plan.
 *
 * Earlier versions sold Audit as "Pay once, no subscription". It is a monthly
 * subscription that renews until cancelled, so it is described that way here.
 * The FAQ is lib/pricingFaqs.ts, which seoRoutes also emits as FAQPage schema.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, X } from 'lucide-react';
import { Seo } from '../components/Seo';
import { SitePage, Label, FaqList, CtaBand } from '../components/SiteKit';
import { PLAN_TIERS, grossWithGst, perSiteCost, type PlanTierInfo } from '../lib/plans';
import { FREE_COPY, PLAN_COPY } from '../lib/planCopy';
import { PRICING_FAQS } from '../lib/pricingFaqs';
import type { BillingPeriod } from '../lib/api';

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const tier = (id: string) => PLAN_TIERS.find(t => t.id === id) ?? PLAN_TIERS[0];
const SINGLE = ['audit', 'starter', 'pro'].map(tier);
const AGENCY = ['agency_studio', 'agency_pro', 'agency_network'].map(tier);

type Cell = boolean | string;
const COMPARE: { group: string; rows: { label: string; cells: [Cell, Cell, Cell, Cell] }[] }[] = [
  {
    group: 'Your website',
    rows: [
      { label: 'Pages checked', cells: ['Up to 30', 'Up to 500', 'Up to 500', 'Up to 1,500'] },
      { label: 'A score and plain-English fix for every page', cells: ['Top 5 pages', true, true, true] },
      { label: 'Topics where AI has no good answer yet', cells: [false, true, true, true] },
      { label: 'Automatic re-checks', cells: [false, false, 'Every month', 'Every 14 days'] },
      { label: 'Re-check on demand', cells: [false, false, false, '1 per website'] },
    ],
  },
  {
    group: 'AI visibility',
    rows: [
      { label: 'Checks on ChatGPT, Gemini and Perplexity', cells: ['Once', 'Once a month', 'Weekly, 2 assistants', 'Weekly, all 3'] },
      { label: 'Action plan built from your results', cells: [false, true, true, true] },
    ],
  },
  {
    group: 'Content',
    rows: [
      { label: 'A plan of what to write next', cells: [false, false, true, true] },
      { label: 'Articles written for you', cells: [false, false, '5 a month', '20 a month'] },
      { label: 'Monthly content strategy', cells: [false, false, false, true] },
    ],
  },
  {
    group: 'Reports, billing and support',
    rows: [
      { label: 'PDF report to share', cells: [false, true, true, true] },
      { label: 'Billing', cells: ['Free', 'Monthly', 'Monthly or yearly', 'Monthly or yearly'] },
      { label: 'Support', cells: ['Email', 'Email', 'Email', 'Priority email'] },
    ],
  },
];

const BILLING_NOTES = [
  { title: 'Prices before GST', text: '18% GST is added at checkout, and you see the full amount before you pay.' },
  { title: 'Pay your way', text: 'UPI, debit and credit cards, or NetBanking, all through Razorpay.' },
  { title: 'Renews until you cancel', text: 'Plans renew each month or year. Cancel any time and keep access until the period ends.' },
  { title: 'Switch any time', text: 'Change plans from your dashboard. Your old plan is cancelled automatically.' },
];

const CSS = `
  .pr-toggle { display: inline-flex; gap: 4px; margin-top: 30px; padding: 4px; border-radius: 12px; background: var(--card); border: 1px solid var(--line); }
  .pr-toggle button { height: 38px; padding: 0 18px; border: 0; border-radius: 9px; background: transparent; cursor: pointer; font: inherit; font-size: 14.5px; font-weight: 600; color: var(--ink-3); transition: background .15s, color .15s; }
  .pr-toggle button:hover { color: var(--ink); }
  .pr-toggle button.is-on { background: var(--ink); color: #fff; }

  .pr-plans { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; align-items: stretch; }
  .pr-agency { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; align-items: stretch; }
  .pr-plan { position: relative; display: flex; flex-direction: column; padding: 26px 22px 22px; border-radius: 16px; background: var(--card); border: 1px solid var(--line); }
  .pr-plan.is-pick { border: 1.5px solid var(--ink); }
  .pr-badge { position: absolute; top: -11px; left: 20px; padding: 3px 10px; border-radius: 6px; background: var(--ink); color: #fff; font-size: 12px; font-weight: 600; }
  .pr-name { font-size: 18px; font-weight: 600; color: var(--ink); }
  .pr-for { margin: 2px 0 20px; min-height: 42px; font-size: 14px; line-height: 1.5; color: var(--ink-3); }
  .pr-price { font-size: 36px; font-weight: 600; line-height: 1; letter-spacing: -.035em; color: var(--ink); font-variant-numeric: tabular-nums; }
  .pr-price small { margin-left: 4px; font-size: 13.5px; font-weight: 400; letter-spacing: 0; color: var(--ink-3); }
  .pr-sub { margin: 9px 0 0; min-height: 20px; font-size: 13px; line-height: 1.5; color: var(--ink-3); }
  .pr-site { display: inline-block; margin-top: 10px; padding: 3px 9px; border-radius: 6px; background: var(--green-tint); color: var(--green); font-size: 12.5px; font-weight: 600; }
  .pr-plan ul { flex: 1; margin: 20px 0 24px; padding: 18px 0 0; border-top: 1px solid var(--line); }
  .pr-plan .st-btn { width: 100%; height: 44px; font-size: 15px; }

  .pr-table-wrap { overflow-x: auto; border-radius: 16px; background: var(--card); border: 1px solid var(--line); }
  .pr-table { width: 100%; min-width: 760px; border-collapse: collapse; }
  .pr-table th, .pr-table td { padding: 14px 16px; text-align: center; vertical-align: middle; border-bottom: 1px solid var(--line); font-size: 14.5px; color: var(--ink-2); }
  .pr-table thead th { padding-top: 20px; padding-bottom: 16px; font-size: 15px; font-weight: 600; color: var(--ink); }
  .pr-table thead th.is-pick { color: var(--green); }
  .pr-table th[scope="row"], .pr-table thead th:first-child { position: sticky; left: 0; z-index: 1; text-align: left; background: var(--card); }
  .pr-table th[scope="row"] { min-width: 250px; font-weight: 500; color: var(--ink); }
  .pr-table td.is-pick { background: var(--green-tint); }
  .pr-table .pr-group td, .pr-table .pr-group th { padding: 12px 16px; background: var(--soft); text-align: left; font-size: 12.5px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; color: var(--ink-3); }
  .pr-table tr:last-child > * { border-bottom: 0; }
  .pr-yes { display: inline-flex; color: var(--green); }
  .pr-no { display: inline-flex; color: var(--ink-4); }
  /* Phones: one plan column at a time, picked here, instead of a sideways scroll. */
  .pr-colpick { display: none; }

  .pr-notes { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0; border-radius: 16px; background: var(--card); border: 1px solid var(--line); overflow: hidden; }
  .pr-notes div { padding: 24px 22px; border-left: 1px solid var(--line); }
  .pr-notes div:first-child { border-left: 0; }
  .pr-notes h3 { margin: 0 0 6px; font-size: 16px; font-weight: 600; color: var(--ink); }
  .pr-notes p { margin: 0; font-size: 14.5px; line-height: 1.55; color: var(--ink-2); }
  .pr-faq { max-width: 780px; margin: 0 auto; }
  .pr-faq-alt { margin: 22px 0 0; text-align: center; font-size: 15px; color: var(--ink-3); }

  @media (max-width: 1080px) {
    .pr-plans { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .pr-notes { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .pr-notes div:nth-child(3) { border-left: 0; }
    .pr-notes div:nth-child(n+3) { border-top: 1px solid var(--line); }
  }
  @media (max-width: 860px) { .pr-agency { grid-template-columns: 1fr; } }
  @media (max-width: 640px) {
    .pr-plans, .pr-notes { grid-template-columns: 1fr; }
    .pr-notes div, .pr-notes div:nth-child(3) { border-left: 0; }
    .pr-notes div:nth-child(n+2) { border-top: 1px solid var(--line); }
    .pr-colpick { display: flex; gap: 4px; margin-bottom: 12px; padding: 4px; border-radius: 12px; background: var(--card); border: 1px solid var(--line); }
    .pr-colpick button { flex: 1; height: 36px; border: 0; border-radius: 9px; background: transparent; cursor: pointer; font: inherit; font-size: 14px; font-weight: 600; color: var(--ink-3); }
    .pr-colpick button.is-on { background: var(--ink); color: #fff; }
    .pr-table { min-width: 0; }
    .pr-table th[scope="row"] { min-width: 0; }
    .pr-table th, .pr-table td { padding: 12px 12px; font-size: 14px; }
    .pr-table td { width: 42%; text-align: right; }
    .pr-table thead th[data-c] { text-align: right; }
    .pr-table[data-col="0"] [data-c]:not([data-c="0"]),
    .pr-table[data-col="1"] [data-c]:not([data-c="1"]),
    .pr-table[data-col="2"] [data-c]:not([data-c="2"]),
    .pr-table[data-col="3"] [data-c]:not([data-c="3"]) { display: none; }
  }
`;

const COLUMNS = ['Free', ...SINGLE.map(p => p.name)];
/** Growth, the recommended plan, is the column a phone shows first. */
const DEFAULT_COLUMN = Math.max(0, SINGLE.findIndex(p => p.featured) + 1);

function PriceBlock({ plan, billing }: { plan: PlanTierInfo; billing: BillingPeriod }) {
  const yearly = billing === 'annual' && !plan.monthlyOnly;
  const perMonth = yearly ? plan.annual : plan.monthly;
  return (
    <>
      <div className="pr-price">{inr(perMonth)}<small>/month + GST</small></div>
      <p className="pr-sub">
        {plan.monthlyOnly
          ? <>Monthly only. {inr(grossWithGst(plan.monthly))} a month with GST.</>
          : yearly
            ? <>{inr(plan.annualTotal)} billed yearly, {inr(grossWithGst(plan.annualTotal))} with GST.</>
            : <>{inr(grossWithGst(plan.monthly))} a month with GST.</>}
      </p>
    </>
  );
}

function Mark({ v }: { v: Cell }) {
  if (v === true) return <span className="pr-yes" role="img" aria-label="Included"><Check size={18} strokeWidth={2.6} /></span>;
  if (v === false) return <span className="pr-no" role="img" aria-label="Not included"><X size={16} strokeWidth={2.2} /></span>;
  return <>{v}</>;
}

export default function PricingPage() {
  const [billing, setBilling] = useState<BillingPeriod>('monthly');
  const [column, setColumn] = useState(DEFAULT_COLUMN);

  return (
    <SitePage>
      <style>{CSS}</style>
      <Seo />

      <section className="st-hero is-center">
        <div className="st-wrap">
          <Label>Pricing</Label>
          <h1 className="st-h1">Simple pricing, in rupees</h1>
          <p className="st-lead">
            Start free and upgrade when you are ready. Every OPSYRA plan is billed in Indian rupees, prices are shown
            before GST, and you always see the full amount before you pay.
          </p>
          <div className="pr-toggle" role="group" aria-label="Billing period">
            <button type="button" className={billing === 'monthly' ? 'is-on' : ''} aria-pressed={billing === 'monthly'} onClick={() => setBilling('monthly')}>Monthly</button>
            <button type="button" className={billing === 'annual' ? 'is-on' : ''} aria-pressed={billing === 'annual'} onClick={() => setBilling('annual')}>Yearly, save 20%</button>
          </div>
        </div>
      </section>

      <section className="st-sec is-tight" aria-label="Plans for one website">
        <div className="st-wrap">
          <div className="pr-plans">
            <div className="pr-plan st-rv">
              <div className="pr-name">Free</div>
              <div className="pr-for">{FREE_COPY.for}</div>
              <div className="pr-price">₹0</div>
              <p className="pr-sub">No card needed.</p>
              <ul className="st-ticks">{FREE_COPY.ticks.map(t => <li key={t}><Check size={15} strokeWidth={2.6} />{t}</li>)}</ul>
              <Link to="/auth?plan=free" className="st-btn st-btn-line">Start free <ArrowRight size={15} strokeWidth={2.2} /></Link>
            </div>
            {SINGLE.map(plan => {
              const copy = PLAN_COPY[plan.id];
              const to = plan.monthlyOnly ? `/auth?plan=${plan.id}&billing=monthly` : `/auth?plan=${plan.id}&billing=${billing}`;
              return (
                <div key={plan.id} className={`pr-plan${plan.featured ? ' is-pick' : ''} st-rv`}>
                  {plan.featured && <span className="pr-badge">Recommended</span>}
                  <div className="pr-name">{plan.name}</div>
                  <div className="pr-for">{copy?.for ?? plan.tagline}</div>
                  <PriceBlock plan={plan} billing={billing} />
                  <ul className="st-ticks">{(copy?.ticks ?? plan.bullets).map(t => <li key={t}><Check size={15} strokeWidth={2.6} />{t}</li>)}</ul>
                  <Link to={to} className={`st-btn ${plan.featured ? 'st-btn-dark' : 'st-btn-line'}`}>
                    Choose {plan.name} <ArrowRight size={15} strokeWidth={2.2} />
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="st-sec is-white" id="agencies">
        <div className="st-wrap">
          <div className="st-head st-rv">
            <Label>For agencies</Label>
            <h2 className="st-h2">Run AI visibility for every client</h2>
            <p className="st-p">
              Every agency plan includes your logo on reports, read-only logins for your clients and one view of every
              website you manage. Studio starts today; for Agency and Network, we set you up personally.
            </p>
          </div>
          <div className="pr-agency">
            {AGENCY.map(plan => {
              const copy = PLAN_COPY[plan.id];
              const perSite = perSiteCost(plan, billing === 'annual');
              return (
                <div key={plan.id} className={`pr-plan${plan.featured ? ' is-pick' : ''} st-rv`}>
                  {plan.featured && <span className="pr-badge">Recommended</span>}
                  <div className="pr-name">{plan.name}</div>
                  <div className="pr-for">{copy?.for ?? plan.tagline}</div>
                  <PriceBlock plan={plan} billing={billing} />
                  {perSite !== null && <span className="pr-site">{inr(perSite)} per client website</span>}
                  <ul className="st-ticks">{(copy?.ticks ?? plan.bullets).map(t => <li key={t}><Check size={15} strokeWidth={2.6} />{t}</li>)}</ul>
                  {plan.contactSales
                    ? <Link to="/contact" className="st-btn st-btn-line">Talk to us <ArrowRight size={15} strokeWidth={2.2} /></Link>
                    : <Link to={`/auth?plan=${plan.id}&billing=${billing}`} className={`st-btn ${plan.featured ? 'st-btn-dark' : 'st-btn-line'}`}>Start {plan.name} <ArrowRight size={15} strokeWidth={2.2} /></Link>}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="st-sec" id="compare">
        <div className="st-wrap">
          <div className="st-head st-rv">
            <Label>Compare</Label>
            <h2 className="st-h2">What each plan includes</h2>
            <p className="st-p">For one website. Agency plans include everything in Growth, for each client.</p>
          </div>
          <div className="pr-colpick" role="group" aria-label="Plan to show">
            {COLUMNS.map((name, i) => (
              <button key={name} type="button" className={i === column ? 'is-on' : ''} aria-pressed={i === column} onClick={() => setColumn(i)}>
                {name}
              </button>
            ))}
          </div>
          <div className="pr-table-wrap st-rv">
            <table className="pr-table" data-col={column}>
              <caption className="st-sr">What each OPSYRA plan includes</caption>
              <thead>
                <tr>
                  <th scope="col">Plan</th>
                  <th scope="col" data-c={0}>Free</th>
                  {SINGLE.map((p, i) => <th key={p.id} scope="col" data-c={i + 1} className={p.featured ? 'is-pick' : undefined}>{p.name}</th>)}
                </tr>
              </thead>
              <tbody>
                {COMPARE.map(g => (
                  <GroupRows key={g.group} group={g} />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="st-sec is-white" aria-label="How billing works">
        <div className="st-wrap">
          <div className="st-head st-rv">
            <Label>Billing</Label>
            <h2 className="st-h2">How billing works</h2>
          </div>
          <div className="pr-notes st-rv">
            {BILLING_NOTES.map(n => (
              <div key={n.title}>
                <h3>{n.title}</h3>
                <p>{n.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="st-sec" id="faq">
        <div className="st-wrap">
          <div className="pr-faq">
            <div className="st-head is-center st-rv">
              <h2 className="st-h2">Pricing questions</h2>
            </div>
            <FaqList faqs={PRICING_FAQS} />
            <p className="pr-faq-alt">
              Something else on your mind? <Link to="/contact" className="st-link">Contact us</Link>
            </p>
          </div>
        </div>
      </section>

      <CtaBand secondary={{ label: 'Talk to us', to: '/contact' }} />
    </SitePage>
  );
}

function GroupRows({ group }: { group: (typeof COMPARE)[number] }) {
  return (
    <>
      <tr className="pr-group">
        <th scope="row" colSpan={5}>{group.group}</th>
      </tr>
      {group.rows.map(r => (
        <tr key={r.label}>
          <th scope="row">{r.label}</th>
          {r.cells.map((c, i) => (
            <td key={i} data-c={i} className={i === 3 ? 'is-pick' : undefined}><Mark v={c} /></td>
          ))}
        </tr>
      ))}
    </>
  );
}
