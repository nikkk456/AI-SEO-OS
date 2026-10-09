/**
 * 404: prerendered to dist/404.html and served by nginx with a real 404 status.
 *
 * Before this, every unknown path returned HTTP 200 with the SPA shell, which
 * gives crawlers an endless supply of "successful" URLs to waste crawl budget
 * on. A lost visitor still gets a way back to the pages that matter.
 */
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Seo } from '../components/Seo';
import { SitePage, Label } from '../components/SiteKit';
import type { SeoMeta } from '../lib/seo';

/** Same head as the prerendered 404.html (scripts/prerender.mjs), for in-app navigation. */
const NOT_FOUND_META: SeoMeta = {
  path: '/404',
  title: 'Page not found | OPSYRA',
  description: 'That page does not exist or has moved.',
  noindex: true,
};

const POPULAR = [
  { label: 'Pricing', to: '/pricing', text: 'Plans in rupees, from a free audit up' },
  { label: 'What is AEO?', to: '/blog/what-is-answer-engine-optimization', text: 'The basics, explained simply' },
  { label: 'AI Visibility Tracker', to: '/ai-visibility-tracker', text: 'See if ChatGPT, Gemini and Perplexity mention you' },
  { label: 'Blog', to: '/blog', text: 'Plain-English guides to AI search' },
];

const CSS = `
  .nf-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; max-width: 760px; margin-top: 40px; }
  .nf-list a { display: block; padding: 18px 20px; border-radius: 14px; background: var(--card); border: 1px solid var(--line); text-decoration: none; transition: border-color .15s; }
  .nf-list a:hover { border-color: var(--ink-4); }
  .nf-list strong { display: block; margin-bottom: 2px; font-size: 16px; font-weight: 600; color: var(--ink); }
  .nf-list span { font-size: 14px; color: var(--ink-3); }
  @media (max-width: 560px) { .nf-list { grid-template-columns: 1fr; } }
`;

export default function NotFoundPage() {
  return (
    <SitePage>
      <style>{CSS}</style>
      <Seo meta={NOT_FOUND_META} />
      <section className="st-hero" style={{ paddingBottom: 96 }}>
        <div className="st-wrap">
          <Label>Page not found</Label>
          <h1 className="st-h1">That page does not exist</h1>
          <p className="st-lead">The link may be out of date, or the page may have moved. Here is where most people are heading.</p>
          <div className="st-actions">
            <Link to="/" className="st-btn st-btn-dark">Go to the homepage <ArrowRight size={16} strokeWidth={2.2} /></Link>
          </div>
          <div className="nf-list">
            {POPULAR.map(p => (
              <Link key={p.to} to={p.to}>
                <strong>{p.label}</strong>
                <span>{p.text}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </SitePage>
  );
}
