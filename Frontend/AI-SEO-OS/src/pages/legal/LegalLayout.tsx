/**
 * LegalLayout — shared chrome + typography for the legal pages
 * (Terms & Conditions, Privacy Policy, Cancellation & Refund Policy).
 *
 * Reuses the public-site theme: SHARED_CSS tokens, PageNav, PageFooter and the
 * SectionTag label, so legal pages look identical to /pricing and /contact in
 * both dark and light mode.
 *
 * ───────────────────────────────────────────────────────────────────────────
 *  ⚠️  EDIT COMPANY DETAILS IN ONE PLACE → the LEGAL object below.
 *      Items in [brackets] MUST be filled with your real registered details
 *      before going live. These templates are a strong starting point but
 *      should be reviewed by a qualified legal professional for your business.
 * ───────────────────────────────────────────────────────────────────────────
 */
import { useEffect, type ReactNode } from 'react';
import { shellTheme as T } from '../../components/shell';
import { SHARED_CSS, PageNav, PageFooter, SectionTag, SUPPORT_EMAIL } from '../_shared';
import { Reveal, REVEAL_CSS } from '../../lib/anim';
import { Seo } from '../../components/Seo';

/* ── Company / legal config — single source of truth ──────────────────────── */
export const LEGAL = {
  brand: 'OPSYRA',
  /** Registered legal entity name (e.g. "Opsyra Technologies Pvt. Ltd."). */
  entity: 'OPSYRA',                         // TODO: replace with registered legal name
  /** Registered place of business — required by Razorpay & IT Rules. */
  address: '57A near chetna hospital rajeev colony, Gurgaon, Haryana 122001', // TODO
  email: SUPPORT_EMAIL,
  /** Person/role handling grievances (IT Rules, 2011 / DPDP). */
  grievanceOfficer: 'Nikhil Mishra', // TODO
  jurisdiction: 'India',
  /** City whose courts have exclusive jurisdiction. */
  governingCity: 'Gurgaon, Haryana',           // TODO
  site: 'https://opsyra.in',
  effectiveDate: '19 June 2026',
} as const;

export const LEGAL_CSS = `
  ${REVEAL_CSS}
  .lg-prose { max-width: 820px; margin: 0 auto; }
  .lg-prose p,
  .lg-prose li {
    font-size: 15px; line-height: 1.85; color: var(--shell-text-secondary); margin: 0 0 14px;
  }
  .lg-prose h2 {
    font-size: 21px; font-weight: 700; letter-spacing: -.4px; margin: 44px 0 14px;
    color: var(--shell-text-strong); scroll-margin-top: 80px;
  }
  .lg-prose h3 {
    font-size: 16px; font-weight: 600; margin: 26px 0 10px; color: var(--shell-text-primary);
  }
  .lg-prose ul { margin: 0 0 18px; padding-left: 22px; }
  .lg-prose li { margin-bottom: 7px; }
  .lg-prose strong { color: var(--shell-text-primary); font-weight: 600; }
  .lg-prose a { color: var(--shell-green); text-decoration: none; }
  .lg-prose a:hover { text-decoration: underline; }
  .lg-prose hr { border: none; border-top: 1px solid var(--shell-border); margin: 40px 0; }
  .lg-note {
    border: 1px solid var(--shell-border); border-radius: 12px; padding: 16px 18px;
    background: var(--shell-bg-elevated); margin: 18px 0; font-size: 13.5px; line-height: 1.7;
    color: var(--shell-text-secondary);
  }
`;

export function LegalLayout({
  tag,
  title,
  intro,
  children,
}: {
  tag: string;
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  // Scroll to top on mount (defensive — router does not always reset scroll).
  useEffect(() => { window.scrollTo(0, 0); }, []);

  return (
    <div style={{ background: T.bg, color: T.textPrimary, minHeight: '100vh', fontFamily: "'Space Grotesk', system-ui, sans-serif" }}>
      <style>{SHARED_CSS + LEGAL_CSS}</style>
      <Seo />
      <PageNav />

      <section style={{ padding: '72px 28px 80px' }}>
        <div style={{ maxWidth: 820, margin: '0 auto' }}>
          <Reveal dir="up">
            <SectionTag>{tag}</SectionTag>
            <h1 style={{ fontSize: 'clamp(30px, 4.5vw, 46px)', fontWeight: 800, letterSpacing: '-1.6px', margin: '0 0 14px', lineHeight: 1.08, color: T.textStrong }}>
              {title}
            </h1>
            <p style={{ fontSize: 13.5, color: T.textMuted, margin: '0 0 6px' }}>
              Last updated: <strong style={{ color: T.textSecondary }}>{LEGAL.effectiveDate}</strong>
            </p>
            {intro && (
              <p style={{ fontSize: 15.5, color: T.textSecondary, lineHeight: 1.8, margin: '18px 0 0', maxWidth: 760 }}>
                {intro}
              </p>
            )}
          </Reveal>

          {/* Rendered directly (no Reveal): a legal document is far taller than
              the viewport, and Reveal's IntersectionObserver threshold can never
              be met by such a tall element — it would stay at opacity:0 forever. */}
          <div className="lg-prose" style={{ marginTop: 40 }}>
            {children}
          </div>
        </div>
      </section>

      <PageFooter />
    </div>
  );
}
