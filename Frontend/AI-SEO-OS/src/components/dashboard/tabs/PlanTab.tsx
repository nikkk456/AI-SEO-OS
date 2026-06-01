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
      <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>
        Content plan not yet generated.{' '}
        {websiteId && (
          <button onClick={onRefresh}
            style={{ marginLeft: 8, padding: '6px 12px', fontSize: 13, backgroundColor: 'var(--surface-mute)', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer' }}>
            Refresh
          </button>
        )}
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20, padding: '12px 16px', backgroundColor: 'var(--accent-cyan-bg)', border: '1px solid #bae6fd', borderRadius: 10 }}>
        <span style={{ fontSize: 13, color: 'var(--accent-cyan-text)', fontWeight: 600 }}>{contentPlan.total_items} content briefs</span>
        <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>across {contentPlan.weeks.length} weeks</span>
        <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 'auto' }}>
          {contentPlan.weeks.flatMap(w => w.items).filter(i => i.search_volume).length} / {contentPlan.total_items} items have volume data
        </span>
      </div>

      {contentPlan.weeks.map(week => (
        <div key={week.week_number} style={{ marginBottom: 24 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-default)', marginBottom: 10, padding: '6px 0', borderBottom: '2px solid #e2e8f0' }}>
            Week {week.week_number}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 12 }}>
            {week.items.map(item => {
              const fc = FUNNEL_COLORS[item.target_funnel_stage] ?? FUNNEL_COLORS.TOFU;
              const typeColors: Record<string, string> = { pillar: 'var(--accent-ai-text)', supporting: 'var(--accent-cyan-text)', faq: '#0891b2', comparison: 'var(--accent-warning-text)', case_study: 'var(--accent-success-text)' };
              const diff = item.keyword_difficulty;
              const diffColor = diff === null ? 'var(--text-faint)' : diff <= 30 ? 'var(--accent-success-text)' : diff <= 60 ? 'var(--accent-warning-text)' : 'var(--accent-danger-text)';
              const diffLabel = diff === null ? '—' : diff <= 30 ? 'Easy' : diff <= 60 ? 'Medium' : 'Hard';
              const vol = item.search_volume;
              const volStr = vol === null ? null : vol >= 1000 ? `${(vol / 1000).toFixed(1)}K` : `${vol}`;
              return (
                <div key={item.id} style={{ padding: '14px 16px', backgroundColor: 'var(--surface)', border: '1px solid #e2e8f0', borderRadius: 10, boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-strong)', marginBottom: 10, lineHeight: 1.4 }}>{item.content_title}</div>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 10 }}>
                    <span style={{ padding: '2px 8px', fontSize: 11, color: 'white', backgroundColor: typeColors[item.content_type] ?? 'var(--text-muted)', borderRadius: 99 }}>{item.content_type}</span>
                    <span style={{ padding: '2px 8px', fontSize: 11, backgroundColor: fc.bg, border: `1px solid ${fc.border}`, color: fc.text, borderRadius: 99 }}>{item.target_funnel_stage}</span>
                    <span style={{ padding: '2px 8px', fontSize: 11, backgroundColor: 'var(--surface-mute)', color: 'var(--text-muted)', borderRadius: 99, textTransform: 'capitalize' }}>{item.target_intent}</span>
                  </div>
                  {item.target_keyword ? (
                    <div style={{ marginBottom: 10, padding: '8px 10px', backgroundColor: 'var(--accent-success-bg)', border: '1px solid #bbf7d0', borderRadius: 7 }}>
                      <div style={{ marginBottom: 6 }}>
                        <span style={{ fontSize: 10, fontWeight: 600, color: 'var(--accent-success-text)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Target Keyword</span>
                        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent-success-text)', marginTop: 2 }}>"{item.target_keyword}"</div>
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {volStr && (
                          <div style={{ textAlign: 'center', padding: '4px 10px', backgroundColor: 'var(--accent-info-pill-bg)', borderRadius: 6 }}>
                            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--accent-info-text)' }}>{volStr}</div>
                            <div style={{ fontSize: 9, color: '#3b82f6', textTransform: 'uppercase' }}>searches/mo</div>
                          </div>
                        )}
                        {diff !== null && (
                          <div style={{ textAlign: 'center', padding: '4px 10px', backgroundColor: diff <= 30 ? 'var(--accent-success-pill-bg)' : diff <= 60 ? 'var(--accent-warning-pill-bg)' : 'var(--accent-danger-pill-bg)', borderRadius: 6 }}>
                            <div style={{ fontSize: 14, fontWeight: 700, color: diffColor }}>{diff}</div>
                            <div style={{ fontSize: 9, color: diffColor, textTransform: 'uppercase' }}>{diffLabel}</div>
                          </div>
                        )}
                        {item.cpc !== null && item.cpc !== undefined && item.cpc > 0 && (
                          <div style={{ textAlign: 'center', padding: '4px 10px', backgroundColor: 'var(--accent-fuchsia-bg)', borderRadius: 6 }}>
                            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--accent-ai-text)' }}>${item.cpc.toFixed(2)}</div>
                            <div style={{ fontSize: 9, color: 'var(--accent-ai-text)', textTransform: 'uppercase' }}>CPC</div>
                          </div>
                        )}
                      </div>
                      {diff !== null && (
                        <div style={{ marginTop: 6, height: 3, backgroundColor: 'var(--surface-border)', borderRadius: 99 }}>
                          <div style={{ height: '100%', width: `${diff}%`, backgroundColor: diffColor, borderRadius: 99, transition: 'width 0.3s' }} />
                        </div>
                      )}
                    </div>
                  ) : (
                    <div style={{ marginBottom: 10, padding: '6px 10px', backgroundColor: 'var(--accent-orange-bg)', border: '1px solid #fed7aa', borderRadius: 7, fontSize: 11, color: 'var(--accent-orange-text)' }}>
                      ⚠ No keyword data — DataForSEO may not be connected (see status badge at the top right).
                    </div>
                  )}
                  {item.related_keywords && item.related_keywords.length > 0 && (
                    <div style={{ marginBottom: 8 }}>
                      <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>Related</div>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {item.related_keywords.slice(0, 3).map((kw, i) => (
                          <span key={i} style={{ padding: '1px 6px', fontSize: 10, backgroundColor: 'var(--surface-mute)', color: 'var(--text-default)', borderRadius: 4, border: '1px solid #e2e8f0' }}>{kw}</span>
                        ))}
                        {item.related_keywords.length > 3 && (
                          <span style={{ padding: '1px 6px', fontSize: 10, color: 'var(--text-faint)' }}>+{item.related_keywords.length - 3} more</span>
                        )}
                      </div>
                    </div>
                  )}
                  <div style={{ fontSize: 11, color: 'var(--text-faint)', marginBottom: item.rationale ? 5 : 0 }}>Topic: {item.target_topic}</div>
                  {item.rationale && <p style={{ margin: 0, fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.4, fontStyle: 'italic' }}>{item.rationale}</p>}

                  {/* === Phase 3 Module 12 — AEO/GEO writer brief === */}
                  {(item.aeo_content_format || item.zero_click_risk || (item.schema_to_implement && item.schema_to_implement.length > 0)
                    || item.answer_first_opening_suggestion || (item.faq_questions_to_include && item.faq_questions_to_include.length > 0)
                    || item.author_signal_needed || item.estimated_citability_score_target) && (
                    <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px dashed #e2e8f0' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
                        <span style={{ padding: '2px 7px', fontSize: 9, fontWeight: 700, backgroundColor: 'var(--accent-ai-pill-bg)', color: 'var(--accent-ai-text)', borderRadius: 4 }}>AEO BRIEF</span>
                        {item.aeo_content_format && (
                          <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 600, backgroundColor: 'var(--accent-info-bg)', color: 'var(--accent-info-text)', borderRadius: 5 }}>
                            📝 {item.aeo_content_format.replace(/_/g, ' ')}
                          </span>
                        )}
                        {item.zero_click_risk && (() => {
                          const zc = item.zero_click_risk;
                          const zcStyle = zc === 'high' ? { bg: 'var(--accent-danger-bg)', text: 'var(--accent-danger-text)' }
                            : zc === 'medium' ? { bg: 'var(--accent-warning-bg)', text: 'var(--accent-warning-text)' }
                            : { bg: 'var(--accent-success-bg)', text: 'var(--accent-success-text)' };
                          return (
                            <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', backgroundColor: zcStyle.bg, color: zcStyle.text, borderRadius: 99 }}>
                              {zc} zero-click
                            </span>
                          );
                        })()}
                        {item.estimated_citability_score_target != null && (
                          <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, backgroundColor: 'var(--accent-success-bg)', color: 'var(--accent-success-text)', border: '1px solid #bbf7d0', borderRadius: 99 }}>
                            🎯 target {item.estimated_citability_score_target}/100
                          </span>
                        )}
                        {(item.schema_to_implement ?? []).map(s => (
                          <span key={s} style={{ padding: '2px 8px', fontSize: 10, fontWeight: 600, backgroundColor: 'var(--accent-teal-bg)', color: 'var(--accent-teal-text)', border: '1px solid #99f6e4', borderRadius: 5, fontFamily: 'monospace' }}>
                            {s}
                          </span>
                        ))}
                      </div>

                      {item.answer_first_opening_suggestion && (
                        <div style={{ marginBottom: 8, padding: '8px 10px', backgroundColor: 'var(--accent-ai-bg)', border: '1px solid #e0e7ff', borderRadius: 6 }}>
                          <div style={{ fontSize: 9, fontWeight: 700, color: 'var(--accent-ai-text)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>
                            ⚡ Answer-First Opening
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-default)', lineHeight: 1.5, fontStyle: 'italic' }}>
                            "{item.answer_first_opening_suggestion}"
                          </div>
                        </div>
                      )}

                      {item.faq_questions_to_include && item.faq_questions_to_include.length > 0 && (
                        <div style={{ marginBottom: 8 }}>
                          <div style={{ fontSize: 9, fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>
                            ❓ FAQ Questions to Include ({item.faq_questions_to_include.length})
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                            {item.faq_questions_to_include.map((qa, idx) => (
                              <div key={idx} style={{ padding: '6px 9px', backgroundColor: 'var(--surface-soft)', borderRadius: 5, fontSize: 11 }}>
                                <div style={{ fontWeight: 700, color: 'var(--text-strong)', marginBottom: 2 }}>Q: {qa.question}</div>
                                <div style={{ color: 'var(--text-default)', lineHeight: 1.4 }}>A: {qa.answer}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {item.author_signal_needed && (
                        <div style={{ padding: '6px 10px', backgroundColor: 'var(--accent-orange-bg)', border: '1px solid #fed7aa', borderRadius: 5 }}>
                          <div style={{ fontSize: 11, color: 'var(--accent-orange-text)', lineHeight: 1.45 }}>
                            <span style={{ fontWeight: 700, marginRight: 4 }}>✍️ AUTHOR NEEDED:</span>
                            {item.author_signal_reason || 'Strong author byline required for E-E-A-T.'}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
