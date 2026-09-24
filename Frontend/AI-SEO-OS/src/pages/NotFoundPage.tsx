/**
 * 404 — prerendered to dist/404.html and served by nginx with a real 404 status.
 *
 * Until now every unknown path returned HTTP 200 with the SPA shell, because
 * the nginx fallback answers anything with index.html. That creates unlimited
 * soft-404 crawl space: a crawler that stumbles on a bad link finds an endless
 * supply of distinct URLs that all return "success", and burns crawl budget on
 * them instead of on real pages.
 */
import { Link } from 'react-router-dom';
import { shellTheme as T } from '../components/shell';
import { SHARED_CSS, PageNav, PageFooter, SectionTag } from './_shared';

export default function NotFoundPage() {
  return (
    <div style={{ background: T.bg, color: T.textPrimary, minHeight: '100vh', fontFamily: "'Space Grotesk', system-ui, sans-serif" }}>
      <style>{SHARED_CSS}</style>
      <PageNav />

      <main style={{ padding: '90px 40px 110px', maxWidth: 760, margin: '0 auto' }}>
        <SectionTag>// 404</SectionTag>
        <h1 style={{ fontSize: 'clamp(30px,4vw,44px)', fontWeight: 700, letterSpacing: '-1.6px', lineHeight: 1.12, margin: '0 0 18px', color: 'var(--shell-text-strong)' }}>
          That page does not exist
        </h1>
        <p style={{ fontSize: 16.5, lineHeight: 1.8, color: T.textSecondary, margin: '0 0 30px' }}>
          The link may be out of date, or the page may have moved. Here is where most
          people are heading:
        </p>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 40 }}>
          <Link to="/" className="pg-cta" style={{ padding: '11px 24px', fontSize: 14, borderRadius: 8 }}>
            Home
          </Link>
          <Link to="/blog" className="pg-ghost" style={{ padding: '11px 24px', fontSize: 14, borderRadius: 8 }}>
            Blog
          </Link>
          <Link to="/pricing" className="pg-ghost" style={{ padding: '11px 24px', fontSize: 14, borderRadius: 8 }}>
            Pricing
          </Link>
          <Link to="/answer-engine-optimization-tool" className="pg-ghost" style={{ padding: '11px 24px', fontSize: 14, borderRadius: 8 }}>
            What is AEO?
          </Link>
        </div>
      </main>

      <PageFooter />
    </div>
  );
}
