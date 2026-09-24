/**
 * /blog/:slug — a single article.
 *
 * AEO specifics baked into this template:
 *  - The <h1> is the article title and appears exactly once.
 *  - Headings render with stable id anchors so answer engines can deep-link a
 *    passage, and so our own "citable block" scoring has something to point at.
 *  - The byline is a real visible line, not just schema. Author signals only
 *    count when a human can see them too.
 *  - Related links sit at the foot of every post, so no article is a dead end
 *    in the internal link graph.
 */
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Link, useParams } from 'react-router-dom';
import { shellTheme as T } from '../components/shell';
import { SHARED_CSS, PageNav, PageFooter } from './_shared';
import { Seo } from '../components/Seo';
import { getPost, relatedPosts, formatDate } from '../lib/blog';
import { seoFor } from '../lib/seoRoutes';
import { authorByName } from '../lib/authors';

const ARTICLE_CSS = `
  .ar-prose { max-width: 760px; }
  .ar-prose p, .ar-prose li {
    font-size: 16.5px; line-height: 1.85; color: var(--shell-text-secondary); margin: 0 0 18px;
  }
  .ar-prose h2 {
    font-size: 27px; font-weight: 700; letter-spacing: -.9px; margin: 52px 0 16px;
    color: var(--shell-text-strong); scroll-margin-top: 80px; line-height: 1.25;
  }
  .ar-prose h3 {
    font-size: 19.5px; font-weight: 600; margin: 34px 0 12px;
    color: var(--shell-text-primary); scroll-margin-top: 80px; line-height: 1.35;
  }
  .ar-prose ul, .ar-prose ol { margin: 0 0 20px; padding-left: 24px; }
  .ar-prose li { margin-bottom: 9px; }
  .ar-prose strong { color: var(--shell-text-primary); font-weight: 600; }
  .ar-prose a { color: var(--shell-green); text-decoration: none; }
  .ar-prose a:hover { text-decoration: underline; }
  .ar-prose blockquote {
    margin: 26px 0; padding: 4px 0 4px 20px;
    border-left: 3px solid var(--lp-green-line); color: var(--shell-text-primary);
  }
  .ar-prose blockquote p { margin-bottom: 8px; font-size: 17px; }
  .ar-prose code {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13.5px;
    background: var(--shell-bg-elevated); border: 1px solid var(--shell-border);
    border-radius: 5px; padding: 2px 6px; color: var(--shell-text-primary);
  }
  .ar-prose pre {
    background: var(--shell-bg-elevated); border: 1px solid var(--shell-border);
    border-radius: 12px; padding: 18px 20px; overflow-x: auto; margin: 0 0 22px;
  }
  .ar-prose pre code { background: none; border: none; padding: 0; font-size: 13px; line-height: 1.7; }
  .ar-prose table { width: 100%; border-collapse: collapse; margin: 0 0 24px; font-size: 14.5px; }
  .ar-prose th, .ar-prose td {
    border: 1px solid var(--shell-border); padding: 10px 13px; text-align: left;
    color: var(--shell-text-secondary);
  }
  .ar-prose th { background: var(--shell-bg-elevated); color: var(--shell-text-primary); font-weight: 600; }
  .ar-prose hr { border: none; border-top: 1px solid var(--shell-border); margin: 44px 0; }
  @media (max-width: 720px) {
    .ar-prose p, .ar-prose li { font-size: 16px; }
    .ar-prose h2 { font-size: 23px; }
  }
`;

/** Turn heading text into a stable, linkable id. */
function slugifyHeading(children: React.ReactNode): string {
  const text = Array.isArray(children) ? children.join('') : String(children ?? '');
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

export default function BlogPostPage() {
  const { slug } = useParams<{ slug: string }>();
  const post = slug ? getPost(slug) : undefined;

  if (!post) {
    return (
      <div style={{ background: T.bg, color: T.textPrimary, minHeight: '100vh', fontFamily: "'Space Grotesk', system-ui, sans-serif" }}>
        <style>{SHARED_CSS}</style>
        <PageNav active="blog" />
        <main style={{ padding: '100px 40px', maxWidth: 760, margin: '0 auto' }}>
          <h1 style={{ fontSize: 30, fontWeight: 700, color: 'var(--shell-text-strong)', margin: '0 0 14px' }}>
            Article not found
          </h1>
          <p style={{ color: T.textSecondary, marginBottom: 22 }}>
            That article does not exist or has been unpublished.
          </p>
          <Link to="/blog" className="pg-cta" style={{ padding: '10px 22px', fontSize: 14, borderRadius: 8 }}>
            Back to the blog
          </Link>
        </main>
        <PageFooter />
      </div>
    );
  }

  const related = relatedPosts(post);
  const author = authorByName(post.author);
  const meta = seoFor(`/blog/${post.slug}`);

  return (
    <div style={{ background: T.bg, color: T.textPrimary, minHeight: '100vh', fontFamily: "'Space Grotesk', system-ui, sans-serif" }}>
      <style>{SHARED_CSS}{ARTICLE_CSS}</style>
      <Seo meta={meta} />
      <PageNav active="blog" />

      <main>
        <article style={{ padding: '58px 40px 40px', maxWidth: 1160, margin: '0 auto' }}>
          {/* Visible breadcrumb — mirrors the BreadcrumbList schema. */}
          <nav aria-label="Breadcrumb" style={{ fontSize: 12.5, color: T.textFaint, marginBottom: 26 }}>
            <Link to="/" className="pg-link">Home</Link>
            <span style={{ margin: '0 8px' }}>/</span>
            <Link to="/blog" className="pg-link">Blog</Link>
            <span style={{ margin: '0 8px' }}>/</span>
            <span>{post.category}</span>
          </nav>

          <header style={{ maxWidth: 760, marginBottom: 38 }}>
            <div style={{ fontFamily: 'monospace', fontSize: 11, color: T.green, letterSpacing: '2px', marginBottom: 16 }}>
              {post.category.toUpperCase()}
            </div>
            <h1 style={{ fontSize: 'clamp(31px,4.2vw,46px)', fontWeight: 700, letterSpacing: '-1.7px', lineHeight: 1.12, margin: '0 0 20px', color: 'var(--shell-text-strong)' }}>
              {post.title}
            </h1>
            <p style={{ fontSize: 18, lineHeight: 1.72, color: T.textSecondary, margin: '0 0 26px' }}>
              {post.description}
            </p>

            {/* Author byline: a real, visible E-E-A-T signal, not schema-only. */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', paddingTop: 20, borderTop: `1px solid ${T.border}` }}>
              <div style={{
                width: 38, height: 38, borderRadius: '50%', flexShrink: 0,
                background: 'var(--lp-green-tint-md)', border: `1px solid ${T.border}`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 14, fontWeight: 700, color: T.green,
              }}>
                {author?.initials ?? post.author.split(' ').map(n => n[0]).join('').slice(0, 2)}
              </div>
              <div style={{ fontSize: 13.5, color: T.textSecondary, lineHeight: 1.5 }}>
                {author
                  ? <Link to={`/authors/${author.slug}`} className="pg-link" style={{ fontWeight: 600 }}>{post.author}</Link>
                  : <span style={{ fontWeight: 600, color: T.textPrimary }}>{post.author}</span>}
                {author && <span style={{ color: T.textFaint }}> · {author.role}</span>}
                <div style={{ fontSize: 12.5, color: T.textFaint }}>
                  <time dateTime={post.datePublished}>{formatDate(post.datePublished)}</time>
                  {post.dateModified !== post.datePublished && (
                    <> · Updated <time dateTime={post.dateModified}>{formatDate(post.dateModified)}</time></>
                  )}
                  {' '}· {post.readingMinutes} min read
                </div>
              </div>
            </div>
          </header>

          <div className="ar-prose">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                h2: ({ children }) => <h2 id={slugifyHeading(children)}>{children}</h2>,
                h3: ({ children }) => <h3 id={slugifyHeading(children)}>{children}</h3>,
                // Outbound links open in a new tab and carry rel hygiene;
                // internal ones stay in the SPA via <Link>.
                a: ({ href, children }) => {
                  const url = href ?? '';
                  if (url.startsWith('/')) return <Link to={url}>{children}</Link>;
                  return <a href={url} target="_blank" rel="noopener">{children}</a>;
                },
              }}
            >
              {post.body}
            </ReactMarkdown>
          </div>

          {/* ── Conversion block ────────────────────────────────── */}
          <aside className="pg-card" style={{ maxWidth: 760, marginTop: 54, padding: 30 }}>
            <h2 style={{ fontSize: 21, fontWeight: 700, margin: '0 0 12px', color: 'var(--shell-text-strong)', letterSpacing: '-.6px' }}>
              See whether AI engines actually cite your site
            </h2>
            <p style={{ fontSize: 14.5, lineHeight: 1.8, color: T.textSecondary, margin: '0 0 20px' }}>
              OPSYRA runs a panel of real buyer queries against ChatGPT search and Perplexity,
              records who gets cited instead of you, and turns the gap into a publishing plan.
            </p>
            <Link to="/auth" className="pg-cta" style={{ padding: '11px 24px', fontSize: 14, borderRadius: 8 }}>
              Run a free audit
            </Link>
          </aside>
        </article>

        {/* ── Related ────────────────────────────────────────────── */}
        {related.length > 0 && (
          <section style={{ padding: '20px 40px 80px', maxWidth: 1160, margin: '0 auto' }}>
            <div style={{ fontFamily: 'monospace', fontSize: 11, color: T.green, letterSpacing: '2px', marginBottom: 20 }}>
              // KEEP READING
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: 20 }}>
              {related.map(r => (
                <Link key={r.slug} to={`/blog/${r.slug}`} className="pg-alt-card" style={{ display: 'block', textDecoration: 'none' }}>
                  <div style={{ fontFamily: 'monospace', fontSize: 10, color: T.green, letterSpacing: '1.4px', marginBottom: 10 }}>
                    {r.category.toUpperCase()}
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
