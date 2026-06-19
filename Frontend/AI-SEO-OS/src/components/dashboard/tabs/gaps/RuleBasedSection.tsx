/**
 * RuleBasedSection — filter + grid for rule-based content gaps.
 *
 * Filter pills for priority (high/medium/low) and funnel stage (TOFU/MOFU/BOFU).
 * Each gap card uses the Card primitive with a priority accent border.
 */
import type { ContentGapsData, ContentGapItem } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';
import { PRIORITY_COLORS, FUNNEL_COLORS, GAP_TYPE_COLORS } from '../../../../lib/constants';

interface GapFilter {
  priority: string;
  funnel: string;
}

interface Props {
  contentGaps: ContentGapsData;
  gapFilter: GapFilter;
  onFilterChange: (f: Partial<GapFilter>) => void;
}

export function RuleBasedSection({ contentGaps, gapFilter, onFilterChange }: Props) {
  const ref = useFadeIn(240);

  const filtered = contentGaps.content_gaps.filter(g =>
    (!gapFilter.priority || g.priority === gapFilter.priority) &&
    (!gapFilter.funnel || g.funnel_stage === gapFilter.funnel)
  );

  const highCount   = contentGaps.content_gaps.filter(g => g.priority === 'high').length;
  const mediumCount = contentGaps.content_gaps.filter(g => g.priority === 'medium').length;
  const lowCount    = contentGaps.content_gaps.filter(g => g.priority === 'low').length;

  return (
    <div ref={ref}>
      <SectionHeader
        eyebrow="Rule-Based Gaps"
        title={`${contentGaps.total_gaps} structural gaps detected`}
        subtitle="Gaps identified by analysing subtopic coverage, funnel balance, and entity presence."
        right={
          <div style={{ display: 'flex', gap: 8 }}>
            <MiniStat label="High" count={highCount} fg="var(--accent-danger-text)" bg="var(--accent-danger-bg)" />
            <MiniStat label="Med"  count={mediumCount} fg="var(--accent-warning-text)" bg="var(--accent-warning-bg)" />
            <MiniStat label="Low"  count={lowCount} fg="var(--accent-success-text)" bg="var(--accent-success-bg)" />
          </div>
        }
      />

      {/* Filter row */}
      <div style={{
        display: 'flex', gap: 8, marginBottom: 16,
        flexWrap: 'wrap', alignItems: 'center',
      }}>
        <span style={{
          fontSize: 11, fontWeight: 600, color: 'var(--text-faint)',
          textTransform: 'uppercase', letterSpacing: '0.08em',
        }}>
          Priority
        </span>
        {(['', 'high', 'medium', 'low'] as const).map(p => (
          <FilterPill
            key={p}
            label={p || 'All'}
            active={gapFilter.priority === p}
            onClick={() => onFilterChange({ priority: p })}
            activeColor="#2563eb"
            activeBg="var(--accent-info-pill-bg)"
          />
        ))}
        <span style={{
          fontSize: 11, fontWeight: 600, color: 'var(--text-faint)',
          textTransform: 'uppercase', letterSpacing: '0.08em',
          marginLeft: 8,
        }}>
          Funnel
        </span>
        {(['', 'TOFU', 'MOFU', 'BOFU'] as const).map(f => (
          <FilterPill
            key={f}
            label={f || 'All'}
            active={gapFilter.funnel === f}
            onClick={() => onFilterChange({ funnel: f })}
            activeColor="var(--accent-ai-text)"
            activeBg="var(--accent-ai-pill-bg)"
          />
        ))}
      </div>

      {/* Results count */}
      {filtered.length !== contentGaps.total_gaps && (
        <div style={{
          marginBottom: 12, fontSize: 12, color: 'var(--text-muted)',
          fontVariantNumeric: 'tabular-nums',
        }}>
          Showing {filtered.length} of {contentGaps.total_gaps}
        </div>
      )}

      {filtered.length === 0 ? (
        <div style={{
          padding: '32px 24px', textAlign: 'center',
          backgroundColor: 'var(--surface-mute)',
          border: '1px dashed var(--surface-border)',
          borderRadius: 12,
          color: 'var(--text-muted)', fontSize: 13,
        }}>
          No gaps match the current filters.
        </div>
      ) : (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
          gap: 12,
        }}>
          {filtered.map(gap => <GapCard key={gap.id} gap={gap} />)}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function GapCard({ gap }: { gap: ContentGapItem }) {
  const pc = PRIORITY_COLORS[gap.priority] ?? PRIORITY_COLORS.low;
  const fc = FUNNEL_COLORS[gap.funnel_stage] ?? FUNNEL_COLORS.TOFU;
  const typeColor = GAP_TYPE_COLORS[gap.gap_type] ?? 'var(--text-muted)';

  return (
    <Card padding={18} style={{ borderLeft: `3px solid ${pc.text}` }}>
      {/* Topic + priority */}
      <div style={{
        display: 'flex', justifyContent: 'space-between',
        alignItems: 'flex-start', marginBottom: 10, gap: 10,
      }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{
            fontSize: 14, fontWeight: 700, color: 'var(--text-strong)',
            lineHeight: 1.3,
          }}>
            {gap.topic}
          </div>
          {gap.subtopic && (
            <div style={{
              fontSize: 12, color: 'var(--text-muted)', marginTop: 3,
            }}>
              ↳ {gap.subtopic}
            </div>
          )}
        </div>
        <span style={{
          padding: '3px 9px', fontSize: 10, fontWeight: 700,
          backgroundColor: pc.bg, border: `1px solid ${pc.border}`,
          color: pc.text, borderRadius: 99,
          flexShrink: 0, textTransform: 'capitalize',
        }}>
          {gap.priority}
        </span>
      </div>

      {/* Chips row */}
      <div style={{
        display: 'flex', gap: 6, flexWrap: 'wrap',
        marginBottom: gap.reason ? 10 : 0,
      }}>
        <span style={{
          padding: '3px 9px', fontSize: 11,
          backgroundColor: fc.bg, border: `1px solid ${fc.border}`,
          color: fc.text, borderRadius: 99,
        }}>
          {gap.funnel_stage}
        </span>
        <span style={{
          padding: '3px 9px', fontSize: 11,
          backgroundColor: 'var(--surface-mute)',
          color: 'var(--text-muted)', borderRadius: 99,
          textTransform: 'capitalize',
        }}>
          {gap.intent}
        </span>
        <span style={{
          padding: '3px 9px', fontSize: 11,
          color: 'white', backgroundColor: typeColor,
          borderRadius: 99,
        }}>
          {gap.gap_type.replace('_', ' ')}
        </span>
      </div>

      {/* Reason */}
      {gap.reason && (
        <p style={{
          margin: 0, fontSize: 12, color: 'var(--text-muted)',
          lineHeight: 1.5,
        }}>
          {gap.reason}
        </p>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------

function FilterPill({
  label, active, onClick, activeColor, activeBg,
}: {
  label: string; active: boolean; onClick: () => void;
  activeColor: string; activeBg: string;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: '4px 13px', fontSize: 12, fontWeight: 600,
        borderRadius: 99, cursor: 'pointer',
        border: `1px solid ${active ? activeColor : 'var(--surface-border)'}`,
        backgroundColor: active ? activeBg : 'var(--surface)',
        color: active ? activeColor : 'var(--text-muted)',
        transition: 'all 0.12s ease',
      }}
    >
      {label}
    </button>
  );
}

function MiniStat({ label, count, fg, bg }: { label: string; count: number; fg: string; bg: string }) {
  return (
    <div style={{
      padding: '4px 10px',
      backgroundColor: bg,
      borderRadius: 8,
      display: 'flex', alignItems: 'center', gap: 5,
    }}>
      <span style={{ fontSize: 13, fontWeight: 700, color: fg, fontVariantNumeric: 'tabular-nums' }}>
        {count}
      </span>
      <span style={{ fontSize: 10, fontWeight: 600, color: fg, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        {label}
      </span>
    </div>
  );
}
