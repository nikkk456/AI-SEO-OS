import type { ContentPlanData } from '../../../lib/api';
import { Phase3Empty } from '../Phase3Empty';
import { FUNNEL_COLORS } from '../../../lib/constants';

interface Props {
  contentPlan: ContentPlanData | null;
  phase3HasData: boolean;
  phase3Loading: boolean;
  onRunPhase3: () => void;
  onRefresh: () => void;
  websiteId: string | null;
}

export function PlanTab({ contentPlan, phase3HasData, phase3Loading, onRunPhase3, onRefresh, websiteId }: Props) {
  if (!phase3HasData) {
    return <Phase3Empty onRun={onRunPhase3} loading={phase3Loading} canRefresh={false} onRefresh={onRefresh} />;
  }

  if (!contentPlan || contentPlan.total_items === 0) {
    return (
      <div style={{ padding: 32, textAlign: 'center', color: '#64748b' }}>
        Content plan not yet generated.{' '}
        {websiteId && (
          <button onClick={onRefresh}
            style={{ marginLeft: 8, padding: '6px 12px', fontSize: 13, backgroundColor: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer' }}>
            Refresh
          </button>
        )}
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20, padding: '12px 16px', backgroundColor: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 10 }}>
        <span style={{ fontSize: 13, color: '#0369a1', fontWeight: 600 }}>{contentPlan.total_items} content briefs</span>
        <span style={{ fontSize: 13, color: '#64748b' }}>across {contentPlan.weeks.length} weeks</span>
        <span style={{ fontSize: 12, color: '#64748b', marginLeft: 'auto' }}>
          {contentPlan.weeks.flatMap(w => w.items).filter(i => i.search_volume).length} / {contentPlan.total_items} items have volume data
        </span>
      </div>

      {contentPlan.weeks.map(week => (
        <div key={week.week_number} style={{ marginBottom: 24 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#475569', marginBottom: 10, padding: '6px 0', borderBottom: '2px solid #e2e8f0' }}>
            Week {week.week_number}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 12 }}>
            {week.items.map(item => {
              const fc = FUNNEL_COLORS[item.target_funnel_stage] ?? FUNNEL_COLORS.TOFU;
              const typeColors: Record<string, string> = { pillar: '#7c3aed', supporting: '#0369a1', faq: '#0891b2', comparison: '#b45309', case_study: '#15803d' };
              const diff = item.keyword_difficulty;
              const diffColor = diff === null ? '#94a3b8' : diff <= 30 ? '#15803d' : diff <= 60 ? '#b45309' : '#dc2626';
              const diffLabel = diff === null ? '—' : diff <= 30 ? 'Easy' : diff <= 60 ? 'Medium' : 'Hard';
              const vol = item.search_volume;
              const volStr = vol === null ? null : vol >= 1000 ? `${(vol / 1000).toFixed(1)}K` : `${vol}`;
              return (
                <div key={item.id} style={{ padding: '14px 16px', backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 10, lineHeight: 1.4 }}>{item.content_title}</div>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 10 }}>
                    <span style={{ padding: '2px 8px', fontSize: 11, color: 'white', backgroundColor: typeColors[item.content_type] ?? '#64748b', borderRadius: 99 }}>{item.content_type}</span>
                    <span style={{ padding: '2px 8px', fontSize: 11, backgroundColor: fc.bg, border: `1px solid ${fc.border}`, color: fc.text, borderRadius: 99 }}>{item.target_funnel_stage}</span>
                    <span style={{ padding: '2px 8px', fontSize: 11, backgroundColor: '#f1f5f9', color: '#64748b', borderRadius: 99, textTransform: 'capitalize' }}>{item.target_intent}</span>
                  </div>
                  {item.target_keyword ? (
                    <div style={{ marginBottom: 10, padding: '8px 10px', backgroundColor: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 7 }}>
                      <div style={{ marginBottom: 6 }}>
                        <span style={{ fontSize: 10, fontWeight: 600, color: '#15803d', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Target Keyword</span>
                        <div style={{ fontSize: 13, fontWeight: 700, color: '#166534', marginTop: 2 }}>"{item.target_keyword}"</div>
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {volStr && (
                          <div style={{ textAlign: 'center', padding: '4px 10px', backgroundColor: '#dbeafe', borderRadius: 6 }}>
                            <div style={{ fontSize: 14, fontWeight: 700, color: '#1d4ed8' }}>{volStr}</div>
                            <div style={{ fontSize: 9, color: '#3b82f6', textTransform: 'uppercase' }}>searches/mo</div>
                          </div>
                        )}
                        {diff !== null && (
                          <div style={{ textAlign: 'center', padding: '4px 10px', backgroundColor: diff <= 30 ? '#dcfce7' : diff <= 60 ? '#fef3c7' : '#fee2e2', borderRadius: 6 }}>
                            <div style={{ fontSize: 14, fontWeight: 700, color: diffColor }}>{diff}</div>
                            <div style={{ fontSize: 9, color: diffColor, textTransform: 'uppercase' }}>{diffLabel}</div>
                          </div>
                        )}
                        {item.cpc !== null && item.cpc !== undefined && item.cpc > 0 && (
                          <div style={{ textAlign: 'center', padding: '4px 10px', backgroundColor: '#fdf4ff', borderRadius: 6 }}>
                            <div style={{ fontSize: 14, fontWeight: 700, color: '#7c3aed' }}>${item.cpc.toFixed(2)}</div>
                            <div style={{ fontSize: 9, color: '#7c3aed', textTransform: 'uppercase' }}>CPC</div>
                          </div>
                        )}
                      </div>
                      {diff !== null && (
                        <div style={{ marginTop: 6, height: 3, backgroundColor: '#e2e8f0', borderRadius: 99 }}>
                          <div style={{ height: '100%', width: `${diff}%`, backgroundColor: diffColor, borderRadius: 99, transition: 'width 0.3s' }} />
                        </div>
                      )}
                    </div>
                  ) : (
                    <div style={{ marginBottom: 10, padding: '6px 10px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 7, fontSize: 11, color: '#94a3b8' }}>
                      No keyword data — run Phase 3 again to enrich
                    </div>
                  )}
                  {item.related_keywords && item.related_keywords.length > 0 && (
                    <div style={{ marginBottom: 8 }}>
                      <div style={{ fontSize: 10, fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>Related</div>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {item.related_keywords.slice(0, 3).map((kw, i) => (
                          <span key={i} style={{ padding: '1px 6px', fontSize: 10, backgroundColor: '#f1f5f9', color: '#475569', borderRadius: 4, border: '1px solid #e2e8f0' }}>{kw}</span>
                        ))}
                        {item.related_keywords.length > 3 && (
                          <span style={{ padding: '1px 6px', fontSize: 10, color: '#94a3b8' }}>+{item.related_keywords.length - 3} more</span>
                        )}
                      </div>
                    </div>
                  )}
                  <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: item.rationale ? 5 : 0 }}>Topic: {item.target_topic}</div>
                  {item.rationale && <p style={{ margin: 0, fontSize: 11, color: '#64748b', lineHeight: 1.4, fontStyle: 'italic' }}>{item.rationale}</p>}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
