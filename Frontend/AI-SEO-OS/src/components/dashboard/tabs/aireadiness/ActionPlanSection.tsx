/**
 * ActionPlanSection — "Fix these first".
 *
 * One prioritised, plain-language to-do list aggregated across every audit
 * (site-wide trust fixes + per-page citability fixes), ranked by payoff-vs-effort.
 * Page-scoped rows deep-link into Page Health via onOpenPage.
 */
import { useMemo, useState } from 'react';
import type { AiReadinessData } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';
import { buildActionPlan, type ActionItem, type Effort } from './buildActionPlan';

interface Props {
  aiReadiness: AiReadinessData;
  onOpenPage: (pageId: string) => void;
}

const EFFORT_META: Record<Effort, { fg: string; bg: string; dot: string; label: string }> = {
  low:    { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)', dot: 'var(--accent-success-text)', label: 'Quick' },
  medium: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)', dot: 'var(--accent-warning-text)', label: 'Medium' },
  high:   { fg: 'var(--accent-orange-text)',  bg: 'var(--accent-orange-bg)',  dot: 'var(--accent-orange-text)',  label: 'Larger' },
};

const COLLAPSED_COUNT = 6;

export function ActionPlanSection({ aiReadiness, onOpenPage }: Props) {
  const ref = useFadeIn(60);
  const [showAll, setShowAll] = useState(false);
  const items = useMemo(() => buildActionPlan(aiReadiness), [aiReadiness]);

  if (items.length === 0) return null;

  const visible = showAll ? items : items.slice(0, COLLAPSED_COUNT);
  const hidden = items.length - visible.length;

  return (
    <div ref={ref}>
      <Card padding={24}>
        <SectionHeader
          eyebrow="Your Action Plan"
          title="Fix these first"
          subtitle="The highest-impact changes to get cited by AI, ranked by payoff versus effort."
        />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {visible.map(item => (
            <ActionRow key={item.id} item={item} onOpenPage={onOpenPage} />
          ))}
        </div>

        {items.length > COLLAPSED_COUNT && (
          <button
            onClick={() => setShowAll(s => !s)}
            style={{
              marginTop: 12, padding: '8px 14px', width: '100%',
              fontSize: 12, fontWeight: 600, color: 'var(--text-muted)',
              background: 'var(--surface-mute)', border: '1px solid var(--surface-border)',
              borderRadius: 8, cursor: 'pointer',
            }}
          >
            {showAll ? 'Show fewer' : `Show ${hidden} more`}
          </button>
        )}
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------

function ActionRow({ item, onOpenPage }: { item: ActionItem; onOpenPage: (id: string) => void }) {
  const e = EFFORT_META[item.effort];
  const clickable = item.source === 'page' && !!item.pageId;

  const inner = (
    <>
      <div style={{
        width: 8, height: 8, borderRadius: '50%', flexShrink: 0,
        backgroundColor: e.dot, marginTop: 6,
      }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-strong)', lineHeight: 1.4 }}>
          {item.title}
        </div>
        {item.detail && (
          <div style={{ marginTop: 3, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            {item.detail}
          </div>
        )}
      </div>

      {/* Effort + impact badges */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, marginTop: 2 }}>
        <span style={{
          padding: '2px 8px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase',
          letterSpacing: '0.04em', backgroundColor: e.bg, color: e.fg, borderRadius: 99,
        }}>
          {e.label}
        </span>
        {item.impact > 0 && (
          <span style={{
            padding: '2px 8px', fontSize: 10, fontWeight: 700,
            backgroundColor: 'var(--accent-info-bg)', color: 'var(--accent-info-text)', borderRadius: 99,
            fontVariantNumeric: 'tabular-nums',
          }}>
            +{item.impact} pts
          </span>
        )}
        {clickable && (
          <span style={{ fontSize: 11, color: 'var(--text-faint)' }}>→</span>
        )}
      </div>
    </>
  );

  const baseStyle: React.CSSProperties = {
    display: 'flex', alignItems: 'flex-start', gap: 12,
    padding: '12px 14px',
    backgroundColor: 'var(--surface-mute)',
    border: '1px solid var(--surface-border)',
    borderRadius: 10, textAlign: 'left', width: '100%',
  };

  if (!clickable) {
    return <div style={baseStyle}>{inner}</div>;
  }

  return (
    <button
      onClick={() => onOpenPage(item.pageId!)}
      style={{ ...baseStyle, cursor: 'pointer', transition: 'background 0.15s, border-color 0.15s' }}
      onMouseEnter={ev => {
        ev.currentTarget.style.background = e.bg;
        ev.currentTarget.style.borderColor = e.dot;
      }}
      onMouseLeave={ev => {
        ev.currentTarget.style.background = 'var(--surface-mute)';
        ev.currentTarget.style.borderColor = 'var(--surface-border)';
      }}
    >
      {inner}
    </button>
  );
}
