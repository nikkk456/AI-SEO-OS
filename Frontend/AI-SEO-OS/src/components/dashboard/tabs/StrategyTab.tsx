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
      <div style={{ padding: 32, textAlign: 'center', color: '#64748b' }}>
        Strategy not yet generated.{' '}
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 700, color: '#1e293b' }}>1-Month SEO Strategy</div>
          <div style={{ fontSize: 13, color: '#64748b', marginTop: 2 }}>{strategy.total_recommendations} blog recommendations — powered by GPT-4o + live web intelligence</div>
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
                <span key={i} style={{ padding: '3px 10px', fontSize: 11, backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 99, color: '#bfdbfe' }}>{area}</span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Business Deep Dive + Industry Analysis */}
      {(strategy.business_deep_dive || strategy.industry_analysis) && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          {strategy.business_deep_dive && (
            <div style={{ padding: 18, backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                <span style={{ fontSize: 18 }}>🏢</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>Business Deep Dive</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>Business Model</div>
                  <p style={{ margin: 0, fontSize: 12, color: '#475569', lineHeight: 1.55 }}>{strategy.business_deep_dive.business_model_summary}</p>
                </div>
                <div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>Core Value Proposition</div>
                  <p style={{ margin: 0, fontSize: 12, color: '#475569', lineHeight: 1.55 }}>{strategy.business_deep_dive.core_value_proposition}</p>
                </div>
                <div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>Competitive Position</div>
                  <p style={{ margin: 0, fontSize: 12, color: '#475569', lineHeight: 1.55 }}>{strategy.business_deep_dive.competitive_position}</p>
                </div>
              </div>
            </div>
          )}
          {strategy.industry_analysis && (
            <div style={{ padding: 18, backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                <span style={{ fontSize: 18 }}>📊</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>Industry Analysis</span>
              </div>
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#1e293b', marginBottom: 6 }}>{strategy.industry_analysis.industry_name}</div>
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  <span style={{ padding: '2px 7px', fontSize: 10, backgroundColor: '#f0f9ff', border: '1px solid #bae6fd', color: '#0369a1', borderRadius: 99 }}>{strategy.industry_analysis.market_maturity}</span>
                  <span style={{
                    padding: '2px 7px', fontSize: 10, borderRadius: 99,
                    backgroundColor: strategy.industry_analysis.competitive_intensity === 'high' ? '#fef2f2' : strategy.industry_analysis.competitive_intensity === 'medium' ? '#fefce8' : '#f0fdf4',
                    border: `1px solid ${strategy.industry_analysis.competitive_intensity === 'high' ? '#fecaca' : strategy.industry_analysis.competitive_intensity === 'medium' ? '#fef08a' : '#bbf7d0'}`,
                    color: strategy.industry_analysis.competitive_intensity === 'high' ? '#b91c1c' : strategy.industry_analysis.competitive_intensity === 'medium' ? '#854d0e' : '#15803d',
                  }}>{strategy.industry_analysis.competitive_intensity} competition</span>
                </div>
              </div>
              {strategy.industry_analysis.key_trends && strategy.industry_analysis.key_trends.length > 0 && (
                <div style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 5 }}>Key Trends</div>
                  {strategy.industry_analysis.key_trends.slice(0, 4).map((trend, i) => (
                    <div key={i} style={{ fontSize: 11, color: '#475569', marginBottom: 3, paddingLeft: 14, position: 'relative' }}>
                      <span style={{ position: 'absolute', left: 0, color: '#0369a1' }}>→</span>{trend}
                    </div>
                  ))}
                </div>
              )}
              {strategy.industry_analysis.best_content_formats && strategy.industry_analysis.best_content_formats.length > 0 && (
                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 5 }}>Best Content Formats</div>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {strategy.industry_analysis.best_content_formats.map((fmt, i) => (
                      <span key={i} style={{ padding: '1px 6px', fontSize: 10, backgroundColor: '#f1f5f9', color: '#475569', borderRadius: 4, border: '1px solid #e2e8f0' }}>{fmt}</span>
                    ))}
                  </div>
                </div>
              )}
              {strategy.industry_analysis.ideal_content_style && (
                <div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>Ideal Style</div>
                  <p style={{ margin: 0, fontSize: 11, color: '#475569', lineHeight: 1.5 }}>{strategy.industry_analysis.ideal_content_style}</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Audience Personas */}
      {strategy.audience_personas && strategy.audience_personas.length > 0 && (
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#1e293b', marginBottom: 14 }}>
            <span style={{ marginRight: 8 }}>👥</span>Audience Personas ({strategy.audience_personas.length})
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 14 }}>
            {strategy.audience_personas.map((persona, pi) => {
              const sizeColors: Record<string, { bg: string; border: string; text: string }> = {
                primary:   { bg: '#f0f9ff', border: '#bae6fd', text: '#0369a1' },
                secondary: { bg: '#faf5ff', border: '#e9d5ff', text: '#7e22ce' },
                niche:     { bg: '#faf5ff', border: '#e9d5ff', text: '#7e22ce' },
              };
              const sc = sizeColors[persona.segment_size] ?? sizeColors.secondary;
              const ecColors: Record<string, string> = {
                elite: '#7c3aed', upper_middle: '#0369a1', middle: '#15803d', mass_market: '#b45309',
              };
              const ecColor = ecColors[persona.economic_class] ?? '#64748b';
              return (
                <div key={pi} style={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                  <div style={{ padding: '14px 18px', background: 'linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)', borderBottom: '1px solid #e2e8f0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>{persona.persona_name}</div>
                      <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, backgroundColor: sc.bg, border: `1px solid ${sc.border}`, color: sc.text, borderRadius: 99, flexShrink: 0, marginLeft: 8 }}>{persona.segment_size}</span>
                    </div>
                    <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>{persona.segment_name}</div>
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 8 }}>
                      <span style={{ padding: '2px 7px', fontSize: 10, color: ecColor, backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 99 }}>{persona.economic_class?.replace(/_/g, ' ')}</span>
                      {persona.age_range && <span style={{ padding: '2px 7px', fontSize: 10, color: '#475569', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 99 }}>{persona.age_range}</span>}
                      {persona.content_preference && <span style={{ padding: '2px 7px', fontSize: 10, color: '#475569', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 99 }}>{persona.content_preference?.replace(/_/g, ' ')}</span>}
                    </div>
                  </div>
                  <div style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {(persona.occupation || persona.location_profile) && (
                      <div style={{ padding: '8px 10px', backgroundColor: '#f8fafc', borderRadius: 8, borderLeft: '3px solid #94a3b8' }}>
                        {persona.occupation && <div style={{ fontSize: 11, color: '#475569', marginBottom: 2 }}><strong>Who:</strong> {persona.occupation}</div>}
                        {persona.location_profile && <div style={{ fontSize: 11, color: '#475569' }}><strong>Where:</strong> {persona.location_profile}</div>}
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
                        <div style={{ fontSize: 10, fontWeight: 700, color: '#dc2626', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 5 }}>Emotional Triggers</div>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {persona.emotional_triggers.map((t, i) => (
                            <span key={i} style={{ padding: '2px 7px', fontSize: 10, backgroundColor: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', borderRadius: 99 }}>{t}</span>
                          ))}
                        </div>
                      </div>
                    )}
                    {persona.real_pain_points && persona.real_pain_points.length > 0 && (
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 700, color: '#7c3aed', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 5 }}>Real Pain Points</div>
                        {persona.real_pain_points.map((pp, i) => (
                          <div key={i} style={{ fontSize: 11, color: '#475569', marginBottom: 3, paddingLeft: 12, position: 'relative', lineHeight: 1.45 }}>
                            <span style={{ position: 'absolute', left: 0, color: '#7c3aed' }}>!</span>{pp}
                          </div>
                        ))}
                      </div>
                    )}
                    {persona.trust_signals && persona.trust_signals.length > 0 && (
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 5 }}>Trust Signals</div>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {persona.trust_signals.map((ts, i) => (
                            <span key={i} style={{ padding: '1px 6px', fontSize: 10, backgroundColor: '#f0fdf4', color: '#15803d', borderRadius: 4, border: '1px solid #bbf7d0' }}>{ts}</span>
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
            <div style={{ padding: 18, backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                <span style={{ fontSize: 18 }}>📰</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>News Insights</span>
                <span style={{ marginLeft: 'auto', fontSize: 11, color: '#94a3b8' }}>{strategy.news_insights.length} signals</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {strategy.news_insights.map((ni, i) => (
                  <div key={i} style={{ padding: '10px 12px', backgroundColor: '#f0f9ff', borderRadius: 8, borderLeft: '3px solid #0ea5e9' }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: '#1e293b', marginBottom: 4, lineHeight: 1.4 }}>{ni.headline}</div>
                    <div style={{ fontSize: 11, color: '#64748b', marginBottom: 6, lineHeight: 1.4 }}>{ni.relevance_to_business}</div>
                    <div style={{ padding: '4px 8px', backgroundColor: '#e0f2fe', borderRadius: 6, fontSize: 11, color: '#0369a1', lineHeight: 1.4 }}>
                      Content idea: {ni.content_opportunity}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {strategy.calendar_opportunities && strategy.calendar_opportunities.length > 0 && (
            <div style={{ padding: 18, backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                <span style={{ fontSize: 18 }}>📅</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>Calendar Opportunities</span>
                <span style={{ marginLeft: 'auto', fontSize: 11, color: '#94a3b8' }}>{strategy.calendar_opportunities.length} events</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {strategy.calendar_opportunities.map((co, i) => {
                  const urgColor = co.urgency === 'high' ? '#dc2626' : co.urgency === 'medium' ? '#d97706' : '#64748b';
                  const fColor = FUNNEL_COLORS[co.funnel_stage] ?? FUNNEL_COLORS.TOFU;
                  return (
                    <div key={i} style={{ padding: '10px 12px', backgroundColor: '#faf5ff', borderRadius: 8, borderLeft: '3px solid #8b5cf6' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 3 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: '#1e293b', lineHeight: 1.4 }}>{co.event}</div>
                        <span style={{ fontSize: 10, color: urgColor, fontWeight: 700, marginLeft: 8, flexShrink: 0, textTransform: 'uppercase' }}>{co.urgency}</span>
                      </div>
                      <div style={{ fontSize: 11, color: '#7c3aed', marginBottom: 6 }}>{co.date}</div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                        <span style={{ padding: '1px 6px', fontSize: 10, backgroundColor: fColor.bg, border: `1px solid ${fColor.border}`, color: fColor.text, borderRadius: 99, flexShrink: 0 }}>{co.funnel_stage}</span>
                        <span style={{ fontSize: 11, color: '#475569', lineHeight: 1.4 }}>{co.content_angle}</span>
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
        <div style={{ padding: 20, backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#1e293b', marginBottom: 16 }}>Content Funnel Distribution — This Month</div>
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
          <div style={{ padding: '10px 14px', backgroundColor: '#f8fafc', borderRadius: 8, fontSize: 12, color: '#475569', lineHeight: 1.6, borderLeft: '3px solid #e2e8f0', fontStyle: 'italic' }}>
            {strategy.funnel_distribution.reasoning}
          </div>
        </div>
      )}

      {/* Blog Recommendations */}
      {strategy.recommendations && strategy.recommendations.length > 0 && (
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#1e293b', marginBottom: 14 }}>
            {strategy.recommendations.length} Blog Recommendations for This Month
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 14 }}>
            {strategy.recommendations.map((rec, i) => {
              const pc = PRIORITY_COLORS[rec.priority] ?? PRIORITY_COLORS.low;
              const typeColor = REC_TYPE_COLORS[rec.type] ?? '#64748b';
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
                ? { borderLeft: '3px solid #dc2626', bg: '#fef2f2', badge: { bg: '#dc2626', text: 'white', label: 'Publish Now' } }
                : urgency === 'this_month'
                ? { borderLeft: '3px solid #d97706', bg: '#fff', badge: { bg: '#fef3c7', text: '#92400e', label: 'This Month' } }
                : { borderLeft: '3px solid #e2e8f0', bg: '#fff', badge: { bg: '#f1f5f9', text: '#64748b', label: 'Evergreen' } };
              return (
                <div key={rec.id} style={{ padding: '16px 18px', backgroundColor: urgencyStyle.bg, border: '1px solid #e2e8f0', borderLeft: urgencyStyle.borderLeft, borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                  <div style={{ display: 'flex', gap: 6, marginBottom: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ width: 24, height: 24, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#f1f5f9', borderRadius: 6, fontSize: 12, fontWeight: 700, color: '#64748b', flexShrink: 0 }}>#{blogNumber ?? i + 1}</span>
                    {urgency && <span style={{ padding: '2px 8px', fontSize: 11, fontWeight: 700, backgroundColor: urgencyStyle.badge.bg, color: urgencyStyle.badge.text, borderRadius: 99 }}>{urgencyStyle.badge.label}</span>}
                    {fColor && funnelStage && <span style={{ padding: '2px 8px', fontSize: 11, backgroundColor: fColor.bg, border: `1px solid ${fColor.border}`, color: fColor.text, borderRadius: 99 }}>{funnelStage}</span>}
                    <span style={{ padding: '2px 8px', fontSize: 11, color: 'white', backgroundColor: typeColor, borderRadius: 99 }}>{rec.type.replace(/_/g, ' ')}</span>
                    <span style={{ padding: '2px 8px', fontSize: 11, backgroundColor: pc.bg, border: `1px solid ${pc.border}`, color: pc.text, borderRadius: 99, textTransform: 'capitalize' }}>{rec.priority}</span>
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#1e293b', marginBottom: 6, lineHeight: 1.4 }}>{rec.title}</div>
                  {targetSegment && (
                    <div style={{ marginBottom: 8, fontSize: 11, color: '#0369a1', backgroundColor: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 6, padding: '3px 8px', display: 'inline-block' }}>
                      For: {targetSegment}
                    </div>
                  )}
                  {rec.description && <p style={{ margin: '0 0 10px', fontSize: 13, color: '#475569', lineHeight: 1.55 }}>{rec.description}</p>}
                  {newsHook && (
                    <div style={{ marginBottom: 8, padding: '6px 10px', backgroundColor: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 7, display: 'flex', gap: 6 }}>
                      <span style={{ fontSize: 12, flexShrink: 0 }}>📰</span>
                      <span style={{ fontSize: 11, color: '#0369a1', lineHeight: 1.4 }}>{newsHook}</span>
                    </div>
                  )}
                  {eventHook && (
                    <div style={{ marginBottom: 8, padding: '6px 10px', backgroundColor: '#faf5ff', border: '1px solid #e9d5ff', borderRadius: 7, display: 'flex', gap: 6 }}>
                      <span style={{ fontSize: 12, flexShrink: 0 }}>📅</span>
                      <span style={{ fontSize: 11, color: '#7c3aed', lineHeight: 1.4 }}>{eventHook}</span>
                    </div>
                  )}
                  {(audienceFit || estimatedImpact) && (
                    <div style={{ display: 'grid', gridTemplateColumns: audienceFit && estimatedImpact ? '1fr 1fr' : '1fr', gap: 8, marginTop: 4 }}>
                      {audienceFit && (
                        <div style={{ padding: '8px 10px', backgroundColor: '#f0f9ff', borderRadius: 7 }}>
                          <div style={{ fontSize: 9, fontWeight: 700, color: '#0369a1', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 3 }}>Audience Fit</div>
                          <div style={{ fontSize: 11, color: '#0c4a6e', lineHeight: 1.45 }}>{audienceFit}</div>
                        </div>
                      )}
                      {estimatedImpact && (
                        <div style={{ padding: '8px 10px', backgroundColor: '#f0fdf4', borderRadius: 7 }}>
                          <div style={{ fontSize: 9, fontWeight: 700, color: '#15803d', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 3 }}>Estimated Impact</div>
                          <div style={{ fontSize: 11, color: '#14532d', lineHeight: 1.45 }}>{estimatedImpact}</div>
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
