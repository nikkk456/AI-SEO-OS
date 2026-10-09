/**
 * Building blocks shared by the public content pages, so every page has the
 * same chrome, typography and closing call to action. Styled by SITE_CSS.
 */
import { Children, isValidElement, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ArrowRight, Plus } from 'lucide-react';
import { SiteNav } from './SiteNav';
import { SiteFooter } from './SiteFooter';
import { SITE_CSS } from './siteKitCss';
import { slugify } from '../lib/markdownToc';

/** Page frame: tokens, navigation, footer. */
export function SitePage({ children }: { children: ReactNode }) {
  return (
    <div className="st">
      <style>{SITE_CSS}</style>
      <SiteNav />
      <main>{children}</main>
      <SiteFooter />
    </div>
  );
}

/** Visible breadcrumb; mirrors the BreadcrumbList schema in seoRoutes. */
export function Crumbs({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="st-crumbs">
        {items.map(item => (
          <li key={item.label}>{item.to ? <Link to={item.to}>{item.label}</Link> : <span>{item.label}</span>}</li>
        ))}
      </ol>
    </nav>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <p className="st-label">{children}</p>;
}

/** Plain text of a heading's children, so headings with emphasis still get a clean id. */
function textOf(node: ReactNode): string {
  return Children.toArray(node).map(child => {
    if (typeof child === 'string' || typeof child === 'number') return String(child);
    if (isValidElement<{ children?: ReactNode }>(child)) return textOf(child.props.children);
    return '';
  }).join('');
}

/**
 * Markdown body with linkable headings. Internal links stay in the app via
 * <Link>; outbound ones open in a new tab with rel hygiene.
 */
export function Markdown({ body }: { body: string }) {
  return (
    <div className="st-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h2: ({ children }) => <h2 id={slugify(textOf(children))}>{children}</h2>,
          h3: ({ children }) => <h3 id={slugify(textOf(children))}>{children}</h3>,
          a: ({ href, children }) => {
            const url = href ?? '';
            if (url.startsWith('/')) return <Link to={url}>{children}</Link>;
            if (url.startsWith('#')) return <a href={url}>{children}</a>;
            return <a href={url} target="_blank" rel="noopener">{children}</a>;
          },
        }}
      >
        {body}
      </ReactMarkdown>
    </div>
  );
}

/** Question list. Answers stay in the markup when closed, so crawlers read them. */
export function FaqList({ faqs }: { faqs: { question: string; answer: string }[] }) {
  return (
    <div className="st-faq">
      {faqs.map(f => (
        <details key={f.question}>
          <summary>
            <h3>{f.question}</h3>
            <Plus size={20} strokeWidth={2} className="st-faq-ic" aria-hidden="true" />
          </summary>
          <p>{f.answer}</p>
        </details>
      ))}
    </div>
  );
}

/** The dark closing band every page ends on. */
export function CtaBand({
  label = 'Start today',
  title = 'See what AI says about your business',
  text = 'Your free audit checks ChatGPT, Gemini and Perplexity and shows you what to fix first. No card needed.',
  primary = { label: 'Check my website free', to: '/auth?plan=free' },
  secondary = { label: 'See pricing', to: '/pricing' },
}: {
  label?: string;
  title?: string;
  text?: string;
  primary?: { label: string; to: string };
  secondary?: { label: string; to: string } | null;
}) {
  return (
    <section className="st-cta">
      <div className="st-wrap">
        <p className="st-label">{label}</p>
        <h2 className="st-h2">{title}</h2>
        <p className="st-p">{text}</p>
        <div className="st-actions">
          <Link to={primary.to} className="st-btn st-btn-dark">{primary.label} <ArrowRight size={16} strokeWidth={2.2} /></Link>
          {secondary && <Link to={secondary.to} className="st-btn st-btn-line">{secondary.label}</Link>}
        </div>
      </div>
    </section>
  );
}
