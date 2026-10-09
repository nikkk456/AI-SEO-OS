/**
 * /about: the brand entity page.
 *
 * It exists for a measurable reason: a search for "OPSYRA" was autocorrected to
 * "OPSTRA", because nothing on the web established OPSYRA as a distinct entity.
 * Entity resolution needs a name, a description of what the thing is, and
 * corroborating links to agree. This page states all three in crawlable text
 * and carries the Person and Organization schema (seoRoutes) that every byline
 * points at. Keep the first sentence identical to the footer and the schema
 * description, and keep the pronunciation and disambiguation paragraph.
 */
import { Link } from 'react-router-dom';
import { ArrowUpRight, Check } from 'lucide-react';
import { Seo } from '../components/Seo';
import { SitePage, Crumbs, Label, CtaBand } from '../components/SiteKit';
import { SOCIAL_LINKS, SUPPORT_EMAIL } from './_shared';
import { authors } from '../lib/authors';
import { PLAN_TIERS } from '../lib/plans';

const fromPrice = `₹${(PLAN_TIERS.find(t => t.id === 'audit')?.monthly ?? 0).toLocaleString('en-IN')}`;

/** The facts an assistant is most likely to be asked about OPSYRA, in one place. */
const FACTS = [
  { k: 'What it is', v: 'An AI SEO and AEO platform' },
  { k: 'Checks', v: 'ChatGPT, Gemini and Perplexity' },
  { k: 'Built for', v: 'Founders, small businesses and agencies' },
  { k: 'Price', v: `Free audit. Paid plans from ${fromPrice} a month plus GST` },
  { k: 'Based in', v: 'India, billed in rupees' },
  { k: 'Founders', v: authors.map(a => a.name).join(' and ') },
];

const DOES = [
  { n: '01', title: 'Checks if AI recommends you', text: 'Every week, OPSYRA asks ChatGPT, Gemini and Perplexity the questions your buyers ask, and records whether your business comes up.' },
  { n: '02', title: 'Shows who AI recommends instead', text: 'It ranks the websites AI quotes in your category, which are usually review sites and forums, so you know where to show up.' },
  { n: '03', title: 'Fixes your pages', text: 'Every page gets a score out of 100 and a plain-English fix, with an example you can copy.' },
  { n: '04', title: 'Writes what is missing', text: 'It finds questions nobody answers well yet, plans 12 weeks of content and writes the articles in your voice.' },
];

const BELIEFS = [
  { title: 'Measure, do not guess', text: 'Every number comes from a real answer an AI gave, and we keep the full text so you can check it yourself.' },
  { title: 'Plain English', text: 'If a fix needs an SEO expert to understand it, we have not explained it well enough.' },
  { title: 'Honest about limits', text: 'No tool can guarantee that AI will recommend you. When another tool suits you better, we say so.' },
  { title: 'Test it on ourselves first', text: 'Our own website failed the AI crawler test. We fixed it, wrote about it and built the check into every audit.' },
];

const CSS = `
  .ab-hero { display: grid; grid-template-columns: minmax(0, 1fr) 380px; gap: 64px; align-items: start; }
  .ab-facts { margin: 8px 0 0; padding: 6px 24px 8px; border-radius: 16px; background: var(--card); border: 1px solid var(--line); }
  .ab-facts-title { margin: 16px 0 6px; font-size: 12.5px; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; color: var(--ink-3); }
  .ab-facts dl { margin: 0; }
  .ab-facts dl > div { display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 14px; padding: 12px 0; border-top: 1px solid var(--line); }
  .ab-facts dt { margin: 0; font-size: 14px; line-height: 1.5; color: var(--ink-3); }
  .ab-facts dd { margin: 0; font-size: 14.5px; line-height: 1.5; font-weight: 500; color: var(--ink); }
  .ab-intro { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 64px; align-items: start; }
  .ab-intro .st-p + .st-p { margin-top: 16px; }
  .ab-does { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); border-radius: 16px; background: var(--card); border: 1px solid var(--line); overflow: hidden; }
  .ab-does div { padding: 26px 22px 28px; border-left: 1px solid var(--line); }
  .ab-does div:first-child { border-left: 0; }
  .ab-does b { display: block; margin-bottom: 18px; font-size: 13px; font-weight: 600; color: var(--ink-4); }
  .ab-does p { margin: 0; font-size: 15px; line-height: 1.6; color: var(--ink-2); }
  .ab-people { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
  .ab-person { display: flex; flex-direction: column; padding: 28px; border-radius: 16px; background: var(--card); border: 1px solid var(--line); }
  .ab-person-top { display: flex; align-items: center; gap: 14px; margin-bottom: 16px; }
  .ab-person .st-avatar { width: 52px; height: 52px; font-size: 16px; }
  .ab-person h3 { margin: 0; font-size: 19px; font-weight: 600; color: var(--ink); }
  .ab-person-role { font-size: 14px; color: var(--ink-3); }
  .ab-person p { flex: 1; margin: 0 0 20px; font-size: 15.5px; line-height: 1.65; color: var(--ink-2); }
  .ab-person-links { display: flex; flex-wrap: wrap; gap: 18px; }
  .ab-beliefs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
  .ab-belief { display: flex; gap: 14px; padding: 24px; border-radius: 16px; background: var(--bg); border: 1px solid var(--line); }
  .ab-belief svg { flex-shrink: 0; margin-top: 3px; color: var(--green); }
  .ab-belief h3 { margin: 0 0 6px; font-size: 17px; font-weight: 600; color: var(--ink); }
  .ab-belief p { margin: 0; font-size: 15px; line-height: 1.6; color: var(--ink-2); }
  .ab-find { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 24px; }
  @media (max-width: 1080px) {
    .ab-does { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .ab-does div:nth-child(3) { border-left: 0; }
    .ab-does div:nth-child(n+3) { border-top: 1px solid var(--line); }
  }
  @media (max-width: 980px) {
    .ab-hero { grid-template-columns: minmax(0, 1fr); gap: 36px; }
    .ab-facts { max-width: 560px; }
  }
  @media (max-width: 860px) {
    .ab-intro, .ab-people, .ab-beliefs { grid-template-columns: 1fr; gap: 24px; }
  }
  @media (max-width: 560px) {
    .ab-does { grid-template-columns: 1fr; }
    .ab-does div, .ab-does div:nth-child(3) { border-left: 0; }
    .ab-does div:nth-child(n+2) { border-top: 1px solid var(--line); }
  }
`;

export default function AboutPage() {
  return (
    <SitePage>
      <style>{CSS}</style>
      <Seo />

      <section className="st-hero">
        <div className="st-wrap ab-hero">
          <div>
            <Crumbs items={[{ label: 'Home', to: '/' }, { label: 'About' }]} />
            <Label>About</Label>
            <h1 className="st-h1">About OPSYRA</h1>
            {/* Answer-first definition: the passage an answer engine can lift whole. */}
            <p className="st-lead">
              <strong>OPSYRA is an AI SEO and Answer Engine Optimization (AEO) platform.</strong> It checks whether
              ChatGPT, Gemini and Perplexity mention a business when customers ask what to buy, scores every page for
              how easily AI can quote it, writes the content that is missing, and checks again every week to show what
              changed. OPSYRA is built and operated from India, and billed in Indian rupees.
            </p>
            <p className="st-lead" style={{ marginTop: 16 }}>
              The name is pronounced <strong>op-SEER-a</strong> and spelled O-P-S-Y-R-A. It is not related to Opstra,
              Opsera or any options-trading product with a similar name.
            </p>
          </div>
          <aside className="ab-facts" aria-labelledby="ab-facts-title">
            <p className="ab-facts-title" id="ab-facts-title">OPSYRA at a glance</p>
            <dl>
              {FACTS.map(f => (
                <div key={f.k}>
                  <dt>{f.k}</dt>
                  <dd>{f.v}</dd>
                </div>
              ))}
            </dl>
          </aside>
        </div>
      </section>

      <section className="st-sec is-white" id="why-we-built-it">
        <div className="st-wrap ab-intro">
          <div className="st-rv">
            <Label>Why we built it</Label>
            <h2 className="st-h2">Search changed. Most tools only guess.</h2>
          </div>
          <div className="st-rv">
            <p className="st-p">
              More and more questions now end in an answer written by AI, such as a ChatGPT reply or a Google AI
              Overview. That answer names a handful of sources, and everyone else is invisible. Ranking fifth used to be
              a partial win. Now, if you are not one of the sources, you get nothing.
            </p>
            <p className="st-p">
              Most tools built for this score whether your pages look ready for AI. That is useful, but it is a guess,
              and an easy one to fool yourself with. We wanted to know what actually matters: when a real buyer asks a
              real question, does the AI name you? OPSYRA started as the tool we built to check that, and grew into a
              product that also fixes what it finds.
            </p>
          </div>
        </div>
      </section>

      <section className="st-sec" id="what-it-does">
        <div className="st-wrap">
          <div className="st-head st-rv">
            <Label>What it does</Label>
            <h2 className="st-h2">One tool for the whole job</h2>
            <p className="st-p">
              Find the problem, fix it, write what is missing and prove it worked. The full detail is on{' '}
              <Link to="/answer-engine-optimization-tool" className="st-link">the AEO platform page</Link>.
            </p>
          </div>
          <div className="ab-does st-rv">
            {DOES.map(d => (
              <div key={d.n}>
                <b>{d.n}</b>
                <h3 className="st-h3">{d.title}</h3>
                <p>{d.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="st-sec is-white" id="who-builds-it">
        <div className="st-wrap">
          <div className="st-head st-rv">
            <Label>Who builds it</Label>
            <h2 className="st-h2">Two co-founders, one product</h2>
            <p className="st-p">
              OPSYRA is built by Nikhil Mishra, who leads the product and the engineering, and Sananda Roy, who leads
              marketing and content. Both write on <Link to="/blog" className="st-link">the blog</Link>, including the
              parts that did not work.
            </p>
          </div>
          <div className="ab-people">
            {authors.map(a => (
              <article key={a.slug} className="ab-person st-rv">
                <div className="ab-person-top">
                  <span className="st-avatar" aria-hidden="true">{a.initials}</span>
                  <div>
                    <h3>{a.name}</h3>
                    <div className="ab-person-role">{a.role}</div>
                  </div>
                </div>
                <p>{a.short}</p>
                <div className="ab-person-links">
                  <Link to={`/authors/${a.slug}`} className="st-link">Read more about {a.name.split(' ')[0]}</Link>
                  <a href={a.linkedin} target="_blank" rel="noopener" className="st-link">LinkedIn <ArrowUpRight size={15} /></a>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="st-sec" id="what-we-believe">
        <div className="st-wrap">
          <div className="st-head st-rv">
            <Label>What we believe</Label>
            <h2 className="st-h2">How we work</h2>
          </div>
          <div className="ab-beliefs">
            {BELIEFS.map(b => (
              <div key={b.title} className="ab-belief st-rv">
                <Check size={18} strokeWidth={2.6} />
                <div>
                  <h3>{b.title}</h3>
                  <p>{b.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="st-sec is-white" id="where-to-find-us">
        <div className="st-wrap">
          <div className="st-head st-rv" style={{ marginBottom: 0 }}>
            <Label>Where to find us</Label>
            <h2 className="st-h2">Say hello</h2>
            <p className="st-p">
              Email <a href={`mailto:${SUPPORT_EMAIL}`} className="st-link">{SUPPORT_EMAIL}</a>, use the{' '}
              <Link to="/contact" className="st-link">contact page</Link>, or find OPSYRA on:
            </p>
            <div className="ab-find">
              {SOCIAL_LINKS.map(s => (
                <a key={s.label} href={s.href} target="_blank" rel="noopener" className="st-chip">OPSYRA on {s.label}</a>
              ))}
            </div>
          </div>
        </div>
      </section>

      <CtaBand />
    </SitePage>
  );
}
