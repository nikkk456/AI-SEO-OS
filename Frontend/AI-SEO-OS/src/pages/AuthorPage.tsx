/**
 * /authors/nikhil-mishra — the author entity page.
 *
 * Why a separate page rather than a paragraph on /about:
 * every article's byline and every BlogPosting `author` node needs a URL that
 * resolves to a real page about a real person. An `author` that points at the
 * company, or at nothing, is the weakest possible E-E-A-T signal — our own
 * citability model scores a byline at 10 points and this is what makes it
 * count. It also gives answer engines something to attach expertise claims to
 * when deciding whether a statement from this site is safe to repeat.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  ⚠️  FILL IN THE REAL DETAILS below, in the AUTHOR_PROFILE object.
 *      Anything left as a TODO is deliberately vague because it is a fact only
 *      Nikhil can supply. Do not invent credentials here: fabricated expertise
 *      is the one E-E-A-T mistake that actively backfires if anyone checks.
 * ─────────────────────────────────────────────────────────────────────────────
 */
import { Link } from 'react-router-dom';
import { shellTheme as T } from '../components/shell';
import { SHARED_CSS, PageNav, PageFooter, SectionTag } from './_shared';
import { Seo } from '../components/Seo';
import { posts, formatDate } from '../lib/blog';

export const AUTHOR_PROFILE = {
  slug: 'nikhil-mishra',
  name: 'Nikhil Mishra',
  role: 'Founder, OPSYRA',
  /** One-line summary used in bylines and schema. */
  short: 'Founder of OPSYRA. Writes about answer engine optimization, AI search and technical SEO.',
  // TODO: replace with the real number once confirmed.
  yearsExperience: 'several years',
  linkedin: 'https://www.linkedin.com/company/opsyra/',
  x: 'https://x.com/opsyraai',
  email: 'support@opsyra.in',
} as const;

const AUTHOR_CSS = `
  .au-prose { max-width: 760px; }
  .au-prose p { font-size: 16.5px; line-height: 1.85; color: var(--shell-text-secondary); margin: 0 0 18px; }
  .au-prose h2 {
    font-size: 25px; font-weight: 700; letter-spacing: -.8px; margin: 46px 0 14px;
    color: var(--shell-text-strong); scroll-margin-top: 80px;
  }
  .au-prose ul { margin: 0 0 20px; padding-left: 24px; }
  .au-prose li { font-size: 16.5px; line-height: 1.85; color: var(--shell-text-secondary); margin-bottom: 9px; }
  .au-prose strong { color: var(--shell-text-primary); font-weight: 600; }
  .au-prose a { color: var(--shell-green); text-decoration: none; }
  .au-prose a:hover { text-decoration: underline; }
`;

export default function AuthorPage() {
  const byThisAuthor = posts.filter(p => p.author === AUTHOR_PROFILE.name);

  return (
    <div style={{ background: T.bg, color: T.textPrimary, minHeight: '100vh', fontFamily: "'Space Grotesk', system-ui, sans-serif" }}>
      <style>{SHARED_CSS}{AUTHOR_CSS}</style>
      <Seo />
      <PageNav />

      <main style={{ padding: '66px 40px 80px', maxWidth: 1160, margin: '0 auto' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 12.5, color: T.textFaint, marginBottom: 24 }}>
          <Link to="/" className="pg-link">Home</Link>
          <span style={{ margin: '0 8px' }}>/</span>
          <Link to="/about" className="pg-link">About</Link>
          <span style={{ margin: '0 8px' }}>/</span>
          <span>{AUTHOR_PROFILE.name}</span>
        </nav>

        <SectionTag>// AUTHOR</SectionTag>

        <div style={{ display: 'flex', gap: 22, alignItems: 'center', flexWrap: 'wrap', marginBottom: 26 }}>
          <div style={{
            width: 72, height: 72, borderRadius: '50%', flexShrink: 0,
            background: 'var(--lp-green-tint-md)', border: `1px solid ${T.border}`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 25, fontWeight: 700, color: T.green,
          }}>
            NM
          </div>
          <div>
            <h1 style={{ fontSize: 'clamp(30px,3.6vw,42px)', fontWeight: 700, letterSpacing: '-1.6px', lineHeight: 1.1, margin: '0 0 8px', color: 'var(--shell-text-strong)' }}>
              {AUTHOR_PROFILE.name}
            </h1>
            <div style={{ fontSize: 15, color: T.green, fontWeight: 600 }}>{AUTHOR_PROFILE.role}</div>
          </div>
        </div>

        <div className="au-prose">
          <p style={{ fontSize: 18.5 }}>
            <strong>Nikhil Mishra is the founder of OPSYRA</strong>, an AI SEO and Answer
            Engine Optimization platform. He writes about how AI answer engines choose their
            sources, and about the technical faults that quietly make websites unreadable to
            them.
          </p>

          <h2 id="background">Background</h2>
          <p>
            {/* TODO: replace this paragraph with the real background — prior roles,
                years in SEO, notable projects, education or certifications. The more
                specific and verifiable, the stronger the signal. */}
            Nikhil has spent {AUTHOR_PROFILE.yearsExperience} working on search visibility,
            building and optimising websites before and after generative answers changed how
            search results are assembled. OPSYRA grew directly out of that work: the advice
            being sold about AI search was largely untested, because almost nobody was
            checking what the engines actually returned. The product is the checking
            apparatus, turned into something other people can use.
          </p>

          <h2 id="what-he-writes-about">What he writes about</h2>
          <ul>
            <li><strong>Answer Engine Optimization</strong> — how content gets extracted and cited by AI engines rather than ranked.</li>
            <li><strong>Technical SEO for AI crawlers</strong> — rendering, canonicalisation, structured data and the failures that make a site invisible.</li>
            <li><strong>Measurement</strong> — query panels, citation tracking, and separating signal from the considerable noise in AI answers.</li>
          </ul>

          <h2 id="published-findings">Published findings</h2>
          <p>
            The work here is written from testing rather than speculation, including the
            parts that are unflattering. OPSYRA's own marketing site returned{' '}
            <strong>zero bytes of body text</strong> to GPTBot before it was rebuilt — an AEO
            platform that answer engines could not read. That finding, and the fix, are
            written up in{' '}
            <Link to="/blog/javascript-sites-invisible-to-ai-crawlers">
              why your React site is invisible to ChatGPT
            </Link>.
          </p>

          <h2 id="contact">Contact</h2>
          <p>
            Corrections are welcome and acted on — if something here is wrong, say so.
            Reach Nikhil at <a href={`mailto:${AUTHOR_PROFILE.email}`}>{AUTHOR_PROFILE.email}</a>,
            on <a href={AUTHOR_PROFILE.linkedin} target="_blank" rel="noopener">LinkedIn</a>{' '}
            or <a href={AUTHOR_PROFILE.x} target="_blank" rel="noopener">X</a>.
          </p>
        </div>

        {byThisAuthor.length > 0 && (
          <section style={{ marginTop: 56 }}>
            <div style={{ fontFamily: 'monospace', fontSize: 11, color: T.green, letterSpacing: '2px', marginBottom: 20 }}>
              // ARTICLES BY {AUTHOR_PROFILE.name.toUpperCase()}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: 20 }}>
              {byThisAuthor.map(p => (
                <Link key={p.slug} to={`/blog/${p.slug}`} className="pg-alt-card" style={{ display: 'block', textDecoration: 'none' }}>
                  <div style={{ fontFamily: 'monospace', fontSize: 10, color: T.green, letterSpacing: '1.4px', marginBottom: 10 }}>
                    {p.category.toUpperCase()}
                  </div>
                  <h2 style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.35, margin: '0 0 9px', color: 'var(--shell-text-strong)', letterSpacing: '-.4px' }}>
                    {p.title}
                  </h2>
                  <p style={{ fontSize: 13.5, lineHeight: 1.7, color: T.textSecondary, margin: '0 0 10px' }}>
                    {p.description}
                  </p>
                  <span style={{ fontSize: 12, color: T.textFaint }}>{formatDate(p.datePublished)}</span>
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
