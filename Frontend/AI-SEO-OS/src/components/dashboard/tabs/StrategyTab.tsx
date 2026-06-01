import type { SeoStrategyData } from '../../../lib/api';
import { Phase3Empty } from '../Phase3Empty';
import { FUNNEL_COLORS, PRIORITY_COLORS, REC_TYPE_COLORS } from '../../../lib/constants';

interface Props {
  strategy: SeoStrategyData | null;
  phase3HasData: boolean;
  phase3Loading: boolean;
  onRunPhase3: () => void;
  onRefresh: () => void;
  websiteId: string | null;
}

export function StrategyTab({ strategy, phase3HasData, phase3Loading, onRunPhase3, onRefresh, websiteId }: Props) {
  if (!phase3HasData) {
    return <Phase3Empty onRun={onRunPhase3} loading={phase3Loading} canRefresh={false} onRefresh={onRefresh} />;
  }

  if (!strategy || (strategy.total_recommendations === 0 && !strategy.business_deep_dive)) {
    return (
      <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>
        Strategy not yet generated.{' '}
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-strong)' }}>1-Month SEO Strategy</div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>{strategy.total_recommendations} blog recommendations — powered by GPT-4o + live web intelligence</div>
        </div>
        {websiteId && (
          <button onClick={onRefresh}
            style={{ padding: '7px 16px', fontSize: 13, backgroundColor: 'transparent', color: '#2563eb', border: '1px solid #bfdbfe', borderRadius: 8, cursor: 'pointer' }}>
            Refresh
          </button>
        )}
      </div>

      {/* Executive Summary */}
      {strategy.strategic_summary && (
        <div style={{ padding: '18px 22px', background: 'linear-gradient(135deg, #1e3a5f 0%, #1e40af 100%)', borderRadius: 12, color: 'white' }}>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 8, opacity: 0.65 }}>Executive Summary</div>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.65, color: '#e0f2fe' }}>{strategy.strategic_summary}</p>
          {strategy.focus_areas && strategy.focus_areas.length > 0 && (
            <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              {strategy.focus_areas.map((area, i) => (
                <span key={i} style={{ padding: '3px 10px', fontSize: 11, backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 99, color: 'var(--accent-info-border)' }}>{area}</span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* === Phase 3 Module 11 — Recommended Monthly Content Mix === */}
      {strategy.recommended_monthly_mix && (
        <div style={{ padding: '18px 22px', backgroundColor: 'var(--accent-ai-bg)', border: '1px solid #e0e7ff', borderRadius: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-strong)' }}>Recommended Monthly Content Mix</span>
            <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, backgroundColor: 'var(--accent-ai-pill-bg)', color: 'var(--accent-ai-text)', borderRadius: 99 }}>AI</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: strategy.recommended_monthly_mix.mix_reasoning ? 14 : 0 }}>
            {[
              { label: 'Citation-Optimised', value: strategy.recommended_monthly_mix.citation_optimised_content, color: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)', border: 'var(--accent-success-border)', emoji: '🤖' },
              { label: 'Click-Protected',    value: strategy.recommended_monthly_mix.click_protected_content,    color: 'var(--accent-info-text)', bg: 'var(--accent-info-bg)', border: 'var(--accent-info-border)', emoji: '👆' },
              { label: 'Conversion',         value: strategy.recommended_monthly_mix.conversion_content,         color: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)', emoji: '💰' },
            ].map(b => (
              <div key={b.label} style={{ padding: '14px 16px', backgroundColor: b.bg, border: `1.5px solid ${b.border}`, borderRadius: 10, textAlign: 'center' }}>
                <div style={{ fontSize: 22, marginBottom: 4 }}>{b.emoji}</div>
                <div style={{ fontSize: 26, fontWeight: 800, color: b.color, lineHeight: 1 }}>{b.value}</div>
                <div style={{ fontSize: 11, color: 'var(--text-default)', marginTop: 6, fontWeight: 600 }}>{b.label}</div>
              </div>
            ))}
          </div>
          {strategy.recommended_monthly_mix.mix_reasoning && (
            <div style={{ padding: '10px 14px', backgroundColor: 'var(--surface)', border: '1px solid #e0e7ff', borderRadius: 7, fontSize: 13, color: 'var(--text-default)', lineHeight: 1.55 }}>
              {strategy.recommended_monthly_mix.mix_reasoning}
            </div>
          )}
        </div>
      )}

      {/* Business Deep Dive + Industry Analysis */}
      {(strategy.business_deep_dive || strategy.industry_analysis) && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          {strategy.business_deep_dive && (
            <div style={{ padding: 18, backgroundColor: 'var(--surface)', border: '1px solid #e2e8f0', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                <span style={{ fontSize: 18 }}>🏢</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-strong)' }}>Business Deep Dive</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>Business Model</div>
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--text-default)', lineHeight: 1.55 }}>{strategy.business_deep_dive.business_model_summary}</p>
                </div>
                <div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>Core Value Proposition</div>
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--text-default)', lineHeight: 1.55 }}>{strategy.business_deep_dive.core_value_proposition}</p>
                </div>
                <div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>Competitive Position</div>
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--text-default)', lineHeight: 1.55 }}>{strategy.business_deep_dive.competitive_position}</p>
                </div>
              </div>
            </div>
          )}
          {strategy.industry_analysis && (
            <div style={{ padding: 18, backgroundColor: 'var(--surface)', border: '1px solid #e2e8f0', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                <span style={{ fontSize: 18 }}>📊</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-strong)' }}>Industry Analysis</span>
              </div>
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-strong)', marginBottom: 6 }}>{strategy.industry_analysis.industry_name}</div>
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  <span style={{ padding: '2px 7px', fontSize: 10, backgroundColor: 'var(--accent-cyan-bg)', border: '1px solid #bae6fd', color: 'var(--accent-cyan-text)', borderRadius: 99 }}>{strategy.industry_analysis.market_maturity}</span>
                  <span style={{
                    padding: '2px 7px', fontSize: 10, borderRadius: 99,
                    backgroundColor: strategy.industry_analysis.competitive_intensity === 'high' ? 'var(--accent-danger-bg)' : strategy.industry_analysis.competitive_intensity === 'medium' ? 'var(--accent-warning-bg)' : 'var(--accent-success-bg)',
                    border: `1px solid ${strategy.industry_analysis.competitive_intensity === 'high' ? 'var(--accent-danger-border)' : strategy.industry_analysis.competitive_intensity === 'medium' ? '#fef08a' : 'var(--accent-success-border)'}`,
                    color: strategy.industry_analysis.competitive_intensity === 'high' ? 'var(--accent-danger-text)' : strategy.industry_analysis.competitive_intensity === 'medium' ? '#854d0e' : 'var(--accent-success-text)',
                  }}>{strategy.industry_analysis.competitive_intensity} competition</span>
                </div>
              </div>
              {strategy.industry_analysis.key_trends && strategy.industry_analysis.key_trends.length > 0 && (
                <div style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 5 }}>Key Trends</div>
                  {strategy.industry_analysis.key_trends.slice(0, 4).map((trend, i) => (
                    <div key={i} style={{ fontSize: 11, color: 'var(--text-default)', marginBottom: 3, paddingLeft: 14, position: 'relative' }}>
                      <span style={{ position: 'absolute', left: 0, color: 'var(--accent-cyan-text)' }}>→</span>{trend}
                    </div>
                  ))}
                </div>
              )}
              {strategy.industry_analysis.best_content_formats && strategy.industry_analysis.best_content_formats.length > 0 && (
                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 5 }}>Best Content Formats</div>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {strategy.industry_analysis.best_content_formats.map((fmt, i) => (
                      <span key={i} style={{ padding: '1px 6px', fontSize: 10, backgroundColor: 'var(--surface-mute)', color: 'var(--text-default)', borderRadius: 4, border: '1px solid #e2e8f0' }}>{fmt}</span>
                    ))}
                  </div>
                </div>
              )}
              {strategy.industry_analysis.ideal_content_style && (
                <div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>Ideal Style</div>
                  <p style={{ margin: 0, fontSize: 11, color: 'var(--text-default)', lineHeight: 1.5 }}>{strategy.industry_analysis.ideal_content_style}</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Audience Personas */}
      {strategy.audience_personas && strategy.audience_personas.length > 0 && (
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-strong)', marginBottom: 14 }}>
            <span style={{ marginRight: 8 }}>👥</span>Audience Personas ({strategy.audience_personas.length})
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 14 }}>
            {strategy.audience_personas.map((persona, pi) => {
              const sizeColors: Record<string, { bg: string; border: string; text: string }> = {
                primary:   { bg: 'var(--accent-cyan-bg)', border: '#bae6fd', text: 'var(--accent-cyan-text)' },
                secondary: { bg: '#faf5ff', border: '#e9d5ff', text: 'var(--accent-ai-text)' },
                niche:     { bg: '#faf5ff', border: '#e9d5ff', text: 'var(--accent-ai-text)' },
              };
              const sc = sizeColors[persona.segment_size] ?? sizeColors.secondary;
              const ecColors: Record<string, string> = {
                elite: 'var(--accent-ai-text)', upper_middle: 'var(--accent-cyan-text)', middle: 'var(--accent-success-text)', mass_market: 'var(--accent-warning-text)',
              };
              const ecColor = ecColors[persona.economic_class] ?? 'var(--text-muted)';
              return (
                <div key={pi} style={{ backgroundColor: 'var(--surface)', border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                  <div style={{ padding: '14px 18px', background: 'linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)', borderBottom: '1px solid #e2e8f0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-strong)' }}>{persona.persona_name}</div>
                      <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, backgroundColor: sc.bg, border: `1px solid ${sc.border}`, color: sc.text, borderRadius: 99, flexShrink: 0, marginLeft: 8 }}>{persona.segment_size}</span>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>{persona.segment_name}</div>
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 8 }}>
                      <span style={{ padding: '2px 7px', fontSize: 10, color: ecColor, backgroundColor: 'var(--surface-soft)', border: '1px solid #e2e8f0', borderRadius: 99 }}>{persona.economic_class?.replace(/_/g, ' ')}</span>
                      {persona.age_range && <span style={{ padding: '2px 7px', fontSize: 10, color: 'var(--text-default)', backgroundColor: 'var(--surface-soft)', border: '1px solid #e2e8f0', borderRadius: 99 }}>{persona.age_range}</span>}
                      {persona.content_preference && <span style={{ padding: '2px 7px', fontSize: 10, color: 'var(--text-default)', backgroundColor: 'var(--surface-soft)', border: '1px solid #e2e8f0', borderRadius: 99 }}>{persona.content_preference?.replace(/_/g, ' ')}</span>}
                    </div>
                  </div>
                  <div style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {(persona.occupation || persona.location_profile) && (
                      <div style={{ padding: '8px 10px', backgroundColor: 'var(--surface-soft)', borderRadius: 8, borderLeft: '3px solid #94a3b8' }}>
                        {persona.occupation && <div style={{ fontSize: 11, color: 'var(--text-default)', marginBottom: 2 }}><strong>Who:</strong> {persona.occupation}</div>}
                        {persona.location_profile && <div style={{ fontSize: 11, color: 'var(--text-default)' }}><strong>Where:</strong> {persona.location_profile}</div>}
                      </div>
                    )}
                    {persona.identity_motivations && persona.identity_motivations.length > 0 && (
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 700, color: '#2563eb', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 5 }}>Identity Motivations</div>
                        {persona.identity_motivations.map((m, i) => (
                          <div key={i} style={{ fontSize: 11, color: '#1e3a5f', marginBottom: 3, paddingLeft: 12, position: 'relative', lineHeight: 1.45 }}>
                            <span style={{ position: 'absolute', left: 0, color: '#2563eb' }}>•</span>{m}
                          </div>
                        ))}
                      </div>
                    )}
                    {persona.emotional_triggers && persona.emotional_triggers.length > 0 && (
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent-danger-text)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 5 }}>Emotional Triggers</div>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {persona.emotional_triggers.map((t, i) => (
                            <span key={i} style={{ padding: '2px 7px', fontSize: 10, backgroundColor: 'var(--accent-danger-bg)', border: '1px solid #fecaca', color: 'var(--accent-danger-text)', borderRadius: 99 }}>{t}</span>
                          ))}
                        </div>
                      </div>
                    )}
                    {persona.real_pain_points && persona.real_pain_points.length > 0 && (
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent-ai-text)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 5 }}>Real Pain Points</div>
                        {persona.real_pain_points.map((pp, i) => (
                          <div key={i} style={{ fontSize: 11, color: 'var(--text-default)', marginBottom: 3, paddingLeft: 12, position: 'relative', lineHeight: 1.45 }}>
                            <span style={{ position: 'absolute', left: 0, color: 'var(--accent-ai-text)' }}>!</span>{pp}
                          </div>
                        ))}
                      </div>
                    )}
                    {persona.trust_signals && persona.trust_signals.length > 0 && (
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 5 }}>Trust Signals</div>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {persona.trust_signals.map((ts, i) => (
                            <span key={i} style={{ padding: '1px 6px', fontSize: 10, backgroundColor: 'var(--accent-success-bg)', color: 'var(--accent-success-text)', borderRadius: 4, border: '1px solid #bbf7d0' }}>{ts}</span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* News + Calendar 2-col */}
      {((strategy.news_insights && strategy.news_insights.length > 0) || (strategy.calendar_opportunities && strategy.calendar_opportunities.length > 0)) && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          {strategy.news_insights && strategy.news_insights.length > 0 && (
            <div style={{ padding: 18, backgroundColor: 'var(--surface)', border: '1px solid #e2e8f0', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                <span style={{ fontSize: 18 }}>📰</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-strong)' }}>News Insights</span>
                <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-faint)' }}>{strategy.news_insights.length} signals</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {strategy.news_insights.map((ni, i) => (
                  <div key={i} style={{ padding: '10px 12px', backgroundColor: 'var(--accent-cyan-bg)', borderRadius: 8, borderLeft: '3px solid #0ea5e9' }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-strong)', marginBottom: 4, lineHeight: 1.4 }}>{ni.headline}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 6, lineHeight: 1.4 }}>{ni.relevance_to_business}</div>
                    <div style={{ padding: '4px 8px', backgroundColor: '#e0f2fe', borderRadius: 6, fontSize: 11, color: 'var(--accent-cyan-text)', lineHeight: 1.4 }}>
                      Content idea: {ni.content_opportunity}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {strategy.calendar_opportunities && strategy.calendar_opportunities.length > 0 && (
            <div style={{ padding: 18, backgroundColor: 'var(--surface)', border: '1px solid #e2e8f0', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                <span style={{ fontSize: 18 }}>📅</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-strong)' }}>Calendar Opportunities</span>
                <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-faint)' }}>{strategy.calendar_opportunities.length} events</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {strategy.calendar_opportunities.map((co, i) => {
                  const urgColor = co.urgency === 'high' ? 'var(--accent-danger-text)' : co.urgency === 'medium' ? '#d97706' : 'var(--text-muted)';
                  const fColor = FUNNEL_COLORS[co.funnel_stage] ?? FUNNEL_COLORS.TOFU;
                  return (
                    <div key={i} style={{ padding: '10px 12px', backgroundColor: '#faf5ff', borderRadius: 8, borderLeft: '3px solid #8b5cf6' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 3 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-strong)', lineHeight: 1.4 }}>{co.event}</div>
                        <span style={{ fontSize: 10, color: urgColor, fontWeight: 700, marginLeft: 8, flexShrink: 0, textTransform: 'uppercase' }}>{co.urgency}</span>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--accent-ai-text)', marginBottom: 6 }}>{co.date}</div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                        <span style={{ padding: '1px 6px', fontSize: 10, backgroundColor: fColor.bg, border: `1px solid ${fColor.border}`, color: fColor.text, borderRadius: 99, flexShrink: 0 }}>{co.funnel_stage}</span>
                        <span style={{ fontSize: 11, color: 'var(--text-default)', lineHeight: 1.4 }}>{co.content_angle}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Funnel Distribution */}
      {strategy.funnel_distribution && (
        <div style={{ padding: 20, backgroundColor: 'var(--surface)', border: '1px solid #e2e8f0', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-strong)', marginBottom: 16 }}>Content Funnel Distribution — This Month</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 14 }}>
            {([
              { label: 'TOFU', count: strategy.funnel_distribution.tofu, colors: FUNNEL_COLORS.TOFU, desc: 'Top of Funnel — Awareness' },
              { label: 'MOFU', count: strategy.funnel_distribution.mofu, colors: FUNNEL_COLORS.MOFU, desc: 'Middle of Funnel — Consideration' },
              { label: 'BOFU', count: strategy.funnel_distribution.bofu, colors: FUNNEL_COLORS.BOFU, desc: 'Bottom of Funnel — Decision' },
            ] as const).map(({ label, count, colors, desc }) => (
              <div key={label} style={{ padding: '18px 16px', backgroundColor: colors.bg, border: `1px solid ${colors.border}`, borderRadius: 10, textAlign: 'center' }}>
                <div style={{ fontSize: 36, fontWeight: 800, color: colors.text, lineHeight: 1 }}>{count}</div>
                <div style={{ fontSize: 14, fontWeight: 700, color: colors.text, marginTop: 4, marginBottom: 2 }}>{label}</div>
                <div style={{ fontSize: 10, color: colors.text, opacity: 0.7, marginBottom: 10 }}>{desc}</div>
                <div style={{ height: 4, backgroundColor: colors.border, borderRadius: 99 }}>
                  <div style={{ height: '100%', width: `${(count / 8) * 100}%`, backgroundColor: colors.text, borderRadius: 99 }} />
                </div>
              </div>
            ))}
          </div>
          <div style={{ padding: '10px 14px', backgroundColor: 'var(--surface-soft)', borderRadius: 8, fontSize: 12, color: 'var(--text-default)', lineHeight: 1.6, borderLeft: '3px solid #e2e8f0', fontStyle: 'italic' }}>
            {strategy.funnel_distribution.reasoning}
          </div>
        </div>
      )}

      {/* Blog Recommendations */}
      {strategy.recommendations && strategy.recommendations.length > 0 && (
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-strong)', marginBottom: 14 }}>
            {strategy.recommendations.length} Blog Recommendations for This Month
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 14 }}>
            {strategy.recommendations.map((rec, i) => {
              const pc = PRIORITY_COLORS[rec.priority] ?? PRIORITY_COLORS.low;
              const typeColor = REC_TYPE_COLORS[rec.type] ?? 'var(--text-muted)';
              const p = rec.payload ?? {};
              const funnelStage = p['funnel_stage'] as string | undefined;
              const fColor = funnelStage ? (FUNNEL_COLORS[funnelStage] ?? FUNNEL_COLORS.TOFU) : null;
              const newsHook = p['news_hook'] as string | null | undefined;
              const eventHook = p['event_hook'] as string | null | undefined;
              const audienceFit = p['target_audience_fit'] as string | undefined;
              const estimatedImpact = p['estimated_impact'] as string | undefined;
              const blogNumber = p['blog_number'] as number | undefined;
              const targetSegment = p['target_segment'] as string | undefined;
              const urgency = p['urgency'] as string | undefined;
              const urgencyStyle = urgency === 'publish_now'
                ? { borderLeft: '3px solid #dc2626', bg: 'var(--accent-danger-bg)', badge: { bg: 'var(--accent-danger-text)', text: 'white', label: 'Publish Now' } }
                : urgency === 'this_month'
                ? { borderLeft: '3px solid #d97706', bg: 'var(--surface)', badge: { bg: 'var(--accent-warning-pill-bg)', text: 'var(--accent-warning-text)', label: 'This Month' } }
                : { borderLeft: '3px solid #e2e8f0', bg: 'var(--surface)', badge: { bg: 'var(--surface-mute)', text: 'var(--text-muted)', label: 'Evergreen' } };
              return (
                <div key={rec.id} style={{ padding: '16px 18px', backgroundColor: urgencyStyle.bg, border: '1px solid #e2e8f0', borderLeft: urgencyStyle.borderLeft, borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                  <div style={{ display: 'flex', gap: 6, marginBottom: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ width: 24, height: 24, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'var(--surface-mute)', borderRadius: 6, fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', flexShrink: 0 }}>#{blogNumber ?? i + 1}</span>
                    {urgency && <span style={{ padding: '2px 8px', fontSize: 11, fontWeight: 700, backgroundColor: urgencyStyle.badge.bg, color: urgencyStyle.badge.text, borderRadius: 99 }}>{urgencyStyle.badge.label}</span>}
                    {fColor && funnelStage && <span style={{ padding: '2px 8px', fontSize: 11, backgroundColor: fColor.bg, border: `1px solid ${fColor.border}`, color: fColor.text, borderRadius: 99 }}>{funnelStage}</span>}
                    <span style={{ padding: '2px 8px', fontSize: 11, color: 'white', backgroundColor: typeColor, borderRadius: 99 }}>{rec.type.replace(/_/g, ' ')}</span>
                    <span style={{ padding: '2px 8px', fontSize: 11, backgroundColor: pc.bg, border: `1px solid ${pc.border}`, color: pc.text, borderRadius: 99, textTransform: 'capitalize' }}>{rec.priority}</span>
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-strong)', marginBottom: 6, lineHeight: 1.4 }}>{rec.title}</div>
                  {targetSegment && (
                    <div style={{ marginBottom: 8, fontSize: 11, color: 'var(--accent-cyan-text)', backgroundColor: 'var(--accent-cyan-bg)', border: '1px solid #bae6fd', borderRadius: 6, padding: '3px 8px', display: 'inline-block' }}>
                      For: {targetSegment}
                    </div>
                  )}
                  {rec.description && <p style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--text-default)', lineHeight: 1.55 }}>{rec.description}</p>}
                  {newsHook && (
                    <div style={{ marginBottom: 8, padding: '6px 10px', backgroundColor: 'var(--accent-cyan-bg)', border: '1px solid #bae6fd', borderRadius: 7, display: 'flex', gap: 6 }}>
                      <span style={{ fontSize: 12, flexShrink: 0 }}>📰</span>
                      <span style={{ fontSize: 11, color: 'var(--accent-cyan-text)', lineHeight: 1.4 }}>{newsHook}</span>
                    </div>
                  )}
                  {eventHook && (
                    <div style={{ marginBottom: 8, padding: '6px 10px', backgroundColor: '#faf5ff', border: '1px solid #e9d5ff', borderRadius: 7, display: 'flex', gap: 6 }}>
                      <span style={{ fontSize: 12, flexShrink: 0 }}>📅</span>
                      <span style={{ fontSize: 11, color: 'var(--accent-ai-text)', lineHeight: 1.4 }}>{eventHook}</span>
                    </div>
                  )}
                  {(audienceFit || estimatedImpact) && (
                    <div style={{ display: 'grid', gridTemplateColumns: audienceFit && estimatedImpact ? '1fr 1fr' : '1fr', gap: 8, marginTop: 4 }}>
                      {audienceFit && (
                        <div style={{ padding: '8px 10px', backgroundColor: 'var(--accent-cyan-bg)', borderRadius: 7 }}>
                          <div style={{ fontSize: 9, fontWeight: 700, color: 'var(--accent-cyan-text)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 3 }}>Audience Fit</div>
                          <div style={{ fontSize: 11, color: 'var(--accent-cyan-text)', lineHeight: 1.45 }}>{audienceFit}</div>
                        </div>
                      )}
                      {estimatedImpact && (
                        <div style={{ padding: '8px 10px', backgroundColor: 'var(--accent-success-bg)', borderRadius: 7 }}>
                          <div style={{ fontSize: 9, fontWeight: 700, color: 'var(--accent-success-text)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 3 }}>Estimated Impact</div>
                          <div style={{ fontSize: 11, color: 'var(--accent-success-text)', lineHeight: 1.45 }}>{estimatedImpact}</div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* === Phase 3 Module 11 — AEO badges + reason === */}
                  {(rec.zero_click_risk || rec.content_format || rec.citation_vs_clicks || (rec.schema_to_implement && rec.schema_to_implement.length > 0)) && (
                    <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px dashed #e2e8f0' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, flexWrap: 'wrap' }}>
                        <span style={{ padding: '2px 7px', fontSize: 9, fontWeight: 700, backgroundColor: 'var(--accent-ai-pill-bg)', color: 'var(--accent-ai-text)', borderRadius: 4 }}>AEO</span>
                        {rec.zero_click_risk && (() => {
                          const zc = rec.zero_click_risk;
                          const zcStyle = zc === 'high' ? { bg: 'var(--accent-danger-bg)', text: 'var(--accent-danger-text)' }
                            : zc === 'medium' ? { bg: 'var(--accent-warning-bg)', text: 'var(--accent-warning-text)' }
                            : { bg: 'var(--accent-success-bg)', text: 'var(--accent-success-text)' };
                          return (
                            <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', backgroundColor: zcStyle.bg, color: zcStyle.text, borderRadius: 99 }}>
                              {zc} zero-click
                            </span>
                          );
                        })()}
                        {rec.content_format && (
                          <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 600, backgroundColor: 'var(--accent-info-bg)', color: 'var(--accent-info-text)', borderRadius: 5 }}>
                            📝 {rec.content_format}
                          </span>
                        )}
                        {rec.citation_vs_clicks && (
                          <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 600,
                            backgroundColor: rec.citation_vs_clicks === 'optimise_for_citation' ? 'var(--accent-success-pill-bg)' : rec.citation_vs_clicks === 'optimise_for_clicks' ? 'var(--accent-info-pill-bg)' : 'var(--accent-ai-pill-bg)',
                            color: rec.citation_vs_clicks === 'optimise_for_citation' ? 'var(--accent-success-text)' : rec.citation_vs_clicks === 'optimise_for_clicks' ? 'var(--accent-info-text)' : 'var(--accent-ai-text)',
                            borderRadius: 5 }}>
                            🎯 {rec.citation_vs_clicks.replace(/_/g, ' ')}
                          </span>
                        )}
                        {(rec.schema_to_implement ?? []).map(s => (
                          <span key={s} style={{ padding: '2px 8px', fontSize: 10, fontWeight: 600, backgroundColor: 'var(--accent-teal-bg)', color: 'var(--accent-teal-text)', border: '1px solid #99f6e4', borderRadius: 5, fontFamily: 'monospace' }}>
                            {s}
                          </span>
                        ))}
                      </div>
                      {rec.zero_click_risk === 'high' && rec.recommended_angle && (
                        <div style={{ marginTop: 4, padding: '6px 10px', backgroundColor: 'var(--accent-orange-bg)', border: '1px solid #fed7aa', borderRadius: 6, fontSize: 11, color: 'var(--accent-orange-text)', lineHeight: 1.45 }}>
                          <span style={{ fontWeight: 700, marginRight: 4 }}>ANGLE:</span>
                          {rec.recommended_angle}
                        </div>
                      )}
                      {rec.zero_click_risk_reason && (
                        <div style={{ marginTop: 4, fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.45, fontStyle: 'italic' }}>
                          {rec.zero_click_risk_reason}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
