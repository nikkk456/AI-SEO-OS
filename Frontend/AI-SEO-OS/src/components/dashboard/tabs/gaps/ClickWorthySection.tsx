/**
 * ClickWorthySection — redesigned Click-Worthy Gap cards.
 *
 * Topics where AI gives a partial answer but users still click through.
 * Cards show: priority · zero-click risk · why it drives clicks · format.
 */
import type { ClickWorthyGap } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';

interface Props {
  gaps: ClickWorthyGap[];
}

const PRIORITY_META: Record<string, { fg: string; bg: string; border: string }> = {
  high:   { fg: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-bg)',  border: 'var(--accent-danger-border)' },
  medium: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)' },
  low:    { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)', border: 'var(--accent-success-border)' },
};

const ZERO_CLICK_META: Record<string, { fg: string; bg: string }> = {
  low:    { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-pill-bg)' },
  medium: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-pill-bg)' },
};

export function ClickWorthySection({ gaps }: Props) {
  const ref = useFadeIn(160);
  if (gaps.length === 0) return null;

  const sorted = [...gaps].sort((a, b) => {
    const order = { high: 0, medium: 1, low: 2 };
    return (order[a.priority] ?? 2) - (order[b.priority] ?? 2);
  });

  return (
    <div ref={ref}>
      <SectionHeader
        eyebrow="Click-Worthy Gaps"
        title={`${gaps.length} topics AI can't fully answer`}
        subtitle="AI provides partial answers but users still want depth — publish content that earns the click."
      />
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))',
        gap: 12,
      }}>
        {sorted.map((gap, i) => <ClickWorthyCard key={i} gap={gap} />)}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function ClickWorthyCard({ gap }: { gap: ClickWorthyGap }) {
  const p = PRIORITY_META[gap.priority] ?? PRIORITY_META.medium;
  const zr = ZERO_CLICK_META[gap.zero_click_risk] ?? ZERO_CLICK_META.medium;

  return (
    <Card padding={20} style={{ borderLeft: `3px solid var(--accent-info-text)` }}>
      {/* Pills + topic */}
      <div style={{ marginBottom: 10 }}>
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
            backgroundColor: zr.bg, color: zr.fg,
            borderRadius: 99,
          }}>
            {gap.zero_click_risk} zero-click risk
          </span>
        </div>
        <h3 style={{
          margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--text-strong)',
          letterSpacing: '-0.01em', lineHeight: 1.3,
        }}>
          {gap.topic}
        </h3>
      </div>

      {/* Why it drives clicks */}
      <div style={{
        marginBottom: 12,
        padding: '10px 12px',
        backgroundColor: 'var(--surface-mute)',
        borderRadius: 8,
        display: 'flex', gap: 8, alignItems: 'flex-start',
      }}>
        <span style={{
          fontSize: 9, fontWeight: 700, letterSpacing: '0.10em',
          textTransform: 'uppercase', color: 'var(--accent-info-text)',
          marginTop: 2, flexShrink: 0,
        }}>
          Why
        </span>
        <span style={{
          flex: 1, fontSize: 12, color: 'var(--text-default)',
          lineHeight: 1.55,
        }}>
          {gap.why_this_drives_clicks}
        </span>
      </div>

      {/* Format chip */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span style={{
          padding: '4px 10px', fontSize: 11, fontWeight: 600,
          backgroundColor: 'var(--accent-info-bg)',
          color: 'var(--accent-info-text)',
          borderRadius: 6,
        }}>
          📝 {gap.recommended_format}
        </span>
        <span style={{
          padding: '4px 10px', fontSize: 11, fontWeight: 600,
          backgroundColor: 'var(--accent-warning-pill-bg)',
          color: 'var(--accent-warning-text)',
          borderRadius: 6,
        }}>
          📊 Keyword data via DataForSEO
        </span>
      </div>
    </Card>
  );
}
