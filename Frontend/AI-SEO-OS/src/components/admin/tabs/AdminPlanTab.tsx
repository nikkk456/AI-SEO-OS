import type { ContentPlanData } from '../../../lib/api';

const C = { card: '#111', border: 'rgba(255,255,255,0.08)', text: '#fff', sub: 'rgba(255,255,255,0.55)', muted: 'rgba(255,255,255,0.3)', label: 'rgba(255,255,255,0.22)', green: '#00d97e', blue: '#38bdf8', purple: '#a78bfa', amber: '#fbbf24', red: '#f87171' };
const FUNNEL_COLOR: Record<string, string> = { TOFU: C.blue, MOFU: C.purple, BOFU: C.green };
const TYPE_COLOR: Record<string, string> = { pillar: '#a78bfa', supporting: '#38bdf8', faq: '#34d399', comparison: '#fbbf24', case_study: '#00d97e' };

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

interface Props { contentPlan: ContentPlanData | null; phase3HasData: boolean; phase3Loading: boolean; onRunPhase3: () => void; onRefresh: () => void; websiteId: string | null; }

export function AdminPlanTab({ contentPlan, phase3HasData, phase3Loading, onRunPhase3, onRefresh, websiteId }: Props) {
  if (!phase3HasData) return <Phase3Empty onRun={onRunPhase3} loading={phase3Loading} />;
  if (!contentPlan || contentPlan.total_items === 0) {
    return <div style={{ padding: 32, textAlign: 'center', color: C.muted, fontSize: 14 }}>Content plan not yet generated.{websiteId && <button onClick={onRefresh} style={{ marginLeft: 10, padding: '5px 12px', fontSize: 12, backgroundColor: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6, cursor: 'pointer', color: C.sub }}>Refresh</button>}</div>;
  }

  return (
    <div>
      {/* Summary bar */}
      <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginBottom: 24, padding: '12px 16px', backgroundColor: 'rgba(56,189,248,0.06)', border: '1px solid rgba(56,189,248,0.12)', borderRadius: 10 }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: C.blue }}>{contentPlan.total_items} content briefs</span>
        <span style={{ fontSize: 12, color: C.muted }}>across {contentPlan.weeks.length} weeks</span>
        <span style={{ fontSize: 11, color: C.muted, marginLeft: 'auto' }}>
          {contentPlan.weeks.flatMap(w => w.items).filter(i => i.search_volume).length}/{contentPlan.total_items} have volume data
        </span>
      </div>

      {contentPlan.weeks.map(week => (
        <div key={week.week_number} style={{ marginBottom: 28 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: C.muted, marginBottom: 12, paddingBottom: 8, borderBottom: '1px solid rgba(255,255,255,0.07)', display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ display: 'inline-block', width: 24, height: 24, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 6, textAlign: 'center', lineHeight: '24px', fontSize: 11, color: C.sub }}>W{week.week_number}</span>
            <span>{week.items.length} pieces</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 10 }}>
            {week.items.map(item => {
              const fColor = FUNNEL_COLOR[item.target_funnel_stage] ?? C.blue;
              const tColor = TYPE_COLOR[item.content_type] ?? C.muted;
              const diff = item.keyword_difficulty;
              const diffColor = diff === null ? C.muted : diff <= 30 ? C.green : diff <= 60 ? C.amber : C.red;
              const diffLabel = diff === null ? '—' : diff <= 30 ? 'Easy' : diff <= 60 ? 'Medium' : 'Hard';
              const vol = item.search_volume;
              const volStr = vol === null ? null : vol >= 1000 ? `${(vol / 1000).toFixed(1)}K` : `${vol}`;
              return (
                <div key={item.id} style={{ padding: '14px 16px', backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 10 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 10, lineHeight: 1.4 }}>{item.content_title}</div>

                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 10 }}>
                    <span style={{ padding: '2px 7px', fontSize: 10, fontWeight: 700, color: tColor, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 99 }}>{item.content_type}</span>
                    <span style={{ padding: '2px 7px', fontSize: 10, color: fColor, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 99 }}>{item.target_funnel_stage}</span>
                    <span style={{ padding: '2px 7px', fontSize: 10, color: C.muted, backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 99, textTransform: 'capitalize' }}>{item.target_intent}</span>
                  </div>

                  {item.target_keyword ? (
                    <div style={{ marginBottom: 10, padding: '10px 12px', backgroundColor: 'rgba(0,217,126,0.06)', border: '1px solid rgba(0,217,126,0.12)', borderRadius: 8 }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: C.green, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>Target Keyword</div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: C.green, marginBottom: 8 }}>"{item.target_keyword}"</div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {volStr && (
                          <div style={{ textAlign: 'center', padding: '5px 10px', backgroundColor: 'rgba(56,189,248,0.1)', borderRadius: 6 }}>
                            <div style={{ fontSize: 14, fontWeight: 700, color: C.blue }}>{volStr}</div>
                            <div style={{ fontSize: 9, color: C.blue, opacity: 0.7, textTransform: 'uppercase' }}>searches/mo</div>
                          </div>
                        )}
                        {diff !== null && (
                          <div style={{ textAlign: 'center', padding: '5px 10px', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 6 }}>
                            <div style={{ fontSize: 14, fontWeight: 700, color: diffColor }}>{diff}</div>
                            <div style={{ fontSize: 9, color: diffColor, opacity: 0.7, textTransform: 'uppercase' }}>{diffLabel}</div>
                          </div>
                        )}
                        {item.cpc !== null && item.cpc !== undefined && item.cpc > 0 && (
                          <div style={{ textAlign: 'center', padding: '5px 10px', backgroundColor: 'rgba(167,139,250,0.1)', borderRadius: 6 }}>
                            <div style={{ fontSize: 14, fontWeight: 700, color: C.purple }}>${item.cpc.toFixed(2)}</div>
                            <div style={{ fontSize: 9, color: C.purple, opacity: 0.7, textTransform: 'uppercase' }}>CPC</div>
                          </div>
                        )}
                      </div>
                      {diff !== null && (
                        <div style={{ marginTop: 8, height: 3, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 99 }}>
                          <div style={{ height: '100%', width: `${diff}%`, backgroundColor: diffColor, borderRadius: 99 }} />
                        </div>
                      )}
                    </div>
                  ) : (
                    <div style={{ marginBottom: 10, padding: '6px 10px', backgroundColor: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 6, fontSize: 11, color: C.muted }}>
                      No keyword data
                    </div>
                  )}

                  {item.related_keywords && item.related_keywords.length > 0 && (
                    <div style={{ marginBottom: 8 }}>
                      <div style={{ fontSize: 10, color: C.muted, marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Related</div>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {item.related_keywords.slice(0, 3).map((kw, i) => (
                          <span key={i} style={{ padding: '1px 6px', fontSize: 10, color: C.sub, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 4 }}>{kw}</span>
                        ))}
                        {item.related_keywords.length > 3 && <span style={{ fontSize: 10, color: C.muted }}>+{item.related_keywords.length - 3}</span>}
                      </div>
                    </div>
                  )}

                  <div style={{ fontSize: 11, color: C.muted }}>Topic: {item.target_topic}</div>
                  {item.rationale && <p style={{ margin: '5px 0 0', fontSize: 11, color: C.sub, lineHeight: 1.4, fontStyle: 'italic' }}>{item.rationale}</p>}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
