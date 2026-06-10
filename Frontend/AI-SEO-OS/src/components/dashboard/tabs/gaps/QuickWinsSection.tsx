/**
 * QuickWinsSection — redesigned Quick Win cards.
 *
 * Each card anchors to an existing page URL and shows:
 *   - Existing page link
 *   - What's missing (gap_within_page)
 *   - What to add (fix)
 *   - Effort pill (low / medium / high)
 */
import type { QuickWinGap } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';
import { Link } from 'lucide-react';

interface Props {
  gaps: QuickWinGap[];
}

const EFFORT_META: Record<string, { fg: string; bg: string; border: string }> = {
  low:    { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)', border: 'var(--accent-success-border)' },
  medium: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)' },
  high:   { fg: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-bg)',  border: 'var(--accent-danger-border)' },
};

export function QuickWinsSection({ gaps }: Props) {
  const ref = useFadeIn(200);
  if (gaps.length === 0) return null;

  const sorted = [...gaps].sort((a, b) => {
    const order = { low: 0, medium: 1, high: 2 };
    return (order[a.effort] ?? 1) - (order[b.effort] ?? 1);
  });

  return (
    <div ref={ref}>
      <SectionHeader
        eyebrow="Quick Wins"
        title={`${gaps.length} existing pages to improve`}
        subtitle="No new page needed — add a section to an existing page for immediate impact."
      />
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))',
        gap: 12,
      }}>
        {sorted.map((gap, i) => <QuickWinCard key={i} gap={gap} />)}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function QuickWinCard({ gap }: { gap: QuickWinGap }) {
  const e = EFFORT_META[gap.effort] ?? EFFORT_META.medium;

  return (
    <Card padding={20} style={{ borderLeft: `3px solid var(--accent-warning-text)` }}>
      {/* Page URL + effort */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8,
        marginBottom: 12, flexWrap: 'wrap',
      }}>
        <a
          href={gap.existing_page_url}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            flex: 1, minWidth: 0,
            display: 'inline-flex', alignItems: 'center', gap: 5,
            fontSize: 11,
            color: 'var(--accent-info-text)',
            textDecoration: 'none',
            overflow: 'hidden',
            fontFamily: 'ui-monospace, SF Mono, Monaco, Menlo, monospace',
            padding: '4px 8px',
            backgroundColor: 'var(--surface-mute)',
            border: '1px solid var(--surface-border)',
            borderRadius: 6,
          }}
        >
          <Link size={10} style={{ flexShrink: 0 }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {gap.existing_page_url}
          </span>
        </a>
        <span style={{
          padding: '3px 10px', fontSize: 10, fontWeight: 700,
          textTransform: 'uppercase', letterSpacing: '0.04em',
          backgroundColor: e.bg, color: e.fg,
          border: `1px solid ${e.border}`,
          borderRadius: 99, flexShrink: 0,
        }}>
          {gap.effort} effort
        </span>
      </div>

      {/* Missing / Add */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: 10,
      }}>
        <div style={{
          padding: '10px 12px',
          backgroundColor: 'var(--accent-danger-bg)',
          border: '1px solid var(--accent-danger-border)',
          borderRadius: 8,
        }}>
          <div style={{
            fontSize: 9, fontWeight: 700, color: 'var(--accent-danger-text)',
            textTransform: 'uppercase', letterSpacing: '0.08em',
            marginBottom: 4,
          }}>
            Missing
          </div>
          <div style={{
            fontSize: 12, color: 'var(--text-default)',
            lineHeight: 1.5,
          }}>
            {gap.gap_within_page}
          </div>
        </div>

        <div style={{
          padding: '10px 12px',
          backgroundColor: 'var(--accent-success-bg)',
          border: '1px solid var(--accent-success-border)',
          borderRadius: 8,
        }}>
          <div style={{
            fontSize: 9, fontWeight: 700, color: 'var(--accent-success-text)',
            textTransform: 'uppercase', letterSpacing: '0.08em',
            marginBottom: 4,
          }}>
            Add
          </div>
          <div style={{
            fontSize: 12, color: 'var(--text-default)',
            lineHeight: 1.5,
          }}>
            {gap.fix}
          </div>
        </div>
      </div>
    </Card>
  );
}
