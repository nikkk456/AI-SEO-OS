/**
 * LegalLayout: shared frame and typography for the legal pages
 * (Terms & Conditions, Privacy Policy, Cancellation & Refund Policy).
 *
 * Uses the public-site kit (SitePage, Crumbs, prose styles), so the legal
 * pages look like the rest of the site.
 *
 * EDIT COMPANY DETAILS IN ONE PLACE: legalInfo.ts. These documents
 * are templates and should be reviewed by a qualified legal professional
 * before you rely on them.
 */
import { useEffect, type ReactNode } from 'react';
import { Seo } from '../../components/Seo';
import { SitePage, Crumbs, Label } from '../../components/SiteKit';
import { LEGAL } from './legalInfo';
const LEGAL_CSS = `
  .lg-wrap { max-width: 860px; }
  .lg-date { margin: 0 0 18px; font-size: 14px; color: var(--ink-3); }
  .lg-date strong { font-weight: 600; color: var(--ink-2); }
  .lg-prose { font-size: 16px; line-height: 1.75; }
  .lg-prose h2 { margin: 44px 0 14px; font-size: 21px; }
  .lg-prose h3 { margin: 26px 0 10px; font-size: 17px; }
  .lg-prose li { margin-bottom: 6px; }
  .lg-note { margin: 36px 0 0; padding: 16px 18px; border-radius: 12px; background: var(--soft); border: 1px solid var(--line); font-size: 14px; line-height: 1.6; color: var(--ink-2); }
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
  // Scroll to top on mount (defensive: the router does not always reset scroll).
  useEffect(() => { window.scrollTo(0, 0); }, []);

  return (
    <SitePage>
      <style>{LEGAL_CSS}</style>
      <Seo />
      <section className="st-hero">
        <div className="st-wrap lg-wrap">
          <Crumbs items={[{ label: 'Home', to: '/' }, { label: title }]} />
          <Label>{tag.replace(/^\/\/\s*/, '')}</Label>
          <h1 className="st-h1">{title}</h1>
          <p className="lg-date">Last updated: <strong>{LEGAL.effectiveDate}</strong></p>
          {intro && <p className="st-lead">{intro}</p>}
        </div>
      </section>
      <section className="st-sec is-tight">
        <div className="st-wrap lg-wrap">
          <div className="st-prose lg-prose">{children}</div>
        </div>
      </section>
    </SitePage>
  );
}
