import type { SeoStrategyData } from '../../../lib/api';

const C = { card: '#111', border: 'rgba(255,255,255,0.08)', text: '#fff', sub: 'rgba(255,255,255,0.6)', muted: 'rgba(255,255,255,0.3)', label: 'rgba(255,255,255,0.22)', green: '#00d97e', blue: '#38bdf8', purple: '#a78bfa', amber: '#fbbf24', red: '#f87171' };

const PRIORITY_STYLE: Record<string, { color: string; bg: string }> = {
  high:   { color: '#f87171', bg: 'rgba(248,113,113,0.12)' },
  medium: { color: '#fbbf24', bg: 'rgba(251,191,36,0.12)' },
  low:    { color: 'rgba(255,255,255,0.4)', bg: 'rgba(255,255,255,0.06)' },
};
const FUNNEL_STYLE: Record<string, { color: string }> = { TOFU: { color: C.blue }, MOFU: { color: C.purple }, BOFU: { color: C.green } };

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

function SectionLabel({ children }: { children: string }) {
  return <div style={{ fontSize: 10, fontWeight: 700, color: C.label, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 12, marginTop: 28 }}>{children}</div>;
}

interface Props { strategy: SeoStrategyData | null; phase3HasData: boolean; phase3Loading: boolean; onRunPhase3: () => void; onRefresh: () => void; websiteId: string | null; }

export function AdminStrategyTab({ strategy, phase3HasData, phase3Loading, onRunPhase3, onRefresh, websiteId }: Props) {
  if (!phase3HasData) return <Phase3Empty onRun={onRunPhase3} loading={phase3Loading} />;
  if (!strategy || (strategy.total_recommendations === 0 && !strategy.business_deep_dive)) {
    return <div style={{ padding: 32, textAlign: 'center', color: C.muted, fontSize: 14 }}>Strategy not yet generated.{websiteId && <button onClick={onRefresh} style={{ marginLeft: 10, padding: '5px 12px', fontSize: 12, backgroundColor: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6, cursor: 'pointer', color: C.sub }}>Refresh</button>}</div>;
  }

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 700, color: C.text }}>1-Month SEO Strategy</div>
          <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{strategy.total_recommendations} recommendations</div>
        </div>
        {websiteId && <button onClick={onRefresh} style={{ padding: '6px 14px', fontSize: 12, backgroundColor: 'transparent', color: C.green, border: `1px solid rgba(0,217,126,0.25)`, borderRadius: 7, cursor: 'pointer' }}>Refresh</button>}
      </div>

      {/* Executive summary */}
      {strategy.strategic_summary && (
        <div style={{ marginTop: 20, padding: '18px 20px', background: 'linear-gradient(135deg, rgba(0,217,126,0.08) 0%, rgba(56,189,248,0.08) 100%)', border: '1px solid rgba(0,217,126,0.15)', borderRadius: 12 }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: C.green, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>Executive Summary</div>
          <p style={{ margin: 0, fontSize: 14, color: C.sub, lineHeight: 1.65 }}>{strategy.strategic_summary}</p>
          {strategy.focus_areas && strategy.focus_areas.length > 0 && (
            <div style={{ display: 'flex', gap: 6, marginTop: 12, flexWrap: 'wrap' }}>
              {strategy.focus_areas.map((area, i) => (
                <span key={i} style={{ padding: '3px 10px', fontSize: 11, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 99, color: C.sub }}>{area}</span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Business + Industry */}
      {(strategy.business_deep_dive || strategy.industry_analysis) && (
        <>
          <SectionLabel>Business Intelligence</SectionLabel>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {strategy.business_deep_dive && (
              <div style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: '16px 18px' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: C.label, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 14 }}>Business Deep Dive</div>
                {[
                  { k: 'Business Model', v: strategy.business_deep_dive.business_model_summary },
                  { k: 'Value Proposition', v: strategy.business_deep_dive.core_value_proposition },
                  { k: 'Competitive Position', v: strategy.business_deep_dive.competitive_position },
                ].map(({ k, v }) => (
                  <div key={k} style={{ marginBottom: 12 }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 3 }}>{k}</div>
                    <p style={{ margin: 0, fontSize: 12, color: C.sub, lineHeight: 1.55 }}>{v}</p>
                  </div>
                ))}
              </div>
            )}
            {strategy.industry_analysis && (
              <div style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: '16px 18px' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: C.label, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 14 }}>Industry Analysis</div>
                <div style={{ fontSize: 14, fontWeight: 700, color: C.text, marginBottom: 8 }}>{strategy.industry_analysis.industry_name}</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
                  <span style={{ padding: '2px 8px', fontSize: 10, color: C.blue, backgroundColor: 'rgba(56,189,248,0.1)', borderRadius: 99 }}>{strategy.industry_analysis.market_maturity}</span>
                  <span style={{ padding: '2px 8px', fontSize: 10, color: strategy.industry_analysis.competitive_intensity === 'high' ? C.red : C.amber, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 99 }}>
                    {strategy.industry_analysis.competitive_intensity} competition
                  </span>
                </div>
                {strategy.industry_analysis.key_trends.slice(0, 4).map((t, i) => (
                  <div key={i} style={{ fontSize: 11, color: C.sub, marginBottom: 4, paddingLeft: 12, position: 'relative' }}>
                    <span style={{ position: 'absolute', left: 0, color: C.green }}>→</span>{t}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* Personas */}
      {strategy.audience_personas && strategy.audience_personas.length > 0 && (
        <>
          <SectionLabel>{`Audience Personas (${strategy.audience_personas.length})`}</SectionLabel>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
            {strategy.audience_personas.map((p, pi) => (
              <div key={pi} style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 12, overflow: 'hidden' }}>
                <div style={{ padding: '12px 16px', borderBottom: `1px solid ${C.border}`, background: 'rgba(255,255,255,0.02)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{p.persona_name}</span>
                    <span style={{ fontSize: 10, fontWeight: 700, color: C.blue, padding: '1px 7px', backgroundColor: 'rgba(56,189,248,0.1)', borderRadius: 99 }}>{p.segment_size}</span>
                  </div>
                  <div style={{ fontSize: 11, color: C.muted }}>{p.segment_name}</div>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 8 }}>
                    {p.age_range && <span style={{ padding: '2px 6px', fontSize: 10, color: C.muted, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 4 }}>{p.age_range}</span>}
                    {p.economic_class && <span style={{ padding: '2px 6px', fontSize: 10, color: C.muted, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 4 }}>{p.economic_class.replace(/_/g, ' ')}</span>}
                  </div>
                </div>
                <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {p.real_pain_points && p.real_pain_points.length > 0 && (
                    <div>
                      <div style={{ fontSize: 10, fontWeight: 700, color: C.red, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 5 }}>Pain Points</div>
                      {p.real_pain_points.slice(0, 3).map((pp, i) => (
                        <div key={i} style={{ fontSize: 11, color: C.sub, marginBottom: 3, paddingLeft: 10, position: 'relative' }}>
                          <span style={{ position: 'absolute', left: 0, color: C.red }}>!</span>{pp}
                        </div>
                      ))}
                    </div>
                  )}
                  {p.trust_signals && p.trust_signals.length > 0 && (
                    <div>
                      <div style={{ fontSize: 10, fontWeight: 700, color: C.green, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 5 }}>Trust Signals</div>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {p.trust_signals.slice(0, 4).map((ts, i) => (
                          <span key={i} style={{ padding: '2px 6px', fontSize: 10, color: C.green, backgroundColor: 'rgba(0,217,126,0.08)', borderRadius: 4 }}>{ts}</span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* News + Calendar */}
      {((strategy.news_insights && strategy.news_insights.length > 0) || (strategy.calendar_opportunities && strategy.calendar_opportunities.length > 0)) && (
        <>
          <SectionLabel>Live Intelligence</SectionLabel>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {strategy.news_insights && strategy.news_insights.length > 0 && (
              <div style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: '16px 18px' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: C.blue, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 12 }}>News Signals ({strategy.news_insights.length})</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {strategy.news_insights.map((ni, i) => (
                    <div key={i} style={{ padding: '10px 12px', backgroundColor: 'rgba(56,189,248,0.05)', borderLeft: '2px solid rgba(56,189,248,0.3)', borderRadius: 6 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: C.text, marginBottom: 4, lineHeight: 1.4 }}>{ni.headline}</div>
                      <div style={{ fontSize: 11, color: C.sub, lineHeight: 1.4, marginBottom: 6 }}>{ni.relevance_to_business}</div>
                      <div style={{ fontSize: 11, color: C.blue }}>{ni.content_opportunity}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {strategy.calendar_opportunities && strategy.calendar_opportunities.length > 0 && (
              <div style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: '16px 18px' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: C.purple, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 12 }}>Calendar Events ({strategy.calendar_opportunities.length})</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {strategy.calendar_opportunities.map((co, i) => {
                    const urgColor = co.urgency === 'high' ? C.red : co.urgency === 'medium' ? C.amber : C.muted;
                    const fc = FUNNEL_STYLE[co.funnel_stage] ?? FUNNEL_STYLE.TOFU;
                    return (
                      <div key={i} style={{ padding: '10px 12px', backgroundColor: 'rgba(167,139,250,0.05)', borderLeft: '2px solid rgba(167,139,250,0.3)', borderRadius: 6 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                          <span style={{ fontSize: 12, fontWeight: 600, color: C.text }}>{co.event}</span>
                          <span style={{ fontSize: 10, color: urgColor, fontWeight: 700, textTransform: 'uppercase' }}>{co.urgency}</span>
                        </div>
                        <div style={{ fontSize: 10, color: C.purple, marginBottom: 5 }}>{co.date}</div>
                        <div style={{ fontSize: 11, color: fc.color }}>({co.funnel_stage}) {co.content_angle}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* Funnel distribution */}
      {strategy.funnel_distribution && (
        <>
          <SectionLabel>Content Funnel Plan</SectionLabel>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 12 }}>
            {([
              { label: 'TOFU', count: strategy.funnel_distribution.tofu, color: C.blue, desc: 'Awareness' },
              { label: 'MOFU', count: strategy.funnel_distribution.mofu, color: C.purple, desc: 'Consideration' },
              { label: 'BOFU', count: strategy.funnel_distribution.bofu, color: C.green, desc: 'Decision' },
            ]).map(({ label, count, color, desc }) => (
              <div key={label} style={{ padding: '18px 16px', backgroundColor: C.card, border: `1px solid ${C.border}`, borderTop: `2px solid ${color}`, borderRadius: 10, textAlign: 'center' }}>
                <div style={{ fontSize: 32, fontWeight: 800, color }}>{count}</div>
                <div style={{ fontSize: 13, fontWeight: 700, color, marginTop: 4 }}>{label}</div>
                <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{desc}</div>
              </div>
            ))}
          </div>
          {strategy.funnel_distribution.reasoning && (
            <p style={{ margin: 0, fontSize: 12, color: C.sub, lineHeight: 1.6, padding: '10px 14px', backgroundColor: 'rgba(255,255,255,0.03)', border: `1px solid ${C.border}`, borderLeft: `2px solid rgba(255,255,255,0.15)`, borderRadius: 8, fontStyle: 'italic' }}>
              {strategy.funnel_distribution.reasoning}
            </p>
          )}
        </>
      )}

      {/* Recommendations */}
      {strategy.recommendations && strategy.recommendations.length > 0 && (
        <>
          <SectionLabel>{`Blog Recommendations (${strategy.recommendations.length})`}</SectionLabel>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
            {strategy.recommendations.map((rec, i) => {
              const pc = PRIORITY_STYLE[rec.priority] ?? PRIORITY_STYLE.low;
              const p = rec.payload ?? {};
              const funnelStage = p['funnel_stage'] as string | undefined;
              const fc = funnelStage ? (FUNNEL_STYLE[funnelStage] ?? FUNNEL_STYLE.TOFU) : null;
              const urgency = p['urgency'] as string | undefined;
              const newsHook = p['news_hook'] as string | null | undefined;
              const audienceFit = p['target_audience_fit'] as string | undefined;
              const estimatedImpact = p['estimated_impact'] as string | undefined;
              const urgColor = urgency === 'publish_now' ? C.red : urgency === 'this_month' ? C.amber : C.muted;
              return (
                <div key={rec.id} style={{ padding: '16px 18px', backgroundColor: C.card, border: `1px solid ${C.border}`, borderLeft: `2px solid ${pc.color}`, borderRadius: 12 }}>
                  <div style={{ display: 'flex', gap: 6, marginBottom: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ width: 22, height: 22, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 5, fontSize: 11, fontWeight: 700, color: C.muted, flexShrink: 0 }}>#{i + 1}</span>
                    {urgency && <span style={{ padding: '2px 7px', fontSize: 10, fontWeight: 700, color: urgColor, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 99, textTransform: 'capitalize' }}>{urgency.replace(/_/g, ' ')}</span>}
                    {fc && funnelStage && <span style={{ padding: '2px 7px', fontSize: 10, color: fc.color, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 99 }}>{funnelStage}</span>}
                    <span style={{ padding: '2px 7px', fontSize: 10, backgroundColor: pc.bg, color: pc.color, borderRadius: 99, textTransform: 'capitalize' }}>{rec.priority}</span>
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: C.text, marginBottom: 6, lineHeight: 1.4 }}>{rec.title}</div>
                  {rec.description && <p style={{ margin: '0 0 10px', fontSize: 12, color: C.sub, lineHeight: 1.55 }}>{rec.description}</p>}
                  {newsHook && (
                    <div style={{ padding: '6px 10px', backgroundColor: 'rgba(56,189,248,0.06)', border: '1px solid rgba(56,189,248,0.15)', borderRadius: 6, fontSize: 11, color: C.blue, marginBottom: 8, lineHeight: 1.4 }}>
                      {newsHook}
                    </div>
                  )}
                  {(audienceFit || estimatedImpact) && (
                    <div style={{ display: 'grid', gridTemplateColumns: audienceFit && estimatedImpact ? '1fr 1fr' : '1fr', gap: 8, marginTop: 6 }}>
                      {audienceFit && (
                        <div style={{ padding: '7px 10px', backgroundColor: 'rgba(56,189,248,0.05)', borderRadius: 6 }}>
                          <div style={{ fontSize: 9, fontWeight: 700, color: C.blue, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 3 }}>Audience</div>
                          <div style={{ fontSize: 11, color: C.sub, lineHeight: 1.4 }}>{audienceFit}</div>
                        </div>
                      )}
                      {estimatedImpact && (
                        <div style={{ padding: '7px 10px', backgroundColor: 'rgba(0,217,126,0.05)', borderRadius: 6 }}>
                          <div style={{ fontSize: 9, fontWeight: 700, color: C.green, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 3 }}>Impact</div>
                          <div style={{ fontSize: 11, color: C.sub, lineHeight: 1.4 }}>{estimatedImpact}</div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
