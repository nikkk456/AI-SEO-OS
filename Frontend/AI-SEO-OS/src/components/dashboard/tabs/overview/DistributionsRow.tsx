/**
 * DistributionsRow — three side-by-side health bars showing how the
 * site's pages distribute across:
 *
 *   1. AI Citability bands
 *   2. Zero-click risk levels
 *   3. Funnel stage (TOFU / MOFU / BOFU)
 *
 * Renders as segmented horizontal bars with legend underneath.
 */
import type { AiReadinessData, IntelligenceData } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';

interface Props {
  aiReadiness: AiReadinessData | null;
  intelligence: IntelligenceData | null;
}

export function DistributionsRow({ aiReadiness, intelligence }: Props) {
  const ref = useFadeIn(240);

  const cit = aiReadiness?.citability_summary;
  const zc  = aiReadiness?.zero_click_summary;
  const fd  = intelligence?.funnel_distribution ?? {};

  const citSegments = cit ? [
    { label: 'Highly Citable',    value: cit.band_counts?.highly_citable    ?? 0, color: 'var(--accent-success-text)' },
    { label: 'Partially Citable', value: cit.band_counts?.partially_citable ?? 0, color: 'var(--accent-warning-text)' },
    { label: 'Needs Work',        value: cit.band_counts?.needs_work        ?? 0, color: 'var(--accent-orange-text)' },
    { label: 'Not AI-Ready',      value: cit.band_counts?.not_ai_ready      ?? 0, color: 'var(--accent-danger-text)' },
  ] : null;

  const zcSegments = zc ? [
    { label: 'Low Risk',    value: zc.counts?.low    ?? 0, color: 'var(--accent-success-text)' },
    { label: 'Medium Risk', value: zc.counts?.medium ?? 0, color: 'var(--accent-warning-text)' },
    { label: 'High Risk',   value: zc.counts?.high   ?? 0, color: 'var(--accent-danger-text)' },
  ] : null;

  const fdSegments = Object.keys(fd).length > 0 ? [
    { label: 'TOFU', value: fd.TOFU ?? 0, color: 'var(--accent-cyan-text)' },
    { label: 'MOFU', value: fd.MOFU ?? 0, color: 'var(--accent-ai-text)' },
    { label: 'BOFU', value: fd.BOFU ?? 0, color: 'var(--accent-success-text)' },
  ] : null;

  return (
    <div
      ref={ref}
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(3, 1fr)',
        gap: 14,
      }}
    >
      <DistributionCard
        title="AI Citability"
        subtitle={cit ? `${cit.pages_scored} pages scored` : 'Awaiting analysis'}
        segments={citSegments}
      />
      <DistributionCard
        title="Zero-Click Risk"
        subtitle={zc?.computed ? 'Likelihood AI will eliminate the click' : 'Awaiting analysis'}
        segments={zcSegments}
      />
      <DistributionCard
        title="Funnel Stage"
        subtitle="Distribution of intent across the site"
        segments={fdSegments}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------

interface Segment {
  label: string;
  value: number;
  color: string;
}

function DistributionCard({
  title, subtitle, segments,
}: { title: string; subtitle?: string; segments: Segment[] | null }) {
  const total = segments?.reduce((s, x) => s + x.value, 0) ?? 0;

  return (
    <Card padding={20}>
      <SectionHeader title={title} subtitle={subtitle} />

      {!segments || total === 0 ? (
        <div style={{
          padding: '32px 8px', textAlign: 'center',
          fontSize: 13, color: 'var(--text-muted)',
        }}>
          No data yet
        </div>
      ) : (
        <>
          {/* Stacked bar */}
          <div style={{
            display: 'flex', height: 10, width: '100%',
            borderRadius: 99, overflow: 'hidden',
            backgroundColor: 'var(--surface-mute)',
            marginBottom: 14,
          }}>
            {segments.map((s, i) => {
              const pct = (s.value / total) * 100;
              if (pct === 0) return null;
              return (
                <div
                  key={i}
                  title={`${s.label}: ${s.value} (${pct.toFixed(0)}%)`}
                  style={{
                    width: `${pct}%`,
                    backgroundColor: s.color,
                    transition: 'width 0.6s ease',
                  }}
                />
              );
            })}
          </div>

          {/* Legend */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {segments.map((s, i) => {
              const pct = total > 0 ? (s.value / total) * 100 : 0;
              return (
                <div key={i} style={{
                  display: 'flex', alignItems: 'center',
                  justifyContent: 'space-between', gap: 8,
                  fontSize: 12,
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <div style={{
                      width: 8, height: 8, borderRadius: 2, flexShrink: 0,
                      backgroundColor: s.color,
                    }} />
                    <span style={{ color: 'var(--text-default)' }}>{s.label}</span>
                  </div>
                  <div style={{
                    display: 'flex', alignItems: 'baseline', gap: 5,
                    color: 'var(--text-strong)', fontVariantNumeric: 'tabular-nums',
                  }}>
                    <span style={{ fontWeight: 600 }}>{s.value}</span>
                    <span style={{ fontSize: 11, color: 'var(--text-faint)' }}>
                      {pct.toFixed(0)}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </Card>
  );
}
