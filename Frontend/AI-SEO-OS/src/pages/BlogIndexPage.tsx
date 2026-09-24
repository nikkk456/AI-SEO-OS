/**
 * /blog — the article index.
 *
 * This is the hub of the hub-and-spoke content model: it links to every post,
 * and every post links back here. That gives crawlers a single page from which
 * the entire article set is reachable in one hop, which is what gets new posts
 * discovered without waiting on a sitemap re-fetch.
 */
import { Link } from 'react-router-dom';
import { shellTheme as T } from '../components/shell';
import { SHARED_CSS, PageNav, PageFooter, SectionTag } from './_shared';
import { Seo } from '../components/Seo';
import { posts, formatDate } from '../lib/blog';

export default function BlogIndexPage() {
  const [lead, ...rest] = posts;

  return (
    <div style={{ background: T.bg, color: T.textPrimary, minHeight: '100vh', fontFamily: "'Space Grotesk', system-ui, sans-serif" }}>
      <style>{SHARED_CSS}</style>
      <Seo />
      <PageNav active="blog" />

      <main>
        {/* ── Header ─────────────────────────────────────────────── */}
        <section style={{ padding: '72px 40px 44px', maxWidth: 1160, margin: '0 auto' }}>
          <SectionTag>// FIELD NOTES</SectionTag>
          <h1 style={{ fontSize: 'clamp(34px,4.4vw,52px)', fontWeight: 700, letterSpacing: '-2px', lineHeight: 1.08, margin: '0 0 18px', color: 'var(--shell-text-strong)' }}>
            Answer Engine Optimization, tested rather than guessed
          </h1>
          <p style={{ fontSize: 17, lineHeight: 1.75, color: T.textSecondary, maxWidth: 680, margin: 0 }}>
            Most AEO writing is speculation about what AI engines might reward. These are
            notes from building an AEO platform: what we measured, what the crawlers
            actually do, and which changes moved citations.
          </p>
        </section>

        {/* ── Lead article ───────────────────────────────────────── */}
        {lead && (
          <section style={{ padding: '0 40px 40px', maxWidth: 1160, margin: '0 auto' }}>
            <Link to={`/blog/${lead.slug}`} className="pg-card" style={{ display: 'block', textDecoration: 'none', padding: 34 }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 14, flexWrap: 'wrap' }}>
                <span style={{ fontFamily: 'monospace', fontSize: 11, color: T.green, letterSpacing: '1.5px' }}>
                  {lead.category.toUpperCase()}
                </span>
                <span style={{ fontSize: 12, color: T.textFaint }}>
                  {formatDate(lead.datePublished)} · {lead.readingMinutes} min read
                </span>
              </div>
              <h2 style={{ fontSize: 'clamp(24px,3vw,34px)', fontWeight: 700, letterSpacing: '-1.1px', lineHeight: 1.2, margin: '0 0 14px', color: 'var(--shell-text-strong)' }}>
                {lead.title}
              </h2>
              <p style={{ fontSize: 15.5, lineHeight: 1.8, color: T.textSecondary, margin: '0 0 18px', maxWidth: 760 }}>
                {lead.description}
              </p>
              <span style={{ fontSize: 13.5, color: T.green, fontWeight: 600 }}>Read the article →</span>
            </Link>
          </section>
        )}

        {/* ── The rest ───────────────────────────────────────────── */}
        {rest.length > 0 && (
          <section style={{ padding: '0 40px 80px', maxWidth: 1160, margin: '0 auto' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(320px,1fr))', gap: 22 }}>
              {rest.map(post => (
                <Link key={post.slug} to={`/blog/${post.slug}`} className="pg-alt-card" style={{ display: 'block', textDecoration: 'none' }}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
                    <span style={{ fontFamily: 'monospace', fontSize: 10, color: T.green, letterSpacing: '1.4px' }}>
                      {post.category.toUpperCase()}
                    </span>
                    <span style={{ fontSize: 11.5, color: T.textFaint }}>
                      {post.readingMinutes} min read
                    </span>
                  </div>
                  <h2 style={{ fontSize: 19, fontWeight: 700, letterSpacing: '-.5px', lineHeight: 1.3, margin: '0 0 10px', color: 'var(--shell-text-strong)' }}>
                    {post.title}
                  </h2>
                  <p style={{ fontSize: 14, lineHeight: 1.75, color: T.textSecondary, margin: '0 0 14px' }}>
                    {post.description}
                  </p>
                  <span style={{ fontSize: 12, color: T.textFaint }}>{formatDate(post.datePublished)}</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {posts.length === 0 && (
          <section style={{ padding: '0 40px 100px', maxWidth: 1160, margin: '0 auto' }}>
            <p style={{ color: T.textMuted }}>No articles published yet.</p>
          </section>
        )}
      </main>

      <PageFooter />
    </div>
  );
}
