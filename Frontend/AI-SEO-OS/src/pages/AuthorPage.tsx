/**
 * /authors/:slug — an author entity page.
 *
 * Every article's byline and every BlogPosting `author` node points at one of
 * these. The page exists so that attribution resolves to a real person with a
 * role, stated expertise and an external profile that corroborates them —
 * which is what makes a claim from this site safe for an answer engine to
 * repeat, and what earns the 10 byline points in our own citability model.
 *
 * People live in src/lib/authors.ts; this file only renders them.
 */
import { Link, useParams } from 'react-router-dom';
import { shellTheme as T } from '../components/shell';
import { SHARED_CSS, PageNav, PageFooter, SectionTag } from './_shared';
import { Seo } from '../components/Seo';
import { posts, formatDate } from '../lib/blog';
import { getAuthor } from '../lib/authors';
import { seoFor } from '../lib/seoRoutes';

const AUTHOR_CSS = `
  .au-prose { max-width: 760px; }
  .au-prose p { font-size: 16.5px; line-height: 1.85; color: var(--shell-text-secondary); margin: 0 0 18px; }
  .au-prose a { color: var(--shell-green); text-decoration: none; }
  .au-prose a:hover { text-decoration: underline; }
  .au-prose strong { color: var(--shell-text-primary); font-weight: 600; }
  .au-h2 {
    font-size: 21px; font-weight: 700; letter-spacing: -.6px; margin: 44px 0 16px;
    color: var(--shell-text-strong); scroll-margin-top: 80px;
  }
  .au-chip {
    display: inline-block; font-size: 13px; padding: 7px 14px; border-radius: 999px;
    background: var(--lp-green-tint); border: 1px solid var(--lp-green-border);
    color: var(--shell-text-primary); margin: 0 8px 9px 0;
  }
  .au-stat { display: flex; gap: 34px; flex-wrap: wrap; }
`;

export default function AuthorPage({ slug: fixedSlug }: { slug?: string }) {
  const params = useParams<{ slug: string }>();
  const slug = fixedSlug ?? params.slug;
  const author = slug ? getAuthor(slug) : undefined;

  if (!author) {
    return (
      <div style={{ background: T.bg, color: T.textPrimary, minHeight: '100vh', fontFamily: "'Space Grotesk', system-ui, sans-serif" }}>
        <style>{SHARED_CSS}</style>
        <PageNav />
        <main style={{ padding: '100px 40px', maxWidth: 760, margin: '0 auto' }}>
          <h1 style={{ fontSize: 30, fontWeight: 700, color: 'var(--shell-text-strong)' }}>Author not found</h1>
          <Link to="/about" className="pg-cta" style={{ padding: '10px 22px', fontSize: 14, borderRadius: 8, display: 'inline-block', marginTop: 18 }}>
            About OPSYRA
          </Link>
        </main>
        <PageFooter />
      </div>
    );
  }

  const written = posts.filter(p => p.author === author.name);

  return (
    <div style={{ background: T.bg, color: T.textPrimary, minHeight: '100vh', fontFamily: "'Space Grotesk', system-ui, sans-serif" }}>
      <style>{SHARED_CSS}{AUTHOR_CSS}</style>
      <Seo meta={seoFor(`/authors/${author.slug}`)} />
      <PageNav />

      <main style={{ padding: '62px 40px 80px', maxWidth: 1160, margin: '0 auto' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 12.5, color: T.textFaint, marginBottom: 24 }}>
          <Link to="/" className="pg-link">Home</Link>
          <span style={{ margin: '0 8px' }}>/</span>
          <Link to="/about" className="pg-link">About</Link>
          <span style={{ margin: '0 8px' }}>/</span>
          <span>{author.name}</span>
        </nav>

        <SectionTag>// AUTHOR</SectionTag>

        {/* ── Identity ─────────────────────────────────────────────── */}
        <div style={{ display: 'flex', gap: 22, alignItems: 'center', flexWrap: 'wrap', marginBottom: 26 }}>
          <div style={{
            width: 78, height: 78, borderRadius: '50%', flexShrink: 0,
            background: 'var(--lp-green-tint-md)', border: `1px solid ${T.border}`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 26, fontWeight: 700, color: T.green,
          }}>
            {author.initials}
          </div>
          <div>
            <h1 style={{ fontSize: 'clamp(30px,3.6vw,42px)', fontWeight: 700, letterSpacing: '-1.6px', lineHeight: 1.1, margin: '0 0 7px', color: 'var(--shell-text-strong)' }}>
              {author.name}
            </h1>
            <div style={{ fontSize: 15, color: T.green, fontWeight: 600, marginBottom: 4 }}>{author.role}</div>
            <div style={{ fontSize: 13, color: T.textFaint }}>{author.location}</div>
          </div>
        </div>

        <a
          href={author.linkedin}
          target="_blank"
          rel="noopener"
          className="pg-ghost"
          style={{ padding: '9px 20px', fontSize: 13.5, borderRadius: 8, marginBottom: 34 }}
        >
          Connect on LinkedIn →
        </a>

        {/* ── About ────────────────────────────────────────────────── */}
        <div className="au-prose" style={{ marginTop: 34 }}>
          <h2 className="au-h2" id="about" style={{ marginTop: 0 }}>About</h2>
          <p style={{ fontSize: 18.5 }}>{author.lede}</p>
          {author.bio.map((para, i) => <p key={i}>{para}</p>)}
        </div>

        {/* ── Expertise ────────────────────────────────────────────── */}
        <div style={{ maxWidth: 760 }}>
          <h2 className="au-h2" id="areas-of-expertise">Areas of expertise</h2>
          <div>
            {author.expertise.map(skill => (
              <span key={skill} className="au-chip">{skill}</span>
            ))}
          </div>

          <h2 className="au-h2" id="languages">Languages</h2>
          <div className="au-stat">
            {author.languages.map(l => (
              <div key={l.name}>
                <div style={{ fontSize: 15, fontWeight: 600, color: T.textPrimary }}>{l.name}</div>
                <div style={{ fontSize: 12.5, color: T.textFaint }}>{l.level}</div>
              </div>
            ))}
          </div>

          <h2 className="au-h2" id="published-work">Published work</h2>
          <div className="au-stat">
            <div>
              <div style={{ fontSize: 27, fontWeight: 700, color: T.green, lineHeight: 1.1 }}>{written.length}</div>
              <div style={{ fontSize: 12.5, color: T.textFaint }}>Articles on OPSYRA</div>
            </div>
            <div>
              <div style={{ fontSize: 27, fontWeight: 700, color: T.green, lineHeight: 1.1 }}>{author.expertise.length}</div>
              <div style={{ fontSize: 12.5, color: T.textFaint }}>Specialisms</div>
            </div>
            <div>
              <div style={{ fontSize: 27, fontWeight: 700, color: T.green, lineHeight: 1.1 }}>{author.languages.length}</div>
              <div style={{ fontSize: 12.5, color: T.textFaint }}>Languages</div>
            </div>
          </div>
        </div>

        {/* ── Articles ─────────────────────────────────────────────── */}
        {written.length > 0 && (
          <section style={{ marginTop: 54 }}>
            <h2 className="au-h2" id="articles" style={{ marginBottom: 20 }}>
              Articles by {author.name.split(' ')[0]}
            </h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: 20 }}>
              {written.map(p => (
                <Link key={p.slug} to={`/blog/${p.slug}`} className="pg-alt-card" style={{ display: 'block', textDecoration: 'none' }}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 11, flexWrap: 'wrap' }}>
                    <span style={{ fontFamily: 'monospace', fontSize: 10, color: T.green, letterSpacing: '1.4px' }}>
                      {p.category.toUpperCase()}
                    </span>
                    <span style={{ fontSize: 11.5, color: T.textFaint }}>{p.readingMinutes} min read</span>
                  </div>
                  <h3 style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.35, margin: '0 0 9px', color: 'var(--shell-text-strong)', letterSpacing: '-.4px' }}>
                    {p.title}
                  </h3>
                  <p style={{ fontSize: 13.5, lineHeight: 1.7, color: T.textSecondary, margin: '0 0 10px' }}>
                    {p.description}
                  </p>
                  <span style={{ fontSize: 12, color: T.textFaint }}>{formatDate(p.datePublished)}</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* ── The other authors ────────────────────────────────────── */}
        <section style={{ marginTop: 52, paddingTop: 30, borderTop: `1px solid ${T.border}` }}>
          <p style={{ fontSize: 14, color: T.textMuted, margin: 0 }}>
            More about the team on the <Link to="/about" className="pg-link">about page</Link>.
          </p>
        </section>
      </main>

      <PageFooter />
    </div>
  );
}
