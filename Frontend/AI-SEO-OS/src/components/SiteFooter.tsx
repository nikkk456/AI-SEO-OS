/**
 * SiteFooter: footer for the redesigned public pages (pairs with SiteNav).
 *
 * The footer is the main internal-link surface, so every entry is a real
 * anchor, and the column set must keep covering the routes the prerender's
 * orphan check expects someone to link to. The company description opens with
 * the same sentence as /about: entity resolution works by corroboration, and a
 * definition that varies between pages weakens it.
 *
 * Always dark, whatever the global theme: tokens are scoped to .sf.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { BrandWordmark } from './BrandWordmark';
import { SOCIAL_LINKS, SUPPORT_EMAIL } from '../pages/_shared';
import { SITE_FONTS_IMPORT, FONT_SANS } from './siteFonts';

const COLUMNS: { title: string; links: { label: string; to: string }[] }[] = [
  {
    title: 'Product',
    links: [
      { label: 'AI Visibility Tracker', to: '/ai-visibility-tracker' },
      { label: 'AEO Platform', to: '/answer-engine-optimization-tool' },
      { label: 'Pricing', to: '/pricing' },
      { label: 'Free audit', to: '/auth?plan=free' },
    ],
  },
  {
    title: 'Compare',
    links: [
      { label: 'OPSYRA vs Profound', to: '/opsyra-vs-profound' },
      { label: 'Profound alternatives', to: '/profound-alternatives' },
      { label: 'Best AEO tools', to: '/blog/best-aeo-tools' },
      { label: 'AEO tools in India', to: '/blog/aeo-tools-india' },
    ],
  },
  {
    title: 'Learn',
    links: [
      { label: 'Blog', to: '/blog' },
      { label: 'What is AEO?', to: '/blog/what-is-answer-engine-optimization' },
      { label: 'AEO vs SEO', to: '/blog/aeo-vs-seo' },
      { label: 'Check if AI cites you', to: '/blog/how-to-check-if-ai-cites-your-site' },
      { label: 'Free AI visibility checker', to: '/blog/free-ai-visibility-checker' },
    ],
  },
  {
    title: 'Company',
    links: [
      { label: 'About', to: '/about' },
      { label: 'Contact', to: '/contact' },
    ],
  },
];

const LEGAL = [
  { label: 'Terms & Conditions', to: '/terms' },
  { label: 'Privacy Policy', to: '/privacy' },
  { label: 'Cancellation & Refund', to: '/refund-policy' },
];

/* Brand marks as inline SVG, keyed by the labels in SOCIAL_LINKS. */
const SOCIAL_ICONS: Record<string, ReactNode> = {
  LinkedIn: <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.34V9h3.42v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.45v6.29zM5.34 7.43a2.07 2.07 0 1 1 0-4.14 2.07 2.07 0 0 1 0 4.14zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z" />,
  X: <path d="M18.9 1.15h3.68l-8.04 9.19L24 22.85h-7.41l-5.8-7.58-6.64 7.58H.46l8.6-9.83L0 1.15h7.6l5.24 6.93 6.06-6.93zm-1.29 19.5h2.04L6.48 3.24H4.29l13.32 17.41z" />,
  Instagram: <path d="M12 2.16c3.2 0 3.58.01 4.85.07 1.17.05 1.8.25 2.23.41.56.22.96.48 1.38.9.42.42.68.82.9 1.38.16.42.36 1.06.41 2.23.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.05 1.17-.25 1.8-.41 2.23-.22.56-.48.96-.9 1.38-.42.42-.82.68-1.38.9-.42.16-1.06.36-2.23.41-1.27.06-1.65.07-4.85.07s-3.58-.01-4.85-.07c-1.17-.05-1.8-.25-2.23-.41a3.72 3.72 0 0 1-1.38-.9 3.72 3.72 0 0 1-.9-1.38c-.16-.42-.36-1.06-.41-2.23C2.17 15.58 2.16 15.2 2.16 12s.01-3.58.07-4.85c.05-1.17.25-1.8.41-2.23.22-.56.48-.96.9-1.38.42-.42.82-.68 1.38-.9.42-.16 1.06-.36 2.23-.41C8.42 2.17 8.8 2.16 12 2.16zm0 1.95c-3.15 0-3.52.01-4.76.07-1.15.05-1.77.24-2.19.41-.55.21-.94.47-1.35.88-.41.41-.67.8-.88 1.35-.16.42-.36 1.04-.41 2.19-.06 1.24-.07 1.61-.07 4.76s.01 3.52.07 4.76c.05 1.15.25 1.77.41 2.19.21.55.47.94.88 1.35.41.41.8.67 1.35.88.42.16 1.04.36 2.19.41 1.24.06 1.61.07 4.76.07s3.52-.01 4.76-.07c1.15-.05 1.77-.25 2.19-.41.55-.21.94-.47 1.35-.88.41-.41.67-.8.88-1.35.16-.42.36-1.04.41-2.19.06-1.24.07-1.61.07-4.76s-.01-3.52-.07-4.76c-.05-1.15-.25-1.77-.41-2.19a3.63 3.63 0 0 0-.88-1.35 3.63 3.63 0 0 0-1.35-.88c-.42-.16-1.04-.36-2.19-.41-1.24-.06-1.61-.07-4.76-.07zm0 3.32a4.57 4.57 0 1 1 0 9.14 4.57 4.57 0 0 1 0-9.14zm0 7.54a2.97 2.97 0 1 0 0-5.94 2.97 2.97 0 0 0 0 5.94zm5.82-7.74a1.07 1.07 0 1 1-2.14 0 1.07 1.07 0 0 1 2.14 0z" />,
  Facebook: <path d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07c0 6.03 4.39 11.03 10.13 11.93v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.69.24 2.69.24v2.97h-1.52c-1.49 0-1.96.93-1.96 1.89v2.25h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07z" />,
};

const CSS = `
  ${SITE_FONTS_IMPORT}

  .sf {
    --brand-wordmark-main: #f4f5f3;
    position: relative; overflow: hidden; background: #0d0f0e; color: #a7ada9;
    border-top: 1px solid #1f2321; font-family: ${FONT_SANS};
  }
  .sf .brand-logo { filter: invert(1) hue-rotate(180deg) brightness(1.12) saturate(1.15) !important; }
  .sf-in { max-width: 1200px; margin: 0 auto; padding: 72px 24px 0; }
  .sf-top { display: grid; grid-template-columns: minmax(240px, 1.2fr) 3fr; gap: 56px; }
  .sf-brand { display: inline-flex; align-items: center; gap: 10px; margin-bottom: 16px; text-decoration: none; }
  .sf-about { margin: 0 0 22px; max-width: 320px; font-size: 14.5px; line-height: 1.7; color: #a7ada9; }
  .sf-social { display: flex; gap: 8px; }
  .sf-social a {
    width: 36px; height: 36px; border-radius: 9px; display: flex; align-items: center; justify-content: center;
    color: #a7ada9; border: 1px solid #262a28; transition: color .15s, border-color .15s;
  }
  .sf-social a:hover { color: #fff; border-color: #4a504d; }
  .sf-social svg { width: 15px; height: 15px; fill: currentColor; }
  .sf-cols { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 28px; }
  .sf-col-title { margin: 0 0 16px; font-size: 13px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; color: #6f7672; }
  .sf-col a { display: block; width: fit-content; margin-bottom: 12px; font-size: 14.5px; color: #c9cec9; text-decoration: none; transition: color .15s; }
  .sf-col a:hover { color: #fff; }
  .sf-mail { display: inline-flex !important; align-items: center; gap: 4px; }
  .sf-bottom {
    display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;
    margin-top: 64px; padding: 22px 0; border-top: 1px solid #1f2321; font-size: 13px; color: #6f7672;
  }
  .sf-legal { display: flex; flex-wrap: wrap; gap: 6px 22px; }
  .sf-legal a { color: #8b918d; text-decoration: none; }
  .sf-legal a:hover { color: #fff; }
  .sf-giant {
    margin: 4px 0 -0.16em; text-align: center; user-select: none; pointer-events: none;
    font-family: 'Poppins', ${FONT_SANS}; font-weight: 600; letter-spacing: -.04em; line-height: .8;
    font-size: clamp(80px, 20vw, 290px); color: #161a18;
  }
  .sf a:focus-visible { outline: 2px solid #00d97e; outline-offset: 2px; border-radius: 4px; }
  @media (max-width: 900px) {
    .sf-top { grid-template-columns: 1fr; gap: 44px; }
    .sf-cols { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 32px 20px; }
  }
  @media (max-width: 420px) { .sf-in { padding: 56px 16px 0; } }
`;

export function SiteFooter() {
  return (
    <footer className="sf">
      <style>{CSS}</style>
      <div className="sf-in">
        <div className="sf-top">
          <div>
            <Link to="/" aria-label="OPSYRA home" className="sf-brand">
              <BrandLogo size={28} />
              <BrandWordmark size={16} />
            </Link>
            <p className="sf-about">
              OPSYRA is an AI SEO and Answer Engine Optimization (AEO) platform. It helps businesses get
              mentioned in the answers ChatGPT, Gemini and Perplexity give their customers. Built in India.
            </p>
            <div className="sf-social">
              {SOCIAL_LINKS.map(s => (
                <a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer" aria-label={`OPSYRA on ${s.label}`} title={s.label}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">{SOCIAL_ICONS[s.label]}</svg>
                </a>
              ))}
            </div>
          </div>

          <div className="sf-cols">
            {COLUMNS.map(col => (
              <div key={col.title} className="sf-col">
                <p className="sf-col-title">{col.title}</p>
                {col.links.map(l => <Link key={l.to} to={l.to}>{l.label}</Link>)}
                {col.title === 'Company' && (
                  <a className="sf-mail" href={`mailto:${SUPPORT_EMAIL}`}>
                    {SUPPORT_EMAIL} <ArrowUpRight size={13} />
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="sf-bottom">
          <span>© 2026 OPSYRA. All rights reserved.</span>
          <nav className="sf-legal" aria-label="Legal">
            {LEGAL.map(l => <Link key={l.to} to={l.to}>{l.label}</Link>)}
          </nav>
        </div>
        <div className="sf-giant" aria-hidden="true">OPSYRA</div>
      </div>
    </footer>
  );
}
