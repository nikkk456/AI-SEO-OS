/**
 * EEATSection — E-E-A-T trust signals + improvement plan.
 *
 * Top half : score display + breakdown signal chips (✓ / ✕)
 * Bottom half: improvement plan buckets (critical · quick wins · long term)
 */
import type { EEATReport } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';
import { scoreColor, scoreBg, scoreBorder } from './ReadinessHero';

interface Props {
  eeat: EEATReport;
}

const EFFORT_META: Record<string, { fg: string; bg: string }> = {
  low:    { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)' },
  medium: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)' },
  high:   { fg: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-bg)' },
};

const BUCKET_META = {
  critical_fixes: { label: '🚨 Critical Fixes', color: 'var(--accent-danger-text)' },
  quick_wins:     { label: '⚡ Quick Wins',     color: 'var(--accent-warning-text)' },
  long_term:      { label: '🎯 Long-Term',      color: 'var(--accent-ai-text)' },
} as const;

export function EEATSection({ eeat }: Props) {
  const ref = useFadeIn(120);
  const plan = eeat.improvement_plan;
  const fg = scoreColor(eeat.score);
  const bg = scoreBg(eeat.score);
  const border = scoreBorder(eeat.score);

  return (
    <div ref={ref}>
      <Card padding={24}>
        <SectionHeader
          eyebrow="E-E-A-T Trust Signals"
          title="Experience · Expertise · Authority · Trust"
          subtitle="Site-wide trust signal audit used by Google and AI engines to assess source credibility."
          right={
            <div style={{
              display: 'flex', alignItems: 'center', gap: 12,
              padding: '12px 20px',
              backgroundColor: bg,
              border: `1px solid ${border}`,
              borderRadius: 12,
            }}>
              <div style={{
                fontSize: 36, fontWeight: 800, color: fg,
                letterSpacing: '-0.02em', lineHeight: 1,
                fontVariantNumeric: 'tabular-nums',
              }}>
                {eeat.score}
              </div>
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, color: fg, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 2 }}>
                  E-E-A-T Score
                </div>
                <div style={{ fontSize: 12, fontWeight: 700, color: fg, textTransform: 'capitalize' }}>
                  {eeat.band}
                </div>
              </div>
            </div>
          }
        />

        {/* Signal chips */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: plan ? 24 : 0 }}>
          {Object.entries(eeat.breakdown).map(([key, pts]) => (
            <span key={key} style={{
              padding: '5px 11px', fontSize: 11, fontWeight: 600,
              borderRadius: 99,
              backgroundColor: pts > 0 ? 'var(--accent-success-bg)' : 'var(--accent-danger-bg)',
              border: `1px solid ${pts > 0 ? 'var(--accent-success-border)' : 'var(--accent-danger-border)'}`,
              color: pts > 0 ? 'var(--accent-success-text)' : 'var(--accent-danger-text)',
            }}>
              {pts > 0 ? '✓' : '✕'} {key.replace(/_/g, ' ')}
            </span>
          ))}
        </div>

        {/* Improvement plan */}
        {plan && (
          <>
            <div style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '12px 16px', marginBottom: 16,
              backgroundColor: 'var(--accent-ai-bg)',
              border: '1px solid var(--accent-info-border)',
              borderRadius: 10,
            }}>
              <span style={{
                padding: '2px 8px', fontSize: 10, fontWeight: 700,
                backgroundColor: 'var(--accent-ai-pill-bg)', color: 'var(--accent-ai-text)',
                borderRadius: 4,
              }}>
                AI PLAN
              </span>
              {plan.summary && (
                <span style={{ flex: 1, fontSize: 13, color: 'var(--text-default)', lineHeight: 1.5 }}>
                  {plan.summary}
                </span>
              )}
              {plan.estimated_score_lift > 0 && (
                <span style={{
                  padding: '4px 12px', fontSize: 12, fontWeight: 700,
                  backgroundColor: 'var(--accent-success-pill-bg)', color: 'var(--accent-success-text)',
                  borderRadius: 99, flexShrink: 0,
                }}>
                  +{plan.estimated_score_lift} pts achievable
                </span>
              )}
            </div>

            {(['critical_fixes', 'quick_wins', 'long_term'] as const).map(bucket => {
              const items = plan[bucket];
              if (!items || items.length === 0) return null;
              const meta = BUCKET_META[bucket];
              return (
                <div key={bucket} style={{ marginBottom: 16 }}>
                  <div style={{
                    fontSize: 12, fontWeight: 700, color: meta.color,
                    marginBottom: 10,
                  }}>
                    {meta.label}
                    <span style={{ marginLeft: 6, fontWeight: 500, color: 'var(--text-faint)' }}>
                      ({items.length})
                    </span>
                  </div>
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
                    gap: 8,
                  }}>
                    {items.map((item, i) => {
                      const e = EFFORT_META[item.effort] ?? EFFORT_META.medium;
                      return (
                        <div key={i} style={{
                          padding: '12px 14px',
                          backgroundColor: 'var(--surface)',
                          border: '1px solid var(--surface-border)',
                          borderRadius: 8,
                        }}>
                          <div style={{
                            display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 6,
                          }}>
                            <div style={{
                              flex: 1, fontSize: 13, fontWeight: 700, color: 'var(--text-strong)',
                            }}>
                              {item.title}
                            </div>
                            <span style={{
                              padding: '2px 8px', fontSize: 10, fontWeight: 700,
                              textTransform: 'uppercase',
                              backgroundColor: e.bg, color: e.fg,
                              borderRadius: 99, flexShrink: 0,
                            }}>
                              {item.effort}
                            </span>
                            {item.impact_points > 0 && (
                              <span style={{
                                padding: '2px 8px', fontSize: 10, fontWeight: 700,
                                backgroundColor: 'var(--accent-info-bg)', color: 'var(--accent-info-text)',
                                borderRadius: 99, flexShrink: 0,
                              }}>
                                +{item.impact_points} pts
                              </span>
                            )}
                          </div>
                          <div style={{
                            fontSize: 12, color: 'var(--text-default)', lineHeight: 1.5,
                            marginBottom: item.target_signal ? 6 : 0,
                          }}>
                            {item.description}
                          </div>
                          {item.target_signal && (
                            <div style={{
                              fontSize: 10, color: 'var(--text-faint)',
                              fontFamily: 'ui-monospace, SF Mono, Monaco, Menlo, monospace',
                            }}>
                              → {item.target_signal}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </>
        )}
      </Card>
    </div>
  );
}
