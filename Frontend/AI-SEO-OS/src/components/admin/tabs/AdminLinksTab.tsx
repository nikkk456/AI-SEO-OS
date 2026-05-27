import type { LinkSuggestionsData } from '../../../lib/api';

const C = { card: '#111', border: 'rgba(255,255,255,0.08)', text: '#fff', sub: 'rgba(255,255,255,0.55)', muted: 'rgba(255,255,255,0.3)', green: '#00d97e', blue: '#38bdf8', amber: '#fbbf24' };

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

interface Props { linkSuggestions: LinkSuggestionsData | null; phase3HasData: boolean; phase3Loading: boolean; onRunPhase3: () => void; onRefresh: () => void; websiteId: string | null; }

export function AdminLinksTab({ linkSuggestions, phase3HasData, phase3Loading, onRunPhase3, onRefresh, websiteId }: Props) {
  if (!phase3HasData) return <Phase3Empty onRun={onRunPhase3} loading={phase3Loading} />;

  if (!linkSuggestions || linkSuggestions.total_suggestions === 0) {
    return (
      <div style={{ padding: 32, textAlign: 'center', color: C.muted, fontSize: 14 }}>
        No link suggestions yet.{websiteId && <button onClick={onRefresh} style={{ marginLeft: 10, padding: '5px 12px', fontSize: 12, backgroundColor: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6, cursor: 'pointer', color: C.sub }}>Refresh</button>}
      </div>
    );
  }

  return (
    <div>
      <div style={{ fontSize: 12, color: C.muted, marginBottom: 18 }}>{linkSuggestions.total_suggestions} link opportunities — ordered by semantic relevance.</div>

      {/* Table header */}
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1.2fr 2fr 80px', gap: 0, padding: '8px 14px', backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: '8px 8px 0 0', border: `1px solid ${C.border}` }}>
        {['Source Page', 'Anchor Text', 'Target Page', 'Score'].map(h => (
          <div key={h} style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{h}</div>
        ))}
      </div>

      <div style={{ border: `1px solid ${C.border}`, borderTop: 'none', borderRadius: '0 0 8px 8px', overflow: 'hidden' }}>
        {linkSuggestions.link_suggestions.map((s, idx) => {
          const score = s.relevance_score;
          const scoreColor = score >= 0.85 ? C.green : score >= 0.75 ? C.blue : C.amber;
          return (
            <div key={s.id} style={{ display: 'grid', gridTemplateColumns: '2fr 1.2fr 2fr 80px', gap: 0, padding: '11px 14px', borderTop: idx > 0 ? `1px solid rgba(255,255,255,0.05)` : undefined, backgroundColor: idx % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.02)', alignItems: 'center' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12, color: C.blue, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.source_page.title || s.source_page.url}</div>
                <div style={{ fontSize: 10, color: C.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: 2 }}>{s.source_page.url}</div>
              </div>
              <div style={{ minWidth: 0, padding: '0 8px' }}>
                <span style={{ padding: '3px 8px', backgroundColor: 'rgba(0,217,126,0.08)', border: '1px solid rgba(0,217,126,0.15)', color: C.green, borderRadius: 5, fontSize: 11, fontStyle: 'italic', display: 'inline-block', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  "{s.anchor_text}"
                </span>
              </div>
              <div style={{ minWidth: 0, fontSize: 12, color: C.sub, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {s.target_page.title || s.target_page.url || '—'}
              </div>
              <div style={{ textAlign: 'center' }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: scoreColor }}>{Math.round(score * 100)}%</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
