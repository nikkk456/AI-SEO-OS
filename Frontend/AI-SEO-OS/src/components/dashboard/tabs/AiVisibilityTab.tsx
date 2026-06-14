/**
 * AiVisibilityTab — the AI Visibility page of the client dashboard.
 *
 * The measured counterpart to the AEO Audit: instead of scoring whether pages
 * are READY to be cited (on-page readiness), this tab asks real AI answer
 * engines (Perplexity, ChatGPT Search, the AI retrieval layer) the questions
 * this business's buyers actually ask, and shows who got cited.
 *
 * Order (top to bottom):
 *   1. VisibilityHero        — cited X/N + share of voice + brand recognition + trend
 *   2. VisibilityActionPlan  — off-page moves derived from the measured results
 *   3. LeaderboardSection    — who AI cites instead of you
 *   4. QueryEvidenceSection  — per-query, per-engine answers + citation lists
 *
 * While a run is in flight the tab polls onRefresh until it completes.
 */
import { useEffect, useState } from 'react';
import type { AiVisibilityData } from '../../../lib/api';
import { Card } from './_primitives';

import { VisibilityHero }       from './aivisibility/VisibilityHero';
import { LeaderboardSection }   from './aivisibility/LeaderboardSection';
import { QueryEvidenceSection } from './aivisibility/QueryEvidenceSection';
import { VisibilityActionPlan } from './aivisibility/VisibilityActionPlan';

interface Props {
  visibility: AiVisibilityData | null;
  onRun: () => Promise<void>;
  onRefresh: () => Promise<void>;
}

const POLL_MS = 10_000;

export function AiVisibilityTab({ visibility, onRun, onRefresh }: Props) {
  const [starting, setStarting] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);

  const running = visibility?.running ?? false;

  // Poll while a run is in flight so the tab fills in when the worker finishes.
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => { onRefresh().catch(() => {}); }, POLL_MS);
    return () => clearInterval(t);
  }, [running, onRefresh]);

  const handleRun = async () => {
    setStarting(true);
    setRunError(null);
    try {
      await onRun();
      await onRefresh();
    } catch (e) {
      // Most common case: the cost-control cooldown (HTTP 429) — show why.
      setRunError(e instanceof Error ? e.message : 'Could not start the check');
    } finally {
      setStarting(false);
    }
  };

  const anyEngine = visibility?.engines_available.some(e => e.available) ?? false;

  // ── Empty / first-run state ────────────────────────────────────────────────
  if (!visibility || (!visibility.computed && !running)) {
    return (
      <div style={{
        padding: '48px 32px', textAlign: 'center',
        backgroundColor: 'var(--surface)',
        border: '1px solid var(--surface-border)',
        borderRadius: 14,
      }}>
        <div style={{ fontSize: 40, marginBottom: 14 }}>📡</div>
        <h3 style={{ margin: '0 0 10px', fontSize: 20, fontWeight: 700, color: 'var(--text-strong)' }}>
          AI Visibility
        </h3>
        <p style={{
          color: 'var(--text-muted)', maxWidth: 520,
          margin: '0 auto 8px', fontSize: 14, lineHeight: 1.65,
        }}>
          Your AEO Audit measures whether your pages are <em>ready</em> to be cited.
          This tab measures whether AI engines <em>actually cite you</em> — we ask
          Perplexity, ChatGPT Search, and the AI retrieval layer the real questions
          your buyers ask, then show who got cited and who's taking your spot.
        </p>
        <p style={{ color: 'var(--text-muted)', maxWidth: 520, margin: '0 auto 22px', fontSize: 12.5 }}>
          Every number is measured from a live engine response — nothing is estimated.
          Runs automatically every week once started.
        </p>

        {visibility && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginBottom: 22, flexWrap: 'wrap' }}>
            {visibility.engines_available.map(e => (
              <span key={e.engine} style={{
                fontSize: 11, fontWeight: 600, padding: '4px 12px', borderRadius: 99,
                color: e.available ? 'var(--accent-success-text)' : 'var(--text-muted)',
                backgroundColor: e.available ? 'var(--accent-success-bg)' : 'var(--surface-mute)',
                border: '1px solid var(--surface-border)',
              }}>
                {e.available ? '●' : '○'} {e.label}{e.available ? '' : ' — not configured'}
              </span>
            ))}
          </div>
        )}

        <button
          onClick={handleRun}
          disabled={starting || !anyEngine}
          style={{
            padding: '10px 24px', fontSize: 13, fontWeight: 700,
            backgroundColor: anyEngine ? 'var(--shell-green)' : 'var(--surface-mute)',
            color: anyEngine ? '#000' : 'var(--text-muted)',
            border: 'none', borderRadius: 8,
            cursor: anyEngine && !starting ? 'pointer' : 'default',
          }}
        >
          {starting ? 'Starting…' : 'Run first visibility check'}
        </button>
        {!anyEngine && (
          <div style={{ marginTop: 10, fontSize: 12, color: 'var(--text-muted)' }}>
            Configure at least one engine key (PERPLEXITY_API_KEY, GEMINI_API_KEY, OPENAI_API_KEY or TAVILY_API_KEY).
          </div>
        )}
        {runError && (
          <div style={{ marginTop: 10, fontSize: 12, color: 'var(--accent-warning-text)' }}>
            {runError}
          </div>
        )}
      </div>
    );
  }

  // ── Running banner (shown above stale data, or alone on first run) ────────
  const runningBanner = running && (
    <Card padding={16}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 13, color: 'var(--text-muted)' }}>
        <style>{`@keyframes _aiv_spin{to{transform:rotate(360deg)}}`}</style>
        <span style={{
          width: 16, height: 16, flexShrink: 0,
          border: '2px solid var(--surface-border)', borderTopColor: 'var(--shell-green)',
          borderRadius: '50%', animation: '_aiv_spin 0.8s linear infinite',
        }} />
        <span>
          <strong style={{ color: 'var(--text-strong)' }}>Asking AI engines your buyers' questions…</strong>{' '}
          A full panel takes a few minutes. Results appear here automatically.
        </span>
      </div>
    </Card>
  );

  if (!visibility.computed) {
    return <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>{runningBanner}</div>;
  }

  const run = visibility.latest_run!;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {runningBanner}

      <VisibilityHero data={visibility} />

      <VisibilityActionPlan actions={run.recommendations} />

      <LeaderboardSection entries={run.competitor_leaderboard} />

      <QueryEvidenceSection queries={visibility.queries} />

      {/* Footer: run again + last-checked metadata */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: 12, flexWrap: 'wrap',
      }}>
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          Last checked {run.completed_at ? new Date(run.completed_at).toLocaleString() : '—'} ·
          re-checks automatically every week
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {runError && (
            <span style={{ fontSize: 12, color: 'var(--accent-warning-text)', maxWidth: 480 }}>
              {runError}
            </span>
          )}
          <button
            onClick={handleRun}
            disabled={starting || running}
            style={{
              padding: '7px 16px', fontSize: 12, fontWeight: 600,
              backgroundColor: 'transparent',
              color: starting || running ? 'var(--text-muted)' : 'var(--shell-green)',
              border: `1px solid ${starting || running ? 'var(--surface-border)' : 'rgba(0,217,126,0.35)'}`,
              borderRadius: 7, cursor: starting || running ? 'default' : 'pointer',
            }}
          >
            {running ? 'Run in progress…' : starting ? 'Starting…' : 'Re-check now'}
          </button>
        </div>
      </div>
    </div>
  );
}
