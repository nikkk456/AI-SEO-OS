/**
 * The shared stylesheet for the public content pages: pricing, about, blog,
 * articles, product pages, authors, contact, legal and 404. The homepage and
 * /auth carry their own, built on the same tokens.
 *
 * Rules (see the homepage): light and minimal, ink plus the brand green only,
 * no gradients, one typeface. Tokens are scoped to .st rather than the global
 * data-theme, so these pages stay light whatever the app's theme is.
 */
import { SITE_FONTS_IMPORT, FONT_SANS } from './siteFonts';

export const SITE_CSS = `
  ${SITE_FONTS_IMPORT}

  .st {
    --bg: #f7f7f5; --card: #ffffff; --soft: #f0f1ee; --line: #e4e5e1; --line-2: #d3d5d0;
    --ink: #0d0f0e; --ink-2: #3f4542; --ink-3: #6b716e; --ink-4: #a1a6a3;
    --green: #15803d; --green-tint: rgba(21,128,61,.07); --green-line: rgba(21,128,61,.4);
    min-height: 100vh; overflow-x: clip;
    background: var(--bg); color: var(--ink-2);
    font-family: ${FONT_SANS}; font-size: 16px; line-height: 1.6; -webkit-font-smoothing: antialiased;
  }
  html { scroll-behavior: smooth; }
  .st ::selection { background: rgba(21,128,61,.18); }
  .st a:focus-visible, .st button:focus-visible, .st summary:focus-visible,
  .st input:focus-visible, .st select:focus-visible, .st textarea:focus-visible {
    outline: 2px solid var(--green); outline-offset: 2px; border-radius: 6px;
  }
  .st-sr { position: absolute !important; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
  .st-wrap { max-width: 1200px; margin: 0 auto; padding: 0 24px; }

  /* ── Sections and headings ─────────────────────────────────────── */
  .st-sec { padding: 88px 0; scroll-margin-top: 72px; }
  .st-sec.is-white { background: var(--card); border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
  .st-sec.is-tight { padding-top: 0; }
  .st-hero { padding: 64px 0 56px; }
  .st-hero.is-center { text-align: center; }
  .st-hero.is-center .st-h1, .st-hero.is-center .st-lead { margin-left: auto; margin-right: auto; }
  .st-crumbs { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0 0 24px; padding: 0; list-style: none; font-size: 13.5px; color: var(--ink-3); }
  .st-hero.is-center .st-crumbs { justify-content: center; }
  .st-crumbs a { color: var(--ink-3); text-decoration: none; }
  .st-crumbs a:hover { color: var(--ink); }
  .st-crumbs li + li::before { content: '/'; margin-right: 8px; color: var(--ink-4); }
  .st-label {
    display: inline-flex; align-items: center; gap: 9px; margin: 0 0 16px;
    font-size: 12.5px; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; color: var(--ink-3);
  }
  .st-label::before { content: ''; width: 7px; height: 7px; border-radius: 2px; background: var(--green); }
  .st-h1 {
    max-width: 880px; margin: 0 0 18px; color: var(--ink); text-wrap: balance;
    font-size: clamp(32px, 4.2vw, 52px); font-weight: 600; line-height: 1.1; letter-spacing: -.032em;
  }
  /* Article and product-page titles run long; keep them calm. */
  .st-h1.is-long { max-width: 820px; font-size: clamp(29px, 3.4vw, 44px); line-height: 1.13; letter-spacing: -.028em; }
  .st-lead { max-width: 680px; margin: 0; font-size: clamp(17px, 1.4vw, 19px); line-height: 1.62; color: var(--ink-2); text-wrap: pretty; }
  .st-head { max-width: 700px; margin-bottom: 44px; }
  .st-head.is-center { margin-left: auto; margin-right: auto; text-align: center; }
  .st-h2 {
    margin: 0 0 14px; color: var(--ink); text-wrap: balance;
    font-size: clamp(26px, 2.8vw, 36px); font-weight: 600; line-height: 1.15; letter-spacing: -.026em;
  }
  .st-h3 { margin: 0 0 8px; font-size: 18.5px; font-weight: 600; line-height: 1.3; letter-spacing: -.01em; color: var(--ink); }
  .st-p { margin: 0; font-size: 16.5px; line-height: 1.65; color: var(--ink-2); text-wrap: pretty; }
  .st-small { font-size: 14px; color: var(--ink-3); }
  .st-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 28px; }
  .st-hero.is-center .st-actions, .st-head.is-center .st-actions { justify-content: center; }

  /* ── Buttons and links ─────────────────────────────────────────── */
  .st-btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 48px; padding: 0 20px;
    border-radius: 10px; border: 1px solid transparent; cursor: pointer; white-space: nowrap;
    font: inherit; font-size: 15.5px; font-weight: 600; text-decoration: none;
    transition: background .15s, border-color .15s, color .15s;
  }
  .st-btn svg { transition: transform .15s; }
  .st-btn:hover svg { transform: translateX(2px); }
  .st-btn:disabled { opacity: .55; cursor: not-allowed; }
  .st-btn-dark { background: var(--ink); color: #fff; }
  .st-btn-dark:hover:not(:disabled) { background: #262a28; }
  .st-btn-line { background: var(--card); color: var(--ink); border-color: var(--line-2); }
  .st-btn-line:hover:not(:disabled) { border-color: var(--ink); }
  .st-link {
    display: inline-flex; align-items: center; gap: 5px; font-weight: 600; color: var(--ink);
    text-decoration: underline; text-decoration-color: var(--line-2); text-underline-offset: 4px;
  }
  .st-link:hover { text-decoration-color: var(--ink); }

  /* ── Cards, lists, chips ───────────────────────────────────────── */
  .st-card { background: var(--card); border: 1px solid var(--line); border-radius: 16px; }
  .st-grid { display: grid; gap: 16px; }
  .st-grid.c2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .st-grid.c3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .st-grid.c4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .st-ticks { display: flex; flex-direction: column; gap: 10px; margin: 0; padding: 0; list-style: none; }
  .st-ticks li { display: flex; align-items: flex-start; gap: 10px; font-size: 15px; line-height: 1.5; color: var(--ink); }
  .st-ticks svg { flex-shrink: 0; margin-top: 3px; color: var(--green); }
  .st-chip { display: inline-flex; align-items: center; padding: 6px 12px; border-radius: 8px; border: 1px solid var(--line); background: var(--card); font-size: 13.5px; color: var(--ink-2); }
  .st-tag { font-size: 12.5px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; color: var(--ink-3); }

  .st-post {
    display: flex; flex-direction: column; padding: 24px; border-radius: 16px; text-decoration: none;
    background: var(--card); border: 1px solid var(--line); transition: border-color .15s, transform .2s;
  }
  .st-post:hover { border-color: var(--ink-4); transform: translateY(-2px); }
  .st-post h2, .st-post h3 { margin: 10px 0 8px; font-size: 19px; font-weight: 600; line-height: 1.3; letter-spacing: -.012em; color: var(--ink); text-wrap: balance; }
  .st-post p { flex: 1; margin: 0 0 18px; font-size: 15px; line-height: 1.6; color: var(--ink-2); }
  .st-post-meta { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 13.5px; color: var(--ink-3); }
  .st-post-meta svg { color: var(--ink-3); transition: transform .15s; }
  .st-post:hover .st-post-meta svg { transform: translate(2px, -2px); color: var(--ink); }

  .st-avatar { width: 40px; height: 40px; border-radius: 50%; flex-shrink: 0; display: flex; align-items: center; justify-content: center; background: var(--soft); border: 1px solid var(--line); font-size: 14px; font-weight: 600; color: var(--ink); }

  /* ── Long-form text: articles, product pages, legal ────────────── */
  .st-prose { font-size: 17.5px; line-height: 1.75; color: var(--ink-2); }
  .st-prose > :first-child { margin-top: 0; }
  .st-prose p { margin: 0 0 20px; }
  .st-prose h2 { margin: 52px 0 16px; font-size: clamp(23px, 2.3vw, 29px); font-weight: 600; line-height: 1.22; letter-spacing: -.022em; color: var(--ink); scroll-margin-top: 90px; text-wrap: balance; }
  .st-prose h3 { margin: 32px 0 10px; font-size: 19.5px; font-weight: 600; line-height: 1.32; letter-spacing: -.01em; color: var(--ink); scroll-margin-top: 90px; }
  /* Tailwind's reset removes list markers, so set them back explicitly. */
  .st-prose ul, .st-prose ol { margin: 0 0 22px; padding-left: 24px; }
  .st-prose ul { list-style: disc; }
  .st-prose ol { list-style: decimal; }
  .st-prose li > ul { margin: 8px 0 0; list-style: circle; }
  .st-prose li > ol { margin: 8px 0 0; }
  .st-prose li { margin-bottom: 8px; padding-left: 4px; }
  .st-prose li::marker { color: var(--ink-3); }
  .st-prose ol > li::marker { font-weight: 600; font-size: .92em; }
  .st-prose strong { font-weight: 600; color: var(--ink); }
  .st-prose a { font-weight: 500; color: var(--ink); text-decoration: underline; text-decoration-color: var(--green-line); text-underline-offset: 3px; }
  .st-prose a:hover { text-decoration-color: var(--green); }
  .st-prose blockquote { margin: 28px 0; padding: 2px 0 2px 20px; border-left: 3px solid var(--green); color: var(--ink); }
  .st-prose code { padding: 1px 6px; border-radius: 5px; border: 1px solid var(--line); background: var(--soft); font-family: ui-monospace, 'Cascadia Code', Menlo, monospace; font-size: .85em; color: var(--ink); }
  .st-prose pre { margin: 0 0 24px; padding: 18px 20px; overflow-x: auto; border-radius: 12px; background: #0d0f0e; color: #e7ebe8; }
  .st-prose pre code { padding: 0; border: 0; background: none; color: inherit; font-size: 13.5px; line-height: 1.7; }
  .st-prose table { width: 100%; margin: 0 0 28px; border-collapse: collapse; font-size: 15px; line-height: 1.5; }
  .st-prose th, .st-prose td { padding: 11px 14px; border-bottom: 1px solid var(--line); text-align: left; vertical-align: top; }
  .st-prose th { background: var(--soft); font-weight: 600; color: var(--ink); }
  .st-prose hr { margin: 44px 0; border: 0; border-top: 1px solid var(--line); }
  .st-prose img { max-width: 100%; border-radius: 12px; }

  /* ── FAQ list ──────────────────────────────────────────────────── */
  .st-faq { border-top: 1px solid var(--line); }
  .st-faq details { border-bottom: 1px solid var(--line); }
  .st-faq summary { list-style: none; display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 20px 2px; cursor: pointer; }
  .st-faq summary::-webkit-details-marker { display: none; }
  .st-faq h3 { margin: 0; font-size: 17px; font-weight: 600; line-height: 1.4; color: var(--ink); }
  .st-faq-ic { flex-shrink: 0; color: var(--ink-3); transition: transform .25s ease, color .2s; }
  .st-faq summary:hover .st-faq-ic { color: var(--ink); }
  .st-faq details[open] .st-faq-ic { transform: rotate(45deg); color: var(--ink); }
  .st-faq p { margin: 0; padding: 0 44px 22px 2px; font-size: 16px; line-height: 1.7; color: var(--ink-2); }
  @supports selector(::details-content) {
    .st-faq { interpolate-size: allow-keywords; }
    .st-faq details::details-content { height: 0; overflow: clip; transition: height .3s ease, content-visibility .3s allow-discrete; }
    .st-faq details[open]::details-content { height: auto; }
  }

  /* ── Closing call to action (dark band) ────────────────────────── */
  .st-cta { padding: 96px 0; background: #0d0f0e; text-align: center; }
  .st-cta .st-label { color: #8b918d; }
  .st-cta .st-label::before { background: #00d97e; }
  .st-cta .st-h2 { max-width: 720px; margin-left: auto; margin-right: auto; font-size: clamp(28px, 3.4vw, 42px); color: #f4f5f3; }
  .st-cta .st-p { max-width: 560px; margin: 0 auto; color: #a7ada9; }
  .st-cta .st-actions { justify-content: center; }
  .st-cta .st-btn-dark { background: #fff; color: #0d0f0e; }
  .st-cta .st-btn-dark:hover { background: #e9ebe8; }
  .st-cta .st-btn-line { background: transparent; color: #f4f5f3; border-color: #3a403d; }
  .st-cta .st-btn-line:hover { border-color: #f4f5f3; }

  /* ── Gentle reveal on scroll, CSS only ─────────────────────────── */
  @keyframes st-rise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
  @supports (animation-timeline: view()) {
    @media (prefers-reduced-motion: no-preference) {
      .st-rv { animation: st-rise linear both; animation-timeline: view(); animation-range: entry 0% entry 30%; }
    }
  }
  @media (prefers-reduced-motion: reduce) {
    html { scroll-behavior: auto; }
    .st-post, .st-btn svg, .st-faq-ic { transition: none !important; }
  }

  @media (max-width: 1080px) {
    .st-grid.c4 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (max-width: 900px) {
    .st-sec, .st-cta { padding: 72px 0; }
    .st-grid.c2, .st-grid.c3 { grid-template-columns: 1fr; }
  }
  @media (max-width: 640px) {
    .st-wrap { padding: 0 16px; }
    .st-hero { padding: 40px 0 40px; }
    .st-grid.c4 { grid-template-columns: 1fr; }
    .st-prose { font-size: 17px; }
    .st-prose table { display: block; overflow-x: auto; }
    .st-prose th, .st-prose td { min-width: 130px; }
    .st-faq p { padding-right: 8px; }
    .st-actions .st-btn { flex: 1 1 100%; }
  }
`;
