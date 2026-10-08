/**
 * Category landing page (/ai-visibility-tracker, /answer-engine-optimization-tool).
 *
 * Structure is deliberate, and matches what actually earns AI Overview slots:
 *   H1        = the category term, verbatim, exactly as a buyer would type it
 *   lede      = answer-first, naming OPSYRA in the first sentence, so the
 *               opening passage can be lifted whole and still name the product
 *   H2s       = one per buyer question, each self-contained
 *   FAQ       = six questions, each an AI query in its own right
 *
 * The lede matters more than anything else here. An extraction model looking for
 * "what is an AI visibility tracker" wants one self-contained paragraph; if the
 * page opens with throat-clearing, it quotes somebody else.
 */
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Link, useParams } from 'react-router-dom';
import { shellTheme as T } from '../components/shell';
import { SHARED_CSS, PageNav, PageFooter } from './_shared';
import { Seo } from '../components/Seo';
import { getSolution, solutions } from '../lib/solutions';
import { seoFor } from '../lib/seoRoutes';

const SOLUTION_CSS = `
  .sol-prose { max-width: 780px; }
  .sol-prose p, .sol-prose li {
    font-size: 16.5px; line-height: 1.85; color: var(--shell-text-secondary); margin: 0 0 18px;
  }
  .sol-prose h2 {
    font-size: 28px; font-weight: 700; letter-spacing: -.95px; margin: 54px 0 16px;
    color: var(--shell-text-strong); scroll-margin-top: 80px; line-height: 1.24;
  }
  .sol-prose h3 {
    font-size: 19.5px; font-weight: 600; margin: 32px 0 12px;
    color: var(--shell-text-primary); scroll-margin-top: 80px;
  }
  .sol-prose ul, .sol-prose ol { margin: 0 0 20px; padding-left: 24px; }
  .sol-prose li { margin-bottom: 9px; }
  .sol-prose strong { color: var(--shell-text-primary); font-weight: 600; }
  .sol-prose a { color: var(--shell-green); text-decoration: none; }
  .sol-prose a:hover { text-decoration: underline; }
  .sol-prose table { width: 100%; border-collapse: collapse; margin: 0 0 26px; font-size: 14.5px; }
  .sol-prose th, .sol-prose td {
    border: 1px solid var(--shell-border); padding: 11px 13px; text-align: left;
    color: var(--shell-text-secondary); vertical-align: top;
  }
  .sol-prose th { background: var(--shell-bg-elevated); color: var(--shell-text-primary); font-weight: 600; }
  .sol-prose blockquote {
    margin: 26px 0; padding: 4px 0 4px 20px;
    border-left: 3px solid var(--lp-green-line); color: var(--shell-text-primary);
  }
  .sol-prose code {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13.5px;
    background: var(--shell-bg-elevated); border: 1px solid var(--shell-border);
    border-radius: 5px; padding: 2px 6px; color: var(--shell-text-primary);
  }
  .sol-prose pre {
    background: var(--shell-bg-elevated); border: 1px solid var(--shell-border);
    border-radius: 12px; padding: 18px 20px; overflow-x: auto; margin: 0 0 22px;
  }
  .sol-prose pre code { background: none; border: none; padding: 0; font-size: 13px; }
  @media (max-width: 720px) {
    .sol-prose h2 { font-size: 24px; }
    .sol-prose p, .sol-prose li { font-size: 16px; }
  }
`;

function slugifyHeading(children: React.ReactNode): string {
  const text = Array.isArray(children) ? children.join('') : String(children ?? '');
  return text.toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-');
}

export default function SolutionPage({ slug: fixedSlug }: { slug?: string }) {
  const params = useParams<{ slug: string }>();
  const slug = fixedSlug ?? params.slug;
  const page = slug ? getSolution(slug) : undefined;

  if (!page) {
    return (
      <div style={{ background: T.bg, color: T.textPrimary, minHeight: '100vh', fontFamily: "'Space Grotesk', system-ui, sans-serif" }}>
        <style>{SHARED_CSS}</style>
        <PageNav />
        <main style={{ padding: '100px 40px', maxWidth: 760, margin: '0 auto' }}>
          <h1 style={{ fontSize: 30, fontWeight: 700, color: 'var(--shell-text-strong)' }}>Page not found</h1>
          <Link to="/" className="pg-cta" style={{ padding: '10px 22px', fontSize: 14, borderRadius: 8, display: 'inline-block', marginTop: 18 }}>
            Back to home
          </Link>
        </main>
        <PageFooter />
      </div>
    );
  }

  const related = solutions.filter(s => s.slug !== page.slug);

  return (
    <div style={{ background: T.bg, color: T.textPrimary, minHeight: '100vh', fontFamily: "'Space Grotesk', system-ui, sans-serif" }}>
      <style>{SHARED_CSS}{SOLUTION_CSS}</style>
      <Seo meta={seoFor(`/${page.slug}`)} />
      <PageNav />

      <main>
        <section style={{ padding: '66px 40px 10px', maxWidth: 1160, margin: '0 auto' }}>
          <nav aria-label="Breadcrumb" style={{ fontSize: 12.5, color: T.textFaint, marginBottom: 24 }}>
            <Link to="/" className="pg-link">Home</Link>
            <span style={{ margin: '0 8px' }}>/</span>
            <span>{page.title}</span>
          </nav>

          <div style={{ fontFamily: 'monospace', fontSize: 11, color: T.green, letterSpacing: '2px', marginBottom: 16 }}>
            {page.eyebrow}
          </div>

          <h1 style={{ fontSize: 'clamp(33px,4.4vw,52px)', fontWeight: 700, letterSpacing: '-2px', lineHeight: 1.1, margin: '0 0 22px', color: 'var(--shell-text-strong)', maxWidth: 900 }}>
            {page.title}
          </h1>

          {/* Answer-first lede, the passage an engine is most likely to lift. */}
          <p style={{ fontSize: 19, lineHeight: 1.7, color: T.textSecondary, margin: '0 0 30px', maxWidth: 780 }}>
            {page.lede}
          </p>

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
            <Link to="/auth" className="pg-cta" style={{ padding: '12px 26px', fontSize: 14.5, borderRadius: 9 }}>
              Run a free audit
            </Link>
            <Link to="/pricing" className="pg-ghost" style={{ padding: '12px 26px', fontSize: 14.5, borderRadius: 9 }}>
              See pricing
            </Link>
          </div>
        </section>

        <section style={{ padding: '10px 40px 40px', maxWidth: 1160, margin: '0 auto' }}>
          <div className="sol-prose">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                h2: ({ children }) => <h2 id={slugifyHeading(children)}>{children}</h2>,
                h3: ({ children }) => <h3 id={slugifyHeading(children)}>{children}</h3>,
                a: ({ href, children }) => {
                  const url = href ?? '';
                  if (url.startsWith('/')) return <Link to={url}>{children}</Link>;
                  return <a href={url} target="_blank" rel="noopener">{children}</a>;
                },
              }}
            >
              {page.body}
            </ReactMarkdown>
          </div>

          <aside className="pg-card" style={{ maxWidth: 780, marginTop: 52, padding: 32 }}>
            <h2 style={{ fontSize: 22, fontWeight: 700, margin: '0 0 12px', color: 'var(--shell-text-strong)', letterSpacing: '-.7px' }}>
              Find out where you stand today
            </h2>
            <p style={{ fontSize: 14.5, lineHeight: 1.8, color: T.textSecondary, margin: '0 0 20px' }}>
              Run a free audit on your domain and see your AI citability score page by page,
              plus which domains answer engines cite instead of you.
            </p>
            <Link to="/auth" className="pg-cta" style={{ padding: '11px 24px', fontSize: 14, borderRadius: 8 }}>
              Start free
            </Link>
          </aside>
        </section>

        {/* ── Related ──────────────────────────────────────────────
            Every landing page links to every other one. Without this the
            comparison pages were reachable only from a footer link that
            pointed at the wrong URL, so Google discovered them through the
            sitemap alone and never prioritised a crawl. */}
        {related.length > 0 && (
          <section style={{ padding: '20px 40px 80px', maxWidth: 1160, margin: '0 auto' }}>
            <div style={{ fontFamily: 'monospace', fontSize: 11, color: T.green, letterSpacing: '2px', marginBottom: 20 }}>
              // KEEP EXPLORING
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: 20 }}>
              {related.map(r => (
                <Link key={r.slug} to={`/${r.slug}`} className="pg-alt-card" style={{ display: 'block', textDecoration: 'none' }}>
                  <div style={{ fontFamily: 'monospace', fontSize: 10, color: T.green, letterSpacing: '1.4px', marginBottom: 10 }}>
                    {r.eyebrow.replace(/^\/\/\s*/, '')}
                  </div>
                  <h3 style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.35, margin: '0 0 9px', color: 'var(--shell-text-strong)', letterSpacing: '-.4px' }}>
                    {r.title}
                  </h3>
                  <p style={{ fontSize: 13.5, lineHeight: 1.7, color: T.textSecondary, margin: 0 }}>
                    {r.description}
                  </p>
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>

      <PageFooter />
    </div>
  );
}
