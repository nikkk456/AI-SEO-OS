/**
 * /about — the brand entity page.
 *
 * This page exists for a specific, measurable reason: Google currently
 * autocorrects a search for "OPSYRA" to "OPSTRA", because nothing on the web
 * establishes OPSYRA as a distinct entity. Entity resolution needs three things
 * to agree — a name, a description of what the thing is, and corroborating
 * links. This page states all three in crawlable text, and carries the Person
 * and Organization schema that the rest of the site's author bylines point at.
 *
 * The prose deliberately spells the name out and disambiguates it. That is the
 * only on-site lever available; the rest is off-page corroboration.
 */
import { Link } from 'react-router-dom';
import { shellTheme as T } from '../components/shell';
import { SHARED_CSS, PageNav, PageFooter, SectionTag, SUPPORT_EMAIL } from './_shared';
import { Seo } from '../components/Seo';

const ABOUT_CSS = `
  .ab-prose { max-width: 760px; }
  .ab-prose p { font-size: 16.5px; line-height: 1.85; color: var(--shell-text-secondary); margin: 0 0 18px; }
  .ab-prose h2 {
    font-size: 26px; font-weight: 700; letter-spacing: -.85px; margin: 50px 0 16px;
    color: var(--shell-text-strong); scroll-margin-top: 80px;
  }
  .ab-prose ul { margin: 0 0 20px; padding-left: 24px; }
  .ab-prose li { font-size: 16.5px; line-height: 1.85; color: var(--shell-text-secondary); margin-bottom: 9px; }
  .ab-prose strong { color: var(--shell-text-primary); font-weight: 600; }
  .ab-prose a { color: var(--shell-green); text-decoration: none; }
  .ab-prose a:hover { text-decoration: underline; }
`;

export default function AboutPage() {
  return (
    <div style={{ background: T.bg, color: T.textPrimary, minHeight: '100vh', fontFamily: "'Space Grotesk', system-ui, sans-serif" }}>
      <style>{SHARED_CSS}{ABOUT_CSS}</style>
      <Seo />
      <PageNav active="about" />

      <main style={{ padding: '72px 40px 80px', maxWidth: 1160, margin: '0 auto' }}>
        <SectionTag>// ABOUT</SectionTag>
        <h1 style={{ fontSize: 'clamp(34px,4.4vw,52px)', fontWeight: 700, letterSpacing: '-2px', lineHeight: 1.1, margin: '0 0 22px', color: 'var(--shell-text-strong)' }}>
          About OPSYRA
        </h1>

        <div className="ab-prose">
          {/* Answer-first opening: the definition an answer engine can lift whole. */}
          <p style={{ fontSize: 18.5 }}>
            <strong>OPSYRA is an AI SEO and Answer Engine Optimization (AEO) platform.</strong> It
            crawls a website, scores every page for how easily an AI answer engine could cite it,
            measures whether ChatGPT, Perplexity and other engines <em>actually</em> cite the site
            today, and returns a prioritised twelve-week publishing plan to close the gap. It is
            built and operated from India, and billed in Indian rupees.
          </p>

          <p>
            The name is pronounced <strong>op-SEER-a</strong>, and it is spelled O-P-S-Y-R-A. It is
            not related to Opstra, Opsera, or any options-analytics product with a similar name.
            OPSYRA works on search visibility: how websites get found by search engines and quoted
            by AI assistants.
          </p>

          <h2 id="why-it-exists">Why it exists</h2>
          <p>
            Search stopped being a list of ten blue links. A growing share of queries now end in a
            generated answer — an AI Overview, a ChatGPT reply, a Perplexity summary — where a
            handful of sources are quoted and everyone else is invisible. Being ranked fifth is no
            longer a partial win; if you are not one of the cited sources, you get nothing.
          </p>
          <p>
            Most tools built for this problem stop at telling you whether your pages <em>look</em>
            ready to be cited. That is an input, and it is guessable. The harder question is the
            output: when a real buyer asks a real question, does an engine actually name you? That
            second question is the one OPSYRA was built to answer, because it is the only one that
            can be checked rather than estimated.
          </p>

          <h2 id="what-it-measures">What it measures</h2>
          <ul>
            <li>
              <strong>AI citability, per page.</strong> An eleven-signal score covering answer-first
              openings, FAQ and Article schema, question-style headings, author bylines, original
              data, freshness and citable block structure.
            </li>
            <li>
              <strong>Measured AI visibility.</strong> A stable panel of up to eighteen buyer
              queries, run against live answer engines, recording whether your domain was cited, at
              what position, and which domains were cited instead of you.
            </li>
            <li>
              <strong>Topical authority and the AEO Zone Matrix.</strong> Every topic you cover,
              classified by how well you cover it and whether AI answers it without a click.
            </li>
            <li>
              <strong>Content gaps and a publishing roadmap.</strong> The specific pages missing from
              your topic model, ordered into a week-by-week plan with keyword volume and difficulty.
            </li>
          </ul>
          <p>
            <Link to="/answer-engine-optimization-tool">The AEO and GEO explainer</Link> covers the methodology in more
            detail, and <Link to="/pricing">pricing</Link> lists what each tier unlocks.
          </p>

          <h2 id="who-builds-it">Who builds it</h2>
          <p>
            OPSYRA is built by two co-founders.{' '}
            <Link to="/authors/nikhil-mishra"><strong>Nikhil Mishra</strong></Link> is founder and
            CEO, and a senior software engineer working in generative AI and LLM systems — he
            builds the measurement engine and writes the technical work here.{' '}
            <Link to="/authors/sananda-roy"><strong>Sananda Roy</strong></Link> is co-founder and
            Head of Marketing, a content strategist and published author who leads positioning
            and the content side of answer engine optimization.
          </p>
          <p>
            The product grew out of a straightforward observation while doing search work: the
            advice being sold about AI search was almost entirely untested, because almost nobody
            was checking what the engines returned. The platform is the checking apparatus,
            turned into a product.
          </p>
          <p>
            We write about the results on <Link to="/blog">the blog</Link> — including the parts
            that did not work. If something here is wrong, we would rather hear it: reach us at{' '}
            <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> or through the{' '}
            <Link to="/contact">contact page</Link>.
          </p>

          <h2 id="where-to-find-us">Where to find us</h2>
          <ul>
            <li><a href="https://www.linkedin.com/company/opsyra/" target="_blank" rel="noopener">OPSYRA on LinkedIn</a></li>
            <li><a href="https://x.com/opsyraai" target="_blank" rel="noopener">@opsyraai on X</a></li>
            <li><a href="https://www.instagram.com/opsyra.in" target="_blank" rel="noopener">@opsyra.in on Instagram</a></li>
          </ul>
        </div>

        <div className="pg-card" style={{ maxWidth: 760, marginTop: 50, padding: 30 }}>
          <h2 style={{ fontSize: 21, fontWeight: 700, margin: '0 0 12px', color: 'var(--shell-text-strong)', letterSpacing: '-.6px' }}>
            Find out where you stand
          </h2>
          <p style={{ fontSize: 14.5, lineHeight: 1.8, color: T.textSecondary, margin: '0 0 20px' }}>
            Run a free audit and see your AI citability score, page by page.
          </p>
          <Link to="/auth" className="pg-cta" style={{ padding: '11px 24px', fontSize: 14, borderRadius: 8 }}>
            Get started
          </Link>
        </div>
      </main>

      <PageFooter />
    </div>
  );
}
