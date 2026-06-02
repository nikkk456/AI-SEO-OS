import { useNavigate } from 'react-router-dom';
import { shellTheme as T } from '../components/shell';
import { SHARED_CSS, SectionTag, PageNav, PageFooter, G } from './_shared';

const W = { maxWidth: 1160, margin: '0 auto', padding: '88px 40px' };

// ── Feature data ──────────────────────────────────────────────────────────────
const PHASE2 = [
  {
    tag: 'CITABILITY',
    title: 'AI Citability Scoring',
    desc: 'Every crawled page receives a 0–100 citability score across 11 signals — the exact criteria AI models use to decide whether to cite, summarise, or skip a page.',
    bullets: ['Answer-first paragraph, FAQ schema, Article/HowTo schema', 'Question-style headings + citable block structure', 'Author byline, original data, word count, freshness', 'Four bands: Highly Citable · Partially Citable · Needs Work · Not AI-Ready', 'AI fix plan with copy-paste schema for every page under 70'],
    stat: { label: 'SIGNALS SCORED PER PAGE', val: '11', pct: 100 },
  },
  {
    tag: 'E-E-A-T',
    title: 'E-E-A-T Signal Audit',
    desc: 'AISEO detects 10+ Experience, Expertise, Authority, and Trust signals across your entire site and produces a site-wide E-E-A-T score with a prioritised improvement plan.',
    bullets: ['Site-wide E-E-A-T score (0–100) with band classification', 'Critical fixes / quick wins / long-term buckets', 'Effort level and estimated point lift per recommendation', 'Author signal requirements surfaced per page'],
    stat: null,
  },
  {
    tag: 'ZERO-CLICK RISK',
    title: 'Zero-Click Risk Assessment',
    desc: 'Each page is classified for zero-click risk — identifying which queries AI answers without sending traffic, so you can defend or pivot before rankings disappear.',
    bullets: ['High / Medium / Low risk per page', 'Query type: factual, navigational, how-to, comparison', 'Per-page reasoning explaining the click threat', 'Feeds directly into Zone Matrix classification'],
    stat: null,
  },
  {
    tag: 'SCHEMA',
    title: 'Schema Detection & JSON-LD',
    desc: 'Detects every schema type already present on each page, flags errors, and auto-generates copy-paste JSON-LD for priority pages that are missing structured data.',
    bullets: ['FAQ, Article, HowTo, Organization, BreadcrumbList detection', 'Schema error flagging with specific fix instructions', 'Auto-generated JSON-LD blocks per page', 'Homepage Organisation schema from business profile'],
    stat: null,
  },
  {
    tag: 'BUSINESS INTEL',
    title: 'Business Intelligence Profile',
    desc: 'One GPT-4o call produces a structured business profile from your crawled content — used to personalise every downstream gap, strategy, and roadmap output.',
    bullets: ['Business model, industry vertical, brand entity type', 'Core value propositions and customer pain points', 'AI query patterns that trigger overviews for your industry', 'Competitive positioning + citation formats AI models use'],
    stat: null,
  },
];

const PHASE3 = [
  {
    tag: 'AUTHORITY',
    title: 'Topical Authority Scorer',
    desc: 'Scores every topic cluster across Coverage (60%) and Depth (40%). One GPT-4o-mini call generates the expected search queries per topic, revealing exactly which subtopics are missing.',
    bullets: ['Coverage × Depth scoring per topic cluster', '5–12 expected queries generated per topic', 'Missing subtopics surfaced as actionable content gaps'],
    stat: { label: 'AVG AUTHORITY GAIN', val: '+34 pts', pct: 70 },
  },
  {
    tag: 'ZONE MATRIX',
    title: 'AEO Zone Matrix',
    desc: 'Every topic cluster is mapped to one of four strategic zones based on coverage vs. AI answerability — giving a clear action for every area of your site.',
    bullets: ['Zone A — Cited: maintain and increase citation rate', 'Zone B — Protect Clicks: add unique data AI cannot replicate', 'Zone C — Skip/Rebuild: consolidate wasted ground', 'Zone D — Opportunity: build fast, highest-leverage content'],
    stat: null,
  },
  {
    tag: 'GAP ANALYSIS',
    title: 'Content Gap Analysis',
    desc: 'Five mechanical gap dimensions run in parallel with a strategic LLM engine, surfacing every missing content opportunity — from thin clusters to AI citation gaps your competitors own.',
    bullets: ['Subtopic, Funnel, FAQ, Entity, and Thin Cluster gaps', 'AI Citation Gaps — topics competitors get cited for', 'Click-Worthy Gaps — AI gives partial answer but users still click', 'Quick Wins — sections missing from existing pages (no new page needed)'],
    stat: { label: 'CONTENT RELEVANCE', val: '91.2%', pct: 91 },
  },
  {
    tag: 'FUNNEL RISK',
    title: 'Funnel Risk Report',
    desc: 'Per-funnel counts with at-risk indicators. TOFU pages that are citation-ready but click-threatened get specific action plans across four buckets.',
    bullets: ['TOFU / MOFU / BOFU page counts with risk flags', 'Optimise for Citation / Add Unique Data / Rebuild / Consolidate', 'MOFU and BOFU protection score with reasoning'],
    stat: null,
  },
  {
    tag: 'SEO STRATEGY',
    title: 'SEO Strategy Engine',
    desc: 'A four-phase agentic pipeline — research, extract, synthesise, output — powered by Tavily live web search. Produces a tailored 1-month content strategy from real-time industry signals.',
    bullets: ['Up to 20 Tavily search rounds: trends, Reddit, news, seasonality', 'Audience personas with emotional triggers and search behaviour', 'Blog recommendations sorted by urgency (Publish Now / This Month / Evergreen)', 'AEO badges, audience fit, and estimated impact per post'],
    stat: null,
  },
  {
    tag: 'CONTENT ROADMAP',
    title: '12-Week Content Roadmap',
    desc: 'A week-by-week publishing calendar built from the gap and strategy outputs. Every brief includes DataForSEO keyword data and a full AEO writer brief.',
    bullets: ['Week 1–12 scheduling algorithm (TOFU → MOFU → BOFU cycle)', 'Target keyword with search volume, difficulty (0–100), and CPC', 'Answer-first opening, FAQ blocks, schema to implement per brief', 'Author signal requirement with reasoning per piece'],
    stat: null,
  },
  {
    tag: 'INTERNAL LINKS',
    title: 'Internal Link Architect',
    desc: 'Cosine similarity across 1536D pgvector embeddings finds every high-relevance internal linking opportunity you\'re missing — with anchor text and reasoning.',
    bullets: ['Every page compared against every other page semantically', 'Ranked suggestions with relevance score', 'Anchor text recommendation and reasoning per suggestion'],
    stat: null,
  },
  {
    tag: 'ENTITIES',
    title: 'Entity Optimiser',
    desc: 'Identifies missing entities by semantic coverage score, surfaces expected entities for your business type, and generates Knowledge Graph assets.',
    bullets: ['Entity coverage < 0.70 pgvector score flagged', 'Missing entities expected for the business type surfaced', 'sameAs links for Google Knowledge Graph', 'Homepage Organisation JSON-LD from business profile'],
    stat: null,
  },
];

const DASHBOARD_TABS = [
  { tab: 'Dashboard',       desc: 'AI Readiness grade, headline metrics, priorities grid, Zone Matrix snapshot, upcoming content' },
  { tab: 'Business Intel',  desc: 'Business identity hero, audience profile, value architecture, AI search landscape, entity gaps, brand plan, homepage schema' },
  { tab: 'Topical Authority', desc: 'Authority hero stats, AEO Zone Matrix, Funnel Risk Report, Topic Clusters (expandable, sorted by action priority)' },
  { tab: 'Gap Analysis',    desc: 'Gap hero stats, strategic bucket cards, AI Citation gaps, Click-Worthy gaps, Quick Wins, rule-based gap grid with filters' },
  { tab: 'SEO Strategy',    desc: 'Strategy hero, monthly content mix, business context, audience personas, news/calendar signals, funnel distribution, blog recommendations' },
  { tab: 'Content Roadmap', desc: 'Plan hero with easy-wins callout, week-by-week brief grid with keyword data and AEO writer briefs' },
  { tab: 'AEO Audit',       desc: 'Citability hero stats, band distribution, zero-click risk map, E-E-A-T signals and plan, schema audit and JSON-LD, per-page expandable scores' },
];

const FAQ = [
  {
    q: 'What is AI citability scoring and how does it work?',
    a: 'AI citability scoring assigns a 0–100 score to every page based on 11 signals that AI models (Google AI Overviews, ChatGPT, Perplexity) use when deciding whether to cite a source. Signals include answer-first structure, FAQ schema, author bylines, original data, and freshness. Pages below 70 receive an AI-generated fix plan with copy-paste schema examples.',
  },
  {
    q: 'How does the AEO Zone Matrix classify my content?',
    a: 'The Zone Matrix plots every topic cluster across two dimensions: topical coverage (how thoroughly your site covers the topic) and AI answerability (whether AI can answer the query without sending a click). This produces four zones — Cited (A), Protect Clicks (B), Skip/Rebuild (C), and Opportunity (D) — each with a specific strategic action.',
  },
  {
    q: 'How long does the full pipeline take to run?',
    a: 'The full three-phase pipeline typically completes in 2–10 minutes depending on site size. Phase 1 (crawl) scales with the number of pages. Phases 2 and 3 run asynchronously via Celery workers. You can leave the tab open and return when notified.',
  },
  {
    q: 'What keyword data does AISEO use for the Content Roadmap?',
    a: 'Every roadmap brief pulls live keyword data from DataForSEO: monthly search volume, keyword difficulty (0–100), CPC, and related keywords. Keyword data is fetched per content gap when Phase 3 runs.',
  },
  {
    q: 'Does AISEO automatically fix my SEO issues?',
    a: 'AISEO generates fix plans, copy-paste schema blocks, and structured content briefs — but it does not push changes directly to your CMS. The fix plans are designed to be actionable by a developer or content editor. Direct CMS integrations (WordPress, Webflow, Contentful) are on the Q1 2027 roadmap.',
  },
  {
    q: 'Which AI models power the analysis?',
    a: 'Phase 2 business intelligence uses GPT-4o for deep analysis. Authority scoring, gap detection, content planning, and strategic gaps use GPT-4o-mini for cost efficiency. The SEO strategy engine uses GPT-4o with Tavily live web search. Google Gemini is supported as a hot-swappable alternative via config.',
  },
];

// ── Component ─────────────────────────────────────────────────────────────────
export default function FeaturesPage() {
  const navigate = useNavigate();

  return (
    <>
      <style>{SHARED_CSS}</style>

      <div style={{ minHeight: '100vh', background: T.bg, color: T.textPrimary, fontFamily: '-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif', overflowX: 'hidden' }}>
        <PageNav active="features" />

        {/* ══ HERO ══════════════════════════════════════════════════════════ */}
        <section style={{ ...W, padding: '80px 40px 72px', textAlign: 'center' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, background: 'var(--lp-green-tint)', border: '1px solid var(--lp-green-border)', borderRadius: 6, padding: '5px 12px', fontSize: 11, fontWeight: 700, color: T.green, letterSpacing: '1.5px', marginBottom: 28, fontFamily: 'monospace' }}>
            3 PHASES · 12 MODULES · ONE PIPELINE
          </div>
          <h1 style={{ fontSize: 'clamp(36px,4.5vw,60px)', fontWeight: 900, lineHeight: 1.05, letterSpacing: '-2px', margin: '0 auto 22px', maxWidth: 760, color: T.textStrong }}>
            Every feature your content needs to win in AI search.
          </h1>
          <p style={{ fontSize: 16, color: T.textSecondary, lineHeight: 1.85, maxWidth: 540, margin: '0 auto 40px' }}>
            One URL. One pipeline. Full citability audit, authority scoring, gap analysis, and a 12-week keyword-backed content roadmap — in minutes.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button onClick={() => navigate('/auth')} className="pg-cta" style={{ padding: '14px 30px', fontSize: 15, borderRadius: 10 }}>Start Free Audit →</button>
            <button onClick={() => navigate('/aeo-geo')} className="pg-ghost" style={{ padding: '14px 24px', fontSize: 15, borderRadius: 10 }}>What is AEO?</button>
          </div>
        </section>

        {/* ══ PIPELINE OVERVIEW ══════════════════════════════════════════════ */}
        <div style={{ borderTop: `1px solid ${T.border}`, borderBottom: `1px solid ${T.border}`, background: 'var(--lp-alt-bg)' }}>
          <div style={{ maxWidth: 1160, margin: '0 auto', padding: '0 40px', display: 'flex', flexWrap: 'wrap' }}>
            {[
              { n: '01', phase: 'Crawl',    color: '#22d3ee', items: '1 module' },
              { n: '02', phase: 'Analyse',  color: '#00d97e', items: '5 modules' },
              { n: '03', phase: 'Strategy', color: '#a78bfa', items: '8 modules' },
            ].map((p, i) => (
              <div key={p.phase} style={{ flex: 1, minWidth: 180, padding: '26px 24px', borderRight: i < 2 ? `1px solid ${T.border}` : 'none', display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{ width: 36, height: 36, borderRadius: 9, background: `rgba(${p.color === '#22d3ee' ? '34,211,238' : p.color === '#00d97e' ? '0,217,126' : '167,139,250'},.12)`, border: `1px solid rgba(${p.color === '#22d3ee' ? '34,211,238' : p.color === '#00d97e' ? '0,217,126' : '167,139,250'},.3)`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <span style={{ fontSize: 11, fontWeight: 800, color: p.color, fontFamily: 'monospace' }}>{p.n}</span>
                </div>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: T.textStrong, marginBottom: 2 }}>Phase {p.n}: {p.phase}</div>
                  <div style={{ fontSize: 12, color: T.textMuted, fontFamily: 'monospace' }}>{p.items}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ══ PHASE 1 ════════════════════════════════════════════════════════ */}
        <section style={W}>
          <SectionTag>[PHASE 1] CRAWL</SectionTag>
          <h2 style={{ fontSize: 'clamp(24px,3vw,38px)', fontWeight: 800, letterSpacing: '-.8px', margin: '0 0 12px', color: T.textStrong }}>Deep Crawler</h2>
          <p style={{ fontSize: 15, color: T.textMuted, lineHeight: 1.85, maxWidth: 620, margin: '0 0 40px' }}>
            BFS traversal discovers every page on the target domain. Respects robots.txt, parses XML sitemaps, normalises URLs, and extracts body text, headings, metadata, and publishing signals — automatically.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(240px,1fr))', gap: 14 }}>
            {[
              { t: 'BFS Traversal',        d: 'Breadth-first crawl from the homepage following all internal links. Handles redirects, deduplicates URL variants.' },
              { t: 'Robots.txt Compliance', d: 'Reads and enforces robots.txt before crawling any path. Sitemaps parsed for additional URL discovery.' },
              { t: 'Content Extraction',    d: 'Trafilatura + BeautifulSoup4 extracts main body text, headings, meta descriptions, author, and published date.' },
              { t: 'Page Classification',   d: 'Every page typed as blog, product, landing, FAQ, or case study — with search intent and funnel stage (TOFU/MOFU/BOFU).' },
            ].map(c => (
              <div key={c.t} className="pg-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                  <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#22d3ee' }} />
                  <span style={{ fontSize: 12, color: '#22d3ee', fontFamily: 'monospace', fontWeight: 700 }}>{c.t.toUpperCase()}</span>
                </div>
                <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.75, margin: 0 }}>{c.d}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ══ PHASE 2 ════════════════════════════════════════════════════════ */}
        <section style={{ background: 'var(--lp-alt-bg)', borderTop: `1px solid ${T.border}`, borderBottom: `1px solid ${T.border}` }}>
          <div style={W}>
            <SectionTag>[PHASE 2] ANALYSE</SectionTag>
            <h2 style={{ fontSize: 'clamp(24px,3vw,38px)', fontWeight: 800, letterSpacing: '-.8px', margin: '0 0 12px', color: T.textStrong }}>AI Analysis Stack</h2>
            <p style={{ fontSize: 15, color: T.textMuted, lineHeight: 1.85, maxWidth: 560, margin: '0 0 48px' }}>
              Five parallel analysis engines run on every crawled page — scoring, embedding, and classifying content for AI search readiness.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: 14 }}>
              {PHASE2.map(f => (
                <div key={f.title} className="pg-alt-card">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                    <span style={{ fontSize: 10, color: T.green, fontFamily: 'monospace', fontWeight: 700, background: 'var(--lp-green-tint)', border: '1px solid var(--lp-green-border)', padding: '2px 8px', borderRadius: 4 }}>{f.tag}</span>
                  </div>
                  <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 10px', color: T.textStrong }}>{f.title}</h3>
                  <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.75, margin: '0 0 16px' }}>{f.desc}</p>
                  <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {f.bullets.map(b => (
                      <li key={b} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12, color: T.textSecondary }}>
                        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ marginTop: 1, flexShrink: 0 }}>
                          <path d="M2 6l3 3 5-5" stroke={G} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                        {b}
                      </li>
                    ))}
                  </ul>
                  {f.stat && (
                    <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 14, marginTop: 16 }}>
                      <div style={{ fontSize: 10, color: T.textFaint, letterSpacing: '1.5px', fontFamily: 'monospace', marginBottom: 8 }}>{f.stat.label}</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{ flex: 1, height: 3, background: T.border, borderRadius: 2, overflow: 'hidden' }}>
                          <div style={{ width: `${f.stat.pct}%`, height: '100%', background: T.green, borderRadius: 2 }} />
                        </div>
                        <span style={{ fontSize: 13, fontWeight: 700, color: T.green }}>{f.stat.val}</span>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ══ PHASE 3 ════════════════════════════════════════════════════════ */}
        <section style={W}>
          <SectionTag>[PHASE 3] STRATEGY</SectionTag>
          <h2 style={{ fontSize: 'clamp(24px,3vw,38px)', fontWeight: 800, letterSpacing: '-.8px', margin: '0 0 12px', color: T.textStrong }}>Strategy & Content Planning</h2>
          <p style={{ fontSize: 15, color: T.textMuted, lineHeight: 1.85, maxWidth: 560, margin: '0 0 48px' }}>
            Eight modules transform the Phase 2 analysis into a complete, actionable content strategy — from authority scores to a 12-week publishing calendar.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: 14 }}>
            {PHASE3.map(f => (
              <div key={f.title} className="pg-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                  <span style={{ fontSize: 10, color: '#a78bfa', fontFamily: 'monospace', fontWeight: 700, background: 'rgba(167,139,250,.1)', border: '1px solid rgba(167,139,250,.25)', padding: '2px 8px', borderRadius: 4 }}>{f.tag}</span>
                </div>
                <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 10px', color: T.textStrong }}>{f.title}</h3>
                <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.75, margin: '0 0 16px' }}>{f.desc}</p>
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {f.bullets.map(b => (
                    <li key={b} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12, color: T.textSecondary }}>
                      <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ marginTop: 1, flexShrink: 0 }}>
                        <path d="M2 6l3 3 5-5" stroke="#a78bfa" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
                      </svg>
                      {b}
                    </li>
                  ))}
                </ul>
                {f.stat && (
                  <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 14, marginTop: 16 }}>
                    <div style={{ fontSize: 10, color: T.textFaint, letterSpacing: '1.5px', fontFamily: 'monospace', marginBottom: 8 }}>{f.stat.label}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ flex: 1, height: 3, background: T.border, borderRadius: 2, overflow: 'hidden' }}>
                        <div style={{ width: `${f.stat.pct}%`, height: '100%', background: T.green, borderRadius: 2 }} />
                      </div>
                      <span style={{ fontSize: 13, fontWeight: 700, color: T.green }}>{f.stat.val}</span>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* ══ CLIENT DASHBOARD ═══════════════════════════════════════════════ */}
        <section style={{ background: 'var(--lp-alt-bg)', borderTop: `1px solid ${T.border}`, borderBottom: `1px solid ${T.border}` }}>
          <div style={W}>
            <SectionTag>[DASHBOARD] 7 TABS</SectionTag>
            <h2 style={{ fontSize: 'clamp(24px,3vw,38px)', fontWeight: 800, letterSpacing: '-.8px', margin: '0 0 12px', color: T.textStrong }}>Everything in one client dashboard.</h2>
            <p style={{ fontSize: 15, color: T.textMuted, lineHeight: 1.85, maxWidth: 520, margin: '0 0 48px' }}>
              All pipeline outputs are surfaced in a structured seven-tab dashboard — designed for founders, content teams, and agencies.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))', gap: 12 }}>
              {DASHBOARD_TABS.map((t, i) => (
                <div key={t.tab} className="pg-alt-card" style={{ display: 'flex', gap: 14 }}>
                  <div style={{ width: 28, height: 28, borderRadius: 7, background: 'var(--lp-green-tint)', border: '1px solid var(--lp-green-border)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <span style={{ fontSize: 11, fontWeight: 800, color: T.green, fontFamily: 'monospace' }}>0{i + 1}</span>
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: T.textStrong, marginBottom: 6 }}>{t.tab}</div>
                    <p style={{ fontSize: 12, color: T.textMuted, lineHeight: 1.7, margin: 0 }}>{t.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ══ FAQ ════════════════════════════════════════════════════════════ */}
        <section style={W}>
          <SectionTag>[FAQ] FEATURES</SectionTag>
          <h2 style={{ fontSize: 'clamp(24px,3vw,38px)', fontWeight: 800, letterSpacing: '-.8px', margin: '0 0 48px', color: T.textStrong }}>Common questions about the platform.</h2>
          <div style={{ maxWidth: 800 }}>
            {FAQ.map(item => (
              <div key={item.q} className="pg-faq">
                <h3 style={{ fontSize: 16, fontWeight: 700, color: T.textStrong, margin: '0 0 10px' }}>{item.q}</h3>
                <p style={{ fontSize: 14, color: T.textSecondary, lineHeight: 1.8, margin: 0 }}>{item.a}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ══ CTA ════════════════════════════════════════════════════════════ */}
        <section style={{ padding: '100px 40px 110px', textAlign: 'center', position: 'relative', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', width: 600, height: 600, borderRadius: '50%', background: 'radial-gradient(circle, var(--lp-green-glow) 0%, transparent 65%)', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', pointerEvents: 'none' }} />
          <div style={{ position: 'absolute', top: 0, left: '15%', right: '15%', height: 1, background: 'linear-gradient(90deg, transparent, var(--lp-green-line), transparent)' }} />
          <div style={{ maxWidth: 560, margin: '0 auto', position: 'relative' }}>
            <SectionTag>[GET STARTED]</SectionTag>
            <h2 style={{ fontSize: 'clamp(30px,4vw,50px)', fontWeight: 900, letterSpacing: '-1.5px', margin: '0 0 18px', lineHeight: 1.08, color: T.textStrong }}>
              Run your first free audit today.
            </h2>
            <p style={{ color: T.textMuted, fontSize: 15, margin: '0 0 36px', lineHeight: 1.85 }}>
              Drop your URL. The full pipeline runs automatically — citability scores, zone matrix, gap analysis, and a 12-week roadmap in minutes.
            </p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginBottom: 16 }}>
              <button onClick={() => navigate('/auth')} className="pg-cta"   style={{ padding: '15px 36px', fontSize: 15, borderRadius: 11 }}>Start Free Audit →</button>
              <button onClick={() => navigate('/aeo-geo')} className="pg-ghost" style={{ padding: '15px 24px', fontSize: 15, borderRadius: 11 }}>Learn about AEO</button>
            </div>
            <p style={{ fontSize: 12, color: T.textFaint, margin: 0 }}>No credit card required · First analysis free</p>
          </div>
        </section>

        <PageFooter />
      </div>
    </>
  );
}
