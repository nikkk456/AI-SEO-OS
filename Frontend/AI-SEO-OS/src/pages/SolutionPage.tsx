/**
 * Category landing pages (/ai-visibility-tracker, /answer-engine-optimization-tool,
 * /opsyra-vs-profound, /profound-alternatives), rendered from content/solutions.
 *
 * Structure is deliberate, and matches what earns AI Overview slots:
 *   H1   = the category term, as a buyer would type it
 *   lede = answer-first, naming OPSYRA in the first sentence, so the opening
 *          passage can be lifted whole and still name the product
 *   H2s  = one per buyer question, each self-contained
 *   FAQ  = questions that are AI queries in their own right
 *
 * Every landing page links to every other one ("Keep exploring"); without that
 * the comparison pages were reachable only through the sitemap.
 */
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { Seo } from '../components/Seo';
import { SitePage, Crumbs, Label, Markdown, CtaBand } from '../components/SiteKit';
import { getSolution, solutions } from '../lib/solutions';
import { seoFor } from '../lib/seoRoutes';
import { tocFrom } from '../lib/markdownToc';
import NotFoundPage from './NotFoundPage';

const CSS = `
  .sp-layout { display: grid; grid-template-columns: minmax(0, 740px) 240px; justify-content: space-between; gap: 64px; padding-bottom: 72px; }
  .sp-toc { position: sticky; top: 96px; align-self: start; padding-left: 20px; border-left: 1px solid var(--line); }
  .sp-toc p { margin: 0 0 12px; font-size: 12.5px; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; color: var(--ink-3); }
  .sp-toc ol { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 10px; }
  .sp-toc a { display: block; font-size: 14px; line-height: 1.4; color: var(--ink-2); text-decoration: none; }
  .sp-toc a:hover { color: var(--ink); text-decoration: underline; text-underline-offset: 3px; }
  @media (max-width: 1100px) {
    .sp-layout { grid-template-columns: minmax(0, 1fr); max-width: 780px; }
    .sp-toc { display: none; }
  }
`;

/** Frontmatter eyebrows were written as code comments ("// AI VISIBILITY"); show them as plain labels. */
const plainLabel = (eyebrow: string) => eyebrow.replace(/^\/\/\s*/, '');

export default function SolutionPage({ slug: fixedSlug }: { slug?: string }) {
  const params = useParams<{ slug: string }>();
  const slug = fixedSlug ?? params.slug;
  const page = slug ? getSolution(slug) : undefined;

  if (!page) return <NotFoundPage />;

  const related = solutions.filter(s => s.slug !== page.slug);
  const toc = tocFrom(page.body);

  return (
    <SitePage>
      <style>{CSS}</style>
      <Seo meta={seoFor(`/${page.slug}`)} />

      <section className="st-hero">
        <div className="st-wrap">
          <Crumbs items={[{ label: 'Home', to: '/' }, { label: page.title }]} />
          <Label>{plainLabel(page.eyebrow)}</Label>
          <h1 className="st-h1 is-long">{page.title}</h1>
          {/* Answer-first lede: the passage an engine is most likely to lift. */}
          <p className="st-lead" style={{ maxWidth: 780 }}>{page.lede}</p>
          <div className="st-actions">
            <Link to="/auth?plan=free" className="st-btn st-btn-dark">Check my website free <ArrowRight size={16} strokeWidth={2.2} /></Link>
            <Link to="/pricing" className="st-btn st-btn-line">See pricing</Link>
          </div>
        </div>
      </section>

      <div className="st-wrap">
        <div className="sp-layout">
          <Markdown body={page.body} />
          {toc.length > 2 && (
            <nav className="sp-toc" aria-label="On this page">
              <p>On this page</p>
              <ol>{toc.map(t => <li key={t.id}><a href={`#${t.id}`}>{t.text}</a></li>)}</ol>
            </nav>
          )}
        </div>
      </div>

      {related.length > 0 && (
        <section className="st-sec is-white" aria-label="Keep exploring">
          <div className="st-wrap">
            <div className="st-head">
              <Label>Keep exploring</Label>
              <h2 className="st-h2">More about OPSYRA</h2>
            </div>
            <div className="st-grid c3">
              {related.map(r => (
                <Link key={r.slug} to={`/${r.slug}`} className="st-post">
                  <span className="st-tag">{plainLabel(r.eyebrow)}</span>
                  <h3>{r.title}</h3>
                  <p>{r.description}</p>
                  <span className="st-post-meta"><span>Read more</span><ArrowUpRight size={17} strokeWidth={2.2} /></span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <CtaBand />
    </SitePage>
  );
}
