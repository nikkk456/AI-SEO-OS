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
import { useState, useEffect, useRef, type FormEvent, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { sleep } from '../lib/utils';
import type {
  WebsiteSummary, IntelligenceData, TopicsData,
  AuthorityData, LinkSuggestionsData,
  SeoStrategyData, ContentPlanData, AiReadinessData,
  EntityOptimizationData, StrategicContentGapsData, FunnelRiskData,
  CompetitorGapData, ValidatedGapsData, AiVisibilityData,
  PipelineStatus,
} from '../lib/api';
import {
  submitWebsite, getCrawlJobs, getWebsiteSummary, getIntelligence,
  resumePipeline, getPipelineStatus,
  getAuthorityScores, getValidatedGaps, getStrategicContentGaps, getCompetitorGaps, getFunnelRisk,
  getContentRoadmap,
  getSeoStrategy,
  getMe, getAiReadiness, getEntityOptimization,
  getAiVisibility, runAiVisibility,
  getGscStatus, getGscInsights, getGscAuthUrl,
  getGscProperties, connectGscProperty,
  getContentCalendar, rebuildCalendar,
  recrawlWebsite, getRecrawlStatus, RecrawlLimitError,
  exportReportPdf,
  type GscInsights, type ContentCalendarData, type RecrawlStatus,
} from '../lib/api';

import {
  DashboardShell,
  ThemeStyles,
  SidebarStatusRow,
  SidebarAccountMenu,
  TopbarStatStrip,
  ThemeToggle,
  shellTheme as T,
  type SidebarTab,
} from '../components/shell';

import { BrandLogo } from '../components/BrandLogo';
import { BrandWordmark } from '../components/BrandWordmark';
import { NotifyMeButton } from '../components/NotifyMeButton';
import { LogoLoader } from '../components/LogoLoader';
import { useBrand } from '../components/BrandThemeProvider';
import { SiteSwitcher } from '../components/agency/SiteSwitcher';
import { OrgSwitcher } from '../components/agency/OrgSwitcher';
import { UpgradePlanModal } from '../components/dashboard/UpgradePlanModal';
import { PremiumBlur } from '../components/dashboard/PremiumBlur';
import { AuditTeaser } from '../components/dashboard/tabs/aireadiness/AuditTeaser';
import {
  canAccess, canAccessTab, isAgencyTier, isFree, orgTier, recommendationLimit,
  sessionTier,
} from '../lib/featureTiers';

import { OverviewTab }     from '../components/dashboard/tabs/OverviewTab';
import { IntelligenceTab } from '../components/dashboard/tabs/IntelligenceTab';
import { AuthorityTab }    from '../components/dashboard/tabs/AuthorityTab';
import { GapsTab }         from '../components/dashboard/tabs/GapsTab';
import { StrategyTab }          from '../components/dashboard/tabs/StrategyTab';
import { AiReadinessTab }       from '../components/dashboard/tabs/AiReadinessTab';
import { AiVisibilityTab }      from '../components/dashboard/tabs/AiVisibilityTab';
import { UnifiedScheduleTab }   from '../components/dashboard/tabs/UnifiedScheduleTab';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type AppState =
  | 'idle' | 'loading' | 'submitting'
  | 'crawling' | 'classifying' | 'extracting' | 'analyzing' | 'strategizing'
  | 'done' | 'error';

/**
 * Tabs visible to clients.  Entities / Topics / Links are intentionally
 * excluded — they exist only on the admin view.
 */
type ActiveTab =
  | 'overview' | 'intelligence' | 'authority'
  | 'gaps' | 'strategy' | 'ai_readiness' | 'ai_visibility' | 'calendar';

const TAB_TITLES: Record<ActiveTab, string> = {
  overview:      'Dashboard',
  intelligence:  'Business Intel',
  authority:     'Topical Authority',
  gaps:          'Gap Analysis',
  strategy:      'SEO Strategy',
  calendar:      'Content Schedule',
  ai_readiness:  'AEO Audit',
  ai_visibility: 'AI Visibility',
};

// ---------------------------------------------------------------------------
// Pipeline stepper (rendered while crawl/analysis is in progress)
// ---------------------------------------------------------------------------

const PIPELINE_ORDER: AppState[] = ['submitting', 'crawling', 'classifying', 'extracting', 'analyzing', 'strategizing'];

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
  pagesCrawled?: number;
  onSignOut: () => void;
  /**
   * Agency context only: return to the portfolio. Without it a client site
   * whose analysis is still running is a dead end — the only exit on this
   * screen was "Sign out".
   */
  onBack?: () => void;
}

// ── Loading-screen helpers ────────────────────────────────────────────────

/** Smoothly animates a displayed number toward `target` (ease-out cubic). */
function useCountUp(target: number, duration = 900): number {
  const [val, setVal] = useState(0);
  const latest = useRef(0);
  const raf = useRef(0);
  useEffect(() => {
    const from = latest.current;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min((now - t0) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      const v = from + (target - from) * eased;
      latest.current = v;
      setVal(v);
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [target, duration]);
  return val;
}

/** True when the user has asked the OS to minimise motion. */
function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);
  return reduced;
}

/**
 * Animated constellation backdrop — drifting "data nodes" linked by faint
 * lines. Pure canvas, GPU-light, capped at devicePixelRatio 2. Skipped
 * entirely when motion is reduced.
 */
function ParticleField({ reduced }: { reduced: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (reduced) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = 0, h = 0, raf = 0;
    const N = 54;
    const pts: { x: number; y: number; vx: number; vy: number }[] = [];

    const resize = () => {
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = Math.max(1, w * dpr);
      canvas.height = Math.max(1, h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    for (let i = 0; i < N; i++) {
      pts.push({
        x: Math.random() * w, y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.22, vy: (Math.random() - 0.5) * 0.22,
      });
    }

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      for (const p of pts) {
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > w) p.vx *= -1;
        if (p.y < 0 || p.y > h) p.vy *= -1;
      }
      for (let i = 0; i < N; i++) {
        for (let j = i + 1; j < N; j++) {
          const a = pts[i], b = pts[j];
          const dx = a.x - b.x, dy = a.y - b.y;
          const d = Math.hypot(dx, dy);
          if (d < 132) {
            ctx.strokeStyle = `rgba(0,217,126,${0.13 * (1 - d / 132)})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }
      for (const p of pts) {
        ctx.fillStyle = 'rgba(0,217,126,0.5)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    window.addEventListener('resize', resize);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); };
  }, [reduced]);

  return (
    <canvas ref={canvasRef} aria-hidden style={{
      position: 'absolute', inset: 0, width: '100%', height: '100%',
      pointerEvents: 'none', opacity: 0.9,
    }} />
  );
}

type TeleStage = 'register' | 'crawl' | 'process' | 'analyze' | 'strategy';

const _TELE_PATHS = ['', 'pricing', 'about', 'features', 'blog/aeo-guide', 'solutions', 'contact', 'products', 'faq', 'use-cases'];
const _TELE_TYPES = ['informational', 'commercial', 'navigational', 'transactional'];

function _pick<X>(arr: X[], i: number): X { return arr[Math.abs(i) % arr.length]; }
function _jit(base: number, i: number, spread: number): number { return base + ((i * 37) % spread); }

/** Synthesises a realistic telemetry line for the current pipeline stage,
 *  weaving in the real signals we have (pages crawled / found, entity count). */
function genTelemetry(stage: TeleStage, seq: number, ctx: { pages: number; found: number; entities: number }): string {
  const p = _pick(_TELE_PATHS, seq * 3 + 1);
  switch (stage) {
    case 'register':
      return _pick([
        'init · provisioning analysis workspace',
        'auth · account credentials verified',
        'robots.txt · parsed · crawl permitted',
        'queue · crawl job dispatched to worker',
        'sitemap · url discovery started',
      ], seq);
    case 'crawl':
      return _pick([
        `GET /${p} · 200 · ${_jit(110, seq, 280)}ms`,
        `crawled ${ctx.pages}${ctx.found ? ` / ${ctx.found}` : ''} pages`,
        `sitemap · ${_jit(18, seq, 40)} urls discovered`,
        'dedupe · canonical url resolved',
        `GET /${p} · 200 · ${_jit(90, seq, 200)}ms`,
      ], seq);
    case 'process':
      return _pick([
        `classify · /${p} → ${_pick(_TELE_TYPES, seq)}`,
        `intent · /${p} · ${_pick(_TELE_TYPES, seq + 1)}`,
        `extract · main content · ${_jit(12, seq, 60)}kb`,
        'strip · tracking params removed',
        `dom · boilerplate pruned · ${_jit(38, seq, 50)}%`,
      ], seq);
    case 'analyze':
      return _pick([
        `chunk · ${_jit(820, seq, 600)} segments queued`,
        `embed · ${_jit(1040, seq, 800)} vectors · 1536d`,
        `entity · ${ctx.entities || _jit(20, seq, 60)} extracted`,
        `topic · clustering ${_jit(8, seq, 14)} groups`,
        'pgvector · upsert · ok',
      ], seq);
    case 'strategy':
    default:
      return _pick([
        'authority · scoring topical coverage',
        `gap · opportunity matrix ${_jit(6, seq, 8)}×${_jit(9, seq, 12)}`,
        'serp · demand signals validated',
        `plan · prioritizing ${_jit(12, seq, 20)} items`,
        'strategy · assembling roadmap',
      ], seq);
  }
}

const _PS_CARD_BG = 'var(--shell-bg-elevated, #101012)';

function _fmtK(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k`;
  return Math.round(n).toLocaleString();
}

function PipelineStepper({
  domain, state, statusText, progress,
  pagesCrawled, onSignOut, onBack,
}: PipelineStepperProps) {
  const steps = buildPipelineSteps(statusText);
  const stateIdx = PIPELINE_ORDER.indexOf(state);
  const reduced = useReducedMotion();

  const getStatus = (id: string): 'done' | 'active' | 'pending' => {
    if (state === 'done') return 'done';
    if (id === 'submitted')  return stateIdx >= 0 ? 'done' : 'pending';
    if (id === 'crawling')   return stateIdx > 1 ? 'done' : stateIdx === 1 ? 'active' : 'pending';
    if (id === 'processing') return stateIdx > 3 ? 'done' : (stateIdx === 2 || stateIdx === 3) ? 'active' : 'pending';
    if (id === 'analysis')   return stateIdx === 4 ? 'active' : stateIdx > 4 ? 'done' : 'pending';
    if (id === 'strategy')   return state === 'strategizing' ? 'active' : 'pending';
    return 'pending';
  };

  // Map the app state to a telemetry stage + a short headline.
  const teleStage: TeleStage =
    state === 'submitting'  ? 'register' :
    state === 'crawling'    ? 'crawl' :
    (state === 'classifying' || state === 'extracting') ? 'process' :
    state === 'analyzing'   ? 'analyze' : 'strategy';

  const STAGE_HEADLINE: Record<TeleStage, string> = {
    register: 'Provisioning your analysis workspace',
    crawl:    'Crawling and indexing every page',
    process:  'Classifying content and reading intent',
    analyze:  'Embedding, mapping entities and topics',
    strategy: 'Scoring authority and building strategy',
  };

  // Real signals parsed from the status text + props.
  const entMatch = statusText.match(/([\d,]+)\s+entit/i);
  const entities = entMatch ? parseInt(entMatch[1].replace(/,/g, ''), 10) : 0;
  const foundMatch = statusText.match(/\/\s*([\d,]+)\s+found/);
  const found = foundMatch ? parseInt(foundMatch[1].replace(/,/g, ''), 10) : 0;
  const realPages = pagesCrawled ?? 0;
  const estPages = realPages > 0 ? realPages : Math.max(1, Math.round((progress / 100) * 36));

  // Live telemetry feed — emits a synthesized line on a steady cadence.
  const [logs, setLogs] = useState<{ id: number; text: string }[]>([]);
  const seqRef = useRef(0);
  useEffect(() => {
    if (reduced) {
      setLogs([{ id: 0, text: genTelemetry(teleStage, 0, { pages: realPages, found, entities }) }]);
      return;
    }
    const push = () => {
      const text = genTelemetry(teleStage, seqRef.current, { pages: realPages, found, entities });
      seqRef.current += 1;
      const id = seqRef.current;
      setLogs(prev => [...prev.slice(-6), { id, text }]);
    };
    push();
    const iv = setInterval(push, 1150);
    return () => clearInterval(iv);
  }, [teleStage, realPages, found, entities, reduced]);

  // Animated counters.
  const displayPct  = useCountUp(progress, 900);
  const dPages = useCountUp(estPages, 1100);
  const dWords = useCountUp(Math.round(estPages * 820), 1100);
  const dEnt   = useCountUp(
    entities > 0 ? entities : (teleStage === 'analyze' || teleStage === 'strategy' ? Math.round(estPages * 5.5) : 0), 1100);
  const dEmbed = useCountUp(
    (teleStage === 'analyze' || teleStage === 'strategy') ? Math.round(estPages * 38)
      : teleStage === 'process' ? Math.round(estPages * 10) : 0, 1100);

  const pctDeg = Math.max(displayPct, 0) * 3.6;

  const stats: { label: string; value: string }[] = [
    { label: 'Pages',      value: Math.round(dPages).toLocaleString() },
    { label: 'Words',      value: _fmtK(dWords) },
    { label: 'Entities',   value: Math.round(dEnt).toLocaleString() },
    { label: 'Embeddings', value: _fmtK(dEmbed) },
  ];

  return (
    <>
      <style>{`
        @keyframes _ps_spin   { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes _ps_pulse  { 0%,100% { opacity: 1; } 50% { opacity: 0.35; } }
        @keyframes _ps_fadein { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes _ps_dot    { 0%,80%,100% { transform: scale(0.5); opacity: 0.3; } 40% { transform: scale(1); opacity: 1; } }
        @keyframes _ps_ring   { to { transform: rotate(360deg); } }
        @keyframes _ps_glow   { 0%,100% { opacity: 0.45; } 50% { opacity: 0.9; } }
        @keyframes _ps_flow   { from { background-position: 0 0; } to { background-position: 0 -18px; } }
        @keyframes _ps_logfade{ from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes _ps_caret  { 0%,100% { opacity: 1; } 50% { opacity: 0; } }
        .ps2-grid { display: grid; grid-template-columns: 320px 1fr; gap: 28px; }
        @media (max-width: 880px) { .ps2-grid { grid-template-columns: 1fr; gap: 24px; } }
        .ps2-card { width: 100%; max-width: 980px; }
        @media (max-width: 880px) { .ps2-card { max-width: 460px; } }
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
          position: 'relative',
          zIndex: 2,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <BrandLogo size={28} />
            <BrandWordmark size={15} />
          </div>

          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            {onBack && (
              <button
                onClick={onBack}
                style={{
                  padding: '5px 14px', fontSize: 12, fontWeight: 600,
                  backgroundColor: T.greenSoft, color: T.green,
                  border: `1px solid ${T.greenSofter}`, borderRadius: 7,
                  cursor: 'pointer',
                }}
              >
                ← Portfolio
              </button>
            )}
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
          {/* Living constellation backdrop */}
          {!reduced && <ParticleField reduced={reduced} />}

          {/* Ambient aurora glows */}
          <div style={{
            position: 'absolute', width: 760, height: 760, borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(0,217,126,0.06) 0%, transparent 64%)',
            top: '42%', left: '46%', transform: 'translate(-50%, -50%)',
            pointerEvents: 'none', animation: reduced ? undefined : '_ps_glow 6s ease-in-out infinite',
          }} />
          <div style={{
            position: 'absolute', width: 520, height: 520, borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(52,211,153,0.05) 0%, transparent 60%)',
            bottom: '-6%', right: '4%', pointerEvents: 'none',
          }} />

          {/* ── Card ──────────────────────────────────────────── */}
          <div className="ps2-card" style={{
            backgroundColor: _PS_CARD_BG,
            border: '1px solid rgba(0,217,126,0.16)',
            borderRadius: 22,
            padding: '34px 38px 30px',
            boxShadow: '0 0 0 1px rgba(255,255,255,0.03), 0 18px 64px rgba(0,0,0,0.55), 0 0 90px rgba(0,217,126,0.07)',
            animation: '_ps_fadein 0.5s cubic-bezier(0.16,1,0.3,1)',
            position: 'relative',
            overflow: 'hidden',
            zIndex: 1,
          }}>
            {/* Top accent line */}
            <div style={{
              position: 'absolute', top: 0, left: '6%', right: '6%', height: 1,
              background: 'linear-gradient(90deg, transparent, rgba(0,217,126,0.55), transparent)',
            }} />

            {/* ── Header ──────────────────────────────────────── */}
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              gap: 16, flexWrap: 'wrap', marginBottom: 26,
            }}>
              <div>
                <div style={{
                  display: 'inline-flex', alignItems: 'center', gap: 7,
                  padding: '4px 11px',
                  backgroundColor: 'rgba(0,217,126,0.08)',
                  border: '1px solid rgba(0,217,126,0.2)',
                  borderRadius: 99, marginBottom: 14,
                }}>
                  <div style={{
                    width: 6, height: 6, borderRadius: '50%', backgroundColor: T.green,
                    boxShadow: '0 0 8px rgba(0,217,126,0.8)',
                    animation: '_ps_pulse 1.8s ease-in-out infinite',
                  }} />
                  <span style={{ fontSize: 11, fontWeight: 700, color: T.green, letterSpacing: '0.1em' }}>
                    LIVE ANALYSIS
                  </span>
                </div>
                <div style={{
                  fontSize: 26, fontWeight: 800, letterSpacing: '-0.02em', wordBreak: 'break-all',
                  lineHeight: 1.05,
                  background: 'linear-gradient(95deg, var(--shell-text-strong) 30%, #00d97e 130%)',
                  WebkitBackgroundClip: 'text', backgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                }}>
                  {domain}
                </div>
                <div style={{ fontSize: 13, color: T.textMuted, marginTop: 5 }}>
                  AI-powered SEO intelligence pipeline running
                </div>
              </div>

              {/* Radial progress ring */}
              <div style={{
                position: 'relative', width: 124, height: 124, flexShrink: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                {!reduced && (
                  <div style={{
                    position: 'absolute', inset: -7, borderRadius: '50%',
                    background: 'conic-gradient(from 0deg, transparent 0deg, rgba(0,217,126,0.32) 50deg, transparent 110deg)',
                    filter: 'blur(7px)', animation: '_ps_ring 3.4s linear infinite',
                  }} />
                )}
                <div style={{
                  position: 'absolute', inset: 0, borderRadius: '50%',
                  background: `conic-gradient(#00d97e ${pctDeg}deg, rgba(255,255,255,0.06) ${pctDeg}deg 360deg)`,
                }} />
                <div style={{
                  position: 'absolute', inset: 10, borderRadius: '50%',
                  backgroundColor: _PS_CARD_BG,
                  boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.05)',
                }} />
                <div style={{ position: 'relative', textAlign: 'center', lineHeight: 1 }}>
                  <div style={{
                    fontSize: 30, fontWeight: 800, color: T.textStrong,
                    fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em',
                  }}>
                    {Math.round(displayPct)}<span style={{ fontSize: 15, color: T.green }}>%</span>
                  </div>
                  <div style={{
                    fontSize: 9, fontWeight: 700, color: T.textMuted,
                    letterSpacing: '0.16em', marginTop: 4, textTransform: 'uppercase',
                  }}>
                    Analysed
                  </div>
                </div>
              </div>
            </div>

            {/* Headline status line */}
            <div style={{
              display: 'flex', alignItems: 'center', gap: 9, marginBottom: 22,
              paddingBottom: 22, borderBottom: `1px solid ${T.border}`,
            }}>
              <span style={{ display: 'inline-flex', gap: 3, alignItems: 'center' }}>
                {[0, 160, 320].map(delay => (
                  <span key={delay} style={{
                    width: 4, height: 4, borderRadius: '50%', backgroundColor: T.green,
                    display: 'inline-block',
                    animation: reduced ? undefined : `_ps_dot 1.2s ease-in-out ${delay}ms infinite`,
                  }} />
                ))}
              </span>
              <span style={{ fontSize: 13.5, fontWeight: 600, color: T.textSecondary }}>
                {STAGE_HEADLINE[teleStage]}
              </span>
            </div>

            {/* ── Two-column body ─────────────────────────────── */}
            <div className="ps2-grid">

              {/* Left — pipeline stepper */}
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {steps.map((step, idx) => {
                  const status = getStatus(step.id);
                  const isLast = idx === steps.length - 1;
                  return (
                    <div key={step.id} style={{ display: 'flex', gap: 13, position: 'relative' }}>
                      {/* Connector */}
                      {!isLast && (
                        <div style={{
                          position: 'absolute', left: 15, top: 33, bottom: 0, width: 2,
                          borderRadius: 2, overflow: 'hidden',
                          background: status === 'done'
                            ? 'rgba(0,217,126,0.4)'
                            : 'rgba(255,255,255,0.06)',
                          ...(status === 'active' && !reduced ? {
                            backgroundImage: 'linear-gradient(180deg, rgba(0,217,126,0.6) 30%, transparent 30%)',
                            backgroundSize: '2px 18px',
                            animation: '_ps_flow 0.7s linear infinite',
                          } : {}),
                        }} />
                      )}

                      {/* Step node */}
                      <div style={{
                        width: 32, height: 32, borderRadius: '50%',
                        flexShrink: 0, zIndex: 1, marginTop: 1,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: 11, fontWeight: 700,
                        backgroundColor:
                          status === 'done'   ? 'rgba(0,217,126,0.16)' :
                          status === 'active' ? 'rgba(0,217,126,0.1)'  :
                                                'rgba(255,255,255,0.03)',
                        color:
                          status === 'pending' ? T.textFaint : T.green,
                        border: `1.5px solid ${
                          status === 'done'   ? 'rgba(0,217,126,0.5)' :
                          status === 'active' ? 'rgba(0,217,126,0.4)' :
                                                'rgba(255,255,255,0.07)'
                        }`,
                        boxShadow: status === 'active'
                          ? '0 0 0 4px rgba(0,217,126,0.09), 0 0 16px rgba(0,217,126,0.25)' : 'none',
                        animation: status === 'active' && !reduced ? '_ps_glow 1.8s ease-in-out infinite' : undefined,
                      }}>
                        {status === 'done' ? (
                          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                            <path d="M2.5 6l2.5 2.5 4.5-5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/>
                          </svg>
                        ) : status === 'active' ? (
                          <svg width="13" height="13" viewBox="0 0 13 13" fill="none" style={{ animation: reduced ? undefined : '_ps_spin 1s linear infinite' }}>
                            <circle cx="6.5" cy="6.5" r="5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="20 11"/>
                          </svg>
                        ) : (
                          String(idx + 1)
                        )}
                      </div>

                      {/* Step text */}
                      <div style={{ paddingTop: 6, paddingBottom: isLast ? 0 : 20, flex: 1 }}>
                        <div style={{
                          fontSize: 13, lineHeight: 1.1,
                          fontWeight: status === 'active' ? 700 : status === 'done' ? 500 : 400,
                          color:
                            status === 'active' ? T.textStrong :
                            status === 'done'   ? T.textSecondary : T.textFaint,
                        }}>
                          {step.label}
                        </div>
                        {status === 'active' && (
                          <div style={{ fontSize: 11, color: T.textMuted, marginTop: 4, lineHeight: 1.4 }}>
                            {step.desc}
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

              {/* Right — live telemetry + counters */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>

                {/* Telemetry feed */}
                <div style={{
                  flex: 1, minHeight: 168,
                  backgroundColor: 'rgba(0,0,0,0.28)',
                  border: '1px solid rgba(255,255,255,0.07)',
                  borderRadius: 13, overflow: 'hidden',
                  display: 'flex', flexDirection: 'column',
                }}>
                  <div style={{
                    display: 'flex', alignItems: 'center', gap: 7,
                    padding: '9px 14px', borderBottom: '1px solid rgba(255,255,255,0.06)',
                  }}>
                    <span style={{ display: 'flex', gap: 5 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'rgba(255,255,255,0.14)' }} />
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'rgba(255,255,255,0.14)' }} />
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'rgba(0,217,126,0.55)' }} />
                    </span>
                    <span style={{
                      fontSize: 10, fontWeight: 700, letterSpacing: '0.14em',
                      color: T.textMuted, textTransform: 'uppercase', marginLeft: 2,
                    }}>
                      Pipeline telemetry
                    </span>
                  </div>
                  <div style={{
                    flex: 1, padding: '12px 14px',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                    fontSize: 11.5, lineHeight: 1.85, color: T.textSecondary,
                    display: 'flex', flexDirection: 'column', justifyContent: 'flex-end',
                  }}>
                    {logs.map((l, i) => {
                      const isLast = i === logs.length - 1;
                      return (
                        <div key={l.id} style={{
                          display: 'flex', gap: 7, alignItems: 'baseline',
                          opacity: isLast ? 1 : 0.4 + (i / logs.length) * 0.4,
                          animation: reduced ? undefined : '_ps_logfade 0.3s ease-out',
                          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                        }}>
                          <span style={{ color: T.green, flexShrink: 0 }}>→</span>
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{l.text}</span>
                          {isLast && !reduced && (
                            <span style={{
                              width: 6, height: 13, background: T.green, flexShrink: 0,
                              animation: '_ps_caret 1s step-end infinite', borderRadius: 1,
                            }} />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Stat counters */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
                  {stats.map(s => (
                    <div key={s.label} style={{
                      backgroundColor: 'rgba(255,255,255,0.025)',
                      border: '1px solid rgba(255,255,255,0.06)',
                      borderRadius: 11, padding: '12px 6px', textAlign: 'center',
                    }}>
                      <div style={{
                        fontSize: 19, fontWeight: 800, color: T.textStrong,
                        fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.01em',
                      }}>
                        {s.value}
                      </div>
                      <div style={{
                        fontSize: 9.5, fontWeight: 600, color: T.textMuted,
                        letterSpacing: '0.08em', marginTop: 3, textTransform: 'uppercase',
                      }}>
                        {s.label}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* ── Footer note + notification opt-in ───────────── */}
            <div style={{
              marginTop: 26,
              padding: '13px 15px',
              backgroundColor: 'rgba(255,255,255,0.02)',
              border: '1px solid rgba(255,255,255,0.05)',
              borderRadius: 10,
              display: 'flex', gap: 10, alignItems: 'flex-start',
            }}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" style={{ flexShrink: 0, marginTop: 3 }}>
                <circle cx="7" cy="7" r="5.5" stroke="rgba(0,217,126,0.4)" strokeWidth="1.2"/>
                <path d="M7 6.5v3M7 4.5v.5" stroke="rgba(0,217,126,0.4)" strokeWidth="1.3" strokeLinecap="round"/>
              </svg>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 11, minWidth: 0 }}>
                <span style={{ fontSize: 12, color: T.textMuted, lineHeight: 1.6 }}>
                  This typically takes 5–15 minutes depending on site size. No need to wait here —
                  turn on notifications and we'll ping you the moment your analysis is ready.
                </span>
                <NotifyMeButton />
              </div>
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <BrandLogo size={26} />
            <BrandWordmark size={14} />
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
  // Present only on the agency route; undefined on /dashboard.
  const { websiteId: routeWebsiteId } = useParams<{ websiteId?: string }>();
  const navigate = useNavigate();
  const { org, websites, currentUser, handleLogout, refreshUser } = useAuth();

  /**
   * Client-portal mode: this session belongs to the agency's CUSTOMER, not to
   * the agency. Everything that spends money, changes data, or exposes how the
   * agency's account is billed is hidden. The server refuses those calls too
   * (access.py `write=True` + require_write_context), so this is presentation,
   * not the security boundary.
   *
   * Keyed on ROLE rather than plan: a client viewer sits inside an agency-tier
   * organization, so plan alone would hand them the agency's own chrome.
   */
  const portalMode = org?.role === 'client_viewer';
  // What the client portal calls the agency: their white-label name when set,
  // else the organization's own name. Never ours.
  const { brand: whiteLabel } = useBrand();
  const portalAgency = whiteLabel?.name || org?.name || undefined;
  // What this session is entitled to. From the ORGANIZATION — an agency's plan
  // never reaches the user row, and reading that row locked an agency's own
  // client sites behind "upgrade" prompts for work they had already paid for.
  const tier = sessionTier(currentUser, org);
  // The name of the workspace being viewed. NOT `currentUser.company_name`:
  // that is the person's OWN account, so a customer invited into an agency
  // would see their unrelated company in the header of the agency's client
  // site. A client sees the agency's brand; everyone else the org's name
  // (which, for a personal account, is their company name anyway).
  const workspaceLabel = portalMode
    ? portalAgency
    : (org?.name ?? currentUser?.company_name ?? undefined);

  const [url, setUrl] = useState('');
  const [state, setState] = useState<AppState>('idle');
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [websiteId, setWebsiteId] = useState<string | null>(null);
  const knownDomain = websites.find(w => w.id === (websiteId ?? routeWebsiteId))?.domain;
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');

  const [summary, setSummary] = useState<WebsiteSummary | null>(null);
  const [intelligence, setIntelligence] = useState<IntelligenceData | null>(null);
  // Value intentionally unused in the client view (Topics is admin-only);
  // the setter keeps session-restore symmetric with the admin dashboard.
  const [, setTopics] = useState<TopicsData | null>(null);
  const [authority, setAuthority] = useState<AuthorityData | null>(null);
  const [validatedGaps, setValidatedGaps] = useState<ValidatedGapsData | null>(null);
  const [strategicGaps, setStrategicGaps] = useState<StrategicContentGapsData | null>(null);
  const [competitorGaps, setCompetitorGaps] = useState<CompetitorGapData | null>(null);
  const [funnelRisk, setFunnelRisk] = useState<FunnelRiskData | null>(null);
  const [, setLinkSuggestions] = useState<LinkSuggestionsData | null>(null);
  const [strategy, setStrategy] = useState<SeoStrategyData | null>(null);
  const [contentPlan, setContentPlan] = useState<ContentPlanData | null>(null);
  const [aiReadiness, setAiReadiness] = useState<AiReadinessData | null>(null);
  const [aiVisibility, setAiVisibility] = useState<AiVisibilityData | null>(null);
  const [aiVisibilityLoading, setAiVisibilityLoading] = useState(true);
  const [entityOptimization, setEntityOptimization] = useState<EntityOptimizationData | null>(null);

  // Re-crawl runs in the background while the dashboard stays usable (unlike the
  // full-screen first-run pipeline). `recrawling` drives the in-progress banner;
  // `recrawlDone` shows the one-time success note after scores refresh.
  const [recrawling, setRecrawling] = useState(false);
  const [recrawlDone, setRecrawlDone] = useState(false);
  // Per-tier manual re-crawl entitlement + usage (Pro is capped at 1/site). Drives
  // the "X left" hint and the upgrade CTA once the cap is reached.
  const [recrawlStatus, setRecrawlStatus] = useState<RecrawlStatus | null>(null);
  const [showUpgrade, setShowUpgrade] = useState(false);  // plan upgrade modal

  // PDF report export. `exporting` drives the button's loading state; the server
  // compiles every accessible dashboard section into a branded PDF.
  const [exporting, setExporting] = useState(false);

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
  // Session restore.
  //
  // The dashboard is gated on the FULL pipeline: the user stays on the
  // loading screen until crawl + analysis + authority + gaps + links +
  // strategy + content plan are ALL complete (GET /pipeline-status →
  // all_complete). Re-crawls are the exception: data already exists, so the
  // dashboard stays usable with a background indicator.
  //
  // Uses a `cancelled` flag so React Strict Mode's double-mount doesn't
  // overwrite state with stale values.
  // -----------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;

    setState('loading');

    // On /agency/site/:websiteId the agency has already chosen which client
    // site to open, so the URL wins. /dashboard has no param and falls back to
    // the account's own site via /me. The server still authorises the id —
    // resolve_website 404s anything outside the caller's organization — so a
    // hand-edited URL reveals nothing.
    const resolveWebsiteId = routeWebsiteId
      ? Promise.resolve(routeWebsiteId)
      : getMe().then(({ website_id }) => website_id);

    resolveWebsiteId
      .then(async (website_id) => {
        if (cancelled) return;
        if (!website_id) { setState('idle'); return; }

        setWebsiteId(website_id);

        try {
          const ps = await getPipelineStatus(website_id).catch(() => null);
          if (cancelled) return;

          // First run still in flight (or stalled) → stay on the loader.
          // /resume is idempotent: it re-kicks only a genuinely stalled or
          // failed stage and never double-queues one that is running.
          if (ps && !ps.all_complete && ps.first_run) {
            applyPipelineStatusToUi(ps);
            await resumePipeline(website_id).catch(() => {});
            await pollPipelineUntilComplete(website_id, () => cancelled);
            if (cancelled) return;
            await loadAllData(website_id);
            if (!cancelled) { setState('done'); setActiveTab('overview'); }
            return;
          }

          // Pipeline complete (or established site mid-re-crawl) → dashboard.
          await loadAllData(website_id);
          if (cancelled) return;

          // Data exists but a crawl is running again → re-crawl in flight.
          // Re-attach the background indicator + poller so a page refresh
          // mid-re-crawl still resolves and updates the scores.
          if (
            ps && !ps.first_run && ps.crawl.job_id &&
            ['pending', 'in_progress'].includes(ps.crawl.status)
          ) {
            setRecrawling(true);
            const ar = await getAiReadiness(website_id).catch(() => null);
            if (!cancelled) {
              void pollRecrawl(website_id, ps.crawl.job_id, ar?.progress?.current_date ?? null);
            }
          }

          if (!cancelled) { setState('done'); setActiveTab('overview'); }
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
  // Re-runs when the agency switches to a different client site, so the whole
  // dashboard reloads against the new id instead of showing the previous
  // site's data under a new URL.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeWebsiteId]);

  // -----------------------------------------------------------------------
  // Helpers
  // -----------------------------------------------------------------------

  const loadPhase3Data = async (wId: string) => {
    const ok = (f: string) => canAccess(tier, f);
    try {
      // Link suggestions are not surfaced in the client dashboard (Links is an
      // admin-only tab), so we don't fetch them here.
      const [auth, validatedG, roadmapG, strategicG, competitorG, funnelR, strat, cal] = await Promise.allSettled([
        ok('authority')   ? getAuthorityScores(wId)        : Promise.resolve(null),
        ok('gaps_view')   ? getValidatedGaps(wId)          : Promise.resolve(null),
        ok('gaps_view')   ? getContentRoadmap(wId)         : Promise.resolve(null),
        ok('gaps_view')   ? getStrategicContentGaps(wId)   : Promise.resolve(null),
        ok('competitor')  ? getCompetitorGaps(wId)         : Promise.resolve(null),
        ok('gaps_view')   ? getFunnelRisk(wId)             : Promise.resolve(null),
        ok('strategy')    ? getSeoStrategy(wId)            : Promise.resolve(null),
        ok('calendar')    ? getContentCalendar(wId)        : Promise.resolve(null),
      ]);
      if (auth.status === 'fulfilled' && auth.value) setAuthority(auth.value);
      if (validatedG.status === 'fulfilled' && validatedG.value) setValidatedGaps(validatedG.value);
      if (roadmapG.status === 'fulfilled' && roadmapG.value) setContentPlan(roadmapG.value);
      if (strategicG.status === 'fulfilled' && strategicG.value) setStrategicGaps(strategicG.value);
      if (competitorG.status === 'fulfilled' && competitorG.value) setCompetitorGaps(competitorG.value);
      if (funnelR.status === 'fulfilled' && funnelR.value) setFunnelRisk(funnelR.value);
      if (strat.status === 'fulfilled' && strat.value) setStrategy(strat.value);
      if (cal.status === 'fulfilled' && cal.value) setContentCalendar(cal.value);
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

  /** Maps a pipeline-status payload onto the loader's state machine. */
  const applyPipelineStatusToUi = (ps: PipelineStatus) => {
    if (['pending', 'in_progress'].includes(ps.crawl.status)) {
      const crawled = ps.crawl.pages_crawled || 0;
      const found = ps.crawl.pages_found || 0;
      setState('crawling');
      setProgress(found > 0 ? Math.min(8 + (crawled / Math.max(found, 1)) * 32, 40) : 10);
      setStatusText(`Crawling... ${crawled} pages crawled${found > 0 ? ` / ${found} found` : ''}`);
      return;
    }

    const current = ps.current_stage;
    if (current === 'analysis' || current === 'crawl' || current === null) {
      const analysisStatus = ps.stages.find(s => s.stage === 'analysis')?.status;
      setState('analyzing');
      setProgress(analysisStatus === 'in_progress' ? 60 : 48);
      setStatusText('AI analysis in progress — chunking, embeddings, entity extraction...');
      return;
    }

    const PHASE3_UI: Record<string, [number, string]> = {
      authority: [74, 'Scoring topical authority across your site...'],
      gaps:      [80, 'Detecting strategic content gaps...'],
      links:     [86, 'Mapping internal link opportunities...'],
      strategy:  [91, 'Generating your SEO strategy...'],
      planning:  [96, 'Building your 12-week content plan...'],
    };
    const [pct, text] = PHASE3_UI[current] ?? [90, 'Finalising your strategy...'];
    setState('strategizing');
    setProgress(pct);
    setStatusText(text);
  };

  /**
   * Watches the whole server-driven pipeline (crawl → analysis → authority →
   * gaps → links → strategy → plan) until every stage is complete. The
   * backend auto-chains all of it; we only observe. Throws on terminal
   * failure so the caller can surface the error screen.
   */
  const pollPipelineUntilComplete = async (
    wId: string,
    isCancelled?: () => boolean,
  ): Promise<void> => {
    // ~50 min ceiling so a dead pipeline can't trap the loader forever.
    for (let attempt = 0; attempt < 600; attempt++) {
      if (isCancelled?.()) return;
      let ps: PipelineStatus;
      try {
        ps = await getPipelineStatus(wId);
      } catch {
        await sleep(5000);
        continue;
      }

      if (ps.all_complete) return;

      if (ps.crawl.status === 'failed') {
        throw new Error('The crawl failed. Please try again, or contact support if it keeps happening.');
      }
      if (ps.failed_stage) {
        // Stages only read "failed" after their Celery retries are exhausted,
        // so this is terminal — surface it with a retry option.
        const failed = ps.stages.find(s => s.stage === ps.failed_stage);
        throw new Error(
          `The ${ps.failed_stage} step failed${failed?.error_message ? ` — ${failed.error_message}` : ''}.`
        );
      }

      applyPipelineStatusToUi(ps);
      await sleep(5000);
    }
    throw new Error('Analysis is taking longer than expected. Please refresh this page in a few minutes.');
  };

  /** Loads every dashboard dataset once the pipeline is fully complete. */
  const loadAllData = async (wId: string): Promise<void> => {
    // Topics are not surfaced in the client dashboard (Topics is an admin-only
    // tab), so we don't fetch them here.
    const [s, intel] = await Promise.allSettled([
      getWebsiteSummary(wId),
      canAccess(tier, 'intelligence') ? getIntelligence(wId) : Promise.resolve(null),
    ]);
    if (s.status === 'fulfilled') setSummary(s.value);
    if (intel.status === 'fulfilled' && intel.value) setIntelligence(intel.value);
    await loadPhase3Data(wId);
    getAiReadiness(wId).then(d => { if (d) setAiReadiness(d); }).catch(() => {});
    // Viewable on every tier — the weekly sweep tracks all analysed sites, and
    // the diagnostic is a free conversion hook. The fix plan is gated inside.
    setAiVisibilityLoading(true);
    getAiVisibility(wId)
      .then(d => { if (d) setAiVisibility(d); })
      .catch(() => {})
      .finally(() => setAiVisibilityLoading(false));
    getEntityOptimization(wId).then(d => { if (d) setEntityOptimization(d); }).catch(() => {});
    if (canAccess(tier, 'manual_recrawl'))
      getRecrawlStatus(wId).then(setRecrawlStatus).catch(() => {});
    getGscStatus().then(gs => {
      setGscConnected(gs.connected);
      setGscOauthDone(gs.oauth_done);
      if (gs.connected) getGscInsights().then(ins => setGscInsights(ins)).catch(() => {});
      if (gs.oauth_done && !gs.connected) getGscProperties().then(r => setGscProperties(r.properties)).catch(() => {});
    }).catch(() => {});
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
        getRecrawlStatus(wId).then(setRecrawlStatus).catch(() => {});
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
    // Cap reached (e.g. Pro = 1/site) — send the user to the upgrade modal
    // instead of firing a request we know will be rejected.
    if (recrawlStatus && recrawlStatus.remaining === 0) {
      setShowUpgrade(true);
      return;
    }
    setRecrawlDone(false);
    const beforeDate = aiReadiness?.progress?.current_date ?? null;
    try {
      const job = await recrawlWebsite(websiteId);
      setRecrawling(true);
      void pollRecrawl(websiteId, job.id, beforeDate);
    } catch (err) {
      setRecrawling(false);   // non-fatal — user can retry
      if (err instanceof RecrawlLimitError) {
        // Server-enforced cap (our local count was stale) — refresh + upsell.
        getRecrawlStatus(websiteId).then(setRecrawlStatus).catch(() => {});
        setShowUpgrade(true);
      }
    }
  };

  const handleExportPdf = async () => {
    if (!websiteId || exporting) return;
    // Gated to the Audit-Unlock tier+ — free accounts get the upgrade modal
    // instead of a 403 they can't act on.
    if (!canAccess(tier, 'exports')) {
      setShowUpgrade(true);
      return;
    }
    setExporting(true);
    try {
      await exportReportPdf(websiteId);
    } catch (err) {
      if (err instanceof Error && /upgrade/i.test(err.message)) setShowUpgrade(true);
      else alert(err instanceof Error ? err.message : 'Could not generate the PDF report.');
    } finally {
      setExporting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setError(null);
    setSummary(null); setIntelligence(null); setTopics(null);
    setAuthority(null); setValidatedGaps(null); setCompetitorGaps(null); setStrategicGaps(null); setFunnelRisk(null);
    setLinkSuggestions(null); setStrategy(null); setContentPlan(null);
    setState('submitting'); setProgress(5);
    setStatusText('Submitting website for crawling...');

    try {
      let targetUrl = url.trim();
      if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) targetUrl = 'https://' + targetUrl;
      const submitRes = await submitWebsite(targetUrl);
      const wId = submitRes.website.id;
      setWebsiteId(wId);
      setState('crawling'); setProgress(8);
      setStatusText('Crawling in progress... This may take a few minutes.');

      // The backend auto-chains EVERY stage (crawl → analysis → authority →
      // gaps → links → strategy → content plan). We only watch progress here
      // and land on the dashboard once all of it is done — never before, so
      // the user never sees a half-empty dashboard.
      await pollPipelineUntilComplete(wId);

      setProgress(100); setStatusText('Complete!');
      await loadAllData(wId);
      setState('done');
      setActiveTab('overview');
    } catch (err) {
      setState('error');
      setError(err instanceof Error ? err.message : 'Unknown error');
      setStatusText('');
    }
  };

  /**
   * Retry after a terminal pipeline failure: /resume re-dispatches only the
   * failed/stalled stage, then we watch the chain through to completion.
   */
  const retryPipeline = async () => {
    if (!websiteId) return;
    setError(null);
    setState('strategizing');
    setStatusText('Resuming your analysis...');
    try {
      await resumePipeline(websiteId);
      await pollPipelineUntilComplete(websiteId);
      setProgress(100); setStatusText('Complete!');
      await loadAllData(websiteId);
      setState('done');
      setActiveTab('overview');
    } catch (err) {
      setState('error');
      setError(err instanceof Error ? err.message : 'Pipeline error');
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
    setAuthority(null); setValidatedGaps(null); setCompetitorGaps(null); setStrategicGaps(null); setFunnelRisk(null);
    setLinkSuggestions(null); setStrategy(null); setContentPlan(null);
    setAiReadiness(null); setAiVisibility(null); setEntityOptimization(null);
    setAiVisibilityLoading(true);
  };

  // -----------------------------------------------------------------------
  // Tab list (Entities / Topics / Links hidden from client view)
  // -----------------------------------------------------------------------
  const TABS: ReadonlyArray<SidebarTab<ActiveTab>> = [
    { key: 'overview',      label: 'Dashboard' },
    { key: 'intelligence',  label: 'Business Intel',    locked: !canAccessTab(tier, 'intelligence') },
    { key: 'authority',     label: 'Topical Authority', locked: !canAccessTab(tier, 'authority'),    badge: canAccessTab(tier, 'authority')    ? authority?.topics_scored : undefined },
    { key: 'gaps',          label: 'Gap Analysis',      locked: !canAccessTab(tier, 'gaps'),         badge: canAccessTab(tier, 'gaps')         ? (validatedGaps?.top_gaps?.length ?? competitorGaps?.gaps?.length) : undefined },
    { key: 'strategy',      label: 'SEO Strategy',      locked: !canAccessTab(tier, 'strategy'),     badge: canAccessTab(tier, 'strategy')     ? strategy?.total_recommendations : undefined },
    { key: 'calendar',      label: 'Content Schedule',  locked: !canAccessTab(tier, 'calendar'),     badge: canAccessTab(tier, 'calendar')     ? ((contentCalendar?.total_items ?? 0) + (contentPlan?.total_items ?? 0) || undefined) : undefined },
    { key: 'ai_readiness',  label: 'AEO Audit',         badge: aiReadiness?.citability_summary?.pages_scored },
    { key: 'ai_visibility', label: 'AI Visibility',     locked: !canAccessTab(tier, 'ai_visibility'), badge: canAccessTab(tier, 'ai_visibility') ? (aiVisibility?.computed ? aiVisibility.latest_run?.queries_cited : undefined) : undefined },
  ];

  // Tier gating (UX only — the backend enforces access). Wrap a tab's content
  // in PremiumBlur when the user's plan can't reach `feature`; the blurred real
  // content + CTA drives the upgrade.
  const gate = (feature: string, title: string, subtitle: string, node: ReactNode): ReactNode =>
    canAccess(tier, feature)
      ? node
      : (
        <PremiumBlur
          onUpgrade={() => setShowUpgrade(true)}
          title={title}
          subtitle={subtitle}
          ctaLabel={isFree(tier) ? 'Unlock for ₹1499 + GST' : 'Upgrade plan'}
        >
          {node}
        </PremiumBlur>
      );

  // ─── Loading splash ────────────────────────────────────────────────────────
  if (state === 'loading') {
    return (
      <div style={{
        minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontFamily: 'system-ui, sans-serif', backgroundColor: T.bg, color: T.textPrimary,
      }}>
        <LogoLoader size={64} label="Loading…" />
      </div>
    );
  }

  // ─── Idle (no website yet) — landing page with URL form ───────────────────
  if (state === 'idle') {
    // "Analyse your website" is the PERSONAL signup form. Never show it to an
    // agency's client — being asked to onboard their own site is exactly the
    // thing the agency is being paid to do, and it destroys the illusion that
    // this is the agency's product. Nor to agency staff, who add sites from
    // the Clients screen.
    if (portalMode) {
      return (
        <PortalEmpty
          agency={portalAgency}
          onSignOut={handleLogoutClick}
        />
      );
    }
    if (org && isAgencyTier(orgTier(org))) {
      return (
        <AgencyNoSite
          onGoToClients={() => navigate('/agency')}
          onSignOut={handleLogoutClick}
        />
      );
    }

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

  // ─── Error state during onboarding ─────────────────────────────────────────
  // With a website attached, offer "Resume analysis" (picks up from the failed
  // stage — no re-crawl). Without one, fall back to the URL form.
  if (state === 'error' && !summary) {
    // A client viewer never sees the failure screen: its "Resume analysis" is a
    // write they are not allowed (403), and "contact support" points them at
    // US rather than their agency. From their side the agency is handling it —
    // which is true, since the failed site shows on the agency's attention feed.
    if (portalMode) {
      return (
        <PortalPending
          domain={knownDomain || url || 'your website'}
          agency={portalAgency}
          onSignOut={handleLogoutClick}
        />
      );
    }
    if (websiteId) {
      return (
        <div style={{
          minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontFamily: 'system-ui, sans-serif', backgroundColor: T.bg, color: T.textPrimary,
          padding: 24,
        }}>
          <div style={{
            maxWidth: 460, width: '100%', textAlign: 'center',
            backgroundColor: 'var(--shell-bg-elevated, #101012)',
            border: `1px solid ${T.dangerBorder}`, borderRadius: 16, padding: '36px 32px',
          }}>
            <AlertTriangle size={34} strokeWidth={1.75} style={{ marginBottom: 12, color: T.dangerBorder }} />
            <h2 style={{ margin: '0 0 10px', fontSize: 20, color: T.textStrong }}>
              Analysis hit a snag
            </h2>
            <p style={{ margin: '0 0 22px', fontSize: 13.5, color: T.textSecondary, lineHeight: 1.6 }}>
              {error || 'Something went wrong while analysing your site.'}
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button onClick={retryPipeline} style={{
                padding: '11px 26px', fontSize: 14, fontWeight: 600,
                backgroundColor: T.green, color: '#000',
                border: 'none', borderRadius: 8, cursor: 'pointer',
              }}>
                Resume analysis
              </button>
              {routeWebsiteId && (
                <button onClick={() => navigate('/agency')} style={{
                  padding: '11px 20px', fontSize: 14,
                  backgroundColor: 'transparent', color: T.textSecondary,
                  border: `1px solid ${T.borderStrong}`, borderRadius: 8, cursor: 'pointer',
                }}>
                  ← Portfolio
                </button>
              )}
              <button onClick={handleLogoutClick} style={{
                padding: '11px 20px', fontSize: 14,
                backgroundColor: 'transparent', color: T.textMuted,
                border: `1px solid ${T.border}`, borderRadius: 8, cursor: 'pointer',
              }}>
                Sign out
              </button>
            </div>
          </div>
        </div>
      );
    }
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
    // `||` not `??`: `url` is an empty STRING before submit, which ?? keeps,
    // producing "is analysing ." with a blank site name.
    // The site's domain is known from /me before its summary exists, so a
    // freshly added (or reloaded mid-analysis) site is named, not "your website".
    const domainLabel = summary?.website?.domain || knownDomain || url || 'your website';

    // A client viewer must not see the agency-facing pipeline screen: it shows
    // internal telemetry, offers a "notify me" they did not ask for, and — as
    // a read-only role they cannot resume it — is a permanent dead end. They
    // get a plain "not ready yet" instead.
    if (portalMode) {
      return <PortalPending domain={domainLabel} agency={portalAgency} onSignOut={handleLogoutClick} />;
    }

    return (
      <PipelineStepper
        domain={domainLabel}
        state={state}
        statusText={statusText}
        progress={progress}
        pagesCrawled={summary?.summary?.total_pages}
        onSignOut={handleLogoutClick}
        onBack={routeWebsiteId ? () => navigate('/agency') : undefined}
      />
    );
  }

  // ─── Dashboard (shell-based) ──────────────────────────────────────────────
  // Sidebar slots
  // Pipeline phases shown in the sidebar as a technical processing log — each
  // row is just a stage name + a completed/pending dot (no counts), so it reads
  // as engine status rather than navigation that mirrors the tabs.
  const gapCount = validatedGaps?.top_gaps?.length ?? competitorGaps?.gaps?.length ?? 0;
  const strategyReady = (strategy?.total_recommendations ?? 0) > 0;
  const pipelineStatus = (
    <>
      <SidebarStatusRow label="Crawl & Ingest"     done={!!summary} />
      <SidebarStatusRow label="Semantic Analysis"  done={!!intelligence?.analysis_ready} />
      <SidebarStatusRow label="Authority Modeling" done={phase3HasData} />
      <SidebarStatusRow label="Gap Detection"      done={gapCount > 0} />
      <SidebarStatusRow label="Strategy Synthesis" done={strategyReady} />
    </>
  );

  // Single account control at the foot of the sidebar: the company name acts
  // as the trigger and reveals Upgrade plan / contact us / Sign out on click.
  const PLAN_LABELS: Record<string, string> = { free: 'Free', audit: 'Audit', starter: 'Starter', pro: 'Growth', agency: 'PRO' };
  const planLabel = currentUser?.plan_tier
    ? (PLAN_LABELS[currentUser.plan_tier] ?? currentUser.plan_tier)
    : 'Free';
  const planActive = currentUser?.subscription_status === 'active';

  const footer = (
    <>
      {/* Renders only for people in more than one workspace — e.g. a customer
          who was also invited into an agency. Without it they land in whichever
          org is oldest and have no way to reach the other. */}
      <OrgSwitcher />
      <SidebarAccountMenu
        companyName={workspaceLabel ?? 'Account'}
        planLabel={planLabel}
        planActive={planActive}
        onUpgrade={() => setShowUpgrade(true)}
        contactHref="/contact"
        onSignOut={handleLogoutClick}
        hideBilling={portalMode}
      />
    </>
  );

  // In agency context the first crumb goes back to the portfolio, so a
  // strategist can move between client sites without using the browser's back
  // button. On /dashboard there is nowhere to go up to, so it stays inert.
  const breadcrumb = routeWebsiteId
    ? [
        { label: org?.name ?? 'Portfolio', onClick: () => navigate('/agency') },
        { label: summary?.website.domain ?? knownDomain ?? '…' },
        { label: TAB_TITLES[activeTab] },
      ]
    : [
        { label: workspaceLabel ?? 'Dashboard' },
        { label: summary?.website.domain ?? knownDomain ?? '…' },
        { label: TAB_TITLES[activeTab] },
      ];

  const topbarRight = summary ? (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
      {/* Only meaningful when the org has more than one site. */}
      {routeWebsiteId && websites.length > 1 && (
        <SiteSwitcher
          websites={websites}
          activeId={routeWebsiteId}
          onSelect={id => navigate(`/agency/site/${id}`)}
        />
      )}
      <TopbarStatStrip stats={[
        { label: 'Pages',    value: summary.summary.total_pages },
        { label: 'Words',    value: `${(summary.summary.total_words / 1000).toFixed(0)}k` },
        { label: 'Entities', value: intelligence?.entity_count ?? '—' },
      ]} />
      {/* Export the whole dashboard as a branded PDF. Shown to every account;
          free users are routed to the upgrade modal on click (export is an
          Audit-Unlock+ benefit). The server is the real gate. */}
      <button
        onClick={handleExportPdf}
        disabled={exporting}
        title="Export the full dashboard as a structured PDF report"
        style={{
          display: 'flex', alignItems: 'center', gap: 6,
          padding: '6px 14px', fontSize: 12, fontWeight: 600,
          backgroundColor: 'transparent',
          color: exporting ? T.textMuted : T.green,
          border: `1px solid ${exporting ? T.border : 'rgba(0,217,126,0.35)'}`,
          borderRadius: 7, cursor: exporting ? 'default' : 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden>
          <path d="M7 1v8m0 0L4 6m3 3l3-3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M2 10v2.5h10V10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
        </svg>
        {exporting ? 'Preparing PDF…' : 'Export PDF'}
      </button>

      {/* TEMPORARY: manual re-crawl button — pre-production fallback. Remove
          before production launch; the automatic re-crawl is permanent.
          Manual re-crawl/re-analyse is a Pro+ benefit; Starter and below only
          get the automatic background cadence, so the button is hidden for them.
          The backend gates the endpoint too — hiding it is purely UX. */}
      {!portalMode && canAccess(tier, 'manual_recrawl') && (() => {
        // remaining === null means unlimited (Agency); a number is the cap left.
        const remaining = recrawlStatus?.remaining ?? null;
        const exhausted = remaining === 0;
        const capped = typeof remaining === 'number';   // a finite per-tier cap
        return (
          <button
            onClick={handleRecrawl}
            disabled={recrawling}
            title={
              exhausted
                ? 'You have used the manual re-crawl included in your plan — upgrade for more.'
                : capped
                  ? `Re-crawl your site and refresh all scores · ${remaining} left on your plan`
                  : 'Re-crawl your site and refresh all scores'
            }
            style={{
              padding: '6px 14px', fontSize: 12, fontWeight: 600,
              backgroundColor: 'transparent',
              color: recrawling ? T.textMuted : exhausted ? T.textMuted : T.green,
              border: `1px solid ${recrawling || exhausted ? T.border : 'rgba(0,217,126,0.35)'}`,
              borderRadius: 7, cursor: recrawling ? 'default' : 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {recrawling
              ? 'Re-crawling…'
              : exhausted
                ? 'Re-crawl · Upgrade'
                : capped
                  ? `Re-crawl (${remaining} left)`
                  : 'Re-crawl'}
          </button>
        );
      })()}
      <ThemeToggle />
    </div>
  ) : (
    <ThemeToggle />
  );

  return (
    <>
    <DashboardShell
      brand="OPSYRA"
      brandSubtitle={workspaceLabel}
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
          {recrawling ? (
            <>
              <LogoLoader size={22} />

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
          showGsc={canAccess(tier, 'strategy')}
        />
      )}
      {summary && activeTab === 'intelligence' && gate(
        'intelligence',
        'Business Intelligence is a paid feature',
        'Upgrade to a full plan to see your business analysis, personas and entity strategy.',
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
          onResumePipeline={retryPipeline}
          brandPlanLocked={canAccess(tier, 'intelligence') && !canAccess(tier, 'strategy')}
          onUpgrade={() => setShowUpgrade(true)}
        />
      )}
      {summary && activeTab === 'authority' && gate(
        'authority',
        'Unlock your Topical Authority & Zone Matrix',
        'See which topics you own, where the gaps are, and your full Zone Matrix.',
        <AuthorityTab
          authority={authority}
          funnelRisk={funnelRisk}
          phase3HasData={phase3HasData}
          onRefresh={() => websiteId && loadPhase3Data(websiteId)}
          maxClusters={recommendationLimit(tier) ?? 5}
          // Only capped tiers (recommendationLimit !== null) get the upsell. Free/
          // Audit/Starter cap at 3 and Pro at 5; Agency is uncapped (null) so the
          // 5 it renders is a display default, not a plan limit — no upsell there.
          onUpgrade={recommendationLimit(tier) != null ? () => setShowUpgrade(true) : undefined}
        />
      )}
      {summary && activeTab === 'gaps' && gate(
        'gaps_view',
        'Unlock your Citation & Content Gaps',
        'See every gap an AI engine could cite you for — and how to close it.',
        <GapsTab
          validatedGaps={validatedGaps}
          strategicGaps={strategicGaps}
          competitorGaps={competitorGaps}
          phase3HasData={phase3HasData}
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
          onUpgrade={() => setShowUpgrade(true)}
        />
      )}
      {summary && activeTab === 'strategy' && (
        canAccess(tier, 'strategy') ? (
          <StrategyTab
            strategy={strategy}
            phase3HasData={phase3HasData}
            onRefresh={async () => { if (websiteId) setStrategy(await getSeoStrategy(websiteId)); }}
            websiteId={websiteId}
            onUpgrade={() => setShowUpgrade(true)}
          />
        ) : (
          <PremiumBlur
            onUpgrade={() => setShowUpgrade(true)}
            badge="Starter & above"
            title="Your 30-day SEO roadmap is ready. You're just not seeing it."
            subtitle="We've already analysed your site, mapped your ranking gaps, and built a prioritised content strategy. Unlock to see exactly what to publish, in what order, and why — tailored to your niche."
            ctaLabel="Unlock my Strategy — ₹3,299/mo"
            minHeight={420}
          >
            <StrategyTab
              strategy={strategy}
              phase3HasData={phase3HasData}
              onRefresh={() => {}}
              websiteId={websiteId}
            />
          </PremiumBlur>
        )
      )}
      {summary && activeTab === 'calendar' && (
        canAccess(tier, 'calendar') ? (
          <UnifiedScheduleTab
            calendar={contentCalendar}
            roadmap={contentPlan}
            websiteId={websiteId}
            onRebuild={handleRebuildCalendar}
            rebuilding={calendarRebuilding}
            onUpgrade={() => setShowUpgrade(true)}
          />
        ) : (
          <PremiumBlur
            onUpgrade={() => setShowUpgrade(true)}
            badge="Starter & above"
            title="AEO-optimised articles, pre-drafted for your gaps — waiting to publish."
            subtitle="Based on your crawl we've identified the exact topics your site is missing and drafted a month of AI-ready content. The schedule is built. One click publishes it."
            ctaLabel="Start Publishing — ₹3,299/mo"
            minHeight={420}
          >
            <UnifiedScheduleTab
              calendar={contentCalendar}
              roadmap={contentPlan}
              websiteId={websiteId}
              onRebuild={() => {}}
              rebuilding={false}
            />
          </PremiumBlur>
        )
      )}
      {summary && activeTab === 'ai_readiness' && (
        isFree(tier) ? (
          <AuditTeaser aiReadiness={aiReadiness} onUpgrade={() => setShowUpgrade(true)} />
        ) : (
          <AiReadinessTab
            aiReadiness={aiReadiness}
            websiteId={websiteId}
            onRefresh={async () => { if (websiteId) { const d = await getAiReadiness(websiteId); if (d) setAiReadiness(d); } }}
            gscCtrCitability={gscInsights?.ctr_vs_citability}
            onUpgrade={() => setShowUpgrade(true)}
          />
        )
      )}
      {summary && activeTab === 'ai_visibility' && (
        <AiVisibilityTab
          visibility={aiVisibility}
          loading={aiVisibilityLoading}
          canRun={canAccess(tier, 'ai_visibility')}
          lockRecommendations={!canAccess(tier, 'ai_visibility')}
          onUpgrade={() => setShowUpgrade(true)}
          onRun={async () => { if (websiteId) await runAiVisibility(websiteId); }}
          onRefresh={async () => { if (websiteId) { const d = await getAiVisibility(websiteId); if (d) setAiVisibility(d); } }}
        />
      )}
    </DashboardShell>

    {showUpgrade && (
      <UpgradePlanModal
        companyName={currentUser?.company_name ?? ''}
        email={currentUser?.email ?? ''}
        currentTier={currentUser?.plan_tier ?? null}
        subscriptionStatus={currentUser?.subscription_status}
        onClose={() => setShowUpgrade(false)}
        onUpgraded={async () => {
          // Reflect the new tier, then reload data so the AEO teaser flips to the
          // full report and newly-unlocked tabs populate (authority/gaps finish
          // recomputing in the background; a manual refresh fills any stragglers).
          await refreshUser();
          if (websiteId) await loadAllData(websiteId);
        }}
      />
    )}
    </>
  );
}


/**
 * PortalPending — what a client sees before their first report is ready.
 *
 * Deliberately calm and free of internal detail: the agency's customer does
 * not need crawl telemetry, and cannot act on it anyway.
 */
function PortalPending({
  domain, agency, onSignOut,
}: { domain: string; agency?: string; onSignOut: () => void }) {
  return (
    <div style={{
      minHeight: '100vh', display: 'flex', flexDirection: 'column',
      background: T.bg, fontFamily: 'system-ui, sans-serif',
    }}>
      <ThemeStyles />
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '18px 28px', borderBottom: `1px solid ${T.border}`,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <BrandLogo size={26} />
          <span style={{ fontSize: 13, fontWeight: 600, color: T.textStrong }}>
            {agency ?? ''}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <ThemeToggle />
          <button onClick={onSignOut} style={{
            padding: '5px 14px', fontSize: 12, background: 'transparent',
            color: T.textMuted, border: `1px solid ${T.border}`,
            borderRadius: 7, cursor: 'pointer',
          }}>
            Sign out
          </button>
        </div>
      </div>

      <div style={{
        flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 24,
      }}>
        <div style={{
          maxWidth: 440, textAlign: 'center',
          background: 'var(--shell-bg-elevated)', border: `1px solid ${T.border}`,
          borderRadius: 16, padding: '38px 34px',
        }}>
          <LogoLoader size={52} label="" />
          <h1 style={{ margin: '18px 0 10px', fontSize: 19, color: T.textStrong }}>
            Your report is being prepared
          </h1>
          <p style={{ margin: 0, fontSize: 13.5, color: T.textSecondary, lineHeight: 1.65 }}>
            {agency ? `${agency} is` : 'We are'} analysing{' '}
            <strong style={{ color: T.textStrong }}>{domain}</strong>. This page will
            show your AI search visibility as soon as the first analysis finishes.
          </p>
          <p style={{ margin: '16px 0 0', fontSize: 12.5, color: T.textMuted }}>
            Nothing to do here — check back shortly.
          </p>
        </div>
      </div>
    </div>
  );
}


/**
 * PortalEmpty — a client viewer whose folder has no website yet.
 *
 * Replaces the personal "Analyse your website" onboarding form, which asked
 * the AGENCY'S CLIENT to enter a URL and run their own analysis. That is the
 * work the agency is being paid for, and seeing it would tell the client this
 * is a generic tool they have been resold.
 */
function PortalEmpty({ agency, onSignOut }: { agency?: string; onSignOut: () => void }) {
  return (
    <PortalShell agency={agency} onSignOut={onSignOut}>
      <h1 style={{ margin: '0 0 10px', fontSize: 19, color: T.textStrong }}>
        Your reports aren’t ready yet
      </h1>
      <p style={{ margin: 0, fontSize: 13.5, color: T.textSecondary, lineHeight: 1.65 }}>
        {agency ?? 'Your agency'} hasn’t connected a website to your account
        yet. As soon as they do, your AI search visibility will appear here.
      </p>
      <p style={{ margin: '16px 0 0', fontSize: 12.5, color: T.textMuted }}>
        Nothing to do here — they’ll let you know when it’s live.
      </p>
    </PortalShell>
  );
}

/** An agency staff member who somehow lands on the single-site dashboard. */
function AgencyNoSite({
  onGoToClients, onSignOut,
}: { onGoToClients: () => void; onSignOut: () => void }) {
  return (
    <PortalShell agency={undefined} onSignOut={onSignOut}>
      <h1 style={{ margin: '0 0 10px', fontSize: 19, color: T.textStrong }}>
        No client site here
      </h1>
      <p style={{ margin: '0 0 20px', fontSize: 13.5, color: T.textSecondary, lineHeight: 1.65 }}>
        Agency accounts add sites from the Clients screen, so each one lands in
        the right client folder.
      </p>
      <button onClick={onGoToClients} style={{
        padding: '11px 22px', fontSize: 14, fontWeight: 700,
        background: T.green, color: 'var(--on-green)',
        border: 'none', borderRadius: 9, cursor: 'pointer',
      }}>
        Go to my clients
      </button>
    </PortalShell>
  );
}

/** Shared chrome for the two "nothing to show yet" screens. */
function PortalShell({
  agency, onSignOut, children,
}: { agency?: string; onSignOut: () => void; children: React.ReactNode }) {
  return (
    <div style={{
      minHeight: '100vh', display: 'flex', flexDirection: 'column',
      background: T.bg, fontFamily: 'system-ui, sans-serif',
    }}>
      <ThemeStyles />
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '18px 28px', borderBottom: `1px solid ${T.border}`,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <BrandLogo size={26} />
          <span style={{ fontSize: 13, fontWeight: 600, color: T.textStrong }}>
            {agency ?? ''}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <ThemeToggle />
          <button onClick={onSignOut} style={{
            padding: '5px 14px', fontSize: 12, background: 'transparent',
            color: T.textMuted, border: `1px solid ${T.border}`,
            borderRadius: 7, cursor: 'pointer',
          }}>
            Sign out
          </button>
        </div>
      </div>
      <div style={{
        flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24,
      }}>
        <div style={{
          maxWidth: 440, textAlign: 'center',
          background: 'var(--shell-bg-elevated)', border: `1px solid ${T.border}`,
          borderRadius: 16, padding: '38px 34px',
        }}>
          {children}
        </div>
      </div>
    </div>
  );
}
