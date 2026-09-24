import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { shellTheme as T } from '../components/shell';
import { SHARED_CSS, SectionTag, PageNav, PageFooter } from './_shared';
import { Reveal, REVEAL_CSS } from '../lib/anim';
import { PLAN_TIERS, grossWithGst } from '../lib/plans';
import { Check, Minus, ChevronDown, ArrowRight, Lock, BarChart2 } from 'lucide-react';
import { Seo } from '../components/Seo';

/** Display ₹ amount in the Indian numbering system. */
const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

/* ─────────────────────────────────────────────────────────────────────────
   Data
   ───────────────────────────────────────────────────────────────────────── */

/** Concise highlights shown on the always-on free banner */
const FREE_HIGHLIGHTS = [
  'AI Visibility tracking',
  'Overview dashboard',
  'AI Citability Score',
  'AEO teaser audit',
  'Top 5 pages to fix',
];

/** Audit-only plan — one-time monthly fee, no ongoing subscription. */
const AUDIT_PLANS = [
  {
    id: 'audit',
    name: 'Audit',
    tagline: 'Full diagnostic — every page scored, every gap mapped, citations tracked.',
    price: 1499,
    featured: true,
    bullets: [
      'Site Crawl — up to 500 pages',
      'Per-page Citability Score',
      'AEO, E-E-A-T & Zone Matrix',
      'Citation Gap Detection',
      'AI Visibility Tracking',
      'Downloadable PDF report',
    ],
    cta: 'Start Audit',
  },
] as const;

/** Subscription plans from shared plans.ts — ongoing platform access */
const SUB_TIERS = PLAN_TIERS.filter(t => ['starter', 'pro', 'agency'].includes(t.id));

/** Audit-vs-free comparison table (columns: Free, Audit) */
const AUDIT_TABLE: { group?: string; label?: string; values?: (string | boolean)[] }[] = [
  { group: 'Diagnosis' },
  { label: 'Pages analysed',              values: ['Limited',       '500'] },
  { label: 'AEO Score (E-E-A-T)',         values: ['Overview only', true] },
  { label: 'Citability Score',            values: ['Overview only', true] },
  { label: 'AI Visibility Tracking',      values: ['View only',     true] },
  { label: 'Zone Matrix classification',  values: [false,           true] },
  { label: 'Citation Gap Detection',      values: [false,           true] },
  { label: 'PDF report download',         values: [false,           true] },
];

/** Subscription comparison table (columns: Starter, Growth, PRO) */
const SUB_TABLE: { group?: string; label?: string; values?: (string | boolean)[] }[] = [
  { group: 'Core Audit' },
  { label: 'Pages crawled per site',      values: ['500',  '1,500','2,000'] },
  { label: 'Recrawl cadence',             values: ['30 days','14 days','7 days'] },
  { label: 'Manual re-crawls per site',   values: ['—',    '1',    'Unlimited'] },
  { label: 'Citability scoring (0–100)',  values: [true,   true,   true] },
  { label: 'E-E-A-T signal audit',        values: [true,   true,   true] },
  { label: 'Zone Matrix classification',  values: [true,   true,   true] },
  { label: 'PDF report download',         values: [true,   true,   true] },
  { group: 'Content' },
  { label: 'AI articles per month',       values: ['5',    '20',   'Unlimited'] },
  { label: 'Content gap analysis',        values: [true,   true,   true] },
  { label: 'SEO strategy engine',         values: [false,  true,   true] },
  { label: 'Custom content briefs',       values: [false,  false,  true] },
  { group: 'AI Visibility' },
  { label: 'Engines tracked',             values: ['2',    '3',    '3'] },
  { label: 'Weekly citation tracking',    values: [true,   true,   true] },
  { group: 'Support' },
  { label: 'Support type',               values: ['Email','Priority email','Dedicated'] },
  { label: 'API access',                 values: [false,  false,  true] },
];

const FAQS = [
  {
    q: 'Are taxes included in these prices?',
    a: 'No. All prices shown are exclusive of taxes. 18% GST is added on top at checkout — you will see the exact breakdown (base price + 18% GST = total payable) and confirm it before any payment is taken.',
  },
  {
    q: 'Is there a completely free option?',
    a: 'Yes. Signing up is always free — no credit card required. You get the Overview dashboard (executive summary, needs-attention widget, AI Citability Score overview), AI Visibility tracking, and the top 5 pages to fix. To unlock the full audit report, choose the Audit plan.',
  },
  {
    q: 'What is the difference between the Audit plan and the Subscription Plans?',
    a: 'The Audit plan is a monthly diagnostic tool — you pay for a full report, not ongoing access. Subscription Plans (Starter, Growth, PRO) give you continuous access to the full platform: automatic recrawls, strategy engine, content generation, and AI Visibility tracking month after month.',
  },
  {
    q: 'What counts as a "page crawled"?',
    a: 'Any unique URL that our crawler fetches and analyses from your domain. Redirects, pagination duplicates, and external pages do not count toward your limit.',
  },
  {
    q: 'Can I change plans later?',
    a: 'You can upgrade or downgrade at any time. Upgrades take effect immediately; downgrades take effect at the next billing cycle.',
  },
  {
    q: 'What happens if I exceed my page or article limit?',
    a: "We won't cut you off mid-audit. We'll notify you when you approach your limit and give you the option to upgrade. No surprise charges.",
  },
  {
    q: 'Which AI engines does "AI Visibility" track?',
    a: 'We track Perplexity Sonar, Google Gemini (grounded search), and OpenAI Search. The Starter plan includes 2 engines; Growth and PRO include all three.',
  },
  {
    q: 'How does the automatic recrawl work?',
    a: 'On your configured cadence (30, 14, or 7 days) we re-crawl your site, re-score all pages, and update your gap analysis and strategy automatically. Growth includes 1 on-demand manual re-crawl per site; PRO includes unlimited manual re-crawls.',
  },
  {
    q: 'Do you offer refunds?',
    a: 'If you are not satisfied within the first 14 days of any paid plan, contact us and we will issue a full refund — no questions asked.',
  },
];

/* ─────────────────────────────────────────────────────────────────────────
   Styles
   ───────────────────────────────────────────────────────────────────────── */
const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;700&display=swap');

  .pr-root {
    background: var(--lx-bg);
    color: var(--shell-text-primary);
    font-family: 'Space Grotesk', system-ui, sans-serif;
    min-height: 100vh;
    overflow-x: hidden;
  }
  .pr-mono { font-family: 'JetBrains Mono', monospace; }

  /* ── Design tokens ─────────────────────────────────────────────── */
  :root {
    --lx-bg:           #050608;
    --lx-bg-alt:       #08090c;
    --lx-grid:         rgba(255,255,255,.032);
    --lx-glow-a:       rgba(0,217,126,.15);
    --lx-glow-b:       rgba(34,211,238,.09);
    --lx-glow-c:       rgba(167,139,250,.11);
    --lx-card-bg:      rgba(255,255,255,.025);
    --lx-card-border:  rgba(255,255,255,.07);
    --lx-card-hover:   rgba(0,217,126,.38);
    --lx-glass:        rgba(10,12,15,.6);
    --lx-grad:         linear-gradient(100deg,#00d97e 0%,#22d3ee 50%,#a78bfa 100%);
    --lx-chip-bg:      rgba(255,255,255,.04);
    --lx-green-tint:   rgba(0,217,126,.07);
    --lx-green-border: rgba(0,217,126,.22);
    --lx-btn-glow:     0 0 0 1px rgba(0,217,126,.38), 0 8px 32px rgba(0,217,126,.3);
    --lx-btn-glow-h:   0 0 0 1px rgba(0,217,126,.55), 0 12px 48px rgba(0,217,126,.46);
  }
  :root[data-theme="light"] {
    --lx-bg:           #f7f9fc;
    --lx-bg-alt:       #eef2f8;
    --lx-grid:         rgba(15,23,42,.04);
    --lx-glow-a:       rgba(16,185,129,.13);
    --lx-glow-b:       rgba(14,165,233,.10);
    --lx-glow-c:       rgba(139,92,246,.08);
    --lx-card-bg:      rgba(255,255,255,.85);
    --lx-card-border:  rgba(15,23,42,.08);
    --lx-card-hover:   rgba(21,128,61,.4);
    --lx-glass:        rgba(255,255,255,.7);
    --lx-grad:         linear-gradient(100deg,#059669 0%,#0891b2 50%,#7c3aed 100%);
    --lx-chip-bg:      rgba(15,23,42,.04);
    --lx-green-tint:   rgba(21,128,61,.06);
    --lx-green-border: rgba(21,128,61,.25);
    --lx-btn-glow:     0 0 0 1px rgba(21,128,61,.32), 0 8px 28px rgba(21,128,61,.28);
    --lx-btn-glow-h:   0 0 0 1px rgba(21,128,61,.5), 0 12px 40px rgba(21,128,61,.38);
  }
  :root[data-theme="light"] .pr-btn-primary { color: #fff; }

  ${REVEAL_CSS}

  /* ── Background ─────────────────────────────────────────────────── */
  .pr-orb {
    position: absolute; border-radius: 50%; filter: blur(90px);
    pointer-events: none; will-change: transform;
  }
  .pr-gridbg {
    position: absolute; inset: 0; pointer-events: none;
    background-image:
      linear-gradient(var(--lx-grid) 1px, transparent 1px),
      linear-gradient(90deg, var(--lx-grid) 1px, transparent 1px);
    background-size: 56px 56px;
    mask-image: radial-gradient(ellipse 90% 80% at 50% 20%, #000 30%, transparent 75%);
    -webkit-mask-image: radial-gradient(ellipse 90% 80% at 50% 20%, #000 30%, transparent 75%);
  }

  /* ── Buttons ────────────────────────────────────────────────────── */
  .pr-btn-primary {
    position: relative; overflow: hidden;
    background: var(--shell-green); color: #03130b;
    font-weight: 700; border: none; cursor: pointer;
    font-family: 'Space Grotesk', inherit; border-radius: 12px;
    box-shadow: var(--lx-btn-glow);
    transition: transform .2s cubic-bezier(.16,1,.3,1), box-shadow .25s;
    display: inline-flex; align-items: center; gap: 8px;
  }
  .pr-btn-primary:hover { transform: translateY(-2px); box-shadow: var(--lx-btn-glow-h); }
  .pr-btn-ghost {
    background: var(--lx-chip-bg); color: var(--shell-text-muted);
    font-weight: 600; border: 1px solid var(--lx-card-border);
    cursor: pointer; font-family: 'Space Grotesk', inherit; border-radius: 12px;
    backdrop-filter: blur(8px); transition: color .18s, border-color .18s, transform .2s;
    display: inline-flex; align-items: center; gap: 8px;
  }
  .pr-btn-ghost:hover { color: var(--shell-text-strong); border-color: var(--lx-card-hover); transform: translateY(-2px); }

  /* ── Billing toggle ─────────────────────────────────────────────── */
  .pr-toggle {
    display: inline-flex; align-items: center;
    background: var(--lx-chip-bg); border: 1px solid var(--lx-card-border);
    border-radius: 14px; padding: 5px; gap: 2px;
    backdrop-filter: blur(10px);
  }
  .pr-toggle-btn {
    padding: 9px 26px; border-radius: 10px; font-size: 14px; font-weight: 600;
    border: none; cursor: pointer; font-family: 'Space Grotesk', inherit;
    background: transparent; color: var(--shell-text-muted);
    transition: all .22s cubic-bezier(.16,1,.3,1);
  }
  .pr-toggle-btn.active {
    background: var(--shell-green); color: #03130b;
    box-shadow: 0 2px 12px rgba(0,217,126,.3);
  }
  :root[data-theme="light"] .pr-toggle-btn.active { color: #fff; }

  .pr-save-chip {
    display: inline-flex; align-items: center; gap: 5px;
    padding: 4px 12px; border-radius: 999px; font-size: 11px; font-weight: 700;
    letter-spacing: .06em; text-transform: uppercase;
    background: var(--lx-green-tint); color: var(--shell-green);
    border: 1px solid var(--lx-green-border);
    transition: opacity .2s;
  }

  /* ── Master track switcher ──────────────────────────────────────── */
  .pr-track-switch {
    display: inline-flex; align-items: stretch; position: relative;
    background: var(--lx-chip-bg); border: 1px solid var(--lx-card-border);
    border-radius: 16px; padding: 6px; gap: 4px;
    backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
  }
  .pr-track-btn {
    position: relative; z-index: 1;
    display: inline-flex; flex-direction: column; align-items: flex-start; gap: 2px;
    padding: 12px 26px; border-radius: 11px; border: none; cursor: pointer;
    background: transparent; font-family: 'Space Grotesk', inherit; text-align: left;
    transition: all .24s cubic-bezier(.16,1,.3,1);
  }
  .pr-track-btn .pr-track-btn-title {
    font-size: 14.5px; font-weight: 700; color: var(--shell-text-muted);
    transition: color .2s; display: flex; align-items: center; gap: 8px;
  }
  .pr-track-btn .pr-track-btn-sub {
    font-size: 11px; color: var(--shell-text-faint); transition: color .2s;
  }
  .pr-track-btn.active {
    background: var(--lx-card-bg);
    box-shadow: 0 0 0 1px var(--lx-green-border), 0 6px 20px rgba(0,0,0,.25);
  }
  :root[data-theme="light"] .pr-track-btn.active {
    background: #fff; box-shadow: 0 0 0 1px var(--lx-green-border), 0 4px 14px rgba(15,23,42,.08);
  }
  .pr-track-btn.active .pr-track-btn-title { color: var(--shell-text-strong); }
  .pr-track-btn.active .pr-track-btn-title svg { color: var(--shell-green); }
  .pr-track-btn.active .pr-track-btn-sub { color: var(--shell-text-muted); }

  /* ── Free always-on banner ──────────────────────────────────────── */
  .pr-free-banner {
    display: flex; align-items: center; justify-content: space-between;
    gap: 28px 40px; flex-wrap: wrap;
    border-radius: 18px; padding: 26px 34px;
    background: var(--lx-green-tint); border: 1px solid var(--lx-green-border);
    position: relative; overflow: hidden;
  }
  .pr-free-banner::before {
    content: ''; position: absolute; top: 0; left: 0; right: 0; height: 1px;
    background: linear-gradient(90deg, transparent, var(--shell-green), transparent);
  }
  :root[data-theme="light"] .pr-free-banner {
    background: rgba(21,128,61,.05); border-color: rgba(21,128,61,.22);
  }
  .pr-free-chips {
    display: flex; flex-wrap: wrap; gap: 10px 22px; max-width: 460px;
  }
  .pr-free-chip {
    display: inline-flex; align-items: center; gap: 7px;
    font-size: 12.5px; color: var(--shell-text-primary); line-height: 1.3;
  }
  .pr-free-chip svg { color: var(--shell-green); flex-shrink: 0; }

  /* ── Pricing cards ──────────────────────────────────────────────── */
  .pr-card {
    position: relative; border-radius: 18px; padding: 26px 26px 24px;
    background: var(--lx-card-bg); border: 1px solid var(--lx-card-border);
    backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
    display: flex; flex-direction: column;
    transition: border-color .25s, transform .25s, box-shadow .25s;
  }
  .pr-card:hover {
    border-color: var(--lx-card-hover);
    transform: translateY(-4px);
    box-shadow: 0 24px 60px rgba(0,0,0,.35);
  }
  :root[data-theme="light"] .pr-card {
    box-shadow: 0 2px 12px rgba(15,23,42,.06);
  }

  .pr-card-featured {
    border-color: rgba(0,217,126,.28) !important;
    box-shadow: 0 0 0 1px rgba(0,217,126,.15), 0 16px 48px rgba(0,217,126,.12);
  }
  :root[data-theme="light"] .pr-card-featured {
    border-color: rgba(21,128,61,.35) !important;
    box-shadow: 0 0 0 1px rgba(21,128,61,.2), 0 12px 40px rgba(21,128,61,.1);
  }
  .pr-card-featured:hover {
    box-shadow: 0 0 0 1px rgba(0,217,126,.35), 0 24px 72px rgba(0,217,126,.2) !important;
  }

  .pr-popular-chip {
    display: inline-flex; align-items: center; gap: 5px; flex-shrink: 0;
    padding: 3px 9px; border-radius: 999px; font-size: 9px; font-weight: 700;
    letter-spacing: .08em; text-transform: uppercase;
    background: var(--lx-green-tint); color: var(--shell-green);
    border: 1px solid var(--lx-green-border); white-space: nowrap;
  }
  .pr-popular-dot {
    width: 5px; height: 5px; border-radius: 50%;
    background: var(--shell-green); flex-shrink: 0;
  }

  .pr-grad-price {
    background: var(--lx-grad); background-size: 200% auto;
    -webkit-background-clip: text; background-clip: text;
    color: transparent; -webkit-text-fill-color: transparent;
  }

  /* ── Feature list ───────────────────────────────────────────────── */
  .pr-feat-li {
    display: flex; align-items: flex-start; gap: 9px;
    font-size: 13px; color: var(--shell-text-primary); line-height: 1.45;
    margin-bottom: 9px;
  }
  .pr-feat-icon { flex-shrink: 0; margin-top: 2px; }
  .pr-feat-icon-check { color: var(--shell-green); }
  .pr-feat-icon-minus { color: var(--shell-text-faint); }
  .pr-feat-icon-lock { color: var(--shell-text-faint); }

  /* ── Comparison table ───────────────────────────────────────────── */
  .pr-table-wrap {
    border-radius: 16px; overflow: hidden;
    border: 1px solid var(--lx-card-border);
  }
  .pr-table { width: 100%; border-collapse: collapse; font-size: 13px; }
  .pr-table thead th {
    padding: 16px 20px; background: var(--lx-bg-alt);
    font-size: 11px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase;
    color: var(--shell-text-muted); border-bottom: 1px solid var(--lx-card-border);
    text-align: left;
  }
  .pr-table thead th.pr-th-featured { color: var(--shell-green); }
  .pr-table td {
    padding: 14px 20px; border-bottom: 1px solid var(--lx-card-border);
    color: var(--shell-text-primary);
  }
  .pr-table td:not(:first-child) { text-align: center; }
  .pr-table tr:last-child td { border-bottom: none; }
  .pr-table tr:not(.pr-group-row):hover td { background: var(--lx-green-tint); }
  .pr-group-row td {
    padding: 10px 20px; font-size: 10px; font-weight: 700;
    letter-spacing: .12em; text-transform: uppercase;
    color: var(--shell-text-faint); background: var(--lx-bg-alt);
    border-top: 1px solid var(--lx-card-border);
  }

  /* ── FAQ ────────────────────────────────────────────────────────── */
  .pr-faq-item {
    border-bottom: 1px solid var(--lx-card-border); padding: 22px 0;
  }
  .pr-faq-item:last-child { border-bottom: none; }
  .pr-faq-btn {
    width: 100%; text-align: left; background: none; border: none;
    font-family: 'Space Grotesk', inherit; cursor: pointer; padding: 0;
    display: flex; align-items: center; justify-content: space-between; gap: 20px;
  }
  .pr-faq-chevron {
    flex-shrink: 0; color: var(--shell-green);
    transition: transform .25s cubic-bezier(.16,1,.3,1);
  }
  .pr-faq-chevron.open { transform: rotate(180deg); }

  /* ── CTA strip ──────────────────────────────────────────────────── */
  .pr-cta-strip {
    position: relative; overflow: hidden;
    border-top: 1px solid var(--lx-card-border);
    background: var(--lx-bg-alt);
  }
  .pr-cta-strip::before {
    content: '';
    position: absolute; top: 0; left: 0; right: 0; height: 1px;
    background: var(--lx-grad);
  }
`;

/* ─────────────────────────────────────────────────────────────────────────
   Helpers
   ───────────────────────────────────────────────────────────────────────── */
function TableCell({ v }: { v: string | boolean }) {
  if (v === true)  return <span style={{ color: 'var(--shell-green)', display: 'flex', justifyContent: 'center' }}><Check size={16} strokeWidth={2.5} /></span>;
  if (v === false) return <span style={{ color: T.textFaint, display: 'flex', justifyContent: 'center' }}><Minus size={16} strokeWidth={2} /></span>;
  return <span style={{ color: T.textPrimary, fontWeight: 500 }}>{v}</span>;
}

/* ─────────────────────────────────────────────────────────────────────────
   Component
   ───────────────────────────────────────────────────────────────────────── */
export default function PricingPage() {
  const navigate = useNavigate();
  const [track, setTrack] = useState<'audit' | 'subscription'>('subscription');
  const [billing, setBilling] = useState<'monthly' | 'annual'>('monthly');
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  return (
    <div className="pr-root">
      <style>{SHARED_CSS + CSS}</style>
      <Seo />
      <PageNav active="pricing" />

      {/* ── Hero ──────────────────────────────────────────────────────── */}
      <section style={{ position: 'relative', padding: '104px 28px 72px', textAlign: 'center', overflow: 'hidden' }}>
        <div className="pr-orb" style={{ width: 700, height: 500, top: -120, left: '50%', transform: 'translateX(-50%)', background: 'var(--lx-glow-a)', opacity: .7 }} />
        <div className="pr-orb" style={{ width: 400, height: 400, top: 80, left: '18%', background: 'var(--lx-glow-b)', opacity: .5 }} />
        <div className="pr-orb" style={{ width: 350, height: 350, top: 60, right: '14%', background: 'var(--lx-glow-c)', opacity: .45 }} />
        <div className="pr-gridbg" />
        <div style={{ position: 'relative' }}>
          <Reveal dir="up">
            <SectionTag>// PRICING</SectionTag>
            <h1 style={{ fontSize: 'clamp(36px,5vw,62px)', fontWeight: 800, letterSpacing: '-2.5px', margin: '0 0 20px', lineHeight: 1.03, color: T.textStrong }}>
              Simple, transparent pricing<br />
              <span className="pr-grad-price">for the AI search era</span>
            </h1>
            <p style={{ fontSize: 16, color: T.textMuted, margin: '0 auto', maxWidth: 540, lineHeight: 1.85 }}>
              Start free. Run a one-time diagnostic. Or commit to a full AI SEO subscription.
              Three tracks — built for where you are right now.
            </p>
          </Reveal>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════
          FREE — always-on slim banner
      ══════════════════════════════════════════════════════════════════ */}
      <section style={{ padding: '0 28px 56px' }}>
        <div style={{ maxWidth: 1060, margin: '0 auto' }}>
          <Reveal dir="up">
            <div className="pr-free-banner">
              <div style={{ minWidth: 260 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 8 }}>
                  <span style={{ fontSize: 44, fontWeight: 800, letterSpacing: '-2px', color: T.textStrong, lineHeight: 1 }}>₹0</span>
                  <span style={{ fontSize: 14, color: T.textMuted }}>forever</span>
                  <span className="pr-save-chip"><span className="pr-mono" style={{ fontSize: 10 }}>NO CARD</span></span>
                </div>
                <div style={{ fontSize: 14.5, fontWeight: 600, color: T.textStrong, marginBottom: 4 }}>
                  See your AI visibility instantly
                </div>
                <div style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.6, maxWidth: 320 }}>
                  Register your site, get an immediate AI-readiness snapshot. Upgrade to go deeper.
                </div>
              </div>

              <div className="pr-free-chips">
                {FREE_HIGHLIGHTS.map(f => (
                  <span key={f} className="pr-free-chip">
                    <Check size={14} strokeWidth={2.5} />
                    {f}
                  </span>
                ))}
              </div>

              <button
                onClick={() => navigate('/auth')}
                className="pr-btn-primary"
                style={{ padding: '14px 30px', fontSize: 14, borderRadius: 12, flexShrink: 0 }}
              >
                Sign Up Free
                <ArrowRight size={15} strokeWidth={2.5} />
              </button>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════
          MASTER TRACK SWITCHER + PLANS
      ══════════════════════════════════════════════════════════════════ */}
      <section style={{ padding: '0 28px 40px' }}>
        <div style={{ maxWidth: 1060, margin: '0 auto', textAlign: 'center' }}>
          <Reveal dir="up">
            <SectionTag>// CHOOSE YOUR TRACK</SectionTag>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 18 }}>
              <div className="pr-track-switch">
                <button
                  className={`pr-track-btn${track === 'audit' ? ' active' : ''}`}
                  onClick={() => setTrack('audit')}
                >
                  <span className="pr-track-btn-title"><BarChart2 size={16} strokeWidth={2.2} /> One-time Audit</span>
                  <span className="pr-track-btn-sub">Pay once · no subscription</span>
                </button>
                <button
                  className={`pr-track-btn${track === 'subscription' ? ' active' : ''}`}
                  onClick={() => setTrack('subscription')}
                >
                  <span className="pr-track-btn-title"><Lock size={15} strokeWidth={2.2} /> Subscription</span>
                  <span className="pr-track-btn-sub">Ongoing platform access</span>
                </button>
              </div>
            </div>
            <p style={{ fontSize: 14, color: T.textMuted, margin: '0 auto', maxWidth: 480, lineHeight: 1.7, minHeight: 24 }}>
              {track === 'audit'
                ? 'Run the full diagnostic — every page scored, every gap mapped, citations tracked. Pay once, export the report, act on the data.'
                : 'The full platform, month after month — recrawl, strategy engine, content generation and AI Visibility tracking.'}
            </p>
          </Reveal>
        </div>
      </section>

      {/* ── Plan cards (track-dependent) ──────────────────────────────── */}
      <section style={{ padding: '0 28px 40px' }}>
        {track === 'audit' ? (
          <div key="audit-cards" style={{ maxWidth: 880, margin: '0 auto' }}>
            <div style={{ display: 'flex', gap: 20, justifyContent: 'center', flexWrap: 'wrap', alignItems: 'stretch' }}>
              {AUDIT_PLANS.map((plan, i) => (
                <Reveal key={plan.id} dir="up" delay={i * 90} style={{ flex: '1 1 300px', maxWidth: 420, display: 'flex' }}>
                  <div className={`pr-card${plan.featured ? ' pr-card-featured' : ''}`} style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 5 }}>
                      <span style={{ fontSize: 18, fontWeight: 700, color: T.textStrong }}>{plan.name}</span>
                      {plan.featured && (
                        <span className="pr-popular-chip">
                          <span className="pr-popular-dot" />
                          <span className="pr-mono">Popular</span>
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.55, marginBottom: 16 }}>{plan.tagline}</div>

                    <div style={{ marginBottom: 4 }}>
                      <span style={{
                        fontSize: 40, fontWeight: 800, letterSpacing: '-1.5px', lineHeight: 1,
                        ...(plan.featured
                          ? { background: 'var(--lx-grad)', backgroundSize: '200%', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', WebkitTextFillColor: 'transparent' }
                          : { color: T.textStrong }),
                      }}>
                        {inr(plan.price)}
                      </span>
                      <span style={{ fontSize: 13, color: T.textMuted, marginLeft: 6 }}>/mo + GST</span>
                    </div>
                    <div style={{ fontSize: 11.5, color: T.textMuted, marginBottom: 18 }}>
                      {inr(grossWithGst(plan.price))}/mo incl. 18% GST — <span style={{ color: T.textPrimary, fontWeight: 600 }}>no subscription required</span>
                    </div>

                    <div style={{ borderTop: '1px solid var(--lx-card-border)', marginBottom: 16 }} />

                    <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 auto', flex: 1 }}>
                      {plan.bullets.map(b => (
                        <li key={b} className="pr-feat-li">
                          <span className="pr-feat-icon pr-feat-icon-check"><Check size={14} strokeWidth={2.5} /></span>
                          {b}
                        </li>
                      ))}
                    </ul>

                    <div style={{ marginTop: 20 }}>
                      <button
                        onClick={() => navigate(`/auth?plan=${plan.id}&billing=monthly`)}
                        className={plan.featured ? 'pr-btn-primary' : 'pr-btn-ghost'}
                        style={{ width: '100%', padding: '12px 0', fontSize: 14, borderRadius: 12, justifyContent: 'center' }}
                      >
                        {plan.cta} <ArrowRight size={15} strokeWidth={plan.featured ? 2.5 : 2} />
                      </button>
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        ) : (
          <div key="sub-cards" style={{ maxWidth: 1060, margin: '0 auto' }}>
            {/* Billing toggle */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, marginBottom: 44 }}>
              <div className="pr-toggle">
                <button className={`pr-toggle-btn${billing === 'monthly' ? ' active' : ''}`} onClick={() => setBilling('monthly')}>Monthly</button>
                <button className={`pr-toggle-btn${billing === 'annual' ? ' active' : ''}`} onClick={() => setBilling('annual')}>Annual</button>
              </div>
              <div className="pr-save-chip" style={{ opacity: billing === 'annual' ? 1 : 0.42 }}>
                <span className="pr-mono" style={{ fontSize: 10 }}>SAVE 20%</span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 18, justifyContent: 'center', flexWrap: 'wrap', alignItems: 'stretch' }}>
              {SUB_TIERS.map((tier, i) => (
                <Reveal key={tier.id} dir="up" delay={i * 90} style={{ flex: '1 1 300px', maxWidth: 336, display: 'flex' }}>
                  <div className={`pr-card${tier.featured ? ' pr-card-featured' : ''}`} style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 5 }}>
                      <span style={{ fontSize: 18, fontWeight: 700, color: T.textStrong }}>{tier.name}</span>
                      {tier.featured && (
                        <span className="pr-popular-chip">
                          <span className="pr-popular-dot" />
                          <span className="pr-mono">Popular</span>
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.55, marginBottom: 16 }}>{tier.tagline}</div>

                    {tier.contactSales ? (
                      <>
                        <div style={{ marginBottom: 4 }}>
                          <span style={{
                            fontSize: 40, fontWeight: 800, letterSpacing: '-1.5px', lineHeight: 1,
                            color: T.textStrong,
                          }}>
                            Custom
                          </span>
                        </div>
                        <div style={{ fontSize: 11.5, color: T.textMuted, marginBottom: 18, minHeight: 16 }}>
                          tailored to your requirements — let's talk
                        </div>
                      </>
                    ) : (
                      <>
                        <div style={{ marginBottom: 4 }}>
                          <span style={{
                            fontSize: 40, fontWeight: 800, letterSpacing: '-1.5px', lineHeight: 1,
                            ...(tier.featured
                              ? { background: 'var(--lx-grad)', backgroundSize: '200%', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', WebkitTextFillColor: 'transparent' }
                              : { color: T.textStrong }),
                          }}>
                            {inr(billing === 'monthly' ? tier.monthly : tier.annual)}
                          </span>
                          <span style={{ fontSize: 13, color: T.textMuted, marginLeft: 6 }}>/mo + GST</span>
                        </div>
                        <div style={{ fontSize: 11.5, color: T.textMuted, marginBottom: 18, minHeight: 16 }}>
                          {billing === 'annual'
                            ? <span>{inr(grossWithGst(tier.annualTotal))}/yr incl. 18% GST</span>
                            : <span>{inr(grossWithGst(tier.monthly))}/mo incl. 18% GST</span>}
                        </div>
                      </>
                    )}

                    <div style={{ borderTop: '1px solid var(--lx-card-border)', marginBottom: 16 }} />

                    <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 auto', flex: 1 }}>
                      {tier.bullets.map(b => (
                        <li key={b} className="pr-feat-li">
                          <span className="pr-feat-icon pr-feat-icon-check"><Check size={14} strokeWidth={2.5} /></span>
                          {b}
                        </li>
                      ))}
                    </ul>

                    <div style={{ marginTop: 20 }}>
                      <button
                        onClick={() => navigate(tier.contactSales ? '/contact' : `/auth?plan=${tier.id}&billing=${billing}`)}
                        className={tier.featured ? 'pr-btn-primary' : 'pr-btn-ghost'}
                        style={{ width: '100%', padding: '12px 0', fontSize: 14, borderRadius: 12, justifyContent: 'center' }}
                      >
                        {tier.cta} <ArrowRight size={15} strokeWidth={tier.featured ? 2.5 : 2} />
                      </button>
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        )}

        {/* Tax disclaimer — all prices are exclusive of GST + charges */}
        <p style={{ textAlign: 'center', fontSize: 12.5, color: T.textMuted, margin: '28px auto 0', maxWidth: 560, lineHeight: 1.65 }}>
          All prices are exclusive of taxes. <span style={{ color: T.textPrimary, fontWeight: 600 }}>18% GST</span> and any
          applicable charges are added at checkout — you'll see the full breakdown and confirm the total before paying.
        </p>
      </section>

      {/* ── Comparison Table (track-dependent) ────────────────────────── */}
      <section style={{ padding: '64px 28px 88px', background: 'var(--lx-bg-alt)' }}>
        <div style={{ maxWidth: track === 'audit' ? 860 : 920, margin: '0 auto' }}>
          <Reveal dir="up">
            <SectionTag>{track === 'audit' ? '// COMPARE — AUDIT PLANS' : '// COMPARE — SUBSCRIPTIONS'}</SectionTag>
            <h2 style={{ fontSize: 'clamp(22px,2.8vw,32px)', fontWeight: 700, letterSpacing: '-1px', margin: '0 0 36px', color: T.textStrong }}>
              {track === 'audit' ? 'Free vs. Audit' : 'Starter vs. Growth vs. PRO'}
            </h2>
          </Reveal>
          <Reveal key={track} dir="up">
            <div className="pr-table-wrap">
              <table className="pr-table">
                <thead>
                  {track === 'audit' ? (
                    <tr>
                      <th style={{ width: '40%' }}>Feature</th>
                      <th style={{ textAlign: 'center' }}>Free</th>
                      <th className="pr-th-featured" style={{ textAlign: 'center' }}>Audit</th>
                    </tr>
                  ) : (
                    <tr>
                      <th style={{ width: '40%' }}>Feature</th>
                      <th style={{ textAlign: 'center' }}>Starter</th>
                      <th className="pr-th-featured" style={{ textAlign: 'center' }}>Growth</th>
                      <th style={{ textAlign: 'center' }}>PRO</th>
                    </tr>
                  )}
                </thead>
                <tbody>
                  {(track === 'audit' ? AUDIT_TABLE : SUB_TABLE).map((row, i) => {
                    if (row.group) {
                      return <tr key={i} className="pr-group-row"><td colSpan={track === 'audit' ? 3 : 4}>{row.group}</td></tr>;
                    }
                    return (
                      <tr key={i}>
                        <td>{row.label}</td>
                        {row.values!.map((v, vi) => (
                          <td key={vi} style={{ textAlign: 'center' }}>
                            <TableCell v={v} />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ── FAQ ───────────────────────────────────────────────────────── */}
      <section style={{ padding: '88px 28px', background: 'var(--lx-bg-alt)' }}>
        <div style={{ maxWidth: 720, margin: '0 auto' }}>
          <Reveal dir="up">
            <SectionTag>// FAQ</SectionTag>
            <h2 style={{ fontSize: 'clamp(24px,3vw,34px)', fontWeight: 700, letterSpacing: '-1px', margin: '0 0 40px', color: T.textStrong }}>
              Common questions
            </h2>
          </Reveal>
          {FAQS.map((faq, i) => (
            <Reveal key={i} dir="up">
              <div className="pr-faq-item">
                <button className="pr-faq-btn" onClick={() => setOpenFaq(openFaq === i ? null : i)}>
                  <span style={{ fontSize: 15, fontWeight: 600, color: T.textPrimary, textAlign: 'left' }}>{faq.q}</span>
                  <ChevronDown
                    size={18}
                    strokeWidth={2}
                    className={`pr-faq-chevron${openFaq === i ? ' open' : ''}`}
                  />
                </button>
                {openFaq === i && (
                  <p style={{ margin: '14px 0 0', fontSize: 14, color: T.textMuted, lineHeight: 1.85, paddingRight: 40 }}>
                    {faq.a}
                  </p>
                )}
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ── Final CTA ─────────────────────────────────────────────────── */}
      <section className="pr-cta-strip" style={{ padding: '96px 28px', textAlign: 'center', position: 'relative', overflow: 'hidden' }}>
        <div className="pr-orb" style={{ width: 500, height: 400, top: '50%', left: '50%', transform: 'translate(-50%,-50%)', background: 'var(--lx-glow-a)', opacity: .5 }} />
        <div style={{ position: 'relative' }}>
          <Reveal dir="up">
            <SectionTag>// GET STARTED</SectionTag>
            <h2 style={{ fontSize: 'clamp(28px,4vw,48px)', fontWeight: 700, letterSpacing: '-1.8px', margin: '0 0 16px', color: T.textStrong }}>
              Start measuring your<br />AI visibility today
            </h2>
            <p style={{ fontSize: 15, color: T.textMuted, margin: '0 auto 40px', maxWidth: 400, lineHeight: 1.85 }}>
              Free forever. Upgrade when you're ready to go deeper.
            </p>
            <div style={{ display: 'flex', gap: 14, justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                onClick={() => navigate('/auth')}
                className="pr-btn-primary"
                style={{ padding: '14px 36px', fontSize: 15, borderRadius: 12 }}
              >
                Sign Up Free
                <ArrowRight size={16} strokeWidth={2.5} />
              </button>
              <button
                onClick={() => navigate('/answer-engine-optimization-tool')}
                className="pr-btn-ghost"
                style={{ padding: '14px 28px', fontSize: 15, borderRadius: 12 }}
              >
                Learn about AEO
              </button>
            </div>
          </Reveal>
        </div>
      </section>

      <PageFooter />
    </div>
  );
}
