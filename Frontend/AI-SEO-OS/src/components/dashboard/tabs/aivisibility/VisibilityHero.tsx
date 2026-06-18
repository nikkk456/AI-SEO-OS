/**
 * VisibilityHero — the measured headline of the AI Visibility tab.
 *
 * Unlike the AEO Audit score (on-page readiness, an input), every number here
 * comes from a real engine response: "Cited in X of N buyer questions" + share
 * of voice + brand recognition + per-engine strip + trend vs previous run.
 */
import type { AiVisibilityData } from '../../../../lib/api';
import { Card, DeltaPill, StatNumber } from '../_primitives';

const CATEGORY_LABELS: Record<string, string> = {
  brand: 'Brand questions',
  category: 'Buying-intent queries',
  informational: 'Informational queries',
  comparison: 'Comparison queries',
};

function shareTrend(data: AiVisibilityData): string | null {
  const t = data.trend;
  if (t.length < 2) return null;
  const prev = t[t.length - 2]?.share_of_voice;
  const curr = t[t.length - 1]?.share_of_voice;
  if (prev == null || curr == null) return null;
  const diff = Math.round((curr - prev) * 10) / 10;
  if (diff === 0) return null;
  return diff > 0 ? `+${diff}%` : `${diff}%`;
}

export function VisibilityHero({ data }: { data: AiVisibilityData }) {
  const run = data.latest_run!;
  const cited = run.queries_cited;
  const total = run.queries_total;
  const share = run.share_of_voice ?? 0;
  const trend = shareTrend(data);

  const verdict =
    cited === 0
      ? 'AI engines are not citing your site yet'
      : cited / Math.max(total, 1) >= 0.5
        ? 'AI engines cite you regularly'
        : 'AI engines cite you occasionally';

  const verdictColor =
    cited === 0
      ? 'var(--accent-danger-text)'
      : cited / Math.max(total, 1) >= 0.5
        ? 'var(--accent-success-text)'
        : 'var(--accent-warning-text)';

  const brandLabel =
    run.brand_recognized == null
      ? null
      : run.brand_recognized
        ? { text: 'AI engines recognize your brand', color: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)' }
        : { text: "AI engines don't know your brand yet", color: 'var(--accent-danger-text)', bg: 'var(--accent-danger-bg)' };

  return (
    <Card padding={28}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 32, alignItems: 'flex-start' }}>
        {/* Headline metric */}
        <div style={{ flex: '1 1 320px', minWidth: 280 }}>
          <div style={{
            fontSize: 10, fontWeight: 700, letterSpacing: '0.12em',
            textTransform: 'uppercase', color: 'var(--shell-green)', marginBottom: 8,
          }}>
            Measured · not estimated
          </div>
          <h2 style={{ margin: '0 0 6px', fontSize: 24, fontWeight: 800, color: verdictColor, letterSpacing: '-0.01em' }}>
            {verdict}
          </h2>
          <div style={{ fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.6, maxWidth: 520 }}>
            We asked real AI answer engines the {total} questions your buyers actually ask.
            Your site was cited in <strong style={{ color: 'var(--text-strong)' }}>{cited} of {total}</strong>.
            This is the ground truth behind your AEO work — the readiness score measures
            whether your pages are quotable; this measures whether AI actually quotes them.
          </div>

          {brandLabel && (
            <span style={{
              display: 'inline-flex', marginTop: 14, padding: '4px 12px',
              fontSize: 12, fontWeight: 700, borderRadius: 99,
              color: brandLabel.color, backgroundColor: brandLabel.bg,
            }}>
              {brandLabel.text}
            </span>
          )}
        </div>

        {/* Numbers */}
        <div style={{ display: 'flex', gap: 36, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div>
            <StatNumber value={`${cited}/${total}`} />
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>Queries where you're cited</div>
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <StatNumber value={share} unit="%" />
              <DeltaPill change={trend} />
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>Share of voice (all answers)</div>
          </div>
        </div>
      </div>

      {/* Per-engine strip */}
      <div style={{
        display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 22,
        paddingTop: 18, borderTop: '1px solid var(--surface-border)',
      }}>
        {Object.entries(run.engine_breakdown).map(([engine, eb]) => (
          <div key={engine} style={{
            display: 'flex', alignItems: 'center', gap: 8,
            padding: '7px 14px', borderRadius: 10, fontSize: 12,
            backgroundColor: 'var(--surface-mute)', border: '1px solid var(--surface-border)',
          }}>
            <span style={{ fontWeight: 700, color: 'var(--text-strong)' }}>{eb.label}</span>
            <span style={{ color: eb.cited > 0 ? 'var(--accent-success-text)' : 'var(--text-muted)', fontWeight: 600 }}>
              {eb.cited}/{eb.answers} cited
            </span>
            {eb.brand_mentions > 0 && (
              <span style={{ color: 'var(--text-muted)' }}>· {eb.brand_mentions} brand mentions</span>
            )}
          </div>
        ))}

        {/* Category breakdown chips */}
        {Object.entries(run.category_breakdown).map(([cat, cb]) => (
          <div key={cat} style={{
            display: 'flex', alignItems: 'center', gap: 6,
            padding: '7px 14px', borderRadius: 10, fontSize: 12,
            border: '1px dashed var(--surface-border)', color: 'var(--text-muted)',
          }}>
            {CATEGORY_LABELS[cat] ?? cat}:
            <span style={{ fontWeight: 700, color: cb.cited > 0 ? 'var(--accent-success-text)' : 'var(--text-muted)' }}>
              {cb.cited}/{cb.queries}
            </span>
          </div>
        ))}
      </div>

      {/* Trend bars (needs ≥2 completed runs) */}
      {data.trend.length >= 2 && (() => {
        const maxShare = Math.max(...data.trend.map(p => p.share_of_voice ?? 0));
        const allZero = maxShare === 0;
        return (
          <div style={{ marginTop: 18 }}>
            <div style={{
              display: 'flex', alignItems: 'baseline', justifyContent: 'space-between',
              gap: 8, marginBottom: 8,
            }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)' }}>
                Share of voice over time
              </div>
              {allZero && (
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-danger-text)' }}>
                  0% in every run
                </span>
              )}
            </div>
            {/* bars sit on an explicit baseline so a flat 0% reads as a real
                measurement, not a missing/loading chart */}
            <div style={{
              display: 'flex', alignItems: 'flex-end', gap: 6, height: 48,
              borderBottom: '1px solid var(--surface-border)', paddingBottom: 1,
            }}>
              {data.trend.map(point => {
                const v = point.share_of_voice ?? 0;
                return (
                  <div
                    key={point.run_id}
                    title={`${point.completed_at?.slice(0, 10) ?? ''} — ${v}% (${point.queries_cited}/${point.queries_total} queries)`}
                    style={{
                      width: 26,
                      height: Math.max(4, (v / 100) * 48),
                      backgroundColor: v > 0 ? 'var(--shell-green)' : 'var(--surface-border)',
                      borderRadius: 4,
                      opacity: point.run_id === data.latest_run?.run_id ? 1 : 0.55,
                    }}
                  />
                );
              })}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 8, lineHeight: 1.5 }}>
              {allZero
                ? 'AI engines have not cited your site in any measured run yet. This is a real, repeated 0% — not missing data. Improving AEO readiness and earning off-site mentions is how this line starts to rise.'
                : `Each bar is one measured run; height is that run's share of voice. Peak so far: ${maxShare}%.`}
            </div>
          </div>
        );
      })()}
    </Card>
  );
}
