/**
 * /blog/:slug: a single article.
 *
 * AEO details baked into this template:
 *  - The <h1> is the article title and appears exactly once.
 *  - Headings carry stable ids (lib/markdownToc), so answer engines and the
 *    "On this page" list can deep-link a passage.
 *  - The byline and author box are visible, not schema-only: author signals
 *    count when a person can see them too.
 *  - Related links close every post, so no article is a dead end in the
 *    internal link graph.
 */
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { Seo } from '../components/Seo';
import { SitePage, Crumbs, Label, Markdown, CtaBand } from '../components/SiteKit';
import { getPost, relatedPosts, formatDate } from '../lib/blog';
import { seoFor } from '../lib/seoRoutes';
import { authorByName } from '../lib/authors';
import { tocFrom } from '../lib/markdownToc';
import NotFoundPage from './NotFoundPage';

const CSS = `
  .bp-head { max-width: 780px; }
  .bp-by { display: flex; align-items: center; gap: 12px; margin-top: 28px; padding-top: 22px; border-top: 1px solid var(--line); font-size: 14px; color: var(--ink-3); }
  .bp-by a { font-weight: 600; color: var(--ink); text-decoration: none; }
  .bp-by a:hover { text-decoration: underline; }
  .bp-layout { display: grid; grid-template-columns: minmax(0, 720px) 240px; justify-content: space-between; gap: 64px; padding-bottom: 72px; }
  .bp-toc { position: sticky; top: 96px; align-self: start; padding-left: 20px; border-left: 1px solid var(--line); }
  .bp-toc p { margin: 0 0 12px; font-size: 12.5px; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; color: var(--ink-3); }
  .bp-toc ol { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 10px; }
  .bp-toc a { display: block; font-size: 14px; line-height: 1.4; color: var(--ink-2); text-decoration: none; }
  .bp-toc a:hover { color: var(--ink); text-decoration: underline; text-underline-offset: 3px; }
  .bp-cta { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 18px 28px; margin-top: 48px; padding: 26px 28px; border-radius: 16px; background: var(--card); border: 1px solid var(--line); }
  .bp-cta h2 { margin: 0 0 4px; font-size: 19px; font-weight: 600; color: var(--ink); }
  .bp-cta p { margin: 0; max-width: 440px; font-size: 15px; line-height: 1.55; color: var(--ink-2); }
  .bp-author { display: flex; gap: 16px; margin-top: 20px; padding: 24px 28px; border-radius: 16px; background: var(--bg); border: 1px solid var(--line); }
  .bp-author .st-avatar { width: 48px; height: 48px; }
  .bp-author p { margin: 4px 0 10px; font-size: 15px; line-height: 1.6; color: var(--ink-2); }
  .bp-author strong { font-size: 16px; color: var(--ink); }
  @media (max-width: 1100px) {
    .bp-layout { grid-template-columns: minmax(0, 1fr); max-width: 760px; }
    .bp-toc { display: none; }
  }
`;

export default function BlogPostPage() {
  const { slug } = useParams<{ slug: string }>();
  const post = slug ? getPost(slug) : undefined;

  if (!post) return <NotFoundPage />;

  const related = relatedPosts(post);
  const author = authorByName(post.author);
  const toc = tocFrom(post.body);

  return (
    <SitePage>
      <style>{CSS}</style>
      <Seo meta={seoFor(`/blog/${post.slug}`)} />

      <article>
        <header className="st-hero">
          <div className="st-wrap">
            <div className="bp-head">
              <Crumbs items={[{ label: 'Home', to: '/' }, { label: 'Blog', to: '/blog' }, { label: post.category }]} />
              <Label>{post.category}</Label>
              <h1 className="st-h1 is-long">{post.title}</h1>
              <p className="st-lead">{post.description}</p>
              <div className="bp-by">
                <span className="st-avatar" aria-hidden="true">{author?.initials ?? post.author.slice(0, 2)}</span>
                <span>
                  {author ? <Link to={`/authors/${author.slug}`}>{post.author}</Link> : <strong>{post.author}</strong>}
                  {author && <>, {author.role}</>}
                  <br />
                  <time dateTime={post.datePublished}>{formatDate(post.datePublished)}</time>
                  {post.dateModified !== post.datePublished && (
                    <> · Updated <time dateTime={post.dateModified}>{formatDate(post.dateModified)}</time></>
                  )}
                  {' '}· {post.readingMinutes} min read
                </span>
              </div>
            </div>
          </div>
        </header>

        <div className="st-wrap">
          <div className="bp-layout">
            <div>
              <Markdown body={post.body} />

              <aside className="bp-cta">
                <div>
                  <h2>See whether AI recommends your business</h2>
                  <p>OPSYRA asks ChatGPT, Gemini and Perplexity your buyers’ questions and shows who gets named instead of you. Free, no card needed.</p>
                </div>
                <Link to="/auth?plan=free" className="st-btn st-btn-dark">Check my website free <ArrowRight size={16} strokeWidth={2.2} /></Link>
              </aside>

              {author && (
                <aside className="bp-author" aria-label="About the author">
                  <span className="st-avatar" aria-hidden="true">{author.initials}</span>
                  <div>
                    <strong>Written by {author.name}</strong>
                    <p>{author.short}</p>
                    <Link to={`/authors/${author.slug}`} className="st-link">More from {author.name.split(' ')[0]}</Link>
                  </div>
                </aside>
              )}
            </div>

            {toc.length > 2 && (
              <nav className="bp-toc" aria-label="On this page">
                <p>On this page</p>
                <ol>{toc.map(t => <li key={t.id}><a href={`#${t.id}`}>{t.text}</a></li>)}</ol>
              </nav>
            )}
          </div>
        </div>
      </article>

      {related.length > 0 && (
        <section className="st-sec is-white" aria-label="Keep reading">
          <div className="st-wrap">
            <div className="st-head">
              <Label>Keep reading</Label>
              <h2 className="st-h2">More from the blog</h2>
            </div>
            <div className="st-grid c3">
              {related.map(r => (
                <Link key={r.slug} to={`/blog/${r.slug}`} className="st-post">
                  <span className="st-tag">{r.category}</span>
                  <h3>{r.title}</h3>
                  <p>{r.description}</p>
                  <span className="st-post-meta"><span>{r.readingMinutes} min read</span><ArrowUpRight size={17} strokeWidth={2.2} /></span>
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
