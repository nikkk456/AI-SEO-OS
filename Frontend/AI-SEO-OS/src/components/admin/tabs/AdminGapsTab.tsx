import type { ContentGapsData } from '../../../lib/api';

const C = { card: '#111', border: 'rgba(255,255,255,0.08)', text: '#fff', sub: 'rgba(255,255,255,0.55)', muted: 'rgba(255,255,255,0.3)', green: '#00d97e', blue: '#38bdf8', purple: '#a78bfa', amber: '#fbbf24', red: '#f87171' };

const PRIORITY_STYLE: Record<string, { color: string; bg: string }> = {
  high:   { color: '#f87171', bg: 'rgba(248,113,113,0.12)' },
  medium: { color: '#fbbf24', bg: 'rgba(251,191,36,0.12)' },
  low:    { color: 'rgba(255,255,255,0.4)', bg: 'rgba(255,255,255,0.05)' },
};
const FUNNEL_STYLE: Record<string, { color: string }> = {
  TOFU: { color: C.blue }, MOFU: { color: C.purple }, BOFU: { color: C.green },
};

function Phase3Empty({ onRun, loading }: { onRun: () => void; loading: boolean }) {
  return (
    <div style={{ padding: 48, textAlign: 'center', border: '1px dashed rgba(255,255,255,0.1)', borderRadius: 12 }}>
      <div style={{ fontSize: 14, color: C.muted, marginBottom: 16 }}>Phase 3 has not been run for this website yet.</div>
      <button onClick={onRun} disabled={loading} style={{ padding: '10px 24px', backgroundColor: loading ? 'rgba(0,217,126,0.3)' : C.green, color: loading ? 'rgba(255,255,255,0.4)' : '#080808', border: 'none', borderRadius: 8, cursor: loading ? 'not-allowed' : 'pointer', fontSize: 13, fontWeight: 700 }}>
        {loading ? 'Running Phase 3…' : 'Run Phase 3'}
      </button>
    </div>
  );
}

function FilterBtn({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{ padding: '5px 13px', fontSize: 11, fontWeight: 600, borderRadius: 99, border: `1px solid ${active ? C.green : 'rgba(255,255,255,0.1)'}`, backgroundColor: active ? 'rgba(0,217,126,0.12)' : 'transparent', color: active ? C.green : C.muted, cursor: 'pointer', transition: 'all 0.15s' }}>
      {label}
    </button>
  );
}

interface GapFilter { priority: string; funnel: string; type: string; }
interface Props { contentGaps: ContentGapsData | null; phase3HasData: boolean; phase3Loading: boolean; gapFilter: GapFilter; onFilterChange: (f: Partial<GapFilter>) => void; onRunPhase3: () => void; onRefresh: () => void; websiteId: string | null; }

export function AdminGapsTab({ contentGaps, phase3HasData, phase3Loading, gapFilter, onFilterChange, onRunPhase3, onRefresh, websiteId }: Props) {
  if (!phase3HasData) return <Phase3Empty onRun={onRunPhase3} loading={phase3Loading} />;

  if (!contentGaps || contentGaps.total_gaps === 0) {
    return (
      <div style={{ padding: 32, textAlign: 'center', color: C.muted, fontSize: 14 }}>
        No content gaps detected.{websiteId && <button onClick={onRefresh} style={{ marginLeft: 10, padding: '5px 12px', fontSize: 12, backgroundColor: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6, cursor: 'pointer', color: C.sub }}>Refresh</button>}
      </div>
    );
  }

  const filtered = contentGaps.content_gaps.filter(g =>
    (!gapFilter.priority || g.priority === gapFilter.priority) &&
    (!gapFilter.funnel || g.funnel_stage === gapFilter.funnel)
  );

  return (
    <div>
      {/* Filters */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 20, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: 11, color: C.muted, marginRight: 4 }}>{contentGaps.total_gaps} gaps</span>
        {(['', 'high', 'medium', 'low'] as const).map(p => (
          <FilterBtn key={p} label={p || 'All priorities'} active={gapFilter.priority === p} onClick={() => onFilterChange({ priority: p })} />
        ))}
        <span style={{ width: 1, height: 16, backgroundColor: 'rgba(255,255,255,0.1)', margin: '0 4px' }} />
        {(['', 'TOFU', 'MOFU', 'BOFU'] as const).map(f => (
          <FilterBtn key={f} label={f || 'All stages'} active={gapFilter.funnel === f} onClick={() => onFilterChange({ funnel: f })} />
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 10 }}>
        {filtered.map(gap => {
          const pc = PRIORITY_STYLE[gap.priority] ?? PRIORITY_STYLE.low;
          const fc = FUNNEL_STYLE[gap.funnel_stage] ?? FUNNEL_STYLE.TOFU;
          return (
            <div key={gap.id} style={{ padding: '14px 16px', backgroundColor: C.card, border: `1px solid ${C.border}`, borderLeft: `2px solid ${pc.color}`, borderRadius: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{gap.topic}</div>
                  {gap.subtopic && <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>↳ {gap.subtopic}</div>}
                </div>
                <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, backgroundColor: pc.bg, color: pc.color, borderRadius: 99, flexShrink: 0, marginLeft: 8, textTransform: 'capitalize' }}>{gap.priority}</span>
              </div>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 8 }}>
                <span style={{ padding: '2px 7px', fontSize: 10, color: fc.color, backgroundColor: 'rgba(255,255,255,0.05)', border: `1px solid rgba(255,255,255,0.08)`, borderRadius: 99 }}>{gap.funnel_stage}</span>
                <span style={{ padding: '2px 7px', fontSize: 10, color: C.muted, backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 99, textTransform: 'capitalize' }}>{gap.intent}</span>
                <span style={{ padding: '2px 7px', fontSize: 10, color: C.sub, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 99 }}>{gap.gap_type.replace('_', ' ')}</span>
              </div>
              {gap.reason && <p style={{ margin: 0, fontSize: 11, color: C.sub, lineHeight: 1.45 }}>{gap.reason}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
