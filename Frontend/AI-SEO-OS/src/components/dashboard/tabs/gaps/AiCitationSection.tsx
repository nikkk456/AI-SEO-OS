/**
 * AiCitationSection — redesigned AI Citation Gaps cards.
 *
 * Each card uses the Card primitive with a left accent border.
 * Priority pill · Citability pill · Why AI cites · Format + Schema chips.
 */
import type { AiCitationGap } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';

interface Props {
  gaps: AiCitationGap[];
}

const PRIORITY_META: Record<string, { fg: string; bg: string; border: string }> = {
  high:   { fg: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-bg)',  border: 'var(--accent-danger-border)' },
  medium: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)' },
  low:    { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)', border: 'var(--accent-success-border)' },
};

const CITABILITY_META: Record<string, { fg: string; bg: string }> = {
  high:   { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-pill-bg)' },
  medium: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-pill-bg)' },
};

export function AiCitationSection({ gaps }: Props) {
  const ref = useFadeIn(120);
  if (gaps.length === 0) return null;

  const sorted = [...gaps].sort((a, b) => {
    const order = { high: 0, medium: 1, low: 2 };
    return (order[a.priority] ?? 2) - (order[b.priority] ?? 2);
  });

  return (
    <div ref={ref}>
      <SectionHeader
        eyebrow="AI Citation Gaps"
        title={`${gaps.length} topics to build for AI citation`}
        subtitle="Create authoritative content on these topics so AI engines cite your site as the source."
      />
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))',
        gap: 12,
      }}>
        {sorted.map((gap, i) => <AiCitationCard key={i} gap={gap} />)}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function AiCitationCard({ gap }: { gap: AiCitationGap }) {
  const p = PRIORITY_META[gap.priority] ?? PRIORITY_META.medium;
  const cp = CITABILITY_META[gap.citability_potential] ?? CITABILITY_META.medium;

  return (
    <Card padding={20} style={{ borderLeft: `3px solid ${p.fg}` }}>
      {/* Header: topic + pills */}
      <div style={{
        display: 'flex', alignItems: 'flex-start', gap: 10,
        marginBottom: 10, flexWrap: 'wrap',
      }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{
            display: 'flex', alignItems: 'center', gap: 8,
            marginBottom: 6, flexWrap: 'wrap',
          }}>
            <span style={{
              padding: '2px 8px', fontSize: 10, fontWeight: 700,
              textTransform: 'uppercase', letterSpacing: '0.04em',
              backgroundColor: p.bg, color: p.fg,
              border: `1px solid ${p.border}`,
              borderRadius: 99,
            }}>
              {gap.priority}
            </span>
            <span style={{
              padding: '2px 8px', fontSize: 10, fontWeight: 700,
              backgroundColor: cp.bg, color: cp.fg,
              borderRadius: 99,
            }}>
              {gap.citability_potential} citability
            </span>
          </div>
          <h3 style={{
            margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--text-strong)',
            letterSpacing: '-0.01em', lineHeight: 1.3,
          }}>
            {gap.topic}
          </h3>
        </div>
      </div>

      {/* Why AI cites */}
      <div style={{
        marginBottom: 12,
        padding: '10px 12px',
        backgroundColor: 'var(--surface-mute)',
        borderRadius: 8,
        display: 'flex', gap: 8, alignItems: 'flex-start',
      }}>
        <span style={{
          fontSize: 9, fontWeight: 700, letterSpacing: '0.10em',
          textTransform: 'uppercase', color: 'var(--accent-ai-text)',
          marginTop: 2, flexShrink: 0,
        }}>
          Why
        </span>
        <span style={{
          flex: 1, fontSize: 12, color: 'var(--text-default)',
          lineHeight: 1.55,
        }}>
          {gap.why_ai_cites_this}
        </span>
      </div>

      {/* Format + Schema chips */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span style={{
          padding: '4px 10px', fontSize: 11, fontWeight: 600,
          backgroundColor: 'var(--accent-info-bg)',
          color: 'var(--accent-info-text)',
          borderRadius: 6,
        }}>
          📝 {gap.recommended_format}
        </span>
        {gap.schema_to_use.map(s => (
          <span key={s} style={{
            padding: '4px 10px', fontSize: 11, fontWeight: 600,
            backgroundColor: 'var(--accent-teal-bg)',
            color: 'var(--accent-teal-text)',
            border: '1px solid #99f6e4',
            borderRadius: 6,
            fontFamily: 'ui-monospace, SF Mono, Monaco, Menlo, monospace',
          }}>
            {s}
          </span>
        ))}
      </div>
    </Card>
  );
}
