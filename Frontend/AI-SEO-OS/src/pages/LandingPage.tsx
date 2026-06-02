import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ThemeToggle, shellTheme as T } from '../components/shell';

// Kept for SVG *presentation* attributes — CSS vars don't work there
const G = '#00d97e';

const CSS = `
  /* ── Landing-page theme tokens ───────────────────────────────────── */
  :root {
    --lp-nav-bg:          rgba(8,8,8,.94);
    --lp-alt-bg:          #0a0a0a;
    --lp-green-tint:      rgba(0,217,126,.08);
    --lp-green-tint-md:   rgba(0,217,126,.13);
    --lp-green-border:    rgba(0,217,126,.22);
    --lp-green-border-md: rgba(0,217,126,.32);
    --lp-green-glow:      rgba(0,217,126,.055);
    --lp-green-line:      rgba(0,217,126,.3);
    --lp-score-bg:        #111111;
    --lp-score-row:       rgba(255,255,255,.03);
    /* Terminal tokens */
    --lp-term-bg:         #0d0d0d;
    --lp-term-chrome:     #111111;
    --lp-term-border:     rgba(255,255,255,.1);
    --lp-term-divider:    rgba(255,255,255,.06);
    --lp-term-shadow:     0 0 0 1px rgba(255,255,255,.03), 0 28px 72px rgba(0,0,0,.5);
    --lp-term-label:      rgba(255,255,255,.15);
    --lp-term-ts:         rgba(255,255,255,.12);
    --lp-term-msg:        rgba(255,255,255,.55);
    --lp-term-task:       rgba(255,255,255,.38);
    --lp-term-proc:       rgba(255,255,255,.22);
    --lp-term-indent:     rgba(255,255,255,.05);
  }
  :root[data-theme="light"] {
    --lp-nav-bg:          rgba(248,250,252,.96);
    --lp-alt-bg:          #eef2f7;
    --lp-green-tint:      rgba(21,128,61,.07);
    --lp-green-tint-md:   rgba(21,128,61,.12);
    --lp-green-border:    rgba(21,128,61,.28);
    --lp-green-border-md: rgba(21,128,61,.42);
    --lp-green-glow:      rgba(21,128,61,.06);
    --lp-green-line:      rgba(21,128,61,.35);
    --lp-score-bg:        #ffffff;
    --lp-score-row:       rgba(0,0,0,.03);
    /* Terminal tokens — light mode */
    --lp-term-bg:         #ffffff;
    --lp-term-chrome:     #f8fafc;
    --lp-term-border:     #e2e8f0;
    --lp-term-divider:    #e2e8f0;
    --lp-term-shadow:     0 0 0 1px #e2e8f0, 0 12px 40px rgba(0,0,0,.08);
    --lp-term-label:      #94a3b8;
    --lp-term-ts:         #94a3b8;
    --lp-term-msg:        #334155;
    --lp-term-task:       #475569;
    --lp-term-proc:       #94a3b8;
    --lp-term-indent:     #e2e8f0;
  }

  /* ── Light-mode component overrides ─────────────────────────────── */

  /* CTA button — dark green bg in light mode needs white text, not black */
  :root[data-theme="light"] .lp-cta { color: #ffffff; }

  /* Ghost button — border far too faint on white */
  :root[data-theme="light"] .lp-ghost {
    border-color: #94a3b8;
    color: #475569;
  }
  :root[data-theme="light"] .lp-ghost:hover {
    border-color: #475569;
    color: #0f172a;
  }

  /* Nav buttons — better contrast on light nav */
  :root[data-theme="light"] .lp-nav-btn { color: #64748b; }
  :root[data-theme="light"] .lp-nav-btn:hover { color: #0f172a; }

  /* Cards — add a subtle shadow so they lift off the background */
  :root[data-theme="light"] .lp-card {
    border-color: #dde3ec;
    box-shadow: 0 1px 4px rgba(0,0,0,.06);
  }
  :root[data-theme="light"] .lp-card:hover {
    border-color: rgba(21,128,61,.4);
    box-shadow: 0 4px 16px rgba(0,0,0,.08);
  }

  /* Phase / zone cards — white surface on the grey section bg */
  :root[data-theme="light"] .lp-phase-card,
  :root[data-theme="light"] .lp-zone-card {
    background: #ffffff;
    border-color: #dde3ec;
    box-shadow: 0 2px 8px rgba(0,0,0,.06), 0 0 0 1px rgba(0,0,0,.02);
  }
  :root[data-theme="light"] .lp-phase-card:hover,
  :root[data-theme="light"] .lp-zone-card:hover {
    border-color: rgba(21,128,61,.4);
    box-shadow: 0 4px 16px rgba(0,0,0,.08);
  }

  /* Roadmap cards */
  :root[data-theme="light"] .lp-road-card {
    border-color: #dde3ec;
    box-shadow: 0 1px 3px rgba(0,0,0,.05);
  }
  :root[data-theme="light"] .lp-road-card:hover {
    border-color: rgba(21,128,61,.35);
  }

  /* ── Animations ──────────────────────────────────────────────────── */
  @keyframes cur { 0%,49%{opacity:1} 50%,100%{opacity:0} }
  .lp-cursor { animation: cur .55s step-end infinite; }

  @keyframes lp-pulse { 0%,100%{opacity:1} 50%{opacity:0.35} }
  .lp-dot-pulse { animation: lp-pulse 1.8s ease-in-out infinite; }

  /* ── UI classes ──────────────────────────────────────────────────── */
  .lp-nav-btn {
    background: none; border: none; color: var(--shell-text-muted); font-size: 14px;
    cursor: pointer; padding: 6px 14px; font-family: inherit; transition: color .15s;
  }
  .lp-nav-btn:hover { color: var(--shell-text-primary); }

  .lp-cta {
    background: var(--shell-green); color: #000; font-weight: 700; border: none;
    cursor: pointer; font-family: inherit; transition: opacity .15s, transform .15s;
  }
  .lp-cta:hover { opacity:.85; transform:translateY(-1px); }

  .lp-ghost {
    background: transparent; color: var(--shell-text-muted); font-weight: 500;
    border: 1px solid var(--shell-border); cursor: pointer; font-family: inherit;
    transition: color .15s, border-color .15s;
  }
  .lp-ghost:hover { color: var(--shell-text-primary); border-color: var(--shell-border-strong); }

  .lp-card {
    background: var(--shell-bg-elevated); border: 1px solid var(--shell-border);
    border-radius: 14px; padding: 28px; transition: border-color .2s, transform .2s;
  }
  .lp-card:hover { border-color: var(--lp-green-border); transform: translateY(-2px); }

  .lp-phase-card {
    flex: 1; min-width: 0; background: var(--lp-alt-bg);
    border: 1px solid var(--shell-border); border-radius: 16px; padding: 32px 28px;
    transition: border-color .25s;
  }
  .lp-phase-card:hover { border-color: var(--lp-green-border); }

  .lp-zone-card {
    background: var(--lp-alt-bg); border: 1px solid var(--shell-border);
    border-radius: 14px; padding: 26px; transition: border-color .2s;
  }
  .lp-zone-card:hover { border-color: var(--lp-green-border-md); }

  .lp-road-card {
    background: var(--shell-bg-elevated); border: 1px solid var(--shell-border);
    border-radius: 12px; padding: 22px; transition: border-color .2s;
  }
  .lp-road-card:hover { border-color: var(--lp-green-border); }
`;

// ── Terminal data (unchanged) ─────────────────────────────────────────────────
const LOGS = [
  { ts: '[08:42:11]', label: 'INFO', lc: '#22d3ee', msg: 'Initializing deep crawl on /v3/production...' },
  { ts: '[08:42:14]', label: 'WARN', lc: '#f59e0b', msg: 'Detected 42 orphan pages in /blog/category/*' },
  { ts: '[08:42:15]', label: 'EXEC', lc: G,         msg: 'Applying auto-relink on internal architecture...' },
];
const TASKS = [
  'Updating breadcrumb JSON-LD',
  'Optimizing LCP for hero-image.webp',
  'Rewriting meta descriptions (842)',
  'Generating rank-fluid title tags',
];
const TOTAL = LOGS.length + TASKS.length + 2;

const W = { maxWidth: 1160, margin: '0 auto', padding: '88px 40px' };

function Tag({ children }: { children: string }) {
  return (
    <div style={{ fontFamily: 'monospace', fontSize: 11, color: T.green, letterSpacing: '2px', marginBottom: 16 }}>
      {children}
    </div>
  );
}

// ── SVG icons — use currentColor so they respect the green CSS variable ───────
const SvgIcon = ({ children, size = 22 }: { children: React.ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} fill="none" style={{ color: T.green }}>
    {children}
  </svg>
);

function IconCrawl() {
  return (
    <SvgIcon>
      <circle cx="11" cy="11" r="8.5" stroke="currentColor" strokeWidth="1.3"/>
      <circle cx="11" cy="11" r="2" fill="currentColor"/>
      <path d="M11 2.5V11M11 11l6-5.5M11 11l-6-5.5M11 11v8.5M11 11l5.5 5.5M11 11l-5.5 5.5" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round"/>
    </SvgIcon>
  );
}
function IconAuthority() {
  return (
    <SvgIcon>
      <rect x="2" y="13" width="4" height="7" rx="1" fill="currentColor" fillOpacity=".25" stroke="currentColor" strokeWidth="1.2"/>
      <rect x="9" y="8" width="4" height="12" rx="1" fill="currentColor" fillOpacity=".25" stroke="currentColor" strokeWidth="1.2"/>
      <rect x="16" y="3" width="4" height="17" rx="1" fill="currentColor" fillOpacity=".55" stroke="currentColor" strokeWidth="1.2"/>
      <path d="M3 9l6-5 5 4 5-5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
    </SvgIcon>
  );
}
function IconGap() {
  return (
    <SvgIcon>
      <circle cx="11" cy="11" r="9" stroke="currentColor" strokeWidth="1.3" strokeDasharray="4 2.5"/>
      <circle cx="11" cy="11" r="5.5" stroke="currentColor" strokeWidth="1.2"/>
      <circle cx="11" cy="11" r="2" fill="currentColor"/>
      <path d="M18.5 18.5L15 15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
    </SvgIcon>
  );
}
function IconLink() {
  return (
    <SvgIcon>
      <path d="M8.5 13.5a5 5 0 0 0 7.07 0l2.5-2.5a5 5 0 0 0-7.07-7.07l-1.26 1.27" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
      <path d="M13.5 8.5a5 5 0 0 0-7.07 0l-2.5 2.5a5 5 0 0 0 7.07 7.07l1.25-1.25" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
    </SvgIcon>
  );
}
function IconKeyword() {
  return (
    <SvgIcon>
      <circle cx="9.5" cy="9.5" r="6.5" stroke="currentColor" strokeWidth="1.4"/>
      <path d="M14.5 14.5L19 19" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
      <path d="M7 9.5h5M9.5 7v5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
    </SvgIcon>
  );
}
function IconPlan() {
  return (
    <SvgIcon>
      <rect x="3" y="5" width="16" height="14" rx="2" stroke="currentColor" strokeWidth="1.4"/>
      <path d="M3 9h16M7 3v4M15 3v4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
      <path d="M7 13h4M7 16h8" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
    </SvgIcon>
  );
}
function IconShield() {
  return (
    <SvgIcon>
      <path d="M11 2.5l7.5 3v6c0 4.2-3.5 7.5-7.5 8.5C4.5 19 1 15.7 1 11.5v-6L11 2.5z" stroke="currentColor" strokeWidth="1.4" fill="currentColor" fillOpacity=".08"/>
      <path d="M7.5 11l2.5 2.5 5-5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
    </SvgIcon>
  );
}
function IconEntity() {
  return (
    <SvgIcon>
      <circle cx="11" cy="5" r="2.5" stroke="currentColor" strokeWidth="1.3"/>
      <circle cx="4" cy="17" r="2.5" stroke="currentColor" strokeWidth="1.3"/>
      <circle cx="18" cy="17" r="2.5" stroke="currentColor" strokeWidth="1.3"/>
      <path d="M11 7.5L4.5 14.5M11 7.5L17.5 14.5M4.5 17h13" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
    </SvgIcon>
  );
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function LandingPage() {
  const navigate = useNavigate();
  const goAuth     = () => navigate('/auth');
  const goFeatures = () => navigate('/features');
  const goAeo      = () => navigate('/aeo-geo');
  const [rev, setRev] = useState(0);

  useEffect(() => {
    if (rev < TOTAL) {
      const delay = rev < LOGS.length ? 700 : rev < LOGS.length + TASKS.length ? 550 : 800;
      const t = setTimeout(() => setRev(r => r + 1), delay);
      return () => clearTimeout(t);
    } else {
      const t = setTimeout(() => setRev(0), 4000);
      return () => clearTimeout(t);
    }
  }, [rev]);

  const logsShown  = Math.min(rev, LOGS.length);
  const tasksShown = Math.max(0, Math.min(rev - LOGS.length, TASKS.length));
  const showWait   = rev >= LOGS.length + TASKS.length + 1;

  return (
    <>
      <style>{CSS}</style>
      <div style={{ minHeight: '100vh', background: T.bg, color: T.textPrimary, fontFamily: '-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif', overflowX: 'hidden' }}>

        {/* ══ NAV ═══════════════════════════════════════════════════════════════ */}
        <nav style={{ position: 'sticky', top: 0, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 40px', height: 60, background: 'var(--lp-nav-bg)', backdropFilter: 'blur(12px)', borderBottom: `1px solid ${T.border}` }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 28, height: 28, borderRadius: 7, background: 'var(--lp-green-tint-md)', border: '1px solid var(--lp-green-border)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path d="M7 1L13 4v6l-6 3L1 10V4L7 1z" stroke={G} strokeWidth="1.2" fill="rgba(0,217,126,.15)"/>
                <path d="M7 1v12M1 4l6 3 6-3" stroke={G} strokeWidth="0.8" strokeOpacity=".55"/>
              </svg>
            </div>
            <span style={{ fontWeight: 800, fontSize: 14, letterSpacing: '.5px' }}>AI_SEO_OS</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <button onClick={goFeatures} className="lp-nav-btn">Features</button>
            <button onClick={goAeo}      className="lp-nav-btn">AEO / GEO</button>
            <button className="lp-nav-btn">Roadmap</button>
            <div style={{ width: 1, height: 20, background: T.border, margin: '0 10px' }} />
            <ThemeToggle />
            <button onClick={goAuth} className="lp-ghost" style={{ padding: '7px 16px', fontSize: 13, borderRadius: 8, marginLeft: 6 }}>Sign In</button>
            <button onClick={goAuth} className="lp-cta"   style={{ padding: '8px 20px', fontSize: 13, borderRadius: 8, marginLeft: 6 }}>Start Free Audit</button>
          </div>
        </nav>

        {/* ══ HERO ══════════════════════════════════════════════════════════════ */}
        <section style={{ ...W, padding: '80px 40px 72px', display: 'flex', alignItems: 'center', gap: 56, minHeight: 'calc(100vh - 60px)', boxSizing: 'border-box' }}>
          <div style={{ flex: '0 0 500px', minWidth: 0 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, background: 'var(--lp-green-tint)', border: '1px solid var(--lp-green-border)', borderRadius: 6, padding: '5px 12px', fontSize: 11, fontWeight: 700, color: T.green, letterSpacing: '1.5px', marginBottom: 28, fontFamily: 'monospace' }}>
              <div className="lp-dot-pulse" style={{ width: 6, height: 6, borderRadius: '50%', background: T.green }} />
              AEO + GEO · AI OVERVIEW OPTIMIZATION
            </div>

            <h1 style={{ fontSize: 'clamp(44px,4.5vw,64px)', fontWeight: 900, lineHeight: 1.05, letterSpacing: '-2.5px', margin: '0 0 22px', color: T.textStrong }}>
              The SEO platform<br />built for AI search.
            </h1>

            <p style={{ fontSize: 16, color: T.textSecondary, lineHeight: 1.85, maxWidth: 460, margin: '0 0 36px' }}>
              AISEO crawls your website, audits every page for AI citability, maps content gaps across five dimensions, and delivers a structured strategy to get cited in ChatGPT, Perplexity, and Google AI Overviews.
            </p>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 32 }}>
              <button onClick={goAuth} className="lp-cta"   style={{ padding: '14px 30px', fontSize: 15, borderRadius: 10 }}>Run Free Audit →</button>
              <button onClick={goAuth} className="lp-ghost" style={{ padding: '14px 24px', fontSize: 15, borderRadius: 10 }}>Sign In</button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap' }}>
              {['GPT-4o', 'DataForSEO', 'pgvector', 'Tavily'].map((t, i) => (
                <span key={t} style={{ fontSize: 12, color: T.textFaint, display: 'flex', alignItems: 'center', gap: 8 }}>
                  {i > 0 && <span style={{ margin: '0 8px', opacity: .5 }}>·</span>}
                  {t}
                </span>
              ))}
            </div>
          </div>

          {/* Terminal — themed via --lp-term-* CSS variables */}
          <div style={{ flex: 1, minWidth: 0, background: 'var(--lp-term-bg)', border: '1px solid var(--lp-term-border)', borderRadius: 14, overflow: 'hidden', boxShadow: 'var(--lp-term-shadow)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '11px 16px', background: 'var(--lp-term-chrome)', borderBottom: '1px solid var(--lp-term-divider)' }}>
              <div style={{ display: 'flex', gap: 6 }}>
                {['#ef4444','#f59e0b','#22c55e'].map(c => <div key={c} style={{ width: 11, height: 11, borderRadius: '50%', background: c, opacity: .75 }} />)}
              </div>
              <span style={{ fontFamily: 'monospace', fontSize: 11, color: 'var(--lp-term-label)', letterSpacing: '1.5px' }}>AGENT_CONSOLE_V4.0</span>
              <div style={{ width: 48 }} />
            </div>
            <div style={{ padding: '20px 22px', fontFamily: '"Courier New",Courier,monospace', fontSize: 13, minHeight: 290, lineHeight: 1.6 }}>
              {LOGS.slice(0, logsShown).map((l, i) => (
                <div key={i} style={{ display: 'flex', gap: 10, marginBottom: 5 }}>
                  <span style={{ color: 'var(--lp-term-ts)', flexShrink: 0 }}>{l.ts}</span>
                  <span style={{ color: l.lc, fontWeight: 700, width: 34, flexShrink: 0 }}>{l.label}</span>
                  <span style={{ color: 'var(--lp-term-msg)' }}>{l.msg}</span>
                </div>
              ))}
              {tasksShown > 0 && (
                <div style={{ margin: '14px 0', borderLeft: '2px solid var(--lp-term-indent)', paddingLeft: 12 }}>
                  {TASKS.slice(0, tasksShown).map((name, i) => {
                    const isLast = i === tasksShown - 1;
                    const isDone = !isLast || showWait;
                    return (
                      <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 6px', fontSize: 12 }}>
                        <span style={{ color: 'var(--lp-term-task)' }}>{name}</span>
                        {isDone
                          ? <span style={{ color: 'var(--shell-green)', fontWeight: 700, flexShrink: 0 }}>DONE</span>
                          : <span style={{ color: 'var(--lp-term-proc)', flexShrink: 0 }}>Processing...</span>}
                      </div>
                    );
                  })}
                </div>
              )}
              {showWait && (
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 4 }}>
                  <span style={{ color: 'var(--lp-term-ts)', flexShrink: 0 }}>[08:42:20]</span>
                  <span style={{ color: '#f97316', fontWeight: 700, width: 34, flexShrink: 0 }}>WAIT</span>
                  <span style={{ color: 'var(--lp-term-msg)' }}>Awaiting approval for 12 canonical redirects</span>
                  <span className="lp-cursor" style={{ color: 'var(--shell-green)', marginLeft: 2 }}>█</span>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ══ STAT STRIP ════════════════════════════════════════════════════════ */}
        <div style={{ borderTop: `1px solid ${T.border}`, borderBottom: `1px solid ${T.border}`, background: 'var(--lp-alt-bg)' }}>
          <div style={{ maxWidth: 1160, margin: '0 auto', padding: '0 40px', display: 'flex', flexWrap: 'wrap' }}>
            {[
              { val: '500+', label: 'Pages crawled per run' },
              { val: '11',   label: 'AI citability signals scored' },
              { val: '3',    label: 'Automated pipeline phases' },
              { val: '7',    label: 'Dashboard intelligence tabs' },
            ].map((s, i) => (
              <div key={s.label} style={{ flex: 1, minWidth: 160, padding: '28px 24px', borderRight: i < 3 ? `1px solid ${T.border}` : 'none' }}>
                <div style={{ fontSize: 32, fontWeight: 800, letterSpacing: '-1.5px', marginBottom: 4, color: T.textStrong }}>{s.val}</div>
                <div style={{ fontSize: 12, color: T.textMuted }}>{s.label}</div>
              </div>
            ))}
          </div>
        </div>

        {/* ══ THE AEO SHIFT ═════════════════════════════════════════════════════ */}
        <section style={W}>
          <Tag>[01] THE SHIFT</Tag>
          <h2 style={{ fontSize: 'clamp(26px,3.5vw,44px)', fontWeight: 800, letterSpacing: '-1px', margin: '0 0 16px', maxWidth: 600, color: T.textStrong }}>
            Ranking in AI search requires a different playbook.
          </h2>
          <p style={{ fontSize: 15, color: T.textMuted, lineHeight: 1.85, maxWidth: 580, margin: '0 0 52px' }}>
            Google AI Overviews, ChatGPT, and Perplexity answer queries directly from your content — or your competitors'. Being indexed is no longer enough. You need to be <span style={{ color: T.textSecondary, fontWeight: 600 }}>cited</span>.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: 14, marginBottom: 48 }}>
            {[
              { label: 'Google AI Overviews', dot: '#4285F4', pct: '40%',  stat: 'of searches trigger an AI Overview',    desc: 'Synthesizes top-ranking pages into a single answer. Pages not structured for citation don\'t appear — regardless of ranking position.' },
              { label: 'ChatGPT + Browse',    dot: '#10A37F', pct: '100M+', stat: 'daily users asking domain questions',    desc: 'GPT-4o cites sources directly. Without FAQ schema, answer-first structure, and E-E-A-T signals, your pages are invisible to the model.' },
              { label: 'Perplexity AI',       dot: '#20B2AA', pct: '15M+',  stat: 'monthly users expecting cited answers', desc: 'Perplexity rewards factual density, clear authorship, and structured data — the exact signals AISEO audits and improves per page.' },
            ].map(c => (
              <div key={c.label} className="lp-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: c.dot }} />
                  <span style={{ fontSize: 13, fontWeight: 600, color: T.textSecondary }}>{c.label}</span>
                </div>
                <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.75, margin: '0 0 20px' }}>{c.desc}</p>
                <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 16 }}>
                  <div style={{ fontSize: 26, fontWeight: 800, letterSpacing: '-1px', marginBottom: 4, color: T.textStrong }}>{c.pct}</div>
                  <div style={{ fontSize: 11, color: T.textFaint }}>{c.stat}</div>
                </div>
              </div>
            ))}
          </div>

          <div style={{ background: 'var(--lp-green-tint)', border: '1px solid var(--lp-green-border)', borderRadius: 14, padding: '22px 26px', display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--lp-green-tint-md)', border: '1px solid var(--lp-green-border)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M8 1.5L14 5v6l-6 3.5L2 11V5L8 1.5z" stroke={G} strokeWidth="1.2" fill="rgba(0,217,126,.12)"/>
                <circle cx="8" cy="8" r="2" fill={G}/>
              </svg>
            </div>
            <p style={{ margin: 0, fontSize: 14, color: T.textSecondary, lineHeight: 1.7 }}>
              <span style={{ color: T.green, fontWeight: 600 }}>AISEO surfaces exactly why AI skips your content</span> — and generates a per-page fix plan covering schema, structure, author signals, and content format for every page under 70.
            </p>
          </div>
        </section>

        {/* ══ HOW IT WORKS ══════════════════════════════════════════════════════ */}
        <section style={{ background: 'var(--lp-alt-bg)', borderTop: `1px solid ${T.border}`, borderBottom: `1px solid ${T.border}` }}>
          <div style={W}>
            <Tag>[02] HOW IT WORKS</Tag>
            <h2 style={{ fontSize: 'clamp(26px,3.5vw,44px)', fontWeight: 800, letterSpacing: '-1px', margin: '0 0 12px', color: T.textStrong }}>
              Three phases. One complete AEO strategy.
            </h2>
            <p style={{ fontSize: 15, color: T.textMuted, margin: '0 0 52px', maxWidth: 520, lineHeight: 1.85 }}>
              Drop your URL. The pipeline runs automatically — no configuration, no integrations, no manual work required.
            </p>

            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
              {[
                { phase: '01', label: 'Phase 1', title: 'Crawl',    phaseColor: '#22d3ee', rgb: '34,211,238',
                  desc: 'BFS deep crawler discovers every page on your domain. Respects robots.txt, parses sitemaps, and extracts full body text, headings, metadata, and publishing signals.',
                  items: ['BFS traversal · robots.txt compliance', 'Sitemap parsing + URL normalisation', 'Full content + metadata extraction', 'Page type, funnel stage + intent detection'] },
                { phase: '02', label: 'Phase 2', title: 'Analyse',  phaseColor: '#00d97e', rgb: '0,217,126',
                  desc: 'Every page is scored across 11 AI citability signals, E-E-A-T audited, and embedded into pgvector. A GPT-4o call builds a full business intelligence profile.',
                  items: ['11-signal citability scoring (0–100)', 'E-E-A-T audit + zero-click risk rating', 'GPT-4o business profile + entity map', '1536D pgvector embeddings for semantic search'] },
                { phase: '03', label: 'Phase 3', title: 'Strategy', phaseColor: '#a78bfa', rgb: '167,139,250',
                  desc: 'Authority scoring, zone classification, and a live Tavily web research agent build the complete strategy — published as a 12-week keyword-backed content roadmap.',
                  items: ['AEO Zone Matrix + topical authority scores', 'AI Citation + Click-Worthy gap detection', 'Tavily-powered SEO strategy research agent', '12-week DataForSEO keyword-backed roadmap'] },
              ].map(p => (
                <div key={p.phase} className="lp-phase-card">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 22 }}>
                    <div style={{ width: 32, height: 32, borderRadius: 8, background: `rgba(${p.rgb},.1)`, border: `1px solid rgba(${p.rgb},.28)`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <span style={{ fontFamily: 'monospace', fontSize: 11, color: p.phaseColor, fontWeight: 700 }}>{p.phase}</span>
                    </div>
                    <span style={{ fontSize: 10, color: p.phaseColor, fontFamily: 'monospace', letterSpacing: '1.5px' }}>{p.label.toUpperCase()}</span>
                  </div>
                  <h3 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 12px', letterSpacing: '-.5px', color: T.textStrong }}>{p.title}</h3>
                  <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.8, margin: '0 0 22px' }}>{p.desc}</p>
                  <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 9 }}>
                    {p.items.map(item => (
                      <li key={item} style={{ display: 'flex', alignItems: 'flex-start', gap: 9, fontSize: 12, color: T.textSecondary }}>
                        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ marginTop: 1, flexShrink: 0 }}>
                          <path d="M2 6l3 3 5-5" stroke={p.phaseColor} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ══ AEO CITABILITY SCORING ════════════════════════════════════════════ */}
        <section style={W}>
          <div style={{ display: 'flex', gap: 64, alignItems: 'flex-start', flexWrap: 'wrap' }}>
            <div style={{ flex: '0 0 360px', minWidth: 0 }}>
              <Tag>[03] AEO CITABILITY</Tag>
              <h2 style={{ fontSize: 'clamp(24px,3vw,38px)', fontWeight: 800, letterSpacing: '-.8px', margin: '0 0 16px', color: T.textStrong }}>
                Every page scored across 11 AI citation signals.
              </h2>
              <p style={{ fontSize: 14, color: T.textMuted, lineHeight: 1.85, margin: '0 0 28px' }}>
                AISEO scores every crawled page on the exact signals that determine whether AI models cite, summarize, or skip it. Pages under 70 receive an AI-generated fix plan with copy-paste schema examples.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                {[
                  { band: 'Highly Citable',    range: '≥ 80',  color: '#4ade80' },
                  { band: 'Partially Citable', range: '55–79', color: '#fbbf24' },
                  { band: 'Needs Work',        range: '30–54', color: '#f97316' },
                  { band: 'Not AI-Ready',      range: '< 30',  color: '#f87171' },
                ].map(b => (
                  <div key={b.band} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: b.color, flexShrink: 0 }} />
                    <span style={{ fontSize: 13, color: T.textSecondary, flex: 1 }}>{b.band}</span>
                    <span style={{ fontSize: 11, color: T.textFaint, fontFamily: 'monospace' }}>{b.range}</span>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ flex: 1, minWidth: 280 }}>
              <div style={{ background: 'var(--lp-score-bg)', border: `1px solid ${T.borderStrong}`, borderRadius: 16, overflow: 'hidden' }}>
                <div style={{ padding: '15px 20px', borderBottom: `1px solid ${T.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: T.textFaint, fontFamily: 'monospace' }}>yoursite.com/blog/best-practices</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 22, fontWeight: 800, color: T.green }}>82</span>
                    <span style={{ fontSize: 10, padding: '3px 8px', background: 'rgba(74,222,128,.1)', border: '1px solid rgba(74,222,128,.25)', borderRadius: 5, color: '#4ade80', fontWeight: 700 }}>Highly Citable</span>
                  </div>
                </div>
                <div style={{ padding: '6px 20px 14px' }}>
                  {[
                    { signal: 'Answer-first opening paragraph', pts: 15, max: 15 },
                    { signal: 'FAQ schema markup',              pts: 15, max: 15 },
                    { signal: 'Article / HowTo schema',         pts:  8, max: 10 },
                    { signal: 'Question-style headings',        pts:  9, max: 10 },
                    { signal: 'Citable block structure',        pts:  8, max: 10 },
                    { signal: 'Author byline present',          pts: 10, max: 10 },
                    { signal: 'Original data or statistics',    pts:  7, max: 10 },
                    { signal: 'Word count in 600–2500 range',   pts:  5, max:  5 },
                    { signal: 'Authority outbound links',       pts:  3, max:  5 },
                    { signal: 'Freshness (published < 12 mo)',  pts:  0, max:  5 },
                    { signal: 'Meta description present',       pts:  2, max:  5 },
                  ].map(s => (
                    <div key={s.signal} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', borderBottom: `1px solid var(--lp-score-row)` }}>
                      <span style={{ flex: 1, fontSize: 11, color: T.textMuted }}>{s.signal}</span>
                      <div style={{ width: 72, height: 3, background: T.border, borderRadius: 2, overflow: 'hidden', flexShrink: 0 }}>
                        <div style={{ width: `${(s.pts / s.max) * 100}%`, height: '100%', background: s.pts === s.max ? G : s.pts >= s.max * 0.6 ? '#fbbf24' : '#f87171', borderRadius: 2 }} />
                      </div>
                      <span style={{ fontSize: 11, fontFamily: 'monospace', color: s.pts === s.max ? T.green : T.textFaint, width: 28, textAlign: 'right' as const, flexShrink: 0 }}>{s.pts}/{s.max}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ══ AEO ZONE MATRIX ═══════════════════════════════════════════════════ */}
        <section style={{ background: 'var(--lp-alt-bg)', borderTop: `1px solid ${T.border}`, borderBottom: `1px solid ${T.border}` }}>
          <div style={W}>
            <div style={{ textAlign: 'center', marginBottom: 52 }}>
              <Tag>[04] AEO ZONE MATRIX</Tag>
              <h2 style={{ fontSize: 'clamp(26px,3.5vw,44px)', fontWeight: 800, letterSpacing: '-1px', margin: '0 auto 16px', maxWidth: 560, color: T.textStrong }}>
                Every topic cluster mapped to one of four strategic zones.
              </h2>
              <p style={{ fontSize: 15, color: T.textMuted, margin: '0 auto', maxWidth: 500, lineHeight: 1.85 }}>
                Coverage vs. AI answerability — the matrix tells you exactly where to build, protect, and cut.
              </p>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, maxWidth: 860, margin: '0 auto' }}>
              {[
                { zone: 'A', name: 'CITED',          hiCov: true,  aiCites: true,  color: '#00d97e', rgb: '0,217,126',   action: 'Maintain and optimise for citation frequency' },
                { zone: 'B', name: 'PROTECT CLICKS', hiCov: true,  aiCites: false, color: '#fbbf24', rgb: '251,191,36',  action: 'Add unique data and stats AI cannot replicate' },
                { zone: 'C', name: 'SKIP / REBUILD', hiCov: false, aiCites: false, color: '#f87171', rgb: '248,113,113', action: 'Consolidate thin content and pivot to gaps' },
                { zone: 'D', name: 'OPPORTUNITY ★',  hiCov: false, aiCites: true,  color: '#a78bfa', rgb: '167,139,250', action: 'Build content fast — highest-leverage zone' },
              ].map(z => (
                <div key={z.zone} className="lp-zone-card">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                    <div style={{ width: 32, height: 32, borderRadius: 8, background: `rgba(${z.rgb},.12)`, border: `1.5px solid rgba(${z.rgb},.32)`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <span style={{ fontSize: 14, fontWeight: 800, color: z.color }}>{z.zone}</span>
                    </div>
                    <span style={{ fontSize: 12, fontWeight: 700, color: T.textSecondary, letterSpacing: '.06em' }}>{z.name}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 7, marginBottom: 14, flexWrap: 'wrap' }}>
                    {[
                      { label: z.hiCov  ? 'HIGH COVERAGE' : 'LOW COVERAGE',  ok: z.hiCov },
                      { label: z.aiCites ? 'AI CITES YOU' : 'AI SELF-ANSWERS', ok: z.aiCites },
                    ].map(tag => (
                      <span key={tag.label} style={{ fontSize: 10, padding: '2px 8px', borderRadius: 4, fontFamily: 'monospace', background: tag.ok ? 'var(--lp-green-tint)' : T.surfaceHover, color: tag.ok ? T.green : T.textMuted, border: `1px solid ${tag.ok ? 'var(--lp-green-border)' : T.border}` }}>
                        {tag.label}
                      </span>
                    ))}
                  </div>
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

        {/* ══ CAPABILITIES ══════════════════════════════════════════════════════ */}
        <section style={W}>
          <Tag>[05] CAPABILITIES</Tag>
          <h2 style={{ fontSize: 'clamp(26px,3.5vw,44px)', fontWeight: 800, letterSpacing: '-1px', margin: '0 0 12px', color: T.textStrong }}>
            A complete intelligence stack for AI-era SEO.
          </h2>
          <p style={{ fontSize: 15, color: T.textMuted, margin: '0 0 48px', maxWidth: 520, lineHeight: 1.85 }}>
            Eight specialised modules run automatically across every crawl.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(270px,1fr))', gap: 14 }}>
            {[
              { Icon: IconCrawl,     title: 'Deep Crawler',    desc: '500+ pages per run. BFS traversal with robots.txt compliance, sitemap parsing, and full metadata extraction — no manual tagging.', stat: null },
              { Icon: IconAuthority, title: 'Authority Scorer', desc: 'Coverage × Depth model scores every topic cluster. Pinpoints zones A–D so you know exactly where to invest content effort next.', stat: { label: 'AVG AUTHORITY GAIN', val: '+34 pts', pct: 70 } },
              { Icon: IconGap,       title: 'Gap Detector',     desc: 'Five gap dimensions — subtopic, funnel, FAQ, entity, and thin cluster — plus a strategic LLM layer for AI citation and click-worthy gaps.', stat: { label: 'CONTENT RELEVANCE', val: '91.2%', pct: 91 } },
              { Icon: IconShield,    title: 'AEO Audit',        desc: '11-signal citability score per page. E-E-A-T audit, zero-click risk, schema detection, JSON-LD generation, and per-page AI fix plans.', stat: null },
              { Icon: IconKeyword,   title: 'Keyword Engine',   desc: 'DataForSEO integration gives real search volume, keyword difficulty (0–100), and CPC for every gap item and roadmap brief.', stat: { label: 'KEYWORD ACCURACY', val: '85.4%', pct: 85 } },
              { Icon: IconPlan,      title: 'Content Roadmap',  desc: '12-week publishing calendar with AEO writer briefs — schema, answer-first openings, FAQ blocks, and author signal requirements per piece.', stat: null },
              { Icon: IconLink,      title: 'Link Architect',   desc: 'Cosine similarity across 1536D pgvector embeddings surfaces every high-relevance internal linking opportunity with anchor text and reasoning.', stat: null },
              { Icon: IconEntity,    title: 'Entity Optimiser', desc: 'Semantic coverage analysis identifies missing entities, generates sameAs links for Google Knowledge Graph, and produces homepage Organisation schema.', stat: null },
            ].map(c => (
              <div key={c.title} className="lp-card">
                <div style={{ marginBottom: 14 }}><c.Icon /></div>
                <h3 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 9px', color: T.textStrong }}>{c.title}</h3>
                <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.78, margin: c.stat ? '0 0 18px' : '0' }}>{c.desc}</p>
                {c.stat && (
                  <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 14 }}>
                    <div style={{ fontSize: 10, color: T.textFaint, letterSpacing: '1.5px', fontFamily: 'monospace', marginBottom: 8 }}>{c.stat.label}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ flex: 1, height: 3, background: T.border, borderRadius: 2, overflow: 'hidden' }}>
                        <div style={{ width: `${c.stat.pct}%`, height: '100%', background: T.green, borderRadius: 2 }} />
                      </div>
                      <span style={{ fontSize: 13, fontWeight: 700, color: T.green, flexShrink: 0 }}>{c.stat.val}</span>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* ══ ROADMAP ═══════════════════════════════════════════════════════════ */}
        <section style={{ background: 'var(--lp-alt-bg)', borderTop: `1px solid ${T.border}` }}>
          <div style={W}>
            <Tag>[06] ROADMAP</Tag>
            <h2 style={{ fontSize: 'clamp(26px,3.5vw,44px)', fontWeight: 800, letterSpacing: '-1px', margin: '0 0 12px', color: T.textStrong }}>
              What ships next.
            </h2>
            <p style={{ fontSize: 15, color: T.textMuted, margin: '0 0 48px', maxWidth: 460, lineHeight: 1.85 }}>
              The platform is in active development across three release windows.
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(240px,1fr))', gap: 12 }}>
              {[
                { q: 'Q3 2026', t: 'Competitor Intel',   d: 'Auto-crawl top 3 competitors. Surface every keyword gap and content depth difference side-by-side.' },
                { q: 'Q3 2026', t: 'Search Console',     d: 'Connect GSC to overlay real impression and CTR data on every gap and content plan recommendation.' },
                { q: 'Q4 2026', t: 'AI Content Writer',  d: 'Full AEO-optimised article drafts from briefs — answer-first structure, FAQ blocks, and schema in one click.' },
                { q: 'Q4 2026', t: 'SERP Tracking',      d: 'Weekly position tracking for every target keyword. Instant alerts on ranking drops above threshold.' },
                { q: 'Q4 2026', t: 'Content Refresh',    d: 'Auto-detect stale pages and generate updated content briefs to recover lost rankings automatically.' },
                { q: 'Q1 2027', t: 'Agency Mode',        d: 'Multi-client workspace with white-label branding, consolidated pipeline status, and per-client billing.' },
                { q: 'Q1 2027', t: 'Multi-language',     d: 'Keyword research, gap detection, and planning in 15+ languages and regional locales.' },
                { q: 'Q1 2027', t: 'CMS Integrations',   d: 'One-click publish to WordPress, Webflow, Ghost, and Contentful directly from the content roadmap.' },
              ].map(r => (
                <div key={r.t} className="lp-road-card">
                  <div style={{ fontSize: 10, color: T.green, fontFamily: 'monospace', letterSpacing: '1px', marginBottom: 10 }}>{r.q}</div>
                  <h3 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 8px', color: T.textSecondary }}>{r.t}</h3>
                  <p style={{ fontSize: 12, color: T.textMuted, lineHeight: 1.72, margin: 0 }}>{r.d}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ══ FINAL CTA ═════════════════════════════════════════════════════════ */}
        <section style={{ padding: '110px 40px 120px', textAlign: 'center', position: 'relative', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', width: 700, height: 700, borderRadius: '50%', background: 'radial-gradient(circle, var(--lp-green-glow) 0%, transparent 65%)', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', pointerEvents: 'none' }} />
          <div style={{ position: 'absolute', top: 0, left: '15%', right: '15%', height: 1, background: 'linear-gradient(90deg, transparent, var(--lp-green-line), transparent)' }} />

          <div style={{ maxWidth: 580, margin: '0 auto', position: 'relative' }}>
            <Tag>[07] GET STARTED</Tag>
            <h2 style={{ fontSize: 'clamp(32px,4.5vw,56px)', fontWeight: 900, letterSpacing: '-2px', margin: '0 0 18px', lineHeight: 1.05, color: T.textStrong }}>
              Start getting cited<br />in AI search today.
            </h2>
            <p style={{ color: T.textMuted, fontSize: 16, margin: '0 0 40px', lineHeight: 1.85 }}>
              Drop your URL. Citability scores, zone matrix, gap analysis, and a 12-week keyword-backed content roadmap — in minutes.
            </p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginBottom: 18 }}>
              <button onClick={goAuth} className="lp-cta"   style={{ padding: '16px 40px', fontSize: 16, borderRadius: 12 }}>Run Free Audit →</button>
              <button onClick={goAuth} className="lp-ghost" style={{ padding: '16px 28px', fontSize: 16, borderRadius: 12 }}>Sign In</button>
            </div>
            <p style={{ fontSize: 12, color: T.textFaint, margin: 0 }}>No credit card required · First analysis free</p>
          </div>
        </section>

        {/* ══ FOOTER ════════════════════════════════════════════════════════════ */}
        <footer style={{ borderTop: `1px solid ${T.border}`, padding: '44px 40px 32px' }}>
          <div style={{ maxWidth: 1160, margin: '0 auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 40, marginBottom: 40 }}>
              <div style={{ maxWidth: 260 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                  <div style={{ width: 24, height: 24, borderRadius: 6, background: 'var(--lp-green-tint-md)', border: '1px solid var(--lp-green-border)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <svg width="12" height="12" viewBox="0 0 14 14" fill="none">
                      <path d="M7 1L13 4v6l-6 3L1 10V4L7 1z" stroke={G} strokeWidth="1.3" fill="rgba(0,217,126,.15)"/>
                    </svg>
                  </div>
                  <span style={{ fontWeight: 800, fontSize: 13 }}>AI_SEO_OS</span>
                </div>
                <p style={{ fontSize: 12, color: T.textMuted, margin: 0, lineHeight: 1.75 }}>
                  AI-driven SEO intelligence for the answer engine era. Built for founders, agencies, and content teams serious about AI search.
                </p>
              </div>

              <div style={{ display: 'flex', gap: 56, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: T.textMuted, letterSpacing: '.1em', marginBottom: 16 }}>PRODUCT</div>
                  {[
                    { label: 'Features',        path: '/features' },
                    { label: 'AEO / GEO',       path: '/aeo-geo' },
                    { label: 'Zone Matrix',      path: '/aeo-geo' },
                    { label: 'Content Roadmap',  path: '/features' },
                  ].map(l => (
                    <div key={l.label} onClick={() => navigate(l.path)} style={{ fontSize: 13, color: T.textMuted, marginBottom: 11, cursor: 'pointer' }}>{l.label}</div>
                  ))}
                </div>
                <div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: T.textMuted, letterSpacing: '.1em', marginBottom: 16 }}>ACCOUNT</div>
                  {[
                    { label: 'Sign In',          path: '/auth' },
                    { label: 'Start Free Audit', path: '/auth' },
                  ].map(l => (
                    <div key={l.label} onClick={() => navigate(l.path)} style={{ fontSize: 13, color: T.textMuted, marginBottom: 11, cursor: 'pointer' }}>{l.label}</div>
                  ))}
                </div>
              </div>
            </div>

            <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <p style={{ fontSize: 11, color: T.textFaint, margin: 0 }}>© 2026 AI SEO OS. All rights reserved.</p>
              <p style={{ fontSize: 11, color: T.textFaint, margin: 0 }}>Built for the AI search era.</p>
            </div>
          </div>
        </footer>

      </div>
    </>
  );
}
