/**
 * DashboardPage — client-facing dashboard.
 *
 * Shares the same dark shell as the admin (sidebar + topbar) via the
 * `components/shell` primitives.  Client view intentionally hides Entities,
 * Topics and Links tabs (per product spec) and does not show the
 * "Phase 2/3 Complete" pipeline badges.
 *
 * Flow:
 *   1. Initial mount → restore session via getMe().  If a website is attached
 *      to the account, resume the pipeline UI.
 *   2. URL form → submit → poll crawl → resume pipeline → poll intelligence.
 *   3. Once analysis_ready, render the dark shell with the tab content.
 */
import { useState, useEffect, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { sleep } from '../lib/utils';
import type {
  WebsiteSummary, IntelligenceData, TopicsData,
  AuthorityData, LinkSuggestionsData,
  SeoStrategyData, ContentPlanData, AiReadinessData,
  EntityOptimizationData, StrategicContentGapsData, FunnelRiskData,
  CompetitorGapData, ValidatedGapsData,
} from '../lib/api';
import {
  submitWebsite, getCrawlJobs, getWebsiteSummary, getIntelligence,
  getTopics, resumePipeline,
  getAuthorityScores, getValidatedGaps, getStrategicContentGaps, getCompetitorGaps, getFunnelRisk,
  getContentRoadmap,
  getLinkSuggestions, getSeoStrategy, runPhase3,
  getMe, getAiReadiness, getEntityOptimization,
  getGscStatus, getGscInsights, getGscAuthUrl,
  getGscProperties, connectGscProperty,
  getContentCalendar, rebuildCalendar,
  recrawlWebsite,
  type GscInsights, type ContentCalendarData,
} from '../lib/api';

import {
  DashboardShell,
  SidebarStatusRow,
  SidebarButton,
  TopbarStatStrip,
  ThemeToggle,
  shellTheme as T,
  type SidebarTab,
} from '../components/shell';

import { OverviewTab }     from '../components/dashboard/tabs/OverviewTab';
import { IntelligenceTab } from '../components/dashboard/tabs/IntelligenceTab';
import { AuthorityTab }    from '../components/dashboard/tabs/AuthorityTab';
import { GapsTab }         from '../components/dashboard/tabs/GapsTab';
import { StrategyTab }          from '../components/dashboard/tabs/StrategyTab';
import { AiReadinessTab }       from '../components/dashboard/tabs/AiReadinessTab';
import { UnifiedScheduleTab }   from '../components/dashboard/tabs/UnifiedScheduleTab';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type AppState =
  | 'idle' | 'loading' | 'submitting'
  | 'crawling' | 'classifying' | 'extracting' | 'analyzing'
  | 'done' | 'error';

/**
 * Tabs visible to clients.  Entities / Topics / Links are intentionally
 * excluded — they exist only on the admin view.
 */
type ActiveTab =
  | 'overview' | 'intelligence' | 'authority'
  | 'gaps' | 'strategy' | 'ai_readiness' | 'calendar';

const TAB_TITLES: Record<ActiveTab, string> = {
  overview:     'Dashboard',
  intelligence: 'Business Intel',
  authority:    'Topical Authority',
  gaps:         'Gap Analysis',
  strategy:     'SEO Strategy',
  calendar:     'Content Schedule',
  ai_readiness: 'AEO Audit',
};

// ---------------------------------------------------------------------------
// Pipeline stepper (rendered while crawl/analysis is in progress)
// ---------------------------------------------------------------------------

const PIPELINE_ORDER: AppState[] = ['submitting', 'crawling', 'classifying', 'extracting', 'analyzing'];

interface PipelineStep {
  id: string;
  label: string;
  desc: string;
}

function buildPipelineSteps(statusText: string): PipelineStep[] {
  return [
    { id: 'submitted',  label: 'Website Registered',     desc: 'Account created and crawl queued' },
    { id: 'crawling',   label: 'Crawling Pages',          desc: statusText || 'Discovering and downloading pages...' },
    { id: 'processing', label: 'Processing Content',      desc: 'Classifying, extracting, intent analysis...' },
    { id: 'analysis',   label: 'AI Analysis',             desc: 'Embeddings, entities, topic mapping...' },
    { id: 'strategy',   label: 'SEO Strategy Generation', desc: 'Authority scoring, gap detection, content plan...' },
  ];
}

interface PipelineStepperProps {
  domain: string;
  state: AppState;
  statusText: string;
  progress: number;
  phase3HasData: boolean;
  phase3Loading: boolean;
  pagesCrawled?: number;
  onSignOut: () => void;
}

function PipelineStepper({
  domain, state, statusText, progress,
  phase3HasData, phase3Loading,
  pagesCrawled, onSignOut,
}: PipelineStepperProps) {
  const steps = buildPipelineSteps(statusText);
  const stateIdx = PIPELINE_ORDER.indexOf(state);

  const getStatus = (id: string): 'done' | 'active' | 'pending' => {
    if (state === 'done') {
      if (id === 'strategy') return phase3HasData ? 'done' : phase3Loading ? 'active' : 'pending';
      return 'done';
    }
    if (id === 'submitted')  return stateIdx >= 0 ? 'done' : 'pending';
    if (id === 'crawling')   return stateIdx > 1 ? 'done' : stateIdx === 1 ? 'active' : 'pending';
    if (id === 'processing') return stateIdx > 2 ? 'done' : (stateIdx === 2 || stateIdx === 3) ? 'active' : 'pending';
    if (id === 'analysis')   return stateIdx === 4 ? 'active' : stateIdx > 4 ? 'done' : 'pending';
    if (id === 'strategy')   return phase3Loading ? 'active' : phase3HasData ? 'done' : 'pending';
    return 'pending';
  };

  return (
    <>
      <style>{`
        @keyframes _ps_spin {
          from { transform: rotate(0deg); }
          to   { transform: rotate(360deg); }
        }
        @keyframes _ps_pulse {
          0%, 100% { opacity: 1; }
          50%       { opacity: 0.35; }
        }
        @keyframes _ps_shimmer {
          0%   { transform: translateX(-120%) skewX(-15deg); }
          100% { transform: translateX(220%)  skewX(-15deg); }
        }
        @keyframes _ps_fadein {
          from { opacity: 0; transform: translateY(12px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes _ps_dot {
          0%, 80%, 100% { transform: scale(0.5); opacity: 0.3; }
          40%            { transform: scale(1);   opacity: 1; }
        }
      `}</style>

      <div style={{
        minHeight: '100vh',
        backgroundColor: T.bg,
        fontFamily: 'system-ui, -apple-system, sans-serif',
        display: 'flex',
        flexDirection: 'column',
        color: T.textPrimary,
      }}>

        {/* ── Top bar ───────────────────────────────────────────── */}
        <div style={{
          padding: '0 32px',
          height: 56,
          borderBottom: `1px solid ${T.border}`,
          backgroundColor: T.topbar,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 28, height: 28, borderRadius: 7,
              background: 'linear-gradient(135deg, #00d97e22, #00d97e44)',
              border: '1px solid rgba(0,217,126,0.3)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path d="M7 1.5C3.96 1.5 1.5 3.96 1.5 7S3.96 12.5 7 12.5 12.5 10.04 12.5 7 10.04 1.5 7 1.5z" stroke="#00d97e" strokeWidth="1.2"/>
                <path d="M7 4v3l2 1.5" stroke="#00d97e" strokeWidth="1.2" strokeLinecap="round"/>
              </svg>
            </div>
            <span style={{
              fontSize: 12, fontWeight: 800, letterSpacing: '0.14em',
              textTransform: 'uppercase', color: T.green,
            }}>
              AI SEO OS
            </span>
          </div>

          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <ThemeToggle />
            <button
              onClick={onSignOut}
              style={{
                padding: '5px 14px', fontSize: 12, fontWeight: 500,
                backgroundColor: 'transparent', color: T.textMuted,
                border: `1px solid ${T.border}`, borderRadius: 7,
                cursor: 'pointer', transition: 'color 0.15s, border-color 0.15s',
              }}
              onMouseEnter={e => {
                (e.currentTarget as HTMLButtonElement).style.color = T.textSecondary;
                (e.currentTarget as HTMLButtonElement).style.borderColor = T.borderStrong;
              }}
              onMouseLeave={e => {
                (e.currentTarget as HTMLButtonElement).style.color = T.textMuted;
                (e.currentTarget as HTMLButtonElement).style.borderColor = T.border;
              }}
            >
              Sign out
            </button>
          </div>
        </div>

        {/* ── Main content ─────────────────────────────────────── */}
        <div style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '48px 24px',
          position: 'relative',
          overflow: 'hidden',
        }}>
          {/* Ambient glow behind card */}
          <div style={{
            position: 'absolute',
            width: 700, height: 700,
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(0,217,126,0.045) 0%, transparent 65%)',
            top: '50%', left: '50%',
            transform: 'translate(-50%, -50%)',
            pointerEvents: 'none',
          }} />

          {/* ── Card ──────────────────────────────────────────── */}
          <div style={{
            width: '100%', maxWidth: 560,
            backgroundColor: 'var(--shell-bg-elevated, #111111)',
            border: '1px solid rgba(0,217,126,0.14)',
            borderRadius: 20,
            padding: '40px 44px',
            boxShadow: '0 0 0 1px rgba(255,255,255,0.03), 0 8px 48px rgba(0,0,0,0.5), 0 0 80px rgba(0,217,126,0.06)',
            animation: '_ps_fadein 0.45s cubic-bezier(0.16,1,0.3,1)',
            position: 'relative',
            overflow: 'hidden',
          }}>
            {/* Top accent line */}
            <div style={{
              position: 'absolute', top: 0, left: '8%', right: '8%', height: 1,
              background: 'linear-gradient(90deg, transparent, rgba(0,217,126,0.5), transparent)',
            }} />

            {/* ── Header ──────────────────────────────────────── */}
            <div style={{ marginBottom: 32 }}>
              <div style={{
                display: 'inline-flex', alignItems: 'center', gap: 7,
                padding: '4px 10px',
                backgroundColor: 'rgba(0,217,126,0.08)',
                border: '1px solid rgba(0,217,126,0.18)',
                borderRadius: 99,
                marginBottom: 16,
              }}>
                <div style={{
                  width: 6, height: 6, borderRadius: '50%',
                  backgroundColor: T.green,
                  animation: '_ps_pulse 1.8s ease-in-out infinite',
                }} />
                <span style={{ fontSize: 11, fontWeight: 600, color: T.green, letterSpacing: '0.07em' }}>
                  LIVE ANALYSIS
                </span>
              </div>

              <div style={{ fontSize: 22, fontWeight: 700, color: T.textStrong, letterSpacing: '-0.02em', wordBreak: 'break-all' }}>
                {domain}
              </div>
              <div style={{ fontSize: 13, color: T.textMuted, marginTop: 4 }}>
                AI-powered SEO intelligence pipeline running
              </div>
            </div>

            {/* ── Progress bar ────────────────────────────────── */}
            <div style={{ marginBottom: 36 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 }}>
                <span style={{ fontSize: 12, color: T.textSecondary, flex: 1, marginRight: 12 }}>
                  {statusText || 'Running pipeline…'}
                </span>
                <span style={{
                  fontSize: 14, fontWeight: 700, color: T.green,
                  fontVariantNumeric: 'tabular-nums',
                }}>
                  {Math.round(progress)}%
                </span>
              </div>

              <div style={{
                width: '100%', height: 5,
                backgroundColor: 'rgba(255,255,255,0.06)',
                borderRadius: 99,
                overflow: 'hidden',
              }}>
                <div style={{
                  position: 'relative',
                  width: `${Math.max(progress, 3)}%`, height: '100%',
                  borderRadius: 99,
                  background: 'linear-gradient(90deg, #00d97e, #34d399)',
                  transition: 'width 0.9s cubic-bezier(0.4,0,0.2,1)',
                  overflow: 'hidden',
                }}>
                  <div style={{
                    position: 'absolute', inset: 0,
                    background: 'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.3) 50%, transparent 100%)',
                    animation: '_ps_shimmer 2.2s ease-in-out infinite',
                  }} />
                </div>
              </div>
            </div>

            {/* ── Steps ───────────────────────────────────────── */}
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {steps.map((step, idx) => {
                const status = getStatus(step.id);
                const isLast = idx === steps.length - 1;

                return (
                  <div key={step.id} style={{ display: 'flex', gap: 14, position: 'relative' }}>
                    {/* Connector */}
                    {!isLast && (
                      <div style={{
                        position: 'absolute', left: 15, top: 34, bottom: 0, width: 2,
                        background: status === 'done'
                          ? 'linear-gradient(180deg, rgba(0,217,126,0.35), rgba(0,217,126,0.1))'
                          : 'rgba(255,255,255,0.05)',
                        borderRadius: 2,
                      }} />
                    )}

                    {/* Step icon */}
                    <div style={{
                      width: 32, height: 32, borderRadius: '50%',
                      flexShrink: 0, zIndex: 1, marginTop: 2,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 11, fontWeight: 700,
                      backgroundColor:
                        status === 'done'   ? 'rgba(0,217,126,0.15)' :
                        status === 'active' ? 'rgba(0,217,126,0.08)' :
                                              'rgba(255,255,255,0.03)',
                      color:
                        status === 'done'   ? T.green :
                        status === 'active' ? T.green :
                                              T.textFaint,
                      border: `1.5px solid ${
                        status === 'done'   ? 'rgba(0,217,126,0.45)' :
                        status === 'active' ? 'rgba(0,217,126,0.25)' :
                                              'rgba(255,255,255,0.06)'
                      }`,
                      boxShadow: status === 'active' ? '0 0 0 4px rgba(0,217,126,0.08)' : 'none',
                    }}>
                      {status === 'done' ? (
                        <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                          <path d="M2.5 6l2.5 2.5 4.5-5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                      ) : status === 'active' ? (
                        <svg width="13" height="13" viewBox="0 0 13 13" fill="none" style={{ animation: '_ps_spin 1s linear infinite' }}>
                          <circle cx="6.5" cy="6.5" r="5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="20 11"/>
                        </svg>
                      ) : (
                        String(idx + 1)
                      )}
                    </div>

                    {/* Step text */}
                    <div style={{ paddingTop: 6, paddingBottom: isLast ? 0 : 22, flex: 1 }}>
                      <div style={{
                        fontSize: 13, lineHeight: 1,
                        fontWeight: status === 'done' ? 500 : status === 'active' ? 600 : 400,
                        color:
                          status === 'active' ? T.textStrong :
                          status === 'done'   ? T.textSecondary :
                                                T.textFaint,
                      }}>
                        {step.label}
                      </div>

                      {status === 'active' && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 5 }}>
                          <span style={{ display: 'inline-flex', gap: 3, alignItems: 'center' }}>
                            {[0, 160, 320].map(delay => (
                              <span key={delay} style={{
                                width: 3, height: 3, borderRadius: '50%',
                                backgroundColor: T.green, display: 'inline-block',
                                animation: `_ps_dot 1.2s ease-in-out ${delay}ms infinite`,
                              }} />
                            ))}
                          </span>
                          <span style={{ fontSize: 11, color: T.textMuted }}>{step.desc}</span>
                        </div>
                      )}

                      {status === 'done' && step.id === 'crawling' && pagesCrawled != null && (
                        <div style={{ fontSize: 11, color: T.green, marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                          <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                            <path d="M5 1.5C3.07 1.5 1.5 3.07 1.5 5S3.07 8.5 5 8.5 8.5 6.93 8.5 5 6.93 1.5 5 1.5z" stroke="currentColor" strokeWidth="1"/>
                            <path d="M5 3v2l1.5 1" stroke="currentColor" strokeWidth="1" strokeLinecap="round"/>
                          </svg>
                          {pagesCrawled.toLocaleString()} pages crawled
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* ── Footer note ─────────────────────────────────── */}
            <div style={{
              marginTop: 32,
              padding: '12px 16px',
              backgroundColor: 'rgba(255,255,255,0.02)',
              border: '1px solid rgba(255,255,255,0.05)',
              borderRadius: 10,
              display: 'flex', gap: 10, alignItems: 'flex-start',
            }}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" style={{ flexShrink: 0, marginTop: 1 }}>
                <circle cx="7" cy="7" r="5.5" stroke="rgba(255,255,255,0.2)" strokeWidth="1.2"/>
                <path d="M7 6.5v3M7 4.5v.5" stroke="rgba(255,255,255,0.2)" strokeWidth="1.3" strokeLinecap="round"/>
              </svg>
              <span style={{ fontSize: 12, color: T.textMuted, lineHeight: 1.6 }}>
                This typically takes 2–5 minutes depending on site size. You can safely leave this tab open — we'll keep going in the background.
              </span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Landing — idle URL submit form (no website yet)
// ---------------------------------------------------------------------------

interface LandingProps {
  url: string;
  setUrl: (s: string) => void;
  onSubmit: (e: FormEvent) => void;
  error?: string | null;
  onReset: () => void;
  onSignOut: () => void;
  companyName?: string;
  email?: string;
}

function Landing({ url, setUrl, onSubmit, error, onReset, onSignOut, companyName, email }: LandingProps) {
  return (
    <div style={{
      minHeight: '100vh', backgroundColor: T.bg, color: T.textPrimary,
      fontFamily: 'system-ui, sans-serif',
    }}>
      {/* Top bar */}
      <div style={{
        padding: '16px 32px', borderBottom: `1px solid ${T.border}`,
        backgroundColor: T.topbar,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      }}>
        <div>
          <div style={{
            fontSize: 12, fontWeight: 800, letterSpacing: '0.12em',
            textTransform: 'uppercase', color: T.green,
          }}>
            AI SEO OS
          </div>
          {companyName && (
            <div style={{ fontSize: 11, color: T.textMuted, marginTop: 2 }}>
              {companyName}{email ? ` · ${email}` : ''}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <ThemeToggle />
          <button onClick={onSignOut} style={{
            padding: '6px 14px', fontSize: 13,
            backgroundColor: 'transparent', color: T.textMuted,
            border: `1px solid ${T.border}`, borderRadius: 7,
            cursor: 'pointer',
          }}>
            Sign out
          </button>
        </div>
      </div>

      {/* Centered form */}
      <div style={{
        minHeight: 'calc(100vh - 64px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '40px 24px',
      }}>
        <div style={{ width: '100%', maxWidth: 520 }}>
          <h1 style={{ margin: '0 0 8px', fontSize: 28, fontWeight: 700, color: T.textStrong }}>
            Analyse your website
          </h1>
          <p style={{ margin: '0 0 24px', color: T.textSecondary, fontSize: 14 }}>
            Enter your URL and we'll run the full AEO/GEO pipeline — crawl, AI analysis,
            authority scoring, content gaps, and a publishing strategy.
          </p>

          <form onSubmit={onSubmit} style={{ display: 'flex', gap: 10 }}>
            <input
              type="text" value={url} onChange={e => setUrl(e.target.value)}
              placeholder="https://yourwebsite.com"
              style={{
                flex: 1, padding: '12px 16px', fontSize: 15,
                backgroundColor: 'var(--shell-bg-elevated, #111)',
                color: T.textStrong,
                border: `1px solid ${T.border}`,
                borderRadius: 8, outline: 'none',
              }}
            />
            <button type="submit" style={{
              padding: '12px 24px', fontSize: 15, fontWeight: 600,
              backgroundColor: T.green, color: '#000',
              border: 'none', borderRadius: 8, cursor: 'pointer',
            }}>
              Analyse
            </button>
          </form>

          {error && (
            <div style={{
              marginTop: 16, padding: 14,
              backgroundColor: T.dangerBg,
              border: `1px solid ${T.dangerBorder}`,
              borderRadius: 8, color: T.danger, fontSize: 13,
            }}>
              <strong>Error: </strong>{error}
              <button onClick={onReset} style={{
                marginLeft: 12, fontSize: 13, color: T.green,
                background: 'none', border: 'none', cursor: 'pointer',
              }}>
                Try again
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main DashboardPage component
// ---------------------------------------------------------------------------

export default function DashboardPage() {
  const navigate = useNavigate();
  const { currentUser, handleLogout } = useAuth();

  const [url, setUrl] = useState('');
  const [state, setState] = useState<AppState>('idle');
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [websiteId, setWebsiteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');

  const [summary, setSummary] = useState<WebsiteSummary | null>(null);
  const [intelligence, setIntelligence] = useState<IntelligenceData | null>(null);
  const [topics, setTopics] = useState<TopicsData | null>(null);
  const [authority, setAuthority] = useState<AuthorityData | null>(null);
  const [validatedGaps, setValidatedGaps] = useState<ValidatedGapsData | null>(null);
  const [strategicGaps, setStrategicGaps] = useState<StrategicContentGapsData | null>(null);
  const [competitorGaps, setCompetitorGaps] = useState<CompetitorGapData | null>(null);
  const [funnelRisk, setFunnelRisk] = useState<FunnelRiskData | null>(null);
  const [linkSuggestions, setLinkSuggestions] = useState<LinkSuggestionsData | null>(null);
  const [strategy, setStrategy] = useState<SeoStrategyData | null>(null);
  const [contentPlan, setContentPlan] = useState<ContentPlanData | null>(null);
  const [aiReadiness, setAiReadiness] = useState<AiReadinessData | null>(null);
  const [entityOptimization, setEntityOptimization] = useState<EntityOptimizationData | null>(null);
  const [phase3Loading, setPhase3Loading] = useState(false);

  // Re-crawl runs in the background while the dashboard stays usable (unlike the
  // full-screen first-run pipeline). `recrawling` drives the in-progress banner;
  // `recrawlDone` shows the one-time success note after scores refresh.
  const [recrawling, setRecrawling] = useState(false);
  const [recrawlDone, setRecrawlDone] = useState(false);

  // Content calendar state
  const [contentCalendar, setContentCalendar] = useState<ContentCalendarData | null>(null);
  const [calendarRebuilding, setCalendarRebuilding] = useState(false);

  // GSC state
  const [gscConnected, setGscConnected] = useState(false);
  const [gscOauthDone, setGscOauthDone] = useState(false);   // token saved, awaiting property pick
  const [gscProperties, setGscProperties] = useState<string[]>([]);
  const [gscInsights, setGscInsights] = useState<GscInsights | null>(null);

  const phase3HasData = (authority?.topics_scored ?? 0) > 0;
  const isProcessing = state !== 'idle' && state !== 'loading' && state !== 'done' && state !== 'error';

  // -----------------------------------------------------------------------
  // Session restore: detect whether a pipeline is still running and resume.
  // Uses a `cancelled` flag so React Strict Mode's double-mount doesn't
  // overwrite state with stale values.
  // -----------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;

    setState('loading');

    getMe()
      .then(async ({ website_id }) => {
        if (cancelled) return;
        if (!website_id) { setState('idle'); return; }

        setWebsiteId(website_id);
        if (!cancelled) { setState('analyzing'); setStatusText('Checking status…'); }

        try {
          const [jobsRes, intelRes] = await Promise.allSettled([
            getCrawlJobs(website_id),
            getIntelligence(website_id),
          ]);
          if (cancelled) return;

          const intelData = intelRes.status === 'fulfilled' ? intelRes.value : null;
          const jobList   = jobsRes.status  === 'fulfilled' ? jobsRes.value  : [];
          const latestJob = jobList[0];
          const crawlRunning = !!(latestJob && ['pending', 'in_progress'].includes((latestJob.status || '').toLowerCase()));

          if (intelData?.analysis_ready) {
            setIntelligence(intelData);
            const [s, t] = await Promise.allSettled([
              getWebsiteSummary(website_id),
              getTopics(website_id),
            ]);
            if (cancelled) return;
            if (s.status === 'fulfilled') setSummary(s.value);
            if (t.status === 'fulfilled') setTopics(t.value);
            loadPhase3Data(website_id);
            getAiReadiness(website_id).then(d => {
              if (d) setAiReadiness(d);
              // Analysis is already done but a crawl is running again → this is a
              // re-crawl in flight. Re-attach the background indicator + poller so
              // a page refresh mid-re-crawl still resolves and updates the scores.
              if (crawlRunning && latestJob && !cancelled) {
                setRecrawling(true);
                void pollRecrawl(website_id, latestJob.id, d?.progress?.current_date ?? null);
              }
            }).catch(() => {});
            getEntityOptimization(website_id).then(d => { if (d) setEntityOptimization(d); }).catch(() => {});
            getGscStatus().then(s => {
              setGscConnected(s.connected);
              setGscOauthDone(s.oauth_done);
              if (s.connected) getGscInsights().then(ins => setGscInsights(ins)).catch(() => {});
              if (s.oauth_done && !s.connected) getGscProperties().then(r => setGscProperties(r.properties)).catch(() => {});
            }).catch(() => {});
            if (!cancelled) { setState('done'); setActiveTab('overview'); }
            return;
          }

          if (crawlRunning) {
            if (!cancelled) { setState('crawling'); setStatusText('Crawling pages…'); }
            await pollCrawlStatus(website_id, latestJob.id);
            if (cancelled) return;
          }

          if (!cancelled) { setState('classifying'); setStatusText('Resuming pipeline…'); }
          const summaryData = await getWebsiteSummary(website_id).catch(() => null);
          if (!cancelled && summaryData) setSummary(summaryData);

          const resumeRes = await resumePipeline(website_id).catch(() => null);
          if (cancelled) return;

          if (resumeRes?.analysis_queued || resumeRes?.steps_run?.includes('analyze')) {
            if (!cancelled) { setState('analyzing'); setStatusText('AI analysis in progress…'); }
            const intel = await pollIntelligence(website_id);
            if (!cancelled) setIntelligence(intel);
          } else {
            const intel = await getIntelligence(website_id).catch(() => null);
            if (!cancelled && intel) setIntelligence(intel);
          }

          if (cancelled) return;
          getTopics(website_id).then(t => setTopics(t)).catch(() => {});
          getAiReadiness(website_id).then(d => { if (d) setAiReadiness(d); }).catch(() => {});
          getEntityOptimization(website_id).then(d => { if (d) setEntityOptimization(d); }).catch(() => {});
          getGscStatus().then(s => {
            setGscConnected(s.connected);
            if (s.connected) getGscInsights().then(ins => setGscInsights(ins)).catch(() => {});
          }).catch(() => {});
          setState('done');
          setActiveTab('overview');
          loadPhase3Data(website_id);
        } catch (err) {
          if (!cancelled) {
            setState('error');
            setError(err instanceof Error ? err.message : 'Pipeline error. Please refresh.');
          }
        }
      })
      .catch(() => {
        if (!cancelled) setState('idle');
      });

    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // -----------------------------------------------------------------------
  // Helpers
  // -----------------------------------------------------------------------

  const loadPhase3Data = async (wId: string) => {
    try {
      const [auth, validatedG, roadmapG, strategicG, competitorG, funnelR, links, strat, cal] = await Promise.allSettled([
        getAuthorityScores(wId),
        getValidatedGaps(wId),
        getContentRoadmap(wId),
        getStrategicContentGaps(wId),
        getCompetitorGaps(wId),
        getFunnelRisk(wId),
        getLinkSuggestions(wId),
        getSeoStrategy(wId),
        getContentCalendar(wId),
      ]);
      if (auth.status === 'fulfilled') setAuthority(auth.value);
      if (validatedG.status === 'fulfilled' && validatedG.value) setValidatedGaps(validatedG.value);
      if (roadmapG.status === 'fulfilled' && roadmapG.value) setContentPlan(roadmapG.value);
      if (strategicG.status === 'fulfilled' && strategicG.value) setStrategicGaps(strategicG.value);
      if (competitorG.status === 'fulfilled' && competitorG.value) setCompetitorGaps(competitorG.value);
      if (funnelR.status === 'fulfilled' && funnelR.value) setFunnelRisk(funnelR.value);
      if (links.status === 'fulfilled') setLinkSuggestions(links.value);
      if (strat.status === 'fulfilled') setStrategy(strat.value);
      if (cal.status === 'fulfilled') setContentCalendar(cal.value);
    } catch { /* silent */ }
  };

  const pollCrawlStatus = async (wId: string, jobId: string): Promise<void> => {
    await sleep(3000);
    for (;;) {
      const jobs = await getCrawlJobs(wId);
      const targetJob = jobs.find(j => j.id === jobId);
      if (targetJob) {
        const crawled = targetJob.total_pages_crawled || 0;
        const found = targetJob.total_pages_found || 0;
        setProgress(found > 0 ? Math.min(10 + (crawled / Math.max(found, 1)) * 60, 70) : 15);
        setStatusText(`Crawling... ${crawled} pages crawled${found > 0 ? ` / ${found} found` : ''}`);
        const status = (targetJob.status || '').toLowerCase();
        if (status === 'completed') return;
        if (status === 'failed') throw new Error('Crawl job failed');
      }
      await sleep(4000);
    }
  };

  const pollIntelligence = async (wId: string): Promise<IntelligenceData> => {
    for (let attempt = 0; attempt < 60; attempt++) {
      await sleep(5000);
      let intel: IntelligenceData;
      try {
        intel = await getIntelligence(wId);
      } catch {
        continue;
      }
      if (intel?.analysis_ready) return intel;
      const dots = '.'.repeat((attempt % 3) + 1);
      const entityCount = intel?.entity_count ?? 0;
      const detail = entityCount > 0 ? `(${entityCount} entities extracted so far)` : '';
      setStatusText(`AI analysis running${dots} ${detail}`.trim());
    }
    return await getIntelligence(wId);
  };

  // Drive the background re-crawl indicator: wait for the new crawl job to
  // finish, then wait for the analysis to land a fresh snapshot (the
  // `progress.current_date` advancing past what it was before the re-crawl),
  // then refresh every panel — including Progress vs Baseline. `beforeDate` is
  // the snapshot date captured at dispatch time so we can tell the new run apart.
  const pollRecrawl = async (wId: string, jobId: string, beforeDate: string | null): Promise<void> => {
    try {
      await pollCrawlStatus(wId, jobId);
    } catch {
      setRecrawling(false);   // crawl failed — drop the indicator
      return;
    }
    for (let attempt = 0; attempt < 90; attempt++) {
      await sleep(5000);
      let ar: AiReadinessData | null = null;
      try { ar = await getAiReadiness(wId); } catch { continue; }
      const newDate = ar?.progress?.current_date ?? null;
      if (ar && newDate && newDate !== beforeDate) {
        setAiReadiness(ar);
        try { setSummary(await getWebsiteSummary(wId)); } catch { /* non-fatal */ }
        try { setIntelligence(await getIntelligence(wId)); } catch { /* non-fatal */ }
        await loadPhase3Data(wId);
        setRecrawling(false);
        setRecrawlDone(true);
        return;
      }
    }
    // Timed out waiting for the new snapshot — refresh what we have and stop.
    try { const ar = await getAiReadiness(wId); if (ar) setAiReadiness(ar); } catch { /* non-fatal */ }
    setRecrawling(false);
  };

  // -----------------------------------------------------------------------
  // Event handlers
  // -----------------------------------------------------------------------

  // TEMPORARY: manual re-crawl trigger for the pre-production fallback. Remove
  // this handler (and its button) before production launch — the automatic
  // 14-day re-crawl on the backend is the permanent path. Behaves identically
  // to the automatic one: same endpoint-dispatched crawl + pipeline cascade.
  const handleRecrawl = async () => {
    if (!websiteId || recrawling) return;
    setRecrawlDone(false);
    const beforeDate = aiReadiness?.progress?.current_date ?? null;
    try {
      const job = await recrawlWebsite(websiteId);
      setRecrawling(true);
      void pollRecrawl(websiteId, job.id, beforeDate);
    } catch {
      setRecrawling(false);   // non-fatal — user can retry
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setError(null);
    setSummary(null); setIntelligence(null); setTopics(null);
    setAuthority(null); setContentGaps(null); setStrategicGaps(null); setFunnelRisk(null);
    setLinkSuggestions(null); setStrategy(null); setContentPlan(null);
    setState('submitting'); setProgress(5);
    setStatusText('Submitting website for crawling...');

    try {
      let targetUrl = url.trim();
      if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) targetUrl = 'https://' + targetUrl;
      const submitRes = await submitWebsite(targetUrl);
      const wId = submitRes.website.id;
      const crawlJobId = submitRes.crawl_job.id;
      setWebsiteId(wId);
      setState('crawling'); setProgress(10);
      setStatusText('Crawling in progress... This may take a few minutes.');

      if ((submitRes.crawl_job.status || '').toLowerCase() !== 'completed') {
        await pollCrawlStatus(wId, crawlJobId);
      }
      setState('classifying'); setProgress(72);
      setStatusText('Running pipeline steps...');
      const resumeRes = await resumePipeline(wId);
      setProgress(85); setStatusText('Loading crawl summary...');
      const summaryData = await getWebsiteSummary(wId);
      setSummary(summaryData);

      if (resumeRes.analysis_queued || resumeRes.steps_run.includes('analyze')) {
        setState('analyzing'); setProgress(88);
        setStatusText('AI analysis in progress — chunking, embeddings, entity extraction...');
        const intel = await pollIntelligence(wId);
        setIntelligence(intel);
      } else {
        setIntelligence(await getIntelligence(wId));
      }
      try { setTopics(await getTopics(wId)); } catch { /* non-fatal */ }
      try { const ar = await getAiReadiness(wId); if (ar) setAiReadiness(ar); } catch { /* non-fatal */ }
      try { const eo = await getEntityOptimization(wId); if (eo) setEntityOptimization(eo); } catch { /* non-fatal */ }
      setState('done'); setProgress(100); setStatusText('Complete!');
      setActiveTab('overview');
      loadPhase3Data(wId);
    } catch (err) {
      setState('error');
      setError(err instanceof Error ? err.message : 'Unknown error');
      setStatusText('');
    }
  };

  const handleRunPhase3 = async () => {
    if (!websiteId) return;
    setPhase3Loading(true);
    try {
      await runPhase3(websiteId);
      for (let i = 0; i < 48; i++) {
        await sleep(8000);
        const auth = await getAuthorityScores(websiteId);
        if (auth.topics_scored > 0) {
          setAuthority(auth);
          await loadPhase3Data(websiteId);
          break;
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Phase 3 failed');
    } finally {
      setPhase3Loading(false);
    }
  };

  const handleRebuildCalendar = async () => {
    if (!websiteId) return;
    setCalendarRebuilding(true);
    try {
      await rebuildCalendar(websiteId);
      const cal = await getContentCalendar(websiteId);
      setContentCalendar(cal);
    } catch { /* non-fatal */ } finally {
      setCalendarRebuilding(false);
    }
  };

  const handleConnectGsc = async () => {
    try {
      const { auth_url } = await getGscAuthUrl();
      window.location.href = auth_url;
    } catch {
      // silently ignore — user will see no redirect
    }
  };

  const handleSelectGscProperty = async (propertyUrl: string) => {
    try {
      await connectGscProperty(propertyUrl);
      setGscConnected(true);
      setGscOauthDone(true);
      setGscProperties([]);
      // Wait for the Celery sync task to complete before fetching insights
      await sleep(4000);
      getGscInsights().then(ins => setGscInsights(ins)).catch(() => {});
    } catch {
      // non-fatal — user can retry
    }
  };

  const handleLogoutClick = () => {
    handleLogout();
    navigate('/');
  };

  const handleReset = () => {
    setUrl(''); setState('idle'); setProgress(0); setStatusText('');
    setWebsiteId(null); setSummary(null); setIntelligence(null); setTopics(null);
    setError(null); setActiveTab('overview');
    setAuthority(null); setContentGaps(null); setStrategicGaps(null); setFunnelRisk(null);
    setLinkSuggestions(null); setStrategy(null); setContentPlan(null);
    setAiReadiness(null); setEntityOptimization(null);
  };

  // -----------------------------------------------------------------------
  // Tab list (Entities / Topics / Links hidden from client view)
  // -----------------------------------------------------------------------
  const TABS: ReadonlyArray<SidebarTab<ActiveTab>> = [
    { key: 'overview',     label: 'Dashboard' },
    { key: 'intelligence', label: 'Business Intel' },
    { key: 'authority',    label: 'Topical Authority', badge: authority?.topics_scored },
    { key: 'gaps',         label: 'Gap Analysis',      badge: validatedGaps?.top_gaps?.length ?? competitorGaps?.gaps?.length },
    { key: 'strategy',     label: 'SEO Strategy',      badge: strategy?.total_recommendations },
    { key: 'calendar',     label: 'Content Schedule',  badge: (contentCalendar?.total_items ?? 0) + (contentPlan?.total_items ?? 0) || undefined },
    { key: 'ai_readiness', label: 'AEO Audit',         badge: aiReadiness?.citability_summary?.pages_scored },
  ];

  // ─── Loading splash ────────────────────────────────────────────────────────
  if (state === 'loading') {
    return (
      <div style={{
        minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontFamily: 'system-ui, sans-serif', backgroundColor: T.bg, color: T.textPrimary,
      }}>
        <div style={{ textAlign: 'center', color: T.textSecondary }}>
          <div style={{
            width: 36, height: 36,
            border: `3px solid ${T.border}`, borderTopColor: T.green,
            borderRadius: '50%', animation: 'spin 0.8s linear infinite',
            margin: '0 auto 12px',
          }} />
          <div style={{ fontSize: 14 }}>Loading…</div>
          <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
        </div>
      </div>
    );
  }

  // ─── Idle (no website yet) — landing page with URL form ───────────────────
  if (state === 'idle') {
    return (
      <Landing
        url={url} setUrl={setUrl}
        onSubmit={handleSubmit}
        error={null}
        onReset={handleReset}
        onSignOut={handleLogoutClick}
        companyName={currentUser?.company_name}
        email={currentUser?.email}
      />
    );
  }

  // ─── Error state (with no website yet) — use Landing form ─────────────────
  if (state === 'error' && !summary) {
    return (
      <Landing
        url={url} setUrl={setUrl}
        onSubmit={handleSubmit}
        error={error}
        onReset={handleReset}
        onSignOut={handleLogoutClick}
        companyName={currentUser?.company_name}
        email={currentUser?.email}
      />
    );
  }

  // ─── Processing stepper (full-screen, dark) ───────────────────────────────
  if (isProcessing) {
    const domainLabel = summary?.website?.domain ?? url ?? 'your website';
    return (
      <PipelineStepper
        domain={domainLabel}
        state={state}
        statusText={statusText}
        progress={progress}
        phase3HasData={phase3HasData}
        phase3Loading={phase3Loading}
        pagesCrawled={summary?.summary?.total_pages}
        onSignOut={handleLogoutClick}
      />
    );
  }

  // ─── Dashboard (shell-based) ──────────────────────────────────────────────
  // Sidebar slots
  const websiteInfo = summary ? (
    <>
      <div style={{
        fontSize: 14, fontWeight: 700, color: T.textStrong,
        marginBottom: 4, wordBreak: 'break-all', lineHeight: 1.3,
      }}>
        {summary.website.domain}
      </div>
      <a href={summary.website.root_url} target="_blank" rel="noreferrer"
        style={{ fontSize: 11, color: T.greenFaded, textDecoration: 'none', wordBreak: 'break-all' }}>
        {summary.website.root_url}
      </a>
    </>
  ) : (
    <div style={{ fontSize: 13, color: T.textMuted }}>—</div>
  );

  const pipelineStatus = (
    <>
      <SidebarStatusRow label="Crawled"  done={!!summary} value={summary ? `${summary.summary.total_pages} pages` : null} />
      <SidebarStatusRow label="Analyzed" done={!!intelligence?.analysis_ready} />
      <SidebarStatusRow label="Phase 3"  done={phase3HasData} value={authority?.topics_scored ? `${authority.topics_scored} topics` : null} />
    </>
  );

  const footer = (
    <>
      <SidebarButton emphasis="subtle" onClick={handleLogoutClick}>Sign out</SidebarButton>
    </>
  );

  const breadcrumb = [
    { label: currentUser?.company_name ?? 'Dashboard' },
    { label: summary?.website.domain ?? '…' },
    { label: TAB_TITLES[activeTab] },
  ];

  const topbarRight = summary ? (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
      <TopbarStatStrip stats={[
        { label: 'Pages',    value: summary.summary.total_pages },
        { label: 'Words',    value: `${(summary.summary.total_words / 1000).toFixed(0)}k` },
        { label: 'Entities', value: intelligence?.entity_count ?? '—' },
      ]} />
      {/* TEMPORARY: manual re-crawl button — pre-production fallback. Remove
          before production launch; the automatic 14-day re-crawl is permanent. */}
      <button
        onClick={handleRecrawl}
        disabled={recrawling}
        title="Re-crawl your site and refresh all scores"
        style={{
          padding: '6px 14px', fontSize: 12, fontWeight: 600,
          backgroundColor: 'transparent',
          color: recrawling ? T.textMuted : T.green,
          border: `1px solid ${recrawling ? T.border : 'rgba(0,217,126,0.35)'}`,
          borderRadius: 7, cursor: recrawling ? 'default' : 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        {recrawling ? 'Re-crawling…' : 'Re-crawl'}
      </button>
      <ThemeToggle />
    </div>
  ) : (
    <ThemeToggle />
  );

  return (
    <DashboardShell
      brand="AI SEO OS"
      brandSubtitle={currentUser?.company_name ?? undefined}
      websiteInfo={websiteInfo}
      pipelineStatus={pipelineStatus}
      tabs={TABS}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      footer={footer}
      breadcrumb={breadcrumb}
      topbarRight={topbarRight}
      error={state === 'error' ? error : null}
    >
      {/* Background re-crawl indicator — non-blocking; dashboard stays usable. */}
      {(recrawling || recrawlDone) && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 12,
          padding: '12px 16px', marginBottom: 16, borderRadius: 10,
          backgroundColor: recrawling ? 'rgba(0,217,126,0.06)' : 'var(--accent-success-bg)',
          border: `1px solid ${recrawling ? 'rgba(0,217,126,0.22)' : 'var(--accent-success-border, rgba(0,217,126,0.3))'}`,
          fontSize: 13, color: T.textSecondary,
        }}>
          <style>{`@keyframes _rc_spin{to{transform:rotate(360deg)}}`}</style>
          {recrawling ? (
            <>
              <span style={{
                width: 16, height: 16, flexShrink: 0,
                border: `2px solid ${T.border}`, borderTopColor: T.green,
                borderRadius: '50%', animation: '_rc_spin 0.8s linear infinite',
              }} />
              <span>
                <strong style={{ color: T.textStrong }}>Re-crawling your site</strong> to refresh
                your scores — keep working, we'll update everything automatically when it's done.
              </span>
            </>
          ) : (
            <>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
                <circle cx="8" cy="8" r="6.5" stroke={T.green} strokeWidth="1.3" />
                <path d="M5 8l2 2 4-4.5" stroke={T.green} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span style={{ flex: 1 }}>
                <strong style={{ color: T.textStrong }}>Re-crawl complete</strong> — your scores and
                Progress vs Baseline are up to date.
              </span>
              <button onClick={() => setRecrawlDone(false)} style={{
                padding: '3px 10px', fontSize: 12, fontWeight: 600,
                backgroundColor: 'transparent', color: T.textMuted,
                border: `1px solid ${T.border}`, borderRadius: 6, cursor: 'pointer',
              }}>
                Dismiss
              </button>
            </>
          )}
        </div>
      )}
      {summary && activeTab === 'overview' && (
        <OverviewTab
          summary={summary}
          intelligence={intelligence}
          aiReadiness={aiReadiness}
          authority={authority}
          funnelRisk={funnelRisk}
          strategicGaps={strategicGaps}
          entityOptimization={entityOptimization}
          contentPlan={contentPlan}
          strategy={strategy}
          gscInsights={gscInsights}
          gscConnected={gscConnected}
          gscOauthDone={gscOauthDone}
          gscProperties={gscProperties}
          onConnectGsc={handleConnectGsc}
          onSelectGscProperty={handleSelectGscProperty}
          onJumpToTab={setActiveTab}
        />
      )}
      {summary && activeTab === 'intelligence' && (
        <IntelligenceTab
          intelligence={intelligence}
          entityOptimization={entityOptimization}
          websiteId={websiteId}
          onRefreshIntelligence={async () => {
            if (!websiteId) return;
            setIntelligence(await getIntelligence(websiteId));
            const eo = await getEntityOptimization(websiteId);
            if (eo) setEntityOptimization(eo);
          }}
          onResumePipeline={async () => {
            if (!websiteId) return;
            try {
              setState('analyzing'); setStatusText('Resuming...');
              await resumePipeline(websiteId);
              setIntelligence(await pollIntelligence(websiteId));
              setState('done'); setStatusText('Complete!');
            } catch (e) {
              setState('error'); setError(e instanceof Error ? e.message : 'Resume failed');
            }
          }}
        />
      )}
      {summary && activeTab === 'authority' && (
        <AuthorityTab
          authority={authority}
          funnelRisk={funnelRisk}
          phase3HasData={phase3HasData}
          phase3Loading={phase3Loading}
          onRunPhase3={handleRunPhase3}
          onRefresh={() => websiteId && loadPhase3Data(websiteId)}
        />
      )}
      {summary && activeTab === 'gaps' && (
        <GapsTab
          validatedGaps={validatedGaps}
          strategicGaps={strategicGaps}
          competitorGaps={competitorGaps}
          phase3HasData={phase3HasData}
          phase3Loading={phase3Loading}
          onRunPhase3={handleRunPhase3}
          onRefresh={async () => {
            if (!websiteId) return;
            const vg = await getValidatedGaps(websiteId);
            if (vg) setValidatedGaps(vg);
            const sg = await getStrategicContentGaps(websiteId);
            if (sg) setStrategicGaps(sg);
            const cg = await getCompetitorGaps(websiteId);
            if (cg) setCompetitorGaps(cg);
          }}
          websiteId={websiteId}
        />
      )}
      {summary && activeTab === 'strategy' && (
        <StrategyTab
          strategy={strategy}
          phase3HasData={phase3HasData}
          phase3Loading={phase3Loading}
          onRunPhase3={handleRunPhase3}
          onRefresh={async () => { if (websiteId) setStrategy(await getSeoStrategy(websiteId)); }}
          websiteId={websiteId}
        />
      )}
      {summary && activeTab === 'calendar' && (
        <UnifiedScheduleTab
          calendar={contentCalendar}
          roadmap={contentPlan}
          websiteId={websiteId}
          onRebuild={handleRebuildCalendar}
          rebuilding={calendarRebuilding}
        />
      )}
      {summary && activeTab === 'ai_readiness' && (
        <AiReadinessTab
          aiReadiness={aiReadiness}
          websiteId={websiteId}
          onRefresh={async () => { if (websiteId) { const d = await getAiReadiness(websiteId); if (d) setAiReadiness(d); } }}
          gscCtrCitability={gscInsights?.ctr_vs_citability}
        />
      )}
    </DashboardShell>
  );
}
