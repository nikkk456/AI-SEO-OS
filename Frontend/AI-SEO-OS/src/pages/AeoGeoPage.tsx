import { useNavigate } from 'react-router-dom';
import { shellTheme as T } from '../components/shell';
import { SHARED_CSS, SectionTag, PageNav, PageFooter, G } from './_shared';
import { Seo } from '../components/Seo';

const W = { maxWidth: 1160, margin: '0 auto', padding: '88px 40px' };

const FAQ = [
  {
    q: 'What is Answer Engine Optimization (AEO)?',
    a: 'Answer Engine Optimization (AEO) is the practice of structuring web content so that AI-powered answer engines — Google AI Overviews, ChatGPT, and Perplexity — are more likely to cite it in their responses. Unlike traditional SEO which targets blue-link rankings, AEO targets the synthesised answer layer that now appears above organic results.',
  },
  {
    q: 'What is Generative Engine Optimization (GEO)?',
    a: 'Generative Engine Optimization (GEO) refers to optimising content for large language model-powered search interfaces that generate natural-language answers. GEO is the broader term: it encompasses AEO but also includes optimising for AI assistants, voice interfaces, and any system that synthesises answers from your content rather than linking directly to it.',
  },
  {
    q: 'How is AEO different from traditional SEO?',
    a: 'Traditional SEO optimises for ranking signals (backlinks, keywords, site speed) to appear in blue-link results. AEO optimises for citation signals — answer-first structure, FAQ schema, E-E-A-T, and factual density — that determine whether an AI model uses your content to construct its answer. A page can rank in position 1 and still be skipped by AI Overviews if it lacks these signals.',
  },
  {
    q: 'How do I optimise content for Google AI Overviews?',
    a: 'Google AI Overviews favour pages with answer-first opening paragraphs, FAQ schema markup, clear heading structure framed as questions, strong author signals (bylines, credentials), and original data or statistics. OPSYRA scores every page across these 11 signals and generates a per-page fix plan for pages scoring below 70.',
  },
  {
    q: 'What is an AI citability score?',
    a: 'An AI citability score is a 0–100 rating that measures how well a page meets the citation criteria used by AI answer engines. OPSYRA calculates this across 11 weighted signals — including schema markup, content structure, author presence, and freshness — and places every page into one of four bands: Highly Citable (≥80), Partially Citable (55–79), Needs Work (30–54), or Not AI-Ready (<30).',
  },
  {
    q: 'How do I get my content cited in ChatGPT responses?',
    a: 'ChatGPT\'s browse mode and retrieval systems favour structured, factual content with clear authorship, concise answer blocks, and strong topical coverage. Specifically: use FAQ markup, structure paragraphs to answer one question each, include original research or statistics, maintain active publishing cadence for freshness signals, and ensure your site has clear entity associations (Organisation schema, sameAs links).',
  },
  {
    q: 'What is the AEO Zone Matrix and how should I use it?',
    a: 'The AEO Zone Matrix classifies every topic cluster on your site into one of four zones based on two dimensions: how thoroughly you cover the topic (coverage) and whether AI can answer the query without sending a click (AI answerability). Zone D (low coverage, AI cannot answer) is the highest-leverage opportunity — build content there first. Zone A (high coverage, AI cites you) should be maintained. Zone B (high coverage, AI self-answers) needs unique data to defend clicks. Zone C (low coverage, AI self-answers) should be consolidated.',
  },
];

const SIGNALS = [
  { signal: 'Answer-first opening paragraph', pts: 15, group: 'Structure' },
  { signal: 'FAQ schema markup',              pts: 15, group: 'Schema' },
  { signal: 'Article / HowTo schema',         pts: 10, group: 'Schema' },
  { signal: 'Question-style headings',        pts: 10, group: 'Structure' },
  { signal: 'Citable block structure',        pts: 10, group: 'Structure' },
  { signal: 'Author byline present',          pts: 10, group: 'E-E-A-T' },
  { signal: 'Original data or statistics',    pts: 10, group: 'Content' },
  { signal: 'Word count in 600–2500 range',   pts:  5, group: 'Content' },
  { signal: 'Authority outbound links',       pts:  5, group: 'E-E-A-T' },
  { signal: 'Freshness (published < 12 mo)',  pts:  5, group: 'E-E-A-T' },
  { signal: 'Meta description present',       pts:  5, group: 'Schema' },
];

const GROUP_COLORS: Record<string, string> = {
  Structure: '#22d3ee',
  Schema:    '#00d97e',
  'E-E-A-T': '#a78bfa',
  Content:   '#fbbf24',
};

const ZONES = [
  { zone: 'A', name: 'CITED',          color: '#00d97e', rgb: '0,217,126',   hiCov: true,  aiCites: true,  action: 'Maintain + increase citation rate', detail: 'Your content thoroughly covers the topic and AI already cites it. Focus on keeping content fresh, increasing citation frequency, and protecting your position.' },
  { zone: 'B', name: 'PROTECT CLICKS', color: '#fbbf24', rgb: '251,191,36',  hiCov: true,  aiCites: false, action: 'Add unique data AI cannot replicate',  detail: 'High coverage but AI is answering queries itself without sending traffic. The only sustainable defence is content that AI cannot synthesise — original research, proprietary data, and tools.' },
  { zone: 'C', name: 'SKIP / REBUILD', color: '#f87171', rgb: '248,113,113', hiCov: false, aiCites: false, action: 'Consolidate or pivot to gaps',           detail: 'Low coverage in a space AI already handles. Continuing to invest here yields diminishing returns. Consolidate thin pages and redirect effort to Zone D topics.' },
  { zone: 'D', name: 'OPPORTUNITY ★',  color: '#a78bfa', rgb: '167,139,250', hiCov: false, aiCites: true,  action: 'Build content fast — highest leverage',  detail: 'Low coverage but AI cannot currently answer the query well. This is the highest-leverage zone: you can own topics before AI catches up. Build comprehensive, citable content here immediately.' },
];

export default function AeoGeoPage() {
  const navigate = useNavigate();

  return (
    <>
      <style>{SHARED_CSS}</style>

      <div style={{ minHeight: '100vh', background: T.bg, color: T.textPrimary, fontFamily: '-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif', overflowX: 'hidden' }}>
        <Seo />
        <PageNav active="aeo" />

        {/* ══ HERO ══════════════════════════════════════════════════════════ */}
        <section style={{ ...W, padding: '80px 40px 72px', textAlign: 'center' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, background: 'var(--lp-green-tint)', border: '1px solid var(--lp-green-border)', borderRadius: 6, padding: '5px 12px', fontSize: 11, fontWeight: 700, color: T.green, letterSpacing: '1.5px', marginBottom: 28, fontFamily: 'monospace' }}>
            ANSWER ENGINE OPTIMIZATION · GENERATIVE ENGINE OPTIMIZATION
          </div>
          <h1 style={{ fontSize: 'clamp(36px,4.5vw,60px)', fontWeight: 900, lineHeight: 1.05, letterSpacing: '-2px', margin: '0 auto 22px', maxWidth: 740, color: T.textStrong }}>
            AEO and GEO: The new rules of AI search.
          </h1>
          <p style={{ fontSize: 16, color: T.textSecondary, lineHeight: 1.85, maxWidth: 580, margin: '0 auto 40px' }}>
            Traditional SEO built your visibility in blue-link results. AEO and GEO build your visibility in the AI-generated answers that now appear above them — and answer 40% of queries before a click ever happens.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button onClick={() => navigate('/pricing')} className="pg-cta"     style={{ padding: '14px 30px', fontSize: 15, borderRadius: 10 }}>Run Your AEO Audit →</button>
            <button onClick={() => navigate('/contact')} className="pg-ghost" style={{ padding: '14px 24px', fontSize: 15, borderRadius: 10 }}>Contact us</button>
          </div>
        </section>

        {/* ══ DEFINITIONS ═══════════════════════════════════════════════════ */}
        <section style={{ background: 'var(--lp-alt-bg)', borderTop: `1px solid ${T.border}`, borderBottom: `1px solid ${T.border}` }}>
          <div style={{ ...W, display: 'flex', gap: 14, flexWrap: 'wrap' }}>
            {[
              {
                abbr: 'AEO', full: 'Answer Engine Optimization', color: '#00d97e', rgb: '0,217,126',
                def: 'The practice of structuring content so that AI-powered answer engines — Google AI Overviews, ChatGPT, and Perplexity — are more likely to cite it in their generated responses.',
                why: 'AI Overviews now appear on 40%+ of Google searches. A page can rank #1 and still be invisible if it isn\'t structured for citation. AEO fixes this.',
                bullets: ['Answer-first content structure', 'FAQ and Article schema markup', 'Strong author and E-E-A-T signals', 'Original data and statistics'],
              },
              {
                abbr: 'GEO', full: 'Generative Engine Optimization', color: '#a78bfa', rgb: '167,139,250',
                def: 'The broader practice of optimising content for any system that generates natural-language answers — including AI assistants, voice interfaces, and large language model-powered search.',
                why: 'LLM-powered interfaces are becoming the primary discovery layer for information. GEO ensures your content is the source those interfaces draw from.',
                bullets: ['Entity and Knowledge Graph presence', 'Topical authority across subtopics', 'Structured data for all content types', 'Comprehensive coverage to prevent knowledge gaps'],
              },
            ].map(d => (
              <div key={d.abbr} className="pg-alt-card" style={{ flex: 1, minWidth: 280 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
                  <div style={{ width: 44, height: 44, borderRadius: 11, background: `rgba(${d.rgb},.12)`, border: `1.5px solid rgba(${d.rgb},.3)`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <span style={{ fontSize: 13, fontWeight: 900, color: d.color }}>{d.abbr}</span>
                  </div>
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: T.textStrong }}>{d.full}</div>
                  </div>
                </div>
                <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.8, margin: '0 0 14px' }}>{d.def}</p>
                <div style={{ background: 'var(--lp-green-tint)', border: '1px solid var(--lp-green-border)', borderRadius: 8, padding: '10px 14px', marginBottom: 16 }}>
                  <p style={{ fontSize: 12, color: T.textSecondary, margin: 0, lineHeight: 1.7 }}><strong style={{ color: T.green }}>Why it matters:</strong> {d.why}</p>
                </div>
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {d.bullets.map(b => (
                    <li key={b} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: T.textSecondary }}>
                      <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                        <path d="M2 6l3 3 5-5" stroke={d.color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
                      </svg>
                      {b}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {/* ══ AEO VS TRADITIONAL SEO ════════════════════════════════════════ */}
        <section style={W}>
          <SectionTag>[01] THE DIFFERENCE</SectionTag>
          <h2 style={{ fontSize: 'clamp(24px,3vw,38px)', fontWeight: 800, letterSpacing: '-.8px', margin: '0 0 12px', color: T.textStrong }}>AEO vs. Traditional SEO</h2>
          <p style={{ fontSize: 15, color: T.textMuted, lineHeight: 1.85, maxWidth: 560, margin: '0 0 40px' }}>
            Both disciplines matter — but they optimise for different outcomes. Traditional SEO earns the click. AEO earns the citation.
          </p>
          <div style={{ border: `1px solid ${T.border}`, borderRadius: 14, overflow: 'hidden' }}>
            {/* Header */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', background: 'var(--lp-alt-bg)', borderBottom: `1px solid ${T.border}` }}>
              <div style={{ padding: '14px 20px', fontSize: 11, fontWeight: 700, color: T.textMuted, fontFamily: 'monospace', letterSpacing: '.08em' }}>DIMENSION</div>
              <div style={{ padding: '14px 20px', fontSize: 11, fontWeight: 700, color: '#64748b', fontFamily: 'monospace', letterSpacing: '.08em', borderLeft: `1px solid ${T.border}` }}>TRADITIONAL SEO</div>
              <div style={{ padding: '14px 20px', fontSize: 11, fontWeight: 700, color: T.green, fontFamily: 'monospace', letterSpacing: '.08em', borderLeft: `1px solid ${T.border}` }}>AEO / GEO</div>
            </div>
            {[
              { dim: 'Target',         seo: 'Blue-link ranking in SERPs',      aeo: 'Citation in AI-generated answers' },
              { dim: 'Success metric', seo: 'Position 1–3 ranking',            aeo: 'Cited in AI Overview or LLM response' },
              { dim: 'Key signals',    seo: 'Backlinks, keywords, Core Web Vitals', aeo: 'Schema, E-E-A-T, answer structure, entities' },
              { dim: 'Content style',  seo: 'Keyword-optimised long-form',     aeo: 'Answer-first, FAQ-led, citable blocks' },
              { dim: 'Threat',         seo: 'Competitors outranking you',      aeo: 'AI answering the query without a click' },
              { dim: 'Strategy tool',  seo: 'Keyword research + link building', aeo: 'Zone Matrix + citability scoring + gap analysis' },
            ].map((r, i) => (
              <div key={r.dim} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', borderBottom: i < 5 ? `1px solid ${T.border}` : 'none' }}>
                <div style={{ padding: '14px 20px', fontSize: 13, fontWeight: 600, color: T.textStrong }}>{r.dim}</div>
                <div style={{ padding: '14px 20px', fontSize: 13, color: T.textMuted, borderLeft: `1px solid ${T.border}` }}>{r.seo}</div>
                <div style={{ padding: '14px 20px', fontSize: 13, color: T.textSecondary, borderLeft: `1px solid ${T.border}` }}>{r.aeo}</div>
              </div>
            ))}
          </div>
        </section>

        {/* ══ THREE AI ENGINES ══════════════════════════════════════════════ */}
        <section style={{ background: 'var(--lp-alt-bg)', borderTop: `1px solid ${T.border}`, borderBottom: `1px solid ${T.border}` }}>
          <div style={W}>
            <SectionTag>[02] THE PLATFORMS</SectionTag>
            <h2 style={{ fontSize: 'clamp(24px,3vw,38px)', fontWeight: 800, letterSpacing: '-.8px', margin: '0 0 12px', color: T.textStrong }}>The three AI search engines that matter.</h2>
            <p style={{ fontSize: 15, color: T.textMuted, lineHeight: 1.85, maxWidth: 540, margin: '0 0 48px' }}>
              Each engine cites content differently. OPSYRA audits your pages against all three signal sets.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: 14 }}>
              {[
                {
                  name: 'Google AI Overviews', dot: '#4285F4', stat: '40%', statLabel: 'of searches trigger an AI Overview',
                  how: 'AI Overviews synthesise answers from multiple top-ranking pages. A page must have answer-first structure, FAQ schema, and clear heading hierarchy to be included.',
                  signals: ['FAQ Schema (JSON-LD)', 'Answer-first H2s', 'E-E-A-T author signals', 'Original data/statistics'],
                },
                {
                  name: 'ChatGPT + Browse', dot: '#10A37F', stat: '100M+', statLabel: 'daily active users asking questions',
                  how: 'GPT-4o\'s browse mode retrieves and cites current web pages. It favours structured, factual pages with clear authorship, concise answer blocks, and strong entity associations.',
                  signals: ['Article schema markup', 'Clear author bylines', 'Structured answer paragraphs', 'Organisation / Entity schema'],
                },
                {
                  name: 'Perplexity AI', dot: '#20B2AA', stat: '15M+', statLabel: 'monthly users expecting cited answers',
                  how: 'Perplexity\'s answer engine rewards factual density, clear sourcing, and high information-to-word-count ratio. Pages with well-structured statistics and definitions rank highest for citation.',
                  signals: ['High factual density', 'Definition-first structure', 'Statistical data and figures', 'Short, citable paragraphs'],
                },
              ].map(e => (
                <div key={e.name} className="pg-alt-card">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: e.dot }} />
                    <span style={{ fontSize: 14, fontWeight: 700, color: T.textStrong }}>{e.name}</span>
                  </div>
                  <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.75, margin: '0 0 18px' }}>{e.how}</p>
                  <div style={{ display: 'flex', gap: 20, marginBottom: 18, padding: '14px 0', borderTop: `1px solid ${T.border}`, borderBottom: `1px solid ${T.border}` }}>
                    <div>
                      <div style={{ fontSize: 22, fontWeight: 800, color: T.textStrong, letterSpacing: '-0.5px' }}>{e.stat}</div>
                      <div style={{ fontSize: 11, color: T.textFaint }}>{e.statLabel}</div>
                    </div>
                  </div>
                  <div style={{ fontSize: 11, color: T.textMuted, fontFamily: 'monospace', marginBottom: 8, letterSpacing: '.06em' }}>KEY CITATION SIGNALS</div>
                  <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {e.signals.map(s => (
                      <li key={s} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: T.textSecondary }}>
                        <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                          <path d="M2 5l2.5 2.5L8 2" stroke={G} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                        {s}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ══ 11 CITABILITY SIGNALS ════════════════════════════════════════ */}
        <section style={W}>
          <SectionTag>[03] THE FRAMEWORK</SectionTag>
          <h2 style={{ fontSize: 'clamp(24px,3vw,38px)', fontWeight: 800, letterSpacing: '-.8px', margin: '0 0 12px', color: T.textStrong }}>The 11 signals that determine AI citability.</h2>
          <p style={{ fontSize: 15, color: T.textMuted, lineHeight: 1.85, maxWidth: 580, margin: '0 0 48px' }}>
            OPSYRA scores every page on the exact signals AI models use when deciding whether to include content in a generated answer. Pages below 70 receive a per-page fix plan.
          </p>

          {/* Signal groups legend */}
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 32 }}>
            {Object.entries(GROUP_COLORS).map(([group, color]) => (
              <div key={group} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <div style={{ width: 8, height: 8, borderRadius: '50%', background: color }} />
                <span style={{ fontSize: 12, color: T.textMuted }}>{group}</span>
              </div>
            ))}
          </div>

          <div style={{ border: `1px solid ${T.border}`, borderRadius: 14, overflow: 'hidden' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', background: 'var(--lp-alt-bg)', borderBottom: `1px solid ${T.border}`, padding: '12px 20px' }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: T.textFaint, fontFamily: 'monospace', letterSpacing: '.08em' }}>SIGNAL</span>
              <span style={{ fontSize: 11, fontWeight: 700, color: T.textFaint, fontFamily: 'monospace', letterSpacing: '.08em', textAlign: 'right' as const, paddingRight: 16 }}>CATEGORY</span>
              <span style={{ fontSize: 11, fontWeight: 700, color: T.textFaint, fontFamily: 'monospace', letterSpacing: '.08em', textAlign: 'right' as const, minWidth: 60 }}>MAX PTS</span>
            </div>
            {SIGNALS.map((s, i) => (
              <div key={s.signal} style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', padding: '13px 20px', borderBottom: i < SIGNALS.length - 1 ? `1px solid ${T.border}` : 'none', alignItems: 'center' }}>
                <span style={{ fontSize: 13, color: T.textSecondary }}>{s.signal}</span>
                <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 4, fontFamily: 'monospace', fontWeight: 700, color: GROUP_COLORS[s.group], background: `${GROUP_COLORS[s.group]}14`, border: `1px solid ${GROUP_COLORS[s.group]}30`, marginRight: 16, whiteSpace: 'nowrap' as const }}>{s.group.toUpperCase()}</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: T.textStrong, textAlign: 'right' as const, minWidth: 60, fontFamily: 'monospace' }}>{s.pts} pts</span>
              </div>
            ))}
            <div style={{ padding: '13px 20px', background: 'var(--lp-alt-bg)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: `1px solid ${T.border}` }}>
              <span style={{ fontSize: 12, color: T.textMuted }}>Total score</span>
              <span style={{ fontSize: 15, fontWeight: 800, color: T.green, fontFamily: 'monospace' }}>100 pts</span>
            </div>
          </div>
        </section>

        {/* ══ ZONE MATRIX ═══════════════════════════════════════════════════ */}
        <section style={{ background: 'var(--lp-alt-bg)', borderTop: `1px solid ${T.border}`, borderBottom: `1px solid ${T.border}` }}>
          <div style={W}>
            <SectionTag>[04] ZONE MATRIX</SectionTag>
            <h2 style={{ fontSize: 'clamp(24px,3vw,38px)', fontWeight: 800, letterSpacing: '-.8px', margin: '0 0 12px', color: T.textStrong }}>Map every topic to a strategic action.</h2>
            <p style={{ fontSize: 15, color: T.textMuted, lineHeight: 1.85, maxWidth: 560, margin: '0 0 48px' }}>
              The AEO Zone Matrix classifies each topic cluster on your site into one of four zones — giving a clear, data-driven action for every area of your content strategy.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, maxWidth: 900, margin: '0 auto' }}>
              {ZONES.map(z => (
                <div key={z.zone} className="pg-alt-card">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                    <div style={{ width: 36, height: 36, borderRadius: 9, background: `rgba(${z.rgb},.12)`, border: `1.5px solid rgba(${z.rgb},.32)`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <span style={{ fontSize: 15, fontWeight: 900, color: z.color }}>{z.zone}</span>
                    </div>
                    <span style={{ fontSize: 13, fontWeight: 700, color: T.textSecondary, letterSpacing: '.06em' }}>{z.name}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 7, marginBottom: 14, flexWrap: 'wrap' }}>
                    {[
                      { label: z.hiCov  ? 'HIGH COVERAGE' : 'LOW COVERAGE',   ok: z.hiCov },
                      { label: z.aiCites ? 'AI CITES YOU' : 'AI SELF-ANSWERS', ok: z.aiCites },
                    ].map(tag => (
                      <span key={tag.label} style={{ fontSize: 10, padding: '2px 8px', borderRadius: 4, fontFamily: 'monospace', background: tag.ok ? 'var(--lp-green-tint)' : T.surfaceHover, color: tag.ok ? T.green : T.textMuted, border: `1px solid ${tag.ok ? 'var(--lp-green-border)' : T.border}` }}>
                        {tag.label}
                      </span>
                    ))}
                  </div>
                  <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.75, margin: '0 0 12px' }}>{z.detail}</p>
                  <div style={{ fontSize: 11, color: z.color, fontFamily: 'monospace', display: 'flex', alignItems: 'center', gap: 5 }}>
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                      <path d="M2 5h6M5 2l3 3-3 3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                    {z.action}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ══ HOW OPSYRA HANDLES AEO ══════════════════════════════════════════ */}
        <section style={W}>
          <SectionTag>[05] OPSYRA'S APPROACH</SectionTag>
          <h2 style={{ fontSize: 'clamp(24px,3vw,38px)', fontWeight: 800, letterSpacing: '-.8px', margin: '0 0 12px', color: T.textStrong }}>From URL to complete AEO strategy in minutes.</h2>
          <p style={{ fontSize: 15, color: T.textMuted, lineHeight: 1.85, maxWidth: 560, margin: '0 0 48px' }}>
            OPSYRA automates the entire AEO audit and strategy pipeline — from crawl to per-page fix plans to 12-week publishing calendar.
          </p>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
            {[
              { n: '01', title: 'Crawl your entire site',             desc: 'BFS deep crawler discovers every page, classifies it by type and funnel stage, and extracts full content for analysis.' },
              { n: '02', title: 'Score every page for AI citability', desc: 'Eleven-signal scoring per page. Pages below 70 get an AI-generated fix plan with copy-paste schema and rewrite instructions.' },
              { n: '03', title: 'Classify into the Zone Matrix',      desc: 'Every topic cluster is mapped to A/B/C/D based on coverage and AI answerability. You get a clear strategic action for each.' },
              { n: '04', title: 'Generate a 12-week content roadmap', desc: 'Gap analysis, keyword research, and strategy synthesis produce a week-by-week publishing calendar with full AEO writer briefs.' },
            ].map(s => (
              <div key={s.n} className="pg-card" style={{ flex: '1', minWidth: '220px' }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--lp-green-tint)', border: '1px solid var(--lp-green-border)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
                  <span style={{ fontSize: 11, fontWeight: 800, color: T.green, fontFamily: 'monospace' }}>{s.n}</span>
                </div>
                <h3 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 10px', color: T.textStrong }}>{s.title}</h3>
                <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.75, margin: 0 }}>{s.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ══ FAQ ════════════════════════════════════════════════════════════ */}
        <section style={{ background: 'var(--lp-alt-bg)', borderTop: `1px solid ${T.border}`, borderBottom: `1px solid ${T.border}` }}>
          <div style={W}>
            <SectionTag>[FAQ] AEO / GEO</SectionTag>
            <h2 style={{ fontSize: 'clamp(24px,3vw,38px)', fontWeight: 800, letterSpacing: '-.8px', margin: '0 0 48px', color: T.textStrong }}>Frequently asked questions about AEO and GEO.</h2>
            <div style={{ maxWidth: 800 }}>
              {FAQ.map(item => (
                <div key={item.q} className="pg-faq">
                  <h3 style={{ fontSize: 16, fontWeight: 700, color: T.textStrong, margin: '0 0 10px' }}>{item.q}</h3>
                  <p style={{ fontSize: 14, color: T.textSecondary, lineHeight: 1.8, margin: 0 }}>{item.a}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ══ CTA ════════════════════════════════════════════════════════════ */}
        <section style={{ padding: '100px 40px 110px', textAlign: 'center', position: 'relative', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', width: 600, height: 600, borderRadius: '50%', background: 'radial-gradient(circle, var(--lp-green-glow) 0%, transparent 65%)', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', pointerEvents: 'none' }} />
          <div style={{ position: 'absolute', top: 0, left: '15%', right: '15%', height: 1, background: 'linear-gradient(90deg, transparent, var(--lp-green-line), transparent)' }} />
          <div style={{ maxWidth: 560, margin: '0 auto', position: 'relative' }}>
            <SectionTag>[GET STARTED]</SectionTag>
            <h2 style={{ fontSize: 'clamp(30px,4vw,50px)', fontWeight: 900, letterSpacing: '-1.5px', margin: '0 0 18px', lineHeight: 1.08, color: T.textStrong }}>
              Start getting cited in AI search today.
            </h2>
            <p style={{ color: T.textMuted, fontSize: 15, margin: '0 0 36px', lineHeight: 1.85 }}>
              Drop your URL. Citability scores, Zone Matrix, gap analysis, and a 12-week keyword-backed roadmap — in minutes.
            </p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginBottom: 16 }}>
              <button onClick={() => navigate('/pricing')} className="pg-cta"     style={{ padding: '15px 36px', fontSize: 15, borderRadius: 11 }}>Run Your AEO Audit →</button>
              <button onClick={() => navigate('/contact')} className="pg-ghost" style={{ padding: '15px 24px', fontSize: 15, borderRadius: 11 }}>Contact us</button>
            </div>
            <p style={{ fontSize: 12, color: T.textFaint, margin: 0 }}>Plans from ₹3,299/mo · 14-day money-back guarantee</p>
          </div>
        </section>

        <PageFooter />
      </div>
    </>
  );
}
