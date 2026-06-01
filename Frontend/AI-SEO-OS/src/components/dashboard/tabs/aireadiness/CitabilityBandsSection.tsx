/**
 * CitabilityBandsSection — 4-card citability band distribution.
 *
 * Mirrors ZoneMatrixSection layout: one card per band
 * (Highly Citable · Partially Citable · Needs Work · Not AI-Ready).
 */
import type { AiReadinessData } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';

interface Props {
  aiReadiness: AiReadinessData;
}

interface BandMeta {
  key: string;
  label: string;
  tagline: string;
  action: string;
  color: string;
  bg: string;
  border: string;
}

const BANDS: BandMeta[] = [
  {
    key: 'highly_citable',
    label: 'Highly Citable',
    tagline: 'Score ≥ 80 — ready to be cited',
    action: 'Keep optimising schema and freshness to maintain citation status.',
    color: 'var(--accent-success-text)',
    bg: 'var(--accent-success-bg)',
    border: 'var(--accent-success-border)',
  },
  {
    key: 'partially_citable',
    label: 'Partially Citable',
    tagline: 'Score 55–79 — close to the threshold',
    action: 'Add answer-first openings and FAQ schema to push over 80.',
    color: 'var(--accent-warning-text)',
    bg: 'var(--accent-warning-bg)',
    border: 'var(--accent-warning-border)',
  },
  {
    key: 'needs_work',
    label: 'Needs Work',
    tagline: 'Score 30–54 — structural gaps',
    action: 'Apply AI fix plans — schema, author signals, and question headings.',
    color: 'var(--accent-orange-text)',
    bg: 'var(--accent-orange-bg)',
    border: 'var(--accent-orange-border)',
  },
  {
    key: 'not_ai_ready',
    label: 'Not AI-Ready',
    tagline: 'Score < 30 — lowest priority',
    action: 'Rebuild or consolidate — these pages are not getting cited anytime soon.',
    color: 'var(--accent-danger-text)',
    bg: 'var(--accent-danger-bg)',
    border: 'var(--accent-danger-border)',
  },
];

export function CitabilityBandsSection({ aiReadiness }: Props) {
  const ref = useFadeIn(60);
  const counts = aiReadiness.citability_summary.band_counts;

  return (
    <div ref={ref}>
      <Card padding={24}>
        <SectionHeader
          eyebrow="Citability Distribution"
          title="How your pages are classified"
          subtitle="Each page scored 0–100 on AI citability signals: schema, structure, author, freshness, and more."
        />

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 12,
        }}>
          {BANDS.map(b => (
            <BandCard key={b.key} meta={b} count={counts[b.key] ?? 0} />
          ))}
        </div>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------

function BandCard({ meta, count }: { meta: BandMeta; count: number }) {
  return (
    <div style={{
      position: 'relative',
      padding: '18px 18px 16px',
      backgroundColor: meta.bg,
      border: `1.5px solid ${meta.border}`,
      borderRadius: 12,
      display: 'flex',
      flexDirection: 'column',
      minHeight: 152,
    }}>
      <div style={{
        fontSize: 38, fontWeight: 700, color: meta.color,
        letterSpacing: '-0.03em', lineHeight: 1,
        fontVariantNumeric: 'tabular-nums',
        opacity: count === 0 ? 0.35 : 1,
      }}>
        {count}
      </div>

      <div style={{
        marginTop: 10,
        fontSize: 12, fontWeight: 700, color: meta.color,
        textTransform: 'uppercase', letterSpacing: '0.05em',
      }}>
        {meta.label}
      </div>

      <div style={{
        marginTop: 4, fontSize: 11, color: 'var(--text-muted)',
        lineHeight: 1.45, flex: 1,
      }}>
        {meta.tagline}
      </div>

      <div style={{
        marginTop: 10, paddingTop: 10,
        borderTop: `1px dashed ${meta.border}`,
        fontSize: 11, color: 'var(--text-default)',
        fontWeight: 500, lineHeight: 1.4,
      }}>
        {meta.action}
      </div>
    </div>
  );
}
