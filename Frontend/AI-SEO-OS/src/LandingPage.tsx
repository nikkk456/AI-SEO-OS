import { useEffect, useState } from 'react';
import { Bug, TrendingUp, ScanSearch, Link as LinkIcon, KeyRound, CalendarDays } from 'lucide-react';

interface Props { onGetStarted: () => void; onSignIn: () => void; }

const G = '#00d97e';

const CSS = `
  @keyframes cur { 0%,49%{opacity:1} 50%,100%{opacity:0} }
  .lp-cursor { animation: cur .55s step-end infinite; }

  .lp-cta {
    background: ${G}; color: #000; font-weight: 700; border: none;
    cursor: pointer; font-family: inherit;
    transition: opacity .15s, transform .15s;
  }
  .lp-cta:hover { opacity: .85; transform: translateY(-1px); }

  .lp-primary {
    background: #fff; color: #000; font-weight: 700; border: none;
    cursor: pointer; font-family: inherit;
    transition: opacity .15s, transform .15s;
  }
  .lp-primary:hover { opacity: .88; transform: translateY(-1px); }

  .lp-ghost {
    background: transparent; color: #888; font-weight: 600;
    border: 1px solid rgba(255,255,255,.12); cursor: pointer; font-family: inherit;
    transition: color .15s, border-color .15s;
  }
  .lp-ghost:hover { color: #ccc; border-color: rgba(255,255,255,.25); }

  .lp-loop-card {
    flex: 1; min-width: 180px;
    background: #111; border: 1px solid rgba(255,255,255,.07);
    border-radius: 12px; padding: 28px 22px;
    transition: border-color .2s;
  }
  .lp-loop-card:hover { border-color: rgba(0,217,126,.3); }

  .lp-cap-card {
    background: #111; border: 1px solid rgba(255,255,255,.07);
    border-radius: 14px; padding: 26px;
    transition: border-color .2s, transform .2s;
  }
  .lp-cap-card:hover { border-color: rgba(0,217,126,.3); transform: translateY(-3px); }

  .lp-road-card {
    background: #111; border: 1px solid rgba(255,255,255,.07);
    border-radius: 12px; padding: 22px;
    transition: border-color .2s;
  }
  .lp-road-card:hover { border-color: rgba(0,217,126,.2); }

  .lp-nav-btn {
    background: none; border: none; color: #666; font-size: 15px;
    cursor: pointer; padding: 6px 14px; font-family: inherit;
    transition: color .15s;
  }
  .lp-nav-btn:hover { color: #ccc; }
`;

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

// rev: 0 = blank, 1-3 = logs, 4-7 = tasks appearing, 8 = all tasks done, 9 = WAIT line
const TOTAL = LOGS.length + TASKS.length + 2; // 3 + 4 + 2 = 9

function MonoLabel({ children }: { children: string }) {
  return (
    <div style={{ fontFamily: 'monospace', fontSize: 12, color: G, letterSpacing: '2px', marginBottom: 18 }}>
      {children}
    </div>
  );
}

export default function LandingPage({ onGetStarted, onSignIn }: Props) {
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

  const logsShown   = Math.min(rev, LOGS.length);
  const tasksShown  = Math.max(0, Math.min(rev - LOGS.length, TASKS.length));
  const showWait    = rev >= LOGS.length + TASKS.length + 1;

  return (
    <>
      <style>{CSS}</style>

      <div style={{ minHeight: '100vh', background: '#080808', color: '#fff', fontFamily: '-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif', overflowX: 'hidden' }}>

        {/* ── NAV ── */}
        <nav style={{ position: 'sticky', top: 0, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 40px', height: 60, background: 'rgba(8,8,8,.92)', backdropFilter: 'blur(10px)', borderBottom: '1px solid rgba(255,255,255,.06)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ width: 18, height: 18, borderRadius: '50%', background: G, flexShrink: 0 }} />
            <span style={{ fontWeight: 700, fontSize: 15, letterSpacing: '.5px' }}>OPSYRA</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <button className="lp-nav-btn">Engine</button>
            <button className="lp-nav-btn">Telemetry</button>
            <button className="lp-nav-btn" onClick={onSignIn}>Pricing</button>
            <button onClick={onGetStarted} className="lp-cta" style={{ padding: '8px 20px', fontSize: 14, borderRadius: 8, marginLeft: 10 }}>
              Start Audit
            </button>
          </div>
        </nav>

        {/* ── HERO ── */}
        <section style={{ display: 'flex', alignItems: 'center', gap: 56, maxWidth: 1200, margin: '0 auto', padding: '72px 40px 80px', minHeight: 'calc(100vh - 60px)', boxSizing: 'border-box' }}>

          {/* Left */}
          <div style={{ flex: '0 0 480px', minWidth: 0 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, background: 'rgba(0,217,126,.1)', border: '1px solid rgba(0,217,126,.25)', borderRadius: 5, padding: '5px 12px', fontSize: 11, fontWeight: 700, color: G, letterSpacing: '1.5px', marginBottom: 28, fontFamily: 'monospace' }}>
              <div style={{ width: 6, height: 6, borderRadius: '50%', background: G }} />
              AGENT ACTIVE: CRAWLING NOW
            </div>

            <h1 style={{ fontSize: 'clamp(44px,4.5vw,68px)', fontWeight: 900, lineHeight: 1.05, letterSpacing: '-2.5px', margin: '0 0 20px', color: '#fff' }}>
              SEO that moves<br />while you sleep.
            </h1>

            <p style={{ fontSize: 16, color: '#555', lineHeight: 1.8, maxWidth: 440, margin: '0 0 36px' }}>
              An autonomous AI agent that crawls your website, maps content gaps, builds internal links, and lifts your organic rankings. No dashboards to babysit — just results.
            </p>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <button onClick={onGetStarted} className="lp-primary" style={{ padding: '14px 28px', fontSize: 15, borderRadius: 10 }}>
                Deploy SEO Agent
              </button>
              <button onClick={onSignIn} className="lp-ghost" style={{ padding: '14px 24px', fontSize: 15, borderRadius: 10 }}>
                ▷ View live telemetry
              </button>
            </div>
          </div>

          {/* Right — Terminal */}
          <div style={{ flex: 1, minWidth: 0, background: '#0d0d0d', border: '1px solid rgba(255,255,255,.1)', borderRadius: 14, overflow: 'hidden', boxShadow: '0 28px 72px rgba(0,0,0,.7)' }}>
            {/* Terminal chrome */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '11px 16px', background: '#111', borderBottom: '1px solid rgba(255,255,255,.06)' }}>
              <div style={{ display: 'flex', gap: 6 }}>
                {['#ef4444', '#f59e0b', '#22c55e'].map(c => <div key={c} style={{ width: 11, height: 11, borderRadius: '50%', background: c, opacity: .75 }} />)}
              </div>
              <span style={{ fontFamily: 'monospace', fontSize: 11, color: '#333', letterSpacing: '1.5px' }}>AGENT_CONSOLE_V4.0</span>
              <div style={{ width: 48 }} />
            </div>

            {/* Terminal body */}
            <div style={{ padding: '20px 22px', fontFamily: '"Courier New",Courier,monospace', fontSize: 13, minHeight: 290, lineHeight: 1.6 }}>

              {/* Log lines */}
              {LOGS.slice(0, logsShown).map((l, i) => (
                <div key={i} style={{ display: 'flex', gap: 10, marginBottom: 5 }}>
                  <span style={{ color: '#2a2a2a', flexShrink: 0 }}>{l.ts}</span>
                  <span style={{ color: l.lc, fontWeight: 700, width: 34, flexShrink: 0 }}>{l.label}</span>
                  <span style={{ color: '#aaa' }}>{l.msg}</span>
                </div>
              ))}

              {/* Task list */}
              {tasksShown > 0 && (
                <div style={{ margin: '14px 0', borderLeft: '2px solid rgba(255,255,255,.05)', paddingLeft: 12 }}>
                  {TASKS.slice(0, tasksShown).map((name, i) => {
                    const isLast = i === tasksShown - 1;
                    const isDone = !isLast || showWait || tasksShown > TASKS.length;
                    return (
                      <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 6px', fontSize: 12 }}>
                        <span style={{ color: '#666' }}>{name}</span>
                        {isDone
                          ? <span style={{ color: G, fontWeight: 700, flexShrink: 0 }}>DONE</span>
                          : <span style={{ color: '#333', flexShrink: 0 }}>Processing...</span>
                        }
                      </div>
                    );
                  })}
                </div>
              )}

              {/* WAIT line */}
              {showWait && (
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 4 }}>
                  <span style={{ color: '#2a2a2a', flexShrink: 0 }}>[08:42:20]</span>
                  <span style={{ color: '#f97316', fontWeight: 700, width: 34, flexShrink: 0 }}>WAIT</span>
                  <span style={{ color: '#aaa' }}>Awaiting user approval for 12 canonical redirects</span>
                  <span className="lp-cursor" style={{ color: G, marginLeft: 2 }}>█</span>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ── THE LOOP ── */}
        <section style={{ padding: '80px 40px', maxWidth: 1200, margin: '0 auto' }}>
          <MonoLabel>[01] THE_LOOP</MonoLabel>
          <h2 style={{ fontSize: 'clamp(26px,3.5vw,42px)', fontWeight: 800, letterSpacing: '-1px', margin: '0 0 48px', maxWidth: 520 }}>
            How the agent ships organic growth, autonomously.
          </h2>

          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            {[
              { n: '01', title: 'Crawl',   desc: 'Headless deep crawl of every URL, page type, entity, and funnel stage across your domain.', active: false },
              { n: '02', title: 'Diagnose', desc: 'LLM-powered analysis pinpoints topical gaps, thin content, and ranking blockers.', active: true },
              { n: '03', title: 'Plan',     desc: 'Keyword-backed 12-week publishing calendar. TOFU → MOFU → BOFU funnel coverage built in.', active: false },
              { n: '04', title: 'Grow',     desc: 'Continuous authority scoring keeps your content strategy adapting as your site scales.', active: false },
            ].map(s => (
              <div key={s.n} className="lp-loop-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 18 }}>
                  <span style={{ fontSize: 12, color: '#333', fontFamily: 'monospace' }}>{s.n}</span>
                  {s.active && (
                    <span style={{ fontSize: 10, fontWeight: 700, color: G, letterSpacing: '1px', background: 'rgba(0,217,126,.08)', border: '1px solid rgba(0,217,126,.22)', borderRadius: 4, padding: '2px 7px', fontFamily: 'monospace' }}>ACTIVE</span>
                  )}
                </div>
                <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 10, color: '#e2e8f0' }}>{s.title}</div>
                <div style={{ fontSize: 13, color: '#444', lineHeight: 1.75 }}>{s.desc}</div>
              </div>
            ))}
          </div>
        </section>

        {/* ── PERFORMANCE ── */}
        <section style={{ padding: '80px 40px', maxWidth: 1200, margin: '0 auto' }}>
          <div style={{ display: 'flex', gap: 64, alignItems: 'center', flexWrap: 'wrap' }}>

            <div style={{ flex: '0 0 360px' }}>
              <MonoLabel>REAL-TIME PERFORMANCE</MonoLabel>
              <h2 style={{ fontSize: 'clamp(26px,3.5vw,40px)', fontWeight: 800, letterSpacing: '-.8px', margin: '0 0 18px' }}>
                Watch your organic footprint expand.
              </h2>
              <p style={{ color: '#444', fontSize: 15, lineHeight: 1.8, margin: 0 }}>
                The agent doesn't just give advice — it builds momentum. Authority scores and gap detection that translate directly into ranking improvements.
              </p>
            </div>

            {/* Chart */}
            <div style={{ flex: 1, minWidth: 280 }}>
              <div style={{ background: '#111', border: '1px solid rgba(255,255,255,.07)', borderRadius: 16, padding: '28px 24px' }}>
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 7, height: 110, marginBottom: 20 }}>
                  {[18, 24, 20, 28, 22, 40, 62, 78].map((h, i) => (
                    <div key={i} style={{ flex: 1, borderRadius: '4px 4px 0 0', background: i >= 5 ? G : 'rgba(255,255,255,.07)', height: `${h}%` }} />
                  ))}
                </div>
                <div style={{ borderTop: '1px solid rgba(255,255,255,.06)', paddingTop: 18, display: 'flex', gap: 28, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontSize: 10, color: '#333', letterSpacing: '1.5px', marginBottom: 5, fontFamily: 'monospace' }}>ORGANIC TRAFFIC INDEX</div>
                    <div style={{ fontSize: 26, fontWeight: 800, color: G }}>+142.8%</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 10, color: '#333', letterSpacing: '1.5px', marginBottom: 5, fontFamily: 'monospace' }}>FIXES APPLIED</div>
                    <div style={{ fontSize: 26, fontWeight: 800, color: '#fff' }}>1,204</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 10, color: '#333', letterSpacing: '1.5px', marginBottom: 5, fontFamily: 'monospace' }}>RANK PROGRESS</div>
                    <div style={{ fontSize: 26, fontWeight: 800, color: '#fff' }}>Top 3</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── CAPABILITIES ── */}
        <section style={{ padding: '80px 40px', maxWidth: 1200, margin: '0 auto' }}>
          <MonoLabel>[02] CAPABILITIES</MonoLabel>
          <h2 style={{ fontSize: 'clamp(26px,3.5vw,44px)', fontWeight: 800, letterSpacing: '-1px', margin: '0 0 48px' }}>
            A fleet of specialized agents,<br />working in parallel.
          </h2>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))', gap: 14 }}>
            {[
              { icon: Bug, title: 'Deep Crawler',      desc: '500+ pages crawled automatically. Page type, funnel stage, and intent detected — no manual tagging.', stat: null },
              { icon: TrendingUp, title: 'Authority Scorer',   desc: 'Coverage × Depth model scores every topic cluster. Pinpoints exactly where your authority is thin.', stat: { label: 'AVG AUTHORITY GAIN', val: '+34 pts', pct: 70 } },
              { icon: ScanSearch, title: 'Gap Detector',       desc: 'Finds every missing TOFU/MOFU/BOFU page your competitors rank for. No more guessing what to write.', stat: { label: 'CONTENT RELEVANCE', val: '91.2%', pct: 91 } },
              { icon: LinkIcon, title: 'Link Architect',     desc: 'Cosine similarity + PageRank surfaces every internal linking opportunity you\'re leaving on the table.', stat: null },
              { icon: KeyRound, title: 'Keyword Engine',     desc: 'DataForSEO Labs + autocomplete. Real search volume + difficulty + CPC for every content gap. ~$0.08/run.', stat: { label: 'KEYWORD ACCURACY', val: '85.4%', pct: 85 } },
              { icon: CalendarDays, title: 'Content Planner',    desc: '12-week keyword-backed publishing calendar. TOFU → MOFU → BOFU funnel built in. One GPT-4o-mini call.', stat: null },
            ].map(c => (
              <div key={c.title} className="lp-cap-card">
                <c.icon size={24} color={G} style={{ marginBottom: 12 }} />
                <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 8, color: '#e2e8f0' }}>{c.title}</div>
                <div style={{ fontSize: 13, color: '#444', lineHeight: 1.75, marginBottom: c.stat ? 18 : 0 }}>{c.desc}</div>
                {c.stat && (
                  <div style={{ borderTop: '1px solid rgba(255,255,255,.06)', paddingTop: 14 }}>
                    <div style={{ fontSize: 10, color: '#333', letterSpacing: '1.5px', fontFamily: 'monospace', marginBottom: 8 }}>{c.stat.label}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ flex: 1, height: 4, background: 'rgba(255,255,255,.06)', borderRadius: 2, overflow: 'hidden' }}>
                        <div style={{ width: `${c.stat.pct}%`, height: '100%', background: G, borderRadius: 2 }} />
                      </div>
                      <span style={{ fontSize: 13, fontWeight: 700, color: G, flexShrink: 0 }}>{c.stat.val}</span>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* ── ROADMAP ── */}
        <section style={{ padding: '80px 40px', maxWidth: 1200, margin: '0 auto' }}>
          <MonoLabel>[03] ROADMAP</MonoLabel>
          <h2 style={{ fontSize: 'clamp(26px,3.5vw,44px)', fontWeight: 800, letterSpacing: '-1px', margin: '0 0 48px' }}>
            What ships next.
          </h2>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(240px,1fr))', gap: 12 }}>
            {[
              { q: 'Q3 2026', t: 'LangGraph Agents',     d: 'Multi-agent orchestration for autonomous SEO planning and execution loops without human intervention.' },
              { q: 'Q3 2026', t: 'Competitor Intel',      d: 'Auto-crawl top 3 competitors. Surface every keyword gap and content depth difference side-by-side.' },
              { q: 'Q4 2026', t: 'AI Content Writer',     d: 'Full article drafts from the content plan — outline to publish-ready in one click. No writer needed.' },
              { q: 'Q4 2026', t: 'SERP Tracking',         d: 'Weekly position tracking for every target keyword. Instant alerts on ranking drops above threshold.' },
              { q: 'Q4 2026', t: 'Search Console',        d: 'Connect GSC to correlate real impression and CTR data with gap and content plan recommendations.' },
              { q: 'Q1 2027', t: 'Content Refresh',       d: 'Auto-detect stale pages and generate updated content to recover lost rankings automatically.' },
              { q: 'Q1 2027', t: 'Multi-language',        d: 'Keyword research, gap detection and content planning in 15+ languages and regional locales.' },
              { q: 'Q1 2027', t: 'CMS Integrations',      d: 'One-click publish to WordPress, Webflow, Ghost and Contentful directly from the content plan.' },
            ].map(r => (
              <div key={r.t} className="lp-road-card">
                <div style={{ fontSize: 11, color: G, fontFamily: 'monospace', letterSpacing: '1px', marginBottom: 10 }}>{r.q}</div>
                <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 7, color: '#e2e8f0' }}>{r.t}</div>
                <div style={{ fontSize: 12, color: '#444', lineHeight: 1.7 }}>{r.d}</div>
              </div>
            ))}
          </div>
        </section>

        {/* ── CTA ── */}
        <section style={{ padding: '80px 40px 110px', textAlign: 'center' }}>
          <div style={{ maxWidth: 560, margin: '0 auto' }}>
            <MonoLabel>[04] GET STARTED</MonoLabel>
            <h2 style={{ fontSize: 'clamp(30px,4vw,52px)', fontWeight: 800, letterSpacing: '-1.5px', margin: '0 0 16px' }}>
              Ready to stop guessing<br />and start ranking?
            </h2>
            <p style={{ color: '#444', fontSize: 16, margin: '0 0 36px', lineHeight: 1.75 }}>
              Drop your URL. The agent crawls, analyses, and returns a complete SEO strategy in minutes.
            </p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
              <button onClick={onGetStarted} className="lp-primary" style={{ padding: '15px 36px', fontSize: 16, borderRadius: 11 }}>
                Deploy SEO Agent
              </button>
              <button onClick={onSignIn} className="lp-ghost" style={{ padding: '15px 28px', fontSize: 16, borderRadius: 11 }}>
                Sign In
              </button>
            </div>
            <p style={{ marginTop: 14, fontSize: 12, color: '#222', margin: '14px 0 0' }}>No credit card required · First analysis free</p>
          </div>
        </section>

        {/* ── FOOTER ── */}
        <footer style={{ borderTop: '1px solid rgba(255,255,255,.06)', padding: '22px 40px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ width: 16, height: 16, borderRadius: '50%', background: G }} />
            <span style={{ fontWeight: 700, fontSize: 14 }}>OPSYRA</span>
          </div>
          <p style={{ color: '#1e1e1e', fontSize: 12, margin: 0 }}>
            Python · React · PostgreSQL + pgvector · Celery · Redis · OpenAI · Gemini · DataForSEO
          </p>
        </footer>
      </div>
    </>
  );
}
