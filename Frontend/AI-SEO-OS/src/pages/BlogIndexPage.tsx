/**
 * /blog: the article index.
 *
 * The hub of the hub-and-spoke content model: it links to every post, and every
 * post links back here, so crawlers can reach the whole article set in one hop.
 * The topic filter is client-side only; the prerendered HTML always lists every
 * article.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { Seo } from '../components/Seo';
import { SitePage, Crumbs, Label, CtaBand } from '../components/SiteKit';
import { posts, formatDate } from '../lib/blog';

const TOPICS = ['All', ...Array.from(new Set(posts.map(p => p.category)))];

const CSS = `
  .bl-topics { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 28px; }
  .bl-topic { height: 36px; padding: 0 14px; border-radius: 9px; border: 1px solid var(--line); background: var(--card); cursor: pointer; font: inherit; font-size: 14px; font-weight: 500; color: var(--ink-2); transition: border-color .15s, background .15s, color .15s; }
  .bl-topic:hover { border-color: var(--ink-4); color: var(--ink); }
  .bl-topic.is-on { background: var(--ink); border-color: var(--ink); color: #fff; }
  .bl-lead { display: block; margin-bottom: 16px; padding: 36px 40px 30px; border-radius: 16px; background: var(--card); border: 1px solid var(--line); text-decoration: none; transition: border-color .15s; }
  .bl-lead:hover { border-color: var(--ink-4); }
  .bl-lead h2 { max-width: 760px; margin: 12px 0 12px; font-size: clamp(24px, 2.6vw, 32px); font-weight: 600; line-height: 1.2; letter-spacing: -.024em; color: var(--ink); text-wrap: balance; }
  .bl-lead p { max-width: 680px; margin: 0; font-size: 16.5px; line-height: 1.6; color: var(--ink-2); }
  .bl-lead-foot { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 16px; margin-top: 28px; padding-top: 22px; border-top: 1px solid var(--line); }
  .bl-by { display: flex; align-items: center; gap: 12px; font-size: 14px; color: var(--ink-3); }
  .bl-by strong { display: block; font-weight: 600; color: var(--ink); }
  .bl-read { display: inline-flex; align-items: center; gap: 6px; font-size: 15px; font-weight: 600; color: var(--ink); }
  .bl-read svg { transition: transform .15s; }
  .bl-lead:hover .bl-read svg { transform: translate(2px, -2px); }
  @media (max-width: 860px) { .bl-lead { padding: 26px 24px 22px; } }
`;

export default function BlogIndexPage() {
  const [topic, setTopic] = useState('All');
  const shown = topic === 'All' ? posts : posts.filter(p => p.category === topic);
  const [lead, ...rest] = shown;

  return (
    <SitePage>
      <style>{CSS}</style>
      <Seo />

      <section className="st-hero">
        <div className="st-wrap">
          <Crumbs items={[{ label: 'Home', to: '/' }, { label: 'Blog' }]} />
          <Label>Blog</Label>
          <h1 className="st-h1">Answer Engine Optimization, tested and explained</h1>
          <p className="st-lead">
            Practical guides to getting your business named by ChatGPT, Gemini and Perplexity. Everything here is
            tested on real websites, including our own, and written for people who are not SEO experts.
          </p>
          <div className="bl-topics" role="group" aria-label="Filter by topic">
            {TOPICS.map(t => (
              <button key={t} type="button" className={`bl-topic${t === topic ? ' is-on' : ''}`} aria-pressed={t === topic} onClick={() => setTopic(t)}>
                {t}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="st-sec is-tight">
        <div className="st-wrap">
          {lead && (
            <Link to={`/blog/${lead.slug}`} className="bl-lead st-rv">
              {/* Posts are sorted newest first, so the lead card is the latest one. */}
              <span className="st-tag">Latest · {lead.category}</span>
              <h2>{lead.title}</h2>
              <p>{lead.description}</p>
              <div className="bl-lead-foot">
                <div className="bl-by">
                  <span className="st-avatar" aria-hidden="true">{lead.author.split(' ').map(n => n[0]).join('').slice(0, 2)}</span>
                  <span>
                    <strong>{lead.author}</strong>
                    {formatDate(lead.datePublished)} · {lead.readingMinutes} min read
                  </span>
                </div>
                <span className="bl-read">Read the article <ArrowUpRight size={17} strokeWidth={2.2} /></span>
              </div>
            </Link>
          )}

          {rest.length > 0 && (
            <div className="st-grid c3">
              {rest.map(post => (
                <Link key={post.slug} to={`/blog/${post.slug}`} className="st-post st-rv">
                  <span className="st-tag">{post.category}</span>
                  <h2>{post.title}</h2>
                  <p>{post.description}</p>
                  <span className="st-post-meta">
                    <span>{formatDate(post.datePublished)} · {post.readingMinutes} min read</span>
                    <ArrowUpRight size={17} strokeWidth={2.2} />
                  </span>
                </Link>
              ))}
            </div>
          )}

          {posts.length === 0 && <p className="st-p">No articles published yet.</p>}
        </div>
      </section>

      <CtaBand title="Rather see it on your own website?" text="Your free audit checks whether ChatGPT, Gemini and Perplexity mention your business, and shows you what to fix first. No card needed." />
    </SitePage>
  );
}
