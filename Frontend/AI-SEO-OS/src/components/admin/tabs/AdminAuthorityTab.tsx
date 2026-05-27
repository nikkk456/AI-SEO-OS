import type { AuthorityData } from '../../../lib/api';

const C = { card: '#111', border: 'rgba(255,255,255,0.08)', text: '#fff', sub: 'rgba(255,255,255,0.55)', muted: 'rgba(255,255,255,0.3)', green: '#00d97e', blue: '#38bdf8', purple: '#a78bfa', red: '#f87171' };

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

function ScorePill({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div style={{ textAlign: 'center', padding: '8px 14px', backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 8, border: '1px solid rgba(255,255,255,0.06)' }}>
      <div style={{ fontSize: 18, fontWeight: 800, color }}>{Math.round(value)}</div>
      <div style={{ fontSize: 10, color: C.muted, marginTop: 2, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</div>
    </div>
  );
}

interface Props { authority: AuthorityData | null; phase3HasData: boolean; phase3Loading: boolean; onRunPhase3: () => void; onRefresh: () => void; }

export function AdminAuthorityTab({ authority, phase3HasData, phase3Loading, onRunPhase3, onRefresh }: Props) {
  if (!phase3HasData) return <Phase3Empty onRun={onRunPhase3} loading={phase3Loading} />;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <span style={{ fontSize: 12, color: C.muted }}>{authority!.topics_scored} topics scored — lowest authority first.</span>
        <button onClick={onRefresh} style={{ padding: '6px 14px', fontSize: 12, backgroundColor: 'transparent', color: C.green, border: `1px solid rgba(0,217,126,0.25)`, borderRadius: 7, cursor: 'pointer' }}>Refresh</button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {[...authority!.authority_scores].sort((a, b) => a.overall_score - b.overall_score).map(score => (
          <div key={score.topic_name} style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: '18px 20px' }}>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: C.text }}>{score.topic_name}</h3>
              <div style={{ display: 'flex', gap: 8, flexShrink: 0, marginLeft: 12 }}>
                <ScorePill label="Overall" value={score.overall_score} color={C.purple} />
                <ScorePill label="Coverage" value={score.coverage_score} color={C.blue} />
                <ScorePill label="Depth" value={score.depth_score} color={C.green} />
              </div>
            </div>

            {/* Funnel bar */}
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 10, color: C.muted, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Funnel Balance</div>
              <div style={{ display: 'flex', height: 6, borderRadius: 99, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.08)' }}>
                <div style={{ width: `${(score.funnel_balance.tofu ?? 0) * 100}%`, backgroundColor: C.blue }} />
                <div style={{ width: `${(score.funnel_balance.mofu ?? 0) * 100}%`, backgroundColor: C.purple }} />
                <div style={{ width: `${(score.funnel_balance.bofu ?? 0) * 100}%`, backgroundColor: C.green }} />
              </div>
              <div style={{ display: 'flex', gap: 14, marginTop: 5 }}>
                {([['TOFU', score.funnel_balance.tofu, C.blue], ['MOFU', score.funnel_balance.mofu, C.purple], ['BOFU', score.funnel_balance.bofu, C.green]] as const).map(([l, v, col]) => (
                  <span key={l} style={{ fontSize: 10, color: col }}>{l} {Math.round((v as number) * 100)}%</span>
                ))}
              </div>
            </div>

            {/* Subtopics */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
              {score.found_subtopics.length > 0 && (
                <div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: C.green, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>Covered ({score.found_subtopics.length})</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {score.found_subtopics.map(s => (
                      <span key={s} style={{ padding: '2px 7px', fontSize: 11, backgroundColor: 'rgba(0,217,126,0.1)', border: '1px solid rgba(0,217,126,0.2)', color: C.green, borderRadius: 99 }}>{s}</span>
                    ))}
                  </div>
                </div>
              )}
              {score.missing_subtopics.length > 0 && (
                <div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: C.red, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>Missing ({score.missing_subtopics.length})</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {score.missing_subtopics.map(s => (
                      <span key={s} style={{ padding: '2px 7px', fontSize: 11, backgroundColor: 'rgba(248,113,113,0.1)', border: '1px solid rgba(248,113,113,0.2)', color: C.red, borderRadius: 99 }}>{s}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {score.llm_assessment && (
              <p style={{ margin: '0 0 10px', fontSize: 12, color: C.sub, fontStyle: 'italic', lineHeight: 1.55, borderLeft: '2px solid rgba(255,255,255,0.1)', paddingLeft: 10 }}>{score.llm_assessment}</p>
            )}

            <div style={{ display: 'flex', gap: 16, fontSize: 11, color: C.muted }}>
              <span>{score.page_count} pages</span>
              <span>~{score.avg_word_count.toLocaleString()} avg words</span>
              {score.weak_pages.length > 0 && <span style={{ color: C.red }}>{score.weak_pages.length} thin pages</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
