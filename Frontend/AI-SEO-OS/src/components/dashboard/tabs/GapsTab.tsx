import type { ContentGapsData } from '../../../lib/api';
import { Phase3Empty } from '../Phase3Empty';
import { PRIORITY_COLORS, FUNNEL_COLORS, GAP_TYPE_COLORS } from '../../../lib/constants';

interface GapFilter { priority: string; funnel: string; type: string; }

interface Props {
  contentGaps: ContentGapsData | null;
  phase3HasData: boolean;
  phase3Loading: boolean;
  gapFilter: GapFilter;
  onFilterChange: (f: Partial<GapFilter>) => void;
  onRunPhase3: () => void;
  onRefresh: () => void;
  websiteId: string | null;
}

export function GapsTab({ contentGaps, phase3HasData, phase3Loading, gapFilter, onFilterChange, onRunPhase3, onRefresh, websiteId }: Props) {
  if (!phase3HasData) {
    return <Phase3Empty onRun={onRunPhase3} loading={phase3Loading} canRefresh={false} onRefresh={onRefresh} />;
  }

  if (!contentGaps || contentGaps.total_gaps === 0) {
    return (
      <div style={{ padding: 32, textAlign: 'center', color: '#64748b' }}>
        No content gaps detected.{' '}
        {websiteId && (
          <button onClick={onRefresh}
            style={{ marginLeft: 8, padding: '6px 12px', fontSize: 13, backgroundColor: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer' }}>
            Refresh
          </button>
        )}
      </div>
    );
  }

  const filtered = contentGaps.content_gaps.filter(g =>
    (!gapFilter.priority || g.priority === gapFilter.priority) &&
    (!gapFilter.funnel || g.funnel_stage === gapFilter.funnel)
  );

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: 13, color: '#64748b' }}>{contentGaps.total_gaps} gaps — filter:</span>
        {(['', 'high', 'medium', 'low'] as const).map(p => (
          <button key={p} onClick={() => onFilterChange({ priority: p })}
            style={{ padding: '4px 12px', fontSize: 12, borderRadius: 99, cursor: 'pointer', border: '1px solid', borderColor: gapFilter.priority === p ? '#2563eb' : '#e2e8f0', backgroundColor: gapFilter.priority === p ? '#dbeafe' : 'white', color: gapFilter.priority === p ? '#2563eb' : '#64748b' }}>
            {p || 'All priorities'}
          </button>
        ))}
        {(['', 'TOFU', 'MOFU', 'BOFU'] as const).map(f => (
          <button key={f} onClick={() => onFilterChange({ funnel: f })}
            style={{ padding: '4px 12px', fontSize: 12, borderRadius: 99, cursor: 'pointer', border: '1px solid', borderColor: gapFilter.funnel === f ? '#7c3aed' : '#e2e8f0', backgroundColor: gapFilter.funnel === f ? '#ede9fe' : 'white', color: gapFilter.funnel === f ? '#7c3aed' : '#64748b' }}>
            {f || 'All stages'}
          </button>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 12 }}>
        {filtered.map(gap => {
          const pc = PRIORITY_COLORS[gap.priority] ?? PRIORITY_COLORS.low;
          const fc = FUNNEL_COLORS[gap.funnel_stage] ?? FUNNEL_COLORS.TOFU;
          return (
            <div key={gap.id} style={{ padding: '14px 16px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b' }}>{gap.topic}</div>
                  {gap.subtopic && <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>↳ {gap.subtopic}</div>}
                </div>
                <span style={{ padding: '2px 8px', fontSize: 11, fontWeight: 700, backgroundColor: pc.bg, border: `1px solid ${pc.border}`, color: pc.text, borderRadius: 99, flexShrink: 0, marginLeft: 8, textTransform: 'capitalize' }}>{gap.priority}</span>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                <span style={{ padding: '2px 8px', fontSize: 11, backgroundColor: fc.bg, border: `1px solid ${fc.border}`, color: fc.text, borderRadius: 99 }}>{gap.funnel_stage}</span>
                <span style={{ padding: '2px 8px', fontSize: 11, backgroundColor: '#f1f5f9', color: '#64748b', borderRadius: 99, textTransform: 'capitalize' }}>{gap.intent}</span>
                <span style={{ padding: '2px 8px', fontSize: 11, color: 'white', backgroundColor: GAP_TYPE_COLORS[gap.gap_type] ?? '#64748b', borderRadius: 99 }}>{gap.gap_type.replace('_', ' ')}</span>
              </div>
              {gap.reason && <p style={{ margin: 0, fontSize: 12, color: '#64748b', lineHeight: 1.4 }}>{gap.reason}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
