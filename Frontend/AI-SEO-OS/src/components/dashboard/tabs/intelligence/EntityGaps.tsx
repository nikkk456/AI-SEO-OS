/**
 * EntityGaps — Phase 3 Module 3 output: missing & weakly-defined entities.
 *
 * Renders two side-by-side panels:
 *   - Missing entities          (red dot / priority chip)
 *   - Weakly-defined entities   (amber dot / "currently" + "add" rows)
 *
 * The summary line from the LLM goes at the top.
 */
import type {
  EntityOptimizationData, MissingEntity, WeakEntity,
} from '../../../../lib/api';
import { SectionHeader, StackedCard, useFadeIn } from '../_primitives';

interface Props {
  data: EntityOptimizationData;
}

const PRIORITY_META: Record<'high' | 'medium' | 'low', { fg: string; bg: string }> = {
  high:   { fg: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-bg)' },
  medium: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)' },
  low:    { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)' },
};

export function EntityGaps({ data }: Props) {
  const ref = useFadeIn(320);
  const missing = data.entity_gaps.missing_entities ?? [];
  const weak    = data.entity_gaps.weakly_defined_entities ?? [];
  const summary = data.entity_gaps.summary;

  if (!missing.length && !weak.length) return null;

  return (
    <div ref={ref}>
      <div style={{ marginBottom: 14 }}>
        <SectionHeader
          eyebrow="Entity Coverage"
          title="Topical authority gaps"
          subtitle={summary || 'Missing and weakly-defined entities that hurt AI citation.'}
        />
      </div>

      <div style={{
        display: 'grid',
        gridTemplateColumns: missing.length && weak.length ? '1fr 1fr' : '1fr',
        gap: 14,
        alignItems: 'stretch',
      }}>
        {missing.length > 0 && (
          <StackedCard
            maxHeight={560}
            header={
              <SectionHeader
                title="Missing Entities"
                subtitle="Entities that should exist but don't."
                right={
                  <span style={{
                    padding: '3px 9px', fontSize: 11, fontWeight: 700,
                    backgroundColor: 'var(--accent-danger-bg)',
                    color: 'var(--accent-danger-text)',
                    borderRadius: 99, fontVariantNumeric: 'tabular-nums',
                  }}>
                    {missing.length}
                  </span>
                }
              />
            }
          >
            {missing.map((m, i) => <MissingRow key={i} m={m} />)}
          </StackedCard>
        )}

        {weak.length > 0 && (
          <StackedCard
            maxHeight={560}
            header={
              <SectionHeader
                title="Weakly Defined Entities"
                subtitle="Mentioned but not enough to convey authority."
                right={
                  <span style={{
                    padding: '3px 9px', fontSize: 11, fontWeight: 700,
                    backgroundColor: 'var(--accent-warning-bg)',
                    color: 'var(--accent-warning-text)',
                    borderRadius: 99, fontVariantNumeric: 'tabular-nums',
                  }}>
                    {weak.length}
                  </span>
                }
              />
            }
          >
            {weak.map((w, i) => <WeakRow key={i} w={w} />)}
          </StackedCard>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function MissingRow({ m }: { m: MissingEntity }) {
  const pri = PRIORITY_META[m.priority] ?? PRIORITY_META.medium;
  return (
    <div style={{
      padding: '12px 14px',
      backgroundColor: 'var(--surface-mute)',
      border: '1px solid var(--surface-border)',
      borderRadius: 10,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6, flexWrap: 'wrap' }}>
        <span style={{ flex: 1, fontSize: 13, fontWeight: 700, color: 'var(--text-strong)' }}>
          {m.entity_name}
        </span>
        <Pill bg="var(--accent-indigo-bg)" fg="var(--accent-indigo-text)">{m.entity_type}</Pill>
        <Pill bg={pri.bg} fg={pri.fg} bold>{m.priority}</Pill>
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-default)', lineHeight: 1.55, marginBottom: 6 }}>
        {m.why_it_matters}
      </div>
      {m.suggested_page_type && (
        <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>
          → suggested format: <span style={{ color: 'var(--text-default)', fontWeight: 600 }}>{m.suggested_page_type}</span>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function WeakRow({ w }: { w: WeakEntity }) {
  const pri = PRIORITY_META[w.priority] ?? PRIORITY_META.medium;
  return (
    <div style={{
      padding: '12px 14px',
      backgroundColor: 'var(--surface-mute)',
      border: '1px solid var(--surface-border)',
      borderRadius: 10,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
        <span style={{ flex: 1, fontSize: 13, fontWeight: 700, color: 'var(--text-strong)' }}>
          {w.entity_name}
        </span>
        <Pill bg={pri.bg} fg={pri.fg} bold>{w.priority}</Pill>
      </div>
      <BeforeAfter currentState={w.current_state} toAdd={w.what_to_add} />
    </div>
  );
}

function BeforeAfter({ currentState, toAdd }: { currentState: string; toAdd: string }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
      <div>
        <div style={{
          fontSize: 9, fontWeight: 700, letterSpacing: '0.08em',
          textTransform: 'uppercase', color: 'var(--text-faint)', marginBottom: 4,
        }}>
          Currently
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
          {currentState}
        </div>
      </div>
      <div>
        <div style={{
          fontSize: 9, fontWeight: 700, letterSpacing: '0.08em',
          textTransform: 'uppercase', color: 'var(--accent-success-text)', marginBottom: 4,
        }}>
          Add
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-default)', lineHeight: 1.5 }}>
          {toAdd}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Pill({ children, bg, fg, bold = false }: {
  children: React.ReactNode; bg: string; fg: string; bold?: boolean;
}) {
  return (
    <span style={{
      padding: '2px 8px', fontSize: 10, fontWeight: bold ? 700 : 600,
      textTransform: bold ? 'uppercase' : undefined,
      letterSpacing: bold ? '0.04em' : undefined,
      backgroundColor: bg, color: fg, borderRadius: 99,
    }}>
      {children}
    </span>
  );
}
