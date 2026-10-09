/**
 * /authors/:slug: an author entity page.
 *
 * Every article's byline and every BlogPosting `author` node points at one of
 * these. The page exists so attribution resolves to a real person with a role,
 * stated expertise and an external profile that corroborates them, which is
 * what makes a claim from this site safe for an answer engine to repeat.
 *
 * People live in src/lib/authors.ts; this file only renders them.
 */
import { Link, useParams } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { Seo } from '../components/Seo';
import { SitePage, Crumbs, Label, CtaBand } from '../components/SiteKit';
import { posts, formatDate } from '../lib/blog';
import { getAuthor } from '../lib/authors';
import { seoFor } from '../lib/seoRoutes';
import NotFoundPage from './NotFoundPage';

const CSS = `
  .ap-id { display: flex; align-items: center; gap: 18px; margin-bottom: 22px; }
  .ap-id .st-avatar { width: 72px; height: 72px; font-size: 22px; }
  .ap-id .st-h1 { margin: 0 0 4px; }
  .ap-role { font-size: 16px; font-weight: 500; color: var(--ink-2); }
  .ap-loc { font-size: 14px; color: var(--ink-3); }
  .ap-grid { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 56px; align-items: start; }
  .ap-bio p { margin: 0 0 18px; font-size: 17px; line-height: 1.75; color: var(--ink-2); }
  .ap-side { padding: 24px; border-radius: 16px; background: var(--card); border: 1px solid var(--line); }
  .ap-side h2 { margin: 0 0 12px; font-size: 12.5px; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; color: var(--ink-3); }
  .ap-side h2 + * { margin-bottom: 24px; }
  .ap-chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .ap-langs { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 8px; font-size: 15px; color: var(--ink); }
  .ap-langs span { color: var(--ink-3); }
  @media (max-width: 900px) { .ap-grid { grid-template-columns: 1fr; gap: 32px; } }
  @media (max-width: 480px) { .ap-id { flex-direction: column; align-items: flex-start; } }
`;

export default function AuthorPage({ slug: fixedSlug }: { slug?: string }) {
  const params = useParams<{ slug: string }>();
  const slug = fixedSlug ?? params.slug;
  const author = slug ? getAuthor(slug) : undefined;

  if (!author) return <NotFoundPage />;

  const written = posts.filter(p => p.author === author.name);
  const first = author.name.split(' ')[0];

  return (
    <SitePage>
      <style>{CSS}</style>
      <Seo meta={seoFor(`/authors/${author.slug}`)} />

      <section className="st-hero">
        <div className="st-wrap">
          <Crumbs items={[{ label: 'Home', to: '/' }, { label: 'About', to: '/about' }, { label: author.name }]} />
          <Label>Author</Label>
          <div className="ap-id">
            <span className="st-avatar" aria-hidden="true">{author.initials}</span>
            <div>
              <h1 className="st-h1">{author.name}</h1>
              <div className="ap-role">{author.role}, OPSYRA</div>
              <div className="ap-loc">{author.location}</div>
            </div>
          </div>
          <p className="st-lead">{author.lede}</p>
          <div className="st-actions">
            <a href={author.linkedin} target="_blank" rel="noopener" className="st-btn st-btn-line">
              {first} on LinkedIn <ArrowUpRight size={16} strokeWidth={2.2} />
            </a>
          </div>
        </div>
      </section>

      <section className="st-sec is-white" aria-label={`About ${first}`}>
        <div className="st-wrap ap-grid">
          <div className="ap-bio">
            <h2 className="st-h2" id="about">About {first}</h2>
            {author.bio.map((para, i) => <p key={i}>{para}</p>)}
          </div>
          <aside className="ap-side">
            <h2 id="areas-of-expertise">Areas of expertise</h2>
            <div className="ap-chips">{author.expertise.map(skill => <span key={skill} className="st-chip">{skill}</span>)}</div>
            <h2 id="languages">Languages</h2>
            <ul className="ap-langs">{author.languages.map(l => <li key={l.name}>{l.name} <span>· {l.level}</span></li>)}</ul>
          </aside>
        </div>
      </section>

      {written.length > 0 && (
        <section className="st-sec" aria-label={`Articles by ${first}`}>
          <div className="st-wrap">
            <div className="st-head">
              <Label>Articles</Label>
              <h2 className="st-h2" id="articles">Written by {first}</h2>
            </div>
            <div className="st-grid c3">
              {written.map(p => (
                <Link key={p.slug} to={`/blog/${p.slug}`} className="st-post st-rv">
                  <span className="st-tag">{p.category}</span>
                  <h3>{p.title}</h3>
                  <p>{p.description}</p>
                  <span className="st-post-meta">
                    <span>{formatDate(p.datePublished)} · {p.readingMinutes} min read</span>
                    <ArrowUpRight size={17} strokeWidth={2.2} />
                  </span>
                </Link>
              ))}
            </div>
            <p className="st-small" style={{ marginTop: 28 }}>
              More about the team on the <Link to="/about" className="st-link">about page</Link>.
            </p>
          </div>
        </section>
      )}

      <CtaBand />
    </SitePage>
  );
}
