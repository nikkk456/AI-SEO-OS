/**
 * LandingPage: the OPSYRA homepage.
 *
 * Written for a visitor who has never heard the word "AEO": what OPSYRA does,
 * what it costs, why it is the strongest choice in its category, and how it
 * compares on price, in plain English.
 *
 * Visual rules for this page: light and minimal, two colours only (ink and the
 * brand green, plus white), no gradients, hairline borders, one typeface.
 * The page is always light: its tokens are scoped to .hp instead of following
 * the global data-theme, the same way most marketing sites sit apart from the
 * app's dark mode.
 *
 * Copy rules shared with the rest of the public site: capability first and
 * price as support, OPSYRA named in the opening paragraph, no em dashes, no
 * jargon. Competitor facts match content/blog/best-aeo-tools.md, and every
 * OPSYRA price is read from lib/plans.ts (exclusive of GST, as checkout is).
 *
 * Rendering notes:
 *  - The page is prerendered (entry-ssg) and then mounted fresh, not hydrated.
 *    So nothing here hides content until JavaScript runs: scroll reveals are
 *    CSS scroll-driven animations (browsers without support just show the
 *    content), and the few scripted animations start from their finished state.
 *  - The FAQ renders HOME_FAQS, the same array seoRoutes emits as FAQPage JSON-LD.
 */
import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Building2, Check, Globe, Plus, X } from 'lucide-react';
import { Seo } from '../components/Seo';
import { SiteNav } from '../components/SiteNav';
import { SiteFooter } from '../components/SiteFooter';
import { SITE_FONTS_IMPORT, FONT_SANS } from '../components/siteFonts';
import { HeroDemo } from './home/HeroDemo';
import { HOME_FAQS } from '../lib/homeFaqs';
import { PLAN_TIERS } from '../lib/plans';
import { FREE_COPY, PLAN_COPY } from '../lib/planCopy';

/* ────────────────────────────────────────────────────────────────────────
   Data
   ──────────────────────────────────────────────────────────────────────── */
const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const tier = (id: string) => PLAN_TIERS.find(t => t.id === id) ?? PLAN_TIERS[0];
const AUDIT = tier('audit');
const STARTER = tier('starter');
const GROWTH = tier('pro');

/** CSS custom properties in an inline style. */
const cssVars = (vars: Record<string, string | number>) => vars as CSSProperties;

const ASSISTANTS = ['ChatGPT', 'Gemini', 'Perplexity', 'Google AI Overviews', 'Microsoft Copilot'];

const ASKS = [
  'Which CRM is best for a small team?',
  'Which accounting software handles GST?',
  'Top digital marketing agencies in Bengaluru',
  'Best skincare for oily skin under ₹1,000?',
];

const STEPS = [
  {
    title: 'Add your website',
    text: 'Type your website address. OPSYRA reads every page the way an AI assistant does and works out the questions your buyers ask.',
  },
  {
    title: 'We ask the AI for you',
    text: 'Every week, up to 18 real buyer questions go to ChatGPT, Gemini and Perplexity. We record who gets recommended, with your brand name left out so a mention really counts.',
  },
  {
    title: 'You get fixes and new content',
    text: 'Plain-English fixes for every page, the articles you are missing written for you, and a weekly check that shows what changed.',
  },
];

type Mark = 'yes' | 'part' | 'no';
type Cell = Mark | { mark: Mark; note: string } | string;
const TOOLS = ['OPSYRA', 'Profound', 'Peec AI', 'Scrunch AI', 'AthenaHQ', 'Otterly.AI'];
const COMPARE_ROWS: { label: string; cells: Cell[] }[] = [
  { label: 'Checks if AI mentions you', cells: ['yes', 'yes', 'yes', 'yes', 'yes', 'yes'] },
  { label: 'Scores every page on your site', cells: [{ mark: 'yes', note: '11 checks' }, 'part', 'no', 'yes', 'part', 'no'] },
  { label: 'Tells you what to write next', cells: [{ mark: 'yes', note: '12-week plan' }, 'no', 'no', 'no', 'no', 'no'] },
  { label: 'Writes the content for you', cells: ['yes', 'yes', 'no', 'no', 'yes', 'no'] },
  { label: 'Agency client workspaces', cells: [{ mark: 'yes', note: 'Standard plans' }, 'Enterprise only', 'part', 'Enterprise only', 'no', 'Enterprise only'] },
  { label: 'Pay in rupees, by UPI', cells: ['yes', 'no', 'no', 'no', 'no', 'no'] },
  { label: 'Starting price', cells: [`${inr(AUDIT.monthly)}/mo`, '$99/mo, ChatGPT only', '$95/mo', '$250/mo', 'Free, then $295/mo', '$29/mo'] },
];

/** Dollar list prices of the plans that do comparable work, at about ₹88 to the dollar. */
const USD_INR = 88;
const PRICE_BARS = [
  { tool: 'Profound', plan: '3 AI assistants', usd: 399 },
  { tool: 'AthenaHQ', plan: 'First paid plan', usd: 295 },
  { tool: 'Scrunch AI', plan: 'Base plan', usd: 250 },
];
const PRICE_MAX = PRICE_BARS[0].usd * USD_INR;
const roundK = (n: number) => `₹${(Math.round(n / 1000) * 1000).toLocaleString('en-IN')}`;
const NUMBER_WORDS: Record<number, string> = { 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six' };

// Plan descriptions come from lib/planCopy, shared with /pricing and the signup picker.
const copyFor = (id: string) => PLAN_COPY[id as keyof typeof PLAN_COPY];
const PLANS = [
  {
    name: 'Free', for: FREE_COPY.for, price: '₹0', per: '', sub: 'No card needed',
    ticks: FREE_COPY.ticks, cta: 'Start free', to: '/auth?plan=free', pick: false,
  },
  {
    // Audit renews monthly until cancelled (Razorpay subscription), so never "one-time".
    name: AUDIT.name, for: copyFor('audit')?.for ?? AUDIT.tagline, price: inr(AUDIT.monthly), per: '/month', sub: 'Billed monthly, cancel any time',
    ticks: copyFor('audit')?.ticks ?? AUDIT.bullets, cta: 'Get the audit', to: '/auth?plan=audit&billing=monthly', pick: false,
  },
  {
    name: STARTER.name, for: copyFor('starter')?.for ?? STARTER.tagline, price: inr(STARTER.monthly), per: '/month', sub: `or ${inr(STARTER.annual)}/month, billed yearly`,
    ticks: copyFor('starter')?.ticks ?? STARTER.bullets, cta: 'Choose Starter', to: '/auth?plan=starter&billing=monthly', pick: false,
  },
  {
    name: GROWTH.name, for: copyFor('pro')?.for ?? GROWTH.tagline, price: inr(GROWTH.monthly), per: '/month', sub: `or ${inr(GROWTH.annual)}/month, billed yearly`,
    ticks: copyFor('pro')?.ticks ?? GROWTH.bullets, cta: 'Choose Growth', to: '/auth?plan=pro&billing=monthly', pick: true,
  },
];

const AUDIENCES = [
  { title: 'Founders and owners', text: 'Find out whether AI recommends you, and get a short list of what to do next.' },
  { title: 'Marketing teams', text: 'Treat AI answers like a channel. Track mentions every week and show the progress.' },
  { title: 'Agencies', text: 'Run AI visibility for every client from one place, with your logo on every report.' },
  { title: 'Content writers', text: 'Know what to write and in what order, with real search numbers behind every piece.' },
];

/* ────────────────────────────────────────────────────────────────────────
   Stylesheet
   ──────────────────────────────────────────────────────────────────────── */
const CSS = `
  ${SITE_FONTS_IMPORT}

  .hp {
    --bg: #f7f7f5;
    --card: #ffffff;
    --soft: #f0f1ee;
    --line: #e4e5e1;
    --line-2: #d3d5d0;
    --ink: #0d0f0e;
    --ink-2: #3f4542;
    --ink-3: #6b716e;
    --ink-4: #a1a6a3;
    --green: #15803d;
    --green-tint: rgba(21,128,61,.07);
    --green-line: rgba(21,128,61,.4);
    background: var(--bg); color: var(--ink-2);
    font-family: ${FONT_SANS}; font-size: 16px; line-height: 1.6;
    min-height: 100vh; overflow-x: clip; -webkit-font-smoothing: antialiased;
  }
  html { scroll-behavior: smooth; }
  .hp ::selection { background: rgba(21,128,61,.18); }
  .hp a:focus-visible, .hp button:focus-visible, .hp summary:focus-visible { outline: 2px solid var(--green); outline-offset: 3px; border-radius: 8px; }
  .hp-sr { position: absolute !important; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
  .hp-wrap { max-width: 1200px; margin: 0 auto; padding: 0 24px; }

  /* ── Sections ──────────────────────────────────────────────────── */
  .hp-sec { padding: 112px 0; scroll-margin-top: 72px; }
  .hp-sec.is-white { background: var(--card); border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
  .hp-head { max-width: 700px; margin-bottom: 56px; }
  .hp-head.is-center { margin-left: auto; margin-right: auto; text-align: center; }
  .hp-label {
    display: inline-flex; align-items: center; gap: 9px; margin: 0 0 18px;
    font-size: 12.5px; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; color: var(--ink-3);
  }
  .hp-label::before { content: ''; width: 7px; height: 7px; border-radius: 2px; background: var(--green); }
  .hp-h2 {
    margin: 0 0 16px; color: var(--ink); text-wrap: balance;
    font-size: clamp(29px, 3.1vw, 40px); font-weight: 600; line-height: 1.14; letter-spacing: -.028em;
  }
  .hp-p { margin: 0; font-size: 17px; line-height: 1.65; color: var(--ink-2); text-wrap: pretty; }

  /* ── Buttons ───────────────────────────────────────────────────── */
  .hp-btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
    height: 48px; padding: 0 20px; border-radius: 10px; border: 1px solid transparent; cursor: pointer;
    font-family: inherit; font-size: 15.5px; font-weight: 600; text-decoration: none; white-space: nowrap;
    transition: background .15s, border-color .15s, color .15s;
  }
  .hp-btn svg { transition: transform .15s; }
  .hp-btn:hover svg { transform: translateX(2px); }
  .hp-btn-dark { background: var(--ink); color: #fff; }
  .hp-btn-dark:hover { background: #262a28; }
  .hp-btn-line { background: var(--card); color: var(--ink); border-color: var(--line-2); }
  .hp-btn-line:hover { border-color: var(--ink); }
  .hp-link { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; color: var(--ink); text-decoration: underline; text-decoration-color: var(--line-2); text-underline-offset: 4px; }
  .hp-link:hover { text-decoration-color: var(--ink); }

  /* ── Hero ──────────────────────────────────────────────────────── */
  .hp-hero { padding: 84px 0 104px; text-align: center; }
  .hp-pill {
    display: inline-flex; align-items: center; gap: 9px; margin-bottom: 28px; padding: 7px 14px;
    border-radius: 999px; background: var(--card); border: 1px solid var(--line);
    font-size: 14px; font-weight: 500; color: var(--ink-2); text-decoration: none; transition: border-color .15s;
  }
  .hp-pill:hover { border-color: var(--line-2); color: var(--ink); }
  .hp-pill-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--green); }
  .hp-pill svg { color: var(--ink-3); }
  .hp-h1 {
    max-width: 780px; margin: 0 auto 20px; color: var(--ink); text-wrap: balance;
    font-size: clamp(38px, 4.6vw, 58px); font-weight: 600; line-height: 1.07; letter-spacing: -.035em;
  }
  .hp-hero-sub { max-width: 640px; margin: 0 auto 34px; font-size: clamp(17px, 1.4vw, 19px); line-height: 1.6; color: var(--ink-2); text-wrap: balance; }
  .hp-hero-sub strong { color: var(--ink); font-weight: 600; }
  .hp-url {
    display: flex; align-items: center; gap: 8px; max-width: 540px; margin: 0 auto; padding: 6px;
    border-radius: 14px; background: var(--card); border: 1px solid var(--line-2);
    box-shadow: 0 1px 2px rgba(13,15,14,.04); transition: border-color .15s, box-shadow .15s;
  }
  .hp-url:focus-within { border-color: var(--ink); box-shadow: 0 0 0 3px rgba(13,15,14,.08); }
  .hp-url-ic { margin-left: 10px; color: var(--ink-4); flex-shrink: 0; }
  .hp-url input { flex: 1; min-width: 0; height: 46px; border: 0; outline: 0; background: transparent; font: inherit; font-size: 16px; color: var(--ink); }
  .hp-url input::placeholder { color: var(--ink-4); }
  .hp-url .hp-btn { height: 46px; }
  .hp-note { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 6px 14px; margin: 18px 0 0; font-size: 14px; color: var(--ink-3); }
  .hp-note i { width: 3px; height: 3px; border-radius: 50%; background: var(--ink-4); }
  .hp-hero-demo { margin-top: 72px; }

  /* ── Assistants strip ──────────────────────────────────────────── */
  .hp-strip { background: var(--card); border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
  .hp-strip-in { display: flex; align-items: center; justify-content: space-between; gap: 18px 40px; flex-wrap: wrap; padding-top: 26px; padding-bottom: 26px; }
  .hp-strip-label { font-size: 12.5px; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; color: var(--ink-3); }
  .hp-strip ul { display: flex; flex-wrap: wrap; gap: 10px 36px; margin: 0; padding: 0; list-style: none; }
  .hp-strip li { font-size: 17px; font-weight: 600; color: var(--ink-2); letter-spacing: -.01em; }

  /* ── Why it matters ────────────────────────────────────────────── */
  .hp-why { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 72px; align-items: center; }
  .hp-asks { display: flex; flex-wrap: wrap; gap: 8px; margin: 28px 0 0; padding: 0; list-style: none; }
  .hp-asks li { padding: 8px 13px; border-radius: 10px; background: var(--card); border: 1px solid var(--line); font-size: 14px; color: var(--ink-2); }
  .hp-mini-stack { display: flex; flex-direction: column; gap: 16px; }
  .hp-mini { padding: 22px; border-radius: 16px; background: var(--card); border: 1px solid var(--line); }
  .hp-mini-top { display: flex; align-items: center; gap: 10px; margin-bottom: 16px; font-size: 15px; font-weight: 600; color: var(--ink); }
  .hp-tag { padding: 3px 9px; border-radius: 6px; border: 1px solid var(--line); font-size: 12px; font-weight: 600; color: var(--ink-3); }
  .hp-tag.is-ink { background: var(--ink); border-color: var(--ink); color: #fff; }
  .hp-serp { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; list-style: none; }
  .hp-serp li { display: flex; align-items: center; gap: 12px; padding: 8px 10px; border-radius: 8px; font-size: 13px; color: var(--ink-3); }
  .hp-serp b { width: 14px; font-weight: 600; color: var(--ink-4); }
  .hp-serp span { flex: 1; height: 7px; border-radius: 4px; background: var(--soft); }
  .hp-serp li.is-you { background: var(--soft); color: var(--ink); font-weight: 600; }
  .hp-serp li.is-you span { background: var(--line-2); }
  .hp-ans-lines { display: flex; flex-direction: column; gap: 7px; margin-bottom: 14px; }
  .hp-ans-lines i { display: block; height: 7px; border-radius: 4px; background: var(--soft); }
  .hp-ans-src { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 12.5px; color: var(--ink-3); }
  .hp-ans-src span { padding: 3px 9px; border-radius: 6px; border: 1px solid var(--line); color: var(--ink-2); font-weight: 500; }
  .hp-mini-cap { display: flex; align-items: center; gap: 8px; margin: 16px 0 0; padding-top: 14px; border-top: 1px solid var(--line); font-size: 14px; color: var(--ink-2); }
  .hp-mini-cap svg { color: var(--ink-3); flex-shrink: 0; }

  /* ── How it works (dark band) ──────────────────────────────────── */
  .hp-dark { background: #0d0f0e; color: #a7ada9; }
  .hp-dark .hp-label { color: #8b918d; }
  .hp-dark .hp-label::before { background: #00d97e; }
  .hp-dark .hp-h2 { color: #f4f5f3; }
  .hp-dark .hp-p { color: #a7ada9; }
  .hp-steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); margin: 0; padding: 0; list-style: none; border-top: 1px solid #222624; }
  .hp-step { padding: 36px 32px 8px; border-left: 1px solid #222624; }
  .hp-step:first-child { padding-left: 0; border-left: 0; }
  .hp-step-n { display: block; margin-bottom: 22px; font-size: 44px; font-weight: 500; line-height: 1; letter-spacing: -.03em; color: #3d4340; font-variant-numeric: tabular-nums; }
  .hp-step h3 { margin: 0 0 10px; font-size: 19px; font-weight: 600; letter-spacing: -.01em; color: #f4f5f3; }
  .hp-step p { margin: 0; font-size: 15.5px; line-height: 1.65; color: #a7ada9; }

  /* ── Features ──────────────────────────────────────────────────── */
  .hp-feat { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.08fr); gap: 80px; align-items: center; padding: 72px 0; border-top: 1px solid var(--line); }
  .hp-feat:last-child { padding-bottom: 0; }
  .hp-feat.is-flip .hp-feat-copy { order: 2; }
  .hp-feat-num { display: flex; align-items: baseline; gap: 12px; margin-bottom: 18px; font-size: 12.5px; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; color: var(--ink-3); }
  .hp-feat-num span { font-size: 40px; font-weight: 500; letter-spacing: -.03em; line-height: 1; color: var(--line-2); }
  .hp-feat h3 { margin: 0 0 14px; font-size: clamp(25px, 2.5vw, 32px); font-weight: 600; line-height: 1.15; letter-spacing: -.025em; color: var(--ink); text-wrap: balance; }
  .hp-feat-copy > p { margin: 0 0 22px; max-width: 500px; font-size: 16.5px; line-height: 1.65; color: var(--ink-2); }
  .hp-ticks { display: flex; flex-direction: column; gap: 11px; margin: 0; padding: 0; list-style: none; }
  .hp-ticks li { display: flex; align-items: flex-start; gap: 11px; font-size: 15.5px; color: var(--ink); }
  .hp-ticks svg { flex-shrink: 0; margin-top: 4px; color: var(--green); }
  .hp-feat-copy > .hp-aside { margin: 24px 0 0; max-width: 500px; padding: 14px 16px; border-radius: 12px; background: var(--card); border: 1px solid var(--line); font-size: 14.5px; color: var(--ink-2); }
  .hp-aside a { margin-left: 4px; }

  .hp-mock { overflow: hidden; border-radius: 16px; background: var(--card); border: 1px solid var(--line); box-shadow: 0 1px 2px rgba(13,15,14,.04), 0 24px 48px -36px rgba(13,15,14,.22); }
  .hp-mock-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 15px 20px; border-bottom: 1px solid var(--line); }
  .hp-mock-head strong { font-size: 15px; font-weight: 600; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .hp-mock-head em { flex-shrink: 0; font-style: normal; font-size: 11.5px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; color: var(--ink-4); }
  .hp-mock-body { padding: 20px; }

  .hp-vis-num { display: flex; align-items: baseline; gap: 8px; }
  .hp-vis-num b { font-size: 44px; font-weight: 600; letter-spacing: -.04em; line-height: 1; color: var(--ink); }
  .hp-vis-num span { font-size: 17px; color: var(--ink-3); }
  .hp-vis-num small { margin-left: auto; padding: 4px 9px; border-radius: 6px; background: var(--green-tint); color: var(--green); font-size: 12.5px; font-weight: 600; }
  .hp-vis-cap { margin: 6px 0 14px; font-size: 13.5px; color: var(--ink-3); }
  .hp-chart { display: block; width: 100%; height: auto; margin-bottom: 8px; overflow: visible; }
  .hp-chart-line { transition: stroke-dashoffset 1.6s cubic-bezier(.3,.7,.2,1); }
  .is-off .hp-chart-line { stroke-dashoffset: 1; }
  .hp-row { display: grid; grid-template-columns: 96px minmax(0, 1fr) 54px; align-items: center; gap: 14px; padding: 11px 0; border-top: 1px solid var(--line); font-size: 14px; color: var(--ink); }
  .hp-row > span:last-child { text-align: right; color: var(--ink-3); font-variant-numeric: tabular-nums; }
  .hp-bar { height: 6px; border-radius: 99px; background: var(--soft); overflow: hidden; }
  .hp-bar i { display: block; height: 100%; width: var(--w); border-radius: 99px; background: var(--ink); transition: width 1.1s cubic-bezier(.3,.7,.2,1) var(--d, 0ms); }
  .is-off .hp-bar i { width: 0; }

  .hp-src { display: grid; grid-template-columns: 22px minmax(0, 1fr) minmax(0, .9fr) 26px; align-items: center; gap: 12px; padding: 10px 8px; border-radius: 10px; font-size: 14px; }
  .hp-src + .hp-src { margin-top: 2px; }
  .hp-src > b { font-size: 12.5px; font-weight: 600; color: var(--ink-4); }
  .hp-src-name { min-width: 0; display: flex; align-items: center; gap: 8px; }
  .hp-src-name strong { font-weight: 600; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .hp-src-name em { flex-shrink: 0; font-style: normal; font-size: 10.5px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; padding: 2px 6px; border-radius: 5px; border: 1px solid var(--line); color: var(--ink-3); }
  .hp-src > span:last-child { text-align: right; font-weight: 600; color: var(--ink-2); font-variant-numeric: tabular-nums; }
  .hp-src.is-you { background: var(--green-tint); }
  .hp-src.is-you strong, .hp-src.is-you > span:last-child { color: var(--green); }
  .hp-src.is-you em { border-color: var(--green-line); color: var(--green); }
  .hp-src.is-you .hp-bar i { background: var(--green); }
  .hp-next { margin-top: 14px; padding: 13px 14px; border-radius: 10px; background: var(--soft); font-size: 14px; color: var(--ink-2); }
  .hp-next b { color: var(--ink); font-weight: 600; }

  .hp-score { display: flex; align-items: center; gap: 14px; margin-bottom: 8px; }
  .hp-score b { font-size: 44px; font-weight: 600; letter-spacing: -.04em; line-height: 1; color: var(--ink); }
  .hp-score b small { font-size: 17px; font-weight: 500; letter-spacing: 0; color: var(--ink-3); }
  .hp-score .hp-tag { margin-left: auto; }
  .hp-score + .hp-bar { margin-bottom: 14px; }
  .hp-check { display: flex; align-items: center; gap: 11px; padding: 10px 0; border-top: 1px solid var(--line); font-size: 14.5px; color: var(--ink); }
  .hp-check span { width: 20px; height: 20px; border-radius: 50%; flex-shrink: 0; display: flex; align-items: center; justify-content: center; }
  .hp-check.is-ok span { background: var(--green); color: #fff; }
  .hp-check.is-bad span { border: 1.5px solid var(--ink-4); color: var(--ink-3); }
  .hp-fix { margin-top: 12px; padding: 14px; border-radius: 10px; background: var(--soft); }
  .hp-fix-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 6px; font-size: 12px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; color: var(--ink-3); }
  .hp-fix-top em { font-style: normal; letter-spacing: 0; text-transform: none; font-size: 13px; color: var(--green); }
  .hp-fix p { margin: 0; font-size: 14.5px; line-height: 1.55; color: var(--ink); }

  .hp-plan-row { display: grid; grid-template-columns: 58px minmax(0, 1fr) auto; align-items: center; gap: 12px; padding: 12px 0; border-top: 1px solid var(--line); }
  .hp-plan-row:first-child { border-top: 0; padding-top: 0; }
  .hp-plan-row > b { font-size: 12.5px; font-weight: 600; color: var(--ink-3); }
  .hp-plan-row strong { display: block; font-size: 14.5px; font-weight: 600; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .hp-plan-row small { font-size: 12.5px; color: var(--ink-3); }
  .hp-state { display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 6px; font-size: 12px; font-weight: 600; white-space: nowrap; border: 1px solid var(--line); color: var(--ink-3); }
  .hp-state.is-done { border-color: transparent; background: var(--green-tint); color: var(--green); }
  .hp-state.is-doing { border-color: var(--ink); color: var(--ink); }
  .hp-voice { margin-top: 14px; padding: 12px 14px; border-radius: 10px; background: var(--soft); font-size: 13.5px; color: var(--ink-2); }

  /* ── Compare ───────────────────────────────────────────────────── */
  .hp-cmp { overflow: hidden; border-radius: 16px; background: var(--card); border: 1px solid var(--line); }
  .hp-cmp-scroll { overflow-x: auto; }
  .hp-table { width: 100%; min-width: 880px; border-collapse: collapse; }
  .hp-table th, .hp-table td { padding: 16px 14px; text-align: center; vertical-align: middle; border-bottom: 1px solid var(--line); font-size: 14.5px; color: var(--ink-2); }
  .hp-table thead th { padding-top: 20px; padding-bottom: 16px; font-size: 14.5px; font-weight: 600; color: var(--ink); }
  .hp-table thead th:first-child, .hp-table tbody th { position: sticky; left: 0; z-index: 1; text-align: left; background: var(--card); }
  .hp-table thead th:first-child { font-size: 12.5px; letter-spacing: .1em; text-transform: uppercase; color: var(--ink-3); font-weight: 600; }
  .hp-table tbody th { min-width: 230px; font-weight: 500; color: var(--ink); }
  .hp-table tr:last-child > * { border-bottom: 0; }
  .hp-table .is-us { background: var(--green-tint); }
  .hp-table thead .is-us { color: var(--green); }
  .hp-yes { color: var(--green); display: inline-flex; }
  .hp-no { color: var(--ink-4); display: inline-flex; }
  .hp-part { font-size: 13.5px; color: var(--ink-3); }
  .hp-cell-note { display: block; margin-top: 3px; font-size: 12px; font-weight: 600; color: var(--green); }
  .hp-cell-text { font-size: 13.5px; color: var(--ink-3); }
  .hp-table tbody tr:last-child .hp-cell-text { font-size: 14px; font-weight: 600; color: var(--ink); }
  .hp-table tbody tr:last-child .is-us .hp-cell-text { color: var(--green); }
  .hp-cmp-note { margin: 16px 0 0; font-size: 13.5px; color: var(--ink-3); }

  .hp-price { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 72px; align-items: start; margin-top: 96px; }
  .hp-price h3 { margin: 0 0 20px; font-size: clamp(25px, 2.5vw, 32px); font-weight: 600; line-height: 1.15; letter-spacing: -.025em; color: var(--ink); text-wrap: balance; }
  .hp-save { margin-bottom: 20px; padding: 20px 22px; border-radius: 14px; background: var(--bg); border: 1px solid var(--line); }
  .hp-save b { display: block; font-size: 44px; font-weight: 600; letter-spacing: -.04em; line-height: 1.05; color: var(--green); }
  .hp-save span { display: block; margin-top: 6px; font-size: 15px; color: var(--ink-2); }
  .hp-price-copy > p { margin: 0 0 20px; font-size: 16.5px; line-height: 1.65; color: var(--ink-2); }
  .hp-price-copy > .hp-honest { margin: 26px 0 0; padding-top: 20px; border-top: 1px solid var(--line); font-size: 14.5px; color: var(--ink-3); }
  .hp-honest strong { color: var(--ink); font-weight: 600; }
  .hp-bars { padding: 24px; border-radius: 16px; background: var(--bg); border: 1px solid var(--line); }
  .hp-pb { margin-bottom: 20px; }
  .hp-pb-top { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
  .hp-pb-name { font-size: 15px; font-weight: 600; color: var(--ink); }
  .hp-pb-name small { margin-left: 8px; font-size: 13px; font-weight: 400; color: var(--ink-3); }
  .hp-pb-price { font-size: 15px; font-weight: 600; color: var(--ink); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .hp-pb-price small { margin-left: 6px; font-size: 13px; font-weight: 400; color: var(--ink-3); }
  .hp-pb .hp-bar { height: 10px; background: var(--card); border: 1px solid var(--line); }
  .hp-pb .hp-bar i { background: var(--ink-4); }
  .hp-pb.is-us { margin: 24px 0 0; padding-top: 20px; border-top: 1px solid var(--line); }
  .hp-pb.is-us .hp-pb-name { color: var(--green); }
  .hp-pb.is-us .hp-bar i { background: var(--green); }
  .hp-pb-foot { margin: 18px 0 0; font-size: 12.5px; line-height: 1.6; color: var(--ink-3); }

  /* ── Pricing ───────────────────────────────────────────────────── */
  .hp-plans { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; align-items: stretch; }
  .hp-plan { position: relative; display: flex; flex-direction: column; padding: 26px 22px 22px; border-radius: 16px; background: var(--card); border: 1px solid var(--line); }
  .hp-plan.is-pick { border: 1.5px solid var(--ink); }
  .hp-plan-badge { position: absolute; top: -11px; left: 20px; padding: 3px 10px; border-radius: 6px; background: var(--ink); color: #fff; font-size: 12px; font-weight: 600; }
  .hp-plan-name { font-size: 18px; font-weight: 600; color: var(--ink); }
  .hp-plan-for { margin: 2px 0 20px; min-height: 44px; font-size: 14px; line-height: 1.5; color: var(--ink-3); }
  .hp-plan-price { font-size: 36px; font-weight: 600; line-height: 1; letter-spacing: -.035em; color: var(--ink); font-variant-numeric: tabular-nums; }
  .hp-plan-price small { margin-left: 4px; font-size: 13.5px; font-weight: 400; letter-spacing: 0; color: var(--ink-3); }
  .hp-plan-sub { margin: 8px 0 20px; min-height: 20px; font-size: 13px; color: var(--ink-3); }
  .hp-plan ul { flex: 1; display: flex; flex-direction: column; gap: 10px; margin: 0 0 24px; padding: 18px 0 0; list-style: none; border-top: 1px solid var(--line); }
  .hp-plan li { display: flex; align-items: flex-start; gap: 9px; font-size: 14.5px; line-height: 1.45; color: var(--ink); }
  .hp-plan li svg { flex-shrink: 0; margin-top: 3px; color: var(--green); }
  .hp-plan .hp-btn { width: 100%; height: 44px; font-size: 15px; }
  .hp-agency { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 16px 32px; margin-top: 14px; padding: 22px 24px; border-radius: 16px; background: var(--card); border: 1px solid var(--line); }
  .hp-agency-l { display: flex; align-items: center; gap: 16px; }
  .hp-agency-ic { width: 44px; height: 44px; border-radius: 11px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; background: var(--soft); color: var(--ink); }
  .hp-agency strong { display: block; font-size: 16.5px; font-weight: 600; color: var(--ink); }
  .hp-agency p { margin: 2px 0 0; font-size: 15px; color: var(--ink-2); max-width: 640px; }
  .hp-price-note { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px 18px; margin: 20px 0 0; font-size: 14px; color: var(--ink-3); }

  /* ── Who it is for ─────────────────────────────────────────────── */
  .hp-aud { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); border-radius: 16px; background: var(--card); border: 1px solid var(--line); overflow: hidden; }
  .hp-aud li { padding: 26px 24px 28px; border-left: 1px solid var(--line); list-style: none; }
  .hp-aud li:first-child { border-left: 0; }
  .hp-aud b { display: block; margin-bottom: 18px; font-size: 13px; font-weight: 600; color: var(--ink-4); font-variant-numeric: tabular-nums; }
  .hp-aud h3 { margin: 0 0 8px; font-size: 17px; font-weight: 600; color: var(--ink); }
  .hp-aud p { margin: 0; font-size: 15px; line-height: 1.6; color: var(--ink-2); }

  /* ── FAQ ───────────────────────────────────────────────────────── */
  .hp-faq { max-width: 780px; margin: 0 auto; }
  .hp-faq .hp-head { margin-bottom: 36px; }
  .hp-faq-list { border-top: 1px solid var(--line); }
  .hp-faq-item { border-bottom: 1px solid var(--line); }
  .hp-faq-item summary { list-style: none; display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 20px 2px; cursor: pointer; }
  .hp-faq-item summary::-webkit-details-marker { display: none; }
  .hp-faq-q { margin: 0; font-size: 17px; font-weight: 600; line-height: 1.4; color: var(--ink); }
  .hp-faq-ic { flex-shrink: 0; color: var(--ink-3); transition: transform .25s ease, color .2s; }
  .hp-faq-item summary:hover .hp-faq-ic { color: var(--ink); }
  .hp-faq-item[open] .hp-faq-ic { transform: rotate(45deg); color: var(--ink); }
  .hp-faq-a { margin: 0; padding: 0 44px 22px 2px; font-size: 16px; line-height: 1.7; color: var(--ink-2); }
  @supports selector(::details-content) {
    .hp-faq-list { interpolate-size: allow-keywords; }
    .hp-faq-item::details-content { height: 0; overflow: clip; transition: height .3s ease, content-visibility .3s allow-discrete; }
    .hp-faq-item[open]::details-content { height: auto; }
  }

  /* ── Final call to action (dark band) ──────────────────────────── */
  .hp-final { padding: 112px 0; text-align: center; }
  .hp-final .hp-h2 { max-width: 720px; margin-left: auto; margin-right: auto; font-size: clamp(30px, 3.6vw, 46px); }
  .hp-final .hp-p { max-width: 560px; margin: 0 auto 32px; }
  .hp-final .hp-url { background: #151816; border-color: #2c312e; box-shadow: none; }
  .hp-final .hp-url:focus-within { border-color: #6f7672; box-shadow: 0 0 0 3px rgba(255,255,255,.08); }
  .hp-final .hp-url input { color: #f4f5f3; }
  .hp-final .hp-url input::placeholder, .hp-final .hp-url-ic { color: #6f7672; }
  .hp-final .hp-btn-dark { background: #fff; color: #0d0f0e; }
  .hp-final .hp-btn-dark:hover { background: #e9ebe8; }
  .hp-final-alt { margin: 18px 0 0; font-size: 14px; color: #8b918d; }
  .hp-final-alt a { color: #f4f5f3; text-decoration: underline; text-decoration-color: #4a504d; text-underline-offset: 4px; }
  .hp-final-alt a:hover { text-decoration-color: #f4f5f3; }

  /* ── Motion: gentle, CSS only ──────────────────────────────────── */
  @keyframes hp-rise { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: none; } }
  @supports (animation-timeline: view()) {
    @media (prefers-reduced-motion: no-preference) {
      .hp-rv { animation: hp-rise linear both; animation-timeline: view(); animation-range: entry 0% entry 30%; }
    }
  }
  @media (prefers-reduced-motion: reduce) {
    html { scroll-behavior: auto; }
    .hp-bar i, .hp-chart-line, .hp-btn svg { transition: none !important; }
  }

  /* ── Responsive ────────────────────────────────────────────────── */
  @media (max-width: 1080px) {
    .hp-plans { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .hp-aud { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .hp-aud li:nth-child(3) { border-left: 0; }
    .hp-aud li:nth-child(n+3) { border-top: 1px solid var(--line); }
    .hp-feat, .hp-why, .hp-price { gap: 48px; }
  }
  @media (max-width: 900px) {
    .hp-sec, .hp-final { padding: 88px 0; }
    .hp-why, .hp-feat, .hp-price { grid-template-columns: 1fr; }
    .hp-feat.is-flip .hp-feat-copy { order: 0; }
    .hp-feat { padding: 56px 0; }
    .hp-steps { grid-template-columns: 1fr; }
    .hp-step, .hp-step:first-child { padding: 28px 0; border-left: 0; border-bottom: 1px solid #222624; }
    .hp-step-n { margin-bottom: 14px; font-size: 36px; }
    .hp-price { margin-top: 72px; }
    .hp-strip-in { justify-content: center; text-align: center; }
    .hp-strip ul { justify-content: center; gap: 8px 24px; }
  }
  @media (max-width: 640px) {
    .hp-wrap { padding: 0 16px; }
    .hp-hero { padding: 56px 0 80px; }
    .hp-hero-demo { margin-top: 52px; }
    .hp-url { flex-wrap: wrap; }
    .hp-url-ic { display: none; }
    .hp-url input { flex-basis: 100%; padding: 0 12px; }
    .hp-url .hp-btn { flex: 1 1 100%; }
    .hp-plans, .hp-aud { grid-template-columns: 1fr; }
    .hp-aud li, .hp-aud li:nth-child(3) { border-left: 0; }
    .hp-aud li:nth-child(n+2) { border-top: 1px solid var(--line); }
    .hp-note i { display: none; }
    .hp-row { grid-template-columns: 82px minmax(0, 1fr) 60px; gap: 10px; }
    .hp-plan-row { grid-template-columns: minmax(0, 1fr) auto; }
    .hp-plan-row > b { display: none; }
    .hp-table { min-width: 760px; }
    .hp-table th, .hp-table td { padding: 13px 10px; font-size: 13.5px; }
    .hp-table tbody th { min-width: 148px; }
    .hp-pb-top { flex-direction: column; align-items: flex-start; gap: 2px; }
    .hp-src { grid-template-columns: 18px minmax(0, 1.3fr) minmax(0, 1fr) 24px; gap: 8px; padding: 10px 4px; }
    .hp-src-name em { display: none; }
    .hp-mock-body { padding: 16px; }
    .hp-faq-a { padding-right: 8px; }
    .hp-strip li { font-size: 15.5px; }
  }
`;

/* ────────────────────────────────────────────────────────────────────────
   Helpers
   ──────────────────────────────────────────────────────────────────────── */

/**
 * Plays a mock's bars and line when it scrolls into view. Server render and
 * first paint get the finished state (on = true); only a mock that is still
 * below the fold when the observer first reports is reset, so the reset is
 * never visible and nothing on screen ever jumps backwards.
 */
function usePlayOnView<T extends Element>(threshold = 0.3) {
  const ref = useRef<T | null>(null);
  const [on, setOn] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let first = true;
    const io = new IntersectionObserver(([entry]) => {
      if (first) {
        first = false;
        if (entry.intersectionRatio > 0) { io.disconnect(); return; }
        setOn(false);
        return;
      }
      if (entry.intersectionRatio >= threshold) { setOn(true); io.disconnect(); }
    }, { threshold: [0, threshold] });
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return { ref, on };
}

function Label({ children }: { children: ReactNode }) {
  return <p className="hp-label">{children}</p>;
}

/**
 * The "enter your website" form. A real GET form to /auth, so it still works
 * from the prerendered HTML before the app has loaded; once it has, submit is
 * handled client side.
 */
function UrlForm({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const navigate = useNavigate();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const site = value.trim();
    navigate(site ? `/auth?plan=free&url=${encodeURIComponent(site)}` : '/auth?plan=free');
  };
  return (
    <form className="hp-url" action="/auth" method="get" onSubmit={submit}>
      <input type="hidden" name="plan" value="free" />
      <label htmlFor={id} className="hp-sr">Your website address</label>
      <Globe size={18} className="hp-url-ic" aria-hidden="true" />
      <input
        id={id}
        name="url"
        type="text"
        inputMode="url"
        autoComplete="url"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="yourwebsite.com"
        value={value}
        onChange={e => onChange(e.target.value)}
      />
      <button type="submit" className="hp-btn hp-btn-dark">
        Check my website <ArrowRight size={16} strokeWidth={2.2} />
      </button>
    </form>
  );
}

function MockHead({ title }: { title: string }) {
  return (
    <div className="hp-mock-head">
      <strong>{title}</strong>
      <em>Example</em>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   Hero
   ──────────────────────────────────────────────────────────────────────── */
function Hero() {
  const [site, setSite] = useState('');
  return (
    <section className="hp-hero">
      <div className="hp-wrap">
        <Link to="/blog/what-is-answer-engine-optimization" className="hp-pill">
          <span className="hp-pill-dot" aria-hidden="true" />
          Answer Engine Optimization, made simple
          <ArrowRight size={14} />
        </Link>
        <h1 className="hp-h1">Get your business recommended by AI</h1>
        <p className="hp-hero-sub">
          Your customers now ask ChatGPT, Gemini and Perplexity what to buy. <strong>OPSYRA</strong> checks
          whether they recommend you, shows you why not, and fixes it.
        </p>
        <UrlForm id="hero-site" value={site} onChange={setSite} />
        <p className="hp-note">
          <span>Free audit, no card needed</span><i aria-hidden="true" />
          <span>Plans from {inr(AUDIT.monthly)}/month</span><i aria-hidden="true" />
          <span>Built in India</span>
        </p>
        <div className="hp-hero-demo">
          <HeroDemo brandInput={site} />
        </div>
      </div>
    </section>
  );
}

function AssistantStrip() {
  return (
    <div className="hp-strip">
      <div className="hp-wrap hp-strip-in">
        <span className="hp-strip-label">Get found on the AI assistants your customers use</span>
        <ul>{ASSISTANTS.map(a => <li key={a}>{a}</li>)}</ul>
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   Why it matters
   ──────────────────────────────────────────────────────────────────────── */
function WhyItMatters() {
  return (
    <section className="hp-sec" id="why-it-matters">
      <div className="hp-wrap hp-why">
        <div className="hp-rv">
          <Label>Why it matters</Label>
          <h2 className="hp-h2">Your customers stopped scrolling. Now they ask AI.</h2>
          <p className="hp-p">
            People ask AI assistants which product to choose, who to hire and which brand to trust. The answer
            names a few businesses. Those businesses get the customer, and everyone else is invisible.
          </p>
          <ul className="hp-asks">{ASKS.map(q => <li key={q}>{q}</li>)}</ul>
        </div>

        <div className="hp-mini-stack hp-rv" aria-hidden="true">
          <div className="hp-mini">
            <div className="hp-mini-top"><span className="hp-tag">Before</span>A page of ten links</div>
            <ol className="hp-serp">
              <li><b>1</b><span />competitor-a.com</li>
              <li><b>2</b><span />g2.com</li>
              <li><b>3</b><span />competitor-b.com</li>
              <li className="is-you"><b>4</b><span />yourbrand.com</li>
            </ol>
            <p className="hp-mini-cap"><Check size={16} strokeWidth={2.4} />Rank fourth and you still got the click.</p>
          </div>
          <div className="hp-mini">
            <div className="hp-mini-top"><span className="hp-tag is-ink">Now</span>One answer from AI</div>
            <div className="hp-ans-lines"><i style={{ width: '94%' }} /><i style={{ width: '86%' }} /><i style={{ width: '58%' }} /></div>
            <div className="hp-ans-src">Sources <span>g2.com</span><span>reddit.com</span><span>competitor-a.com</span></div>
            <p className="hp-mini-cap"><X size={16} strokeWidth={2.4} />yourbrand.com is not named, so it is not seen.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   How it works
   ──────────────────────────────────────────────────────────────────────── */
function HowItWorks() {
  return (
    <section className="hp-sec hp-dark" id="how-it-works">
      <div className="hp-wrap">
        <div className="hp-head hp-rv">
          <Label>How it works</Label>
          <h2 className="hp-h2">From your website to AI answers, in three steps</h2>
          <p className="hp-p">No code, nothing to install and no SEO jargon. If you can type your website address, you can use OPSYRA.</p>
        </div>
        <ol className="hp-steps">
          {STEPS.map((s, i) => (
            <li key={s.title} className="hp-step hp-rv">
              <span className="hp-step-n">0{i + 1}</span>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   What you get: four features, each with a product mock
   ──────────────────────────────────────────────────────────────────────── */
const WEEKS = [2, 3, 3, 5, 6, 8, 9, 11];
const CHART_XY = WEEKS.map((w, i) => [(i / (WEEKS.length - 1)) * 452 + 4, 92 - (w / 12) * 80] as const);
const CHART_POINTS = CHART_XY.map(([x, y]) => `${x},${y}`).join(' ');
const [LAST_X, LAST_Y] = CHART_XY[CHART_XY.length - 1];

function MockVisibility() {
  const { ref, on } = usePlayOnView<HTMLDivElement>();
  const rows = [{ name: 'ChatGPT', n: 7 }, { name: 'Gemini', n: 5 }, { name: 'Perplexity', n: 6 }];
  return (
    <div ref={ref} className={`hp-mock${on ? '' : ' is-off'}`}>
      <MockHead title="Questions that mention you" />
      <div className="hp-mock-body">
        <div className="hp-vis-num"><b>11</b><span>of 18</span><small>Up from 2</small></div>
        <p className="hp-vis-cap">Buyer questions where AI named you, over the last 8 weeks</p>
        <svg className="hp-chart" viewBox="0 0 460 100" aria-hidden="true">
          {[12, 52, 92].map(y => <line key={y} x1="0" x2="460" y1={y} y2={y} stroke="var(--line)" strokeWidth="1" />)}
          {/* pathLength=1 makes the draw-in independent of the rendered width. */}
          <polyline className="hp-chart-line" points={CHART_POINTS} fill="none" stroke="var(--ink)" strokeWidth="2"
            strokeLinejoin="round" strokeLinecap="round" pathLength={1} strokeDasharray="1" strokeDashoffset="0" />
          <circle cx={LAST_X} cy={LAST_Y} r="4.5" fill="var(--green)" />
        </svg>
        {rows.map((r, i) => (
          <div key={r.name} className="hp-row">
            <span>{r.name}</span>
            <span className="hp-bar"><i style={cssVars({ '--w': `${(r.n / 18) * 100}%`, '--d': `${200 + i * 120}ms` })} /></span>
            <span>{r.n} of 18</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function MockSources() {
  const { ref, on } = usePlayOnView<HTMLDivElement>();
  const rows = [
    { d: 'g2.com', t: 'Reviews', n: 14 },
    { d: 'reddit.com', t: 'Forum', n: 11 },
    { d: 'competitor-a.com', t: 'Rival', n: 9 },
    { d: 'youtube.com', t: 'Video', n: 6 },
    { d: 'yourbrand.com', t: 'You', n: 3, you: true },
  ];
  return (
    <div ref={ref} className={`hp-mock${on ? '' : ' is-off'}`}>
      <MockHead title="Websites AI quotes in your category" />
      <div className="hp-mock-body">
        {rows.map((r, i) => (
          <div key={r.d} className={`hp-src${r.you ? ' is-you' : ''}`}>
            <b>{i + 1}</b>
            <span className="hp-src-name"><strong>{r.d}</strong><em>{r.t}</em></span>
            <span className="hp-bar"><i style={cssVars({ '--w': `${(r.n / 14) * 100}%`, '--d': `${i * 100}ms` })} /></span>
            <span>{r.n}</span>
          </div>
        ))}
        <p className="hp-next"><b>Next step:</b> get listed on g2.com. It appears in 14 answers you are missing from.</p>
      </div>
    </div>
  );
}

function MockAudit() {
  const { ref, on } = usePlayOnView<HTMLDivElement>();
  return (
    <div ref={ref} className={`hp-mock${on ? '' : ' is-off'}`}>
      <MockHead title="yourbrand.com/pricing" />
      <div className="hp-mock-body">
        <div className="hp-score"><b>54<small> / 100</small></b><span className="hp-tag">Needs work</span></div>
        <div className="hp-bar"><i style={cssVars({ '--w': '54%', '--d': '150ms' })} /></div>
        <div className="hp-check is-ok"><span><Check size={12} strokeWidth={3} /></span>A real person is named as the author</div>
        <div className="hp-check is-ok"><span><Check size={12} strokeWidth={3} /></span>Updated in the last 12 months</div>
        <div className="hp-check is-bad"><span><X size={11} strokeWidth={3} /></span>The first lines do not answer the question</div>
        <div className="hp-check is-bad"><span><X size={11} strokeWidth={3} /></span>No FAQ section for AI to quote</div>
        <div className="hp-fix">
          <div className="hp-fix-top">Suggested fix <em>+15 points</em></div>
          <p>Start the page with a one-line answer, such as: “Plans start at ₹999 a month, with a 14-day free trial.”</p>
        </div>
      </div>
    </div>
  );
}

function MockPlan() {
  const rows = [
    { w: 'Week 1', t: 'How to choose a CRM for a small team', f: 'Guide', s: '2,400', st: 'done' },
    { w: 'Week 2', t: 'CRM or spreadsheet: when to switch', f: 'Comparison', s: '880', st: 'doing' },
    { w: 'Week 3', t: 'CRM pricing in India, explained', f: 'FAQ', s: '1,300', st: 'todo' },
    { w: 'Week 4', t: '10 questions to ask before you buy', f: 'Checklist', s: '590', st: 'todo' },
  ] as const;
  return (
    <div className="hp-mock">
      <MockHead title="Your 12-week content plan" />
      <div className="hp-mock-body">
        {rows.map(r => (
          <div key={r.w} className="hp-plan-row">
            <b>{r.w}</b>
            <span><strong>{r.t}</strong><small>{r.f}, {r.s} searches a month</small></span>
            {r.st === 'done' && <span className="hp-state is-done"><Check size={12} strokeWidth={3} />Written</span>}
            {r.st === 'doing' && <span className="hp-state is-doing">Writing</span>}
            {r.st === 'todo' && <span className="hp-state">Planned</span>}
          </div>
        ))}
        <p className="hp-voice">Written in your brand voice, using your real product facts.</p>
      </div>
    </div>
  );
}

const FEATURES: { label: string; title: string; text: string; ticks: string[]; mock: ReactNode; aside?: ReactNode }[] = [
  {
    label: 'Measure',
    title: 'See if AI recommends you',
    text: 'Every week, OPSYRA asks ChatGPT, Gemini and Perplexity the questions your buyers ask and records whether your business comes up. Every number comes from a real answer, never an estimate.',
    ticks: ['Up to 18 buyer questions, checked every week', 'Your brand name is left out, so a mention really counts', 'Read the full answers, word for word'],
    mock: <MockVisibility />,
  },
  {
    label: 'Understand',
    title: 'Find out who AI recommends instead',
    text: 'AI builds its answers from a small set of websites. OPSYRA ranks the ones it quotes in your category, so you know exactly where you need to show up. Usually it is review sites and forums, not only your competitors.',
    ticks: ['Every website AI quotes, ranked by how often', 'A clear list of places to get mentioned', 'An action plan built from your real results'],
    mock: <MockSources />,
  },
  {
    label: 'Fix',
    title: 'Know exactly what to fix on every page',
    text: 'Every page gets a score out of 100 for how easily AI can quote it. Anything under 70 comes with a plain-English fix and an example you can copy.',
    ticks: ['11 simple checks, like a direct answer at the top', 'Fixes ranked by how many points they win back', 'First, a check that AI can actually read your website'],
    mock: <MockAudit />,
    aside: (
      <p className="hp-aside">
        We failed that last check on our own website. Now every audit runs it first.
        <Link to="/blog/javascript-sites-invisible-to-ai-crawlers" className="hp-link">Take the 30-second test</Link>
      </p>
    ),
  },
  {
    label: 'Grow',
    title: 'Get the missing content written for you',
    text: 'OPSYRA finds the questions in your market that nobody answers well yet, turns them into a 12-week plan with real search numbers, and writes the articles in your brand’s voice.',
    ticks: ['Topics where AI has no good source yet, found first', 'Monthly search numbers for every piece', 'Articles based on your real product facts'],
    mock: <MockPlan />,
  },
];

function Features() {
  return (
    <section className="hp-sec" id="features">
      <div className="hp-wrap">
        <div className="hp-head hp-rv">
          <Label>What you get</Label>
          <h2 className="hp-h2">Everything you need to show up in AI answers</h2>
          <p className="hp-p">See where you stand, understand why, and fix it, all in one place.</p>
        </div>
        {FEATURES.map((f, i) => (
          <article key={f.title} className={`hp-feat${i % 2 ? ' is-flip' : ''}`}>
            <div className="hp-feat-copy hp-rv">
              <div className="hp-feat-num"><span>0{i + 1}</span>{f.label}</div>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
              <ul className="hp-ticks">
                {f.ticks.map(t => <li key={t}><Check size={16} strokeWidth={2.6} />{t}</li>)}
              </ul>
              {f.aside}
            </div>
            <div className="hp-rv" aria-hidden="true">{f.mock}</div>
          </article>
        ))}
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   Compare: capabilities, then price
   ──────────────────────────────────────────────────────────────────────── */
function MarkCell({ cell }: { cell: Cell }) {
  if (typeof cell === 'string' && cell !== 'yes' && cell !== 'part' && cell !== 'no') {
    return <span className="hp-cell-text">{cell}</span>;
  }
  const mark = typeof cell === 'string' ? cell : cell.mark;
  const note = typeof cell === 'string' ? null : cell.note;
  return (
    <>
      {mark === 'yes' && <span className="hp-yes" role="img" aria-label="Yes"><Check size={18} strokeWidth={2.6} /></span>}
      {mark === 'no' && <span className="hp-no" role="img" aria-label="No"><X size={16} strokeWidth={2.2} /></span>}
      {mark === 'part' && <span className="hp-part">Partly</span>}
      {note && <span className="hp-cell-note">{note}</span>}
    </>
  );
}

function PriceBars() {
  const { ref, on } = usePlayOnView<HTMLDivElement>(0.4);
  return (
    <div ref={ref} className={`hp-bars${on ? '' : ' is-off'}`}>
      {PRICE_BARS.map((b, i) => (
        <div key={b.tool} className="hp-pb">
          <div className="hp-pb-top">
            <span className="hp-pb-name">{b.tool}<small>{b.plan}</small></span>
            <span className="hp-pb-price">${b.usd}/mo<small>about {roundK(b.usd * USD_INR)}</small></span>
          </div>
          <div className="hp-bar"><i style={cssVars({ '--w': `${((b.usd * USD_INR) / PRICE_MAX) * 100}%`, '--d': `${i * 120}ms` })} /></div>
        </div>
      ))}
      <div className="hp-pb is-us">
        <div className="hp-pb-top">
          <span className="hp-pb-name">OPSYRA Growth<small>3 AI assistants, page fixes, 20 articles</small></span>
          <span className="hp-pb-price">{inr(GROWTH.monthly)}/mo<small>+ GST</small></span>
        </div>
        <div className="hp-bar"><i style={cssVars({ '--w': `${(GROWTH.monthly / PRICE_MAX) * 100}%`, '--d': '400ms' })} /></div>
      </div>
      <p className="hp-pb-foot">
        Published monthly list prices, converted at about ₹{USD_INR} to the dollar, before GST and card fees.
        Monitoring-only tools such as Otterly.AI ($29) and Peec AI ($95) cost less, but they do not check your
        pages, plan your content or write it.
      </p>
    </div>
  );
}

function Compare() {
  const times = Math.round(PRICE_MAX / GROWTH.monthly);
  // Rounded DOWN to the thousand: the dollar figure is already an estimate.
  const saved = Math.floor((PRICE_MAX - GROWTH.monthly) / 1000) * 1000;
  return (
    <section className="hp-sec is-white" id="compare">
      <div className="hp-wrap">
        <div className="hp-head hp-rv">
          <Label>Why OPSYRA</Label>
          <h2 className="hp-h2">Other tools only watch. OPSYRA does the work.</h2>
          <p className="hp-p">
            Most AI visibility tools give you a dashboard that says you are invisible, and leave the rest to you.
            OPSYRA finds the problem, fixes it, writes the content and proves it worked.
          </p>
        </div>

        <div className="hp-cmp hp-rv">
          <div className="hp-cmp-scroll">
            <table className="hp-table">
              <caption className="hp-sr">What OPSYRA does compared with other AEO tools</caption>
              <thead>
                <tr>
                  <th scope="col">What you get</th>
                  {TOOLS.map((t, i) => <th key={t} scope="col" className={i === 0 ? 'is-us' : undefined}>{t}</th>)}
                </tr>
              </thead>
              <tbody>
                {COMPARE_ROWS.map(row => (
                  <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    {row.cells.map((c, i) => (
                      <td key={TOOLS[i]} className={i === 0 ? 'is-us' : undefined}><MarkCell cell={c} /></td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <p className="hp-cmp-note">
          From each tool’s published features and prices when we wrote our comparison. Prices change, so check before
          you buy. Read the <Link to="/blog/best-aeo-tools" className="hp-link">full roundup</Link> or{' '}
          <Link to="/opsyra-vs-profound" className="hp-link">OPSYRA vs Profound</Link>.
        </p>

        <div className="hp-price">
          <div className="hp-price-copy hp-rv">
            <h3>More of the work done, for a fraction of the price</h3>
            <div className="hp-save">
              <b>{inr(saved)} less</b>
              <span>every month than Profound’s plan for three AI assistants</span>
            </div>
            <p>
              Profound’s three-assistant plan costs about {NUMBER_WORDS[times] ?? times} times as much as OPSYRA Growth,
              and still leaves the content planning to you. OPSYRA bills in rupees, so there are no foreign card fees
              and no currency swings.
            </p>
            <ul className="hp-ticks">
              <li><Check size={16} strokeWidth={2.6} />Pay by UPI, card or NetBanking</li>
              <li><Check size={16} strokeWidth={2.6} />A proper GST invoice</li>
              <li><Check size={16} strokeWidth={2.6} />Cancel any time</li>
            </ul>
            <p className="hp-honest">
              <strong>Honest note:</strong> if your company needs SOC 2 or single sign-on, Profound is the better
              choice today, and we will tell you so.
            </p>
          </div>
          <div className="hp-rv"><PriceBars /></div>
        </div>
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   Pricing
   ──────────────────────────────────────────────────────────────────────── */
function Pricing() {
  return (
    <section className="hp-sec" id="pricing">
      <div className="hp-wrap">
        <div className="hp-head hp-rv">
          <Label>Pricing</Label>
          <h2 className="hp-h2">Simple plans, in rupees</h2>
          <p className="hp-p">Start free. Upgrade when you are ready. Cancel any time.</p>
        </div>

        <div className="hp-plans">
          {PLANS.map(p => (
            <div key={p.name} className={`hp-plan${p.pick ? ' is-pick' : ''} hp-rv`}>
              {p.pick && <span className="hp-plan-badge">Recommended</span>}
              <div className="hp-plan-name">{p.name}</div>
              <div className="hp-plan-for">{p.for}</div>
              <div className="hp-plan-price">{p.price}{p.per && <small>{p.per} + GST</small>}</div>
              <div className="hp-plan-sub">{p.sub}</div>
              <ul>{p.ticks.map(t => <li key={t}><Check size={15} strokeWidth={2.6} />{t}</li>)}</ul>
              <Link to={p.to} className={`hp-btn ${p.pick ? 'hp-btn-dark' : 'hp-btn-line'}`}>
                {p.cta} <ArrowRight size={15} strokeWidth={2.2} />
              </Link>
            </div>
          ))}
        </div>

        <div className="hp-agency hp-rv">
          <div className="hp-agency-l">
            <span className="hp-agency-ic"><Building2 size={20} strokeWidth={1.9} /></span>
            <div>
              <strong>Running an agency?</strong>
              <p>Agency plans cover 10 to 60 client websites, with your logo on every report and read-only logins for your clients.</p>
            </div>
          </div>
          <Link to="/contact" className="hp-btn hp-btn-line">Talk to us <ArrowRight size={15} strokeWidth={2.2} /></Link>
        </div>

        <p className="hp-price-note">
          <span>Prices are in Indian rupees, plus 18% GST at checkout. Paying yearly saves 20% on Starter and Growth.</span>
          <Link to="/pricing" className="hp-link">Compare every feature <ArrowUpRight size={15} strokeWidth={2.2} /></Link>
        </p>
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   Who it is for
   ──────────────────────────────────────────────────────────────────────── */
function Audience() {
  return (
    <section className="hp-sec is-white" id="who-its-for">
      <div className="hp-wrap">
        <div className="hp-head hp-rv">
          <Label>Who it is for</Label>
          <h2 className="hp-h2">Built for the people who run the business</h2>
          <p className="hp-p">No SEO background needed. If you can follow a to-do list, you can use OPSYRA.</p>
        </div>
        <ul className="hp-aud hp-rv">
          {AUDIENCES.map((a, i) => (
            <li key={a.title}>
              <b>0{i + 1}</b>
              <h3>{a.title}</h3>
              <p>{a.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   FAQ (the same entries seoRoutes emits as FAQPage schema)
   ──────────────────────────────────────────────────────────────────────── */
function Faq() {
  return (
    <section className="hp-sec" id="faq">
      <div className="hp-wrap">
        <div className="hp-faq">
          <div className="hp-head is-center hp-rv">
            <h2 className="hp-h2">Frequently asked questions</h2>
            <p className="hp-p">
              Something else on your mind? <Link to="/contact" className="hp-link">Contact us</Link>
            </p>
          </div>
          <div className="hp-faq-list">
            {HOME_FAQS.map(f => (
              <details key={f.question} className="hp-faq-item">
                <summary>
                  <h3 className="hp-faq-q">{f.question}</h3>
                  <Plus size={20} strokeWidth={2} className="hp-faq-ic" aria-hidden="true" />
                </summary>
                <p className="hp-faq-a">{f.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   Final call to action
   ──────────────────────────────────────────────────────────────────────── */
function FinalCta() {
  const [site, setSite] = useState('');
  return (
    <section className="hp-final hp-dark">
      <div className="hp-wrap hp-rv">
        <Label>Start today</Label>
        <h2 className="hp-h2">See what AI says about your business</h2>
        <p className="hp-p">Your free audit checks ChatGPT, Gemini and Perplexity and shows you what to fix first. No card needed.</p>
        <UrlForm id="final-site" value={site} onChange={setSite} />
        <p className="hp-final-alt">Prefer to talk first? <Link to="/contact">Contact us</Link></p>
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   Page
   ──────────────────────────────────────────────────────────────────────── */
export default function LandingPage() {
  return (
    <>
      <style>{CSS}</style>
      <Seo />
      <div className="hp">
        <SiteNav />
        <main>
          <Hero />
          <AssistantStrip />
          <WhyItMatters />
          <HowItWorks />
          <Features />
          <Compare />
          <Pricing />
          <Audience />
          <Faq />
          <FinalCta />
        </main>
        <SiteFooter />
      </div>
    </>
  );
}
