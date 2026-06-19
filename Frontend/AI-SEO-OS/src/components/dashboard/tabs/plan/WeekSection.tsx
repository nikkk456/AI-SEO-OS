/**
 * WeekSection — one week's worth of content briefs.
 *
 * Week header: "Week N" + item count + avg volume (if available).
 * Body: grid of ContentBriefCard components.
 *
 * ContentBriefCard shows:
 *   - Title + type pill + funnel pill + intent pill
 *   - Keyword data block (volume · KD · CPC)
 *   - Related keywords chips
 *   - AEO brief section (format · zero-click risk · schema · answer-first · FAQs · author signal)
 *   - Rationale
 */
import { useState } from 'react';
import type { ContentPlanItem } from '../../../../lib/api';
import { Card, useFadeIn } from '../_primitives';
import { FUNNEL_COLORS } from '../../../../lib/constants';
import { GapArticleDraftModal } from '../gaps/GapArticleDraftModal';

type GscEnrichmentMap = Record<string, {
  position: number; impressions: number; ctr: number;
  page_url: string; urgency_boost: 'quick_win' | 'tracking';
}>;

interface WeekSectionProps {
  weekNumber: number;
  items: ContentPlanItem[];
  delay?: number;
  gscEnrichment?: GscEnrichmentMap;
}

const TYPE_COLORS: Record<string, string> = {
  pillar:      'var(--accent-ai-text)',
  supporting:  'var(--accent-cyan-text)',
  faq:         '#0891b2',
  comparison:  'var(--accent-warning-text)',
  case_study:  'var(--accent-success-text)',
};

const ZERO_CLICK_META: Record<string, { fg: string; bg: string }> = {
  high:   { fg: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-bg)' },
  medium: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)' },
  low:    { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)' },
};

export function WeekSection({ weekNumber, items, delay = 0, gscEnrichment = {} }: WeekSectionProps) {
  const ref = useFadeIn(delay);

  const itemsWithVolume = items.filter(i => i.search_volume != null);
  const avgVol = itemsWithVolume.length > 0
    ? Math.round(itemsWithVolume.reduce((s, i) => s + (i.search_volume ?? 0), 0) / itemsWithVolume.length)
    : null;
  const easyCount = items.filter(i => i.keyword_difficulty != null && i.keyword_difficulty <= 30).length;

  return (
    <div ref={ref}>
      {/* Week header */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 14,
        marginBottom: 12, paddingBottom: 10,
        borderBottom: '2px solid var(--surface-border)',
      }}>
        <div style={{
          fontSize: 16, fontWeight: 700, color: 'var(--text-strong)',
          letterSpacing: '-0.01em',
        }}>
          Week {weekNumber}
        </div>
        <span style={{
          padding: '2px 9px', fontSize: 11, fontWeight: 600,
          backgroundColor: 'var(--surface-mute)',
          border: '1px solid var(--surface-border)',
          color: 'var(--text-muted)', borderRadius: 99,
          fontVariantNumeric: 'tabular-nums',
        }}>
          {items.length} {items.length === 1 ? 'brief' : 'briefs'}
        </span>
        {avgVol != null && (
          <span style={{
            padding: '2px 9px', fontSize: 11, fontWeight: 600,
            backgroundColor: 'var(--accent-info-bg)',
            border: '1px solid var(--accent-info-border)',
            color: 'var(--accent-info-text)', borderRadius: 99,
            fontVariantNumeric: 'tabular-nums',
          }}>
            avg {avgVol >= 1000 ? `${(avgVol / 1000).toFixed(1)}K` : avgVol} vol
          </span>
        )}
        {easyCount > 0 && (
          <span style={{
            padding: '2px 9px', fontSize: 11, fontWeight: 600,
            backgroundColor: 'var(--accent-success-bg)',
            border: '1px solid var(--accent-success-border)',
            color: 'var(--accent-success-text)', borderRadius: 99,
          }}>
            {easyCount} easy KD
          </span>
        )}
      </div>

      {/* Brief grid */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
        gap: 12,
      }}>
        {items.map(item => (
          <ContentBriefCard
            key={item.id}
            item={item}
            gscData={item.target_keyword ? gscEnrichment[item.target_keyword] : undefined}
          />
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function ContentBriefCard({ item, gscData }: {
  item: ContentPlanItem;
  gscData?: { position: number; impressions: number; ctr: number; urgency_boost: 'quick_win' | 'tracking' };
}) {
  const [showDraft, setShowDraft] = useState(false);
  const [draftReady, setDraftReady] = useState(false);

  const handleModalClose = () => setShowDraft(false);
  const fc = FUNNEL_COLORS[item.target_funnel_stage] ?? FUNNEL_COLORS.TOFU;
  const typeColor = TYPE_COLORS[item.content_type] ?? 'var(--text-muted)';

  const diff = item.keyword_difficulty;
  const diffColor = diff == null ? 'var(--text-faint)'
    : diff <= 30 ? 'var(--accent-success-text)'
    : diff <= 60 ? 'var(--accent-warning-text)'
    : 'var(--accent-danger-text)';
  const diffLabel = diff == null ? '—'
    : diff <= 30 ? 'Easy'
    : diff <= 60 ? 'Medium'
    : 'Hard';

  const vol = item.search_volume;
  const volStr = vol == null ? null : vol >= 1000 ? `${(vol / 1000).toFixed(1)}K` : `${vol}`;

  const hasAeo = !!(
    item.aeo_content_format || item.zero_click_risk ||
    (item.schema_to_implement && item.schema_to_implement.length > 0) ||
    item.answer_first_opening_suggestion ||
    (item.faq_questions_to_include && item.faq_questions_to_include.length > 0) ||
    item.author_signal_needed
  );

  return (
    <Card padding={18} style={{ borderLeft: `3px solid ${typeColor}` }}>
      {/* Title */}
      <h3 style={{
        margin: '0 0 10px', fontSize: 14, fontWeight: 700,
        color: 'var(--text-strong)', lineHeight: 1.4,
        letterSpacing: '-0.01em',
      }}>
        {item.content_title}
      </h3>

      {/* Classification pills */}
      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 12 }}>
        <span style={{
          padding: '2px 8px', fontSize: 10, fontWeight: 700,
          color: 'white', backgroundColor: typeColor, borderRadius: 99,
        }}>
          {item.content_type}
        </span>
        <span style={{
          padding: '2px 8px', fontSize: 10,
          backgroundColor: fc.bg, border: `1px solid ${fc.border}`,
          color: fc.text, borderRadius: 99,
        }}>
          {item.target_funnel_stage}
        </span>
        <span style={{
          padding: '2px 8px', fontSize: 10,
          backgroundColor: 'var(--surface-mute)',
          color: 'var(--text-muted)', borderRadius: 99, textTransform: 'capitalize',
        }}>
          {item.target_intent}
        </span>
        {gscData && (
          <span style={{
            padding: '2px 8px', fontSize: 10, fontWeight: 700,
            backgroundColor: gscData.urgency_boost === 'quick_win' ? '#16a34a22' : '#64748b18',
            border: `1px solid ${gscData.urgency_boost === 'quick_win' ? '#16a34a55' : '#64748b44'}`,
            color: gscData.urgency_boost === 'quick_win' ? '#4ade80' : '#94a3b8',
            borderRadius: 99,
          }}>
            {gscData.urgency_boost === 'quick_win' ? 'Quick win · ' : ''}
            #{gscData.position} GSC
          </span>
        )}
      </div>

      {/* Keyword data */}
      {item.target_keyword ? (
        <div style={{
          marginBottom: 12, padding: '10px 12px',
          backgroundColor: 'var(--accent-success-bg)',
          border: '1px solid var(--accent-success-border)',
          borderRadius: 8,
        }}>
          <div style={{ marginBottom: 8 }}>
            <div style={{
              fontSize: 9, fontWeight: 700, color: 'var(--accent-success-text)',
              textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 3,
            }}>
              Target Keyword
            </div>
            <div style={{
              fontSize: 13, fontWeight: 700, color: 'var(--accent-success-text)',
            }}>
              "{item.target_keyword}"
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {volStr && (
              <MetricChip value={volStr} label="searches/mo"
                fg="var(--accent-info-text)" bg="var(--accent-info-pill-bg)" />
            )}
            {diff != null && (
              <MetricChip value={`${diff}`} label={diffLabel}
                fg={diffColor} bg={diff <= 30 ? 'var(--accent-success-pill-bg)' : diff <= 60 ? 'var(--accent-warning-pill-bg)' : 'var(--accent-danger-pill-bg)'} />
            )}
            {item.cpc != null && item.cpc > 0 && (
              <MetricChip value={`$${item.cpc.toFixed(2)}`} label="CPC"
                fg="var(--accent-ai-text)" bg="var(--accent-fuchsia-bg)" />
            )}
          </div>

          {/* KD progress bar */}
          {diff != null && (
            <div style={{
              marginTop: 8, height: 3,
              backgroundColor: 'var(--surface-border)', borderRadius: 99,
            }}>
              <div style={{
                height: '100%', width: `${diff}%`,
                backgroundColor: diffColor, borderRadius: 99,
                transition: 'width 0.5s ease',
              }} />
            </div>
          )}
        </div>
      ) : (
        <div style={{
          marginBottom: 12, padding: '6px 10px',
          backgroundColor: 'var(--accent-orange-bg)',
          border: '1px solid #fed7aa', borderRadius: 7,
          fontSize: 11, color: 'var(--accent-orange-text)',
        }}>
          No keyword data — DataForSEO may not be connected.
        </div>
      )}

      {/* Related keywords */}
      {item.related_keywords && item.related_keywords.length > 0 && (
        <div style={{ marginBottom: 10 }}>
          <div style={{
            fontSize: 9, fontWeight: 700, color: 'var(--text-faint)',
            textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 5,
          }}>
            Related
          </div>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {item.related_keywords.slice(0, 3).map((kw, i) => (
              <span key={i} style={{
                padding: '2px 7px', fontSize: 10,
                backgroundColor: 'var(--surface-mute)',
                border: '1px solid var(--surface-border)',
                color: 'var(--text-default)', borderRadius: 5,
              }}>
                {kw}
              </span>
            ))}
            {item.related_keywords.length > 3 && (
              <span style={{ fontSize: 10, color: 'var(--text-faint)', padding: '2px 4px' }}>
                +{item.related_keywords.length - 3}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Topic */}
      <div style={{
        fontSize: 11, color: 'var(--text-faint)', marginBottom: hasAeo || item.rationale ? 8 : 0,
      }}>
        Topic: {item.target_topic}
      </div>

      {/* Rationale */}
      {item.rationale && (
        <p style={{
          margin: '0 0 10px', fontSize: 11, color: 'var(--text-muted)',
          lineHeight: 1.5, fontStyle: 'italic',
        }}>
          {item.rationale}
        </p>
      )}

      {/* AEO Brief */}
      {hasAeo && (
        <div style={{
          marginTop: 10, paddingTop: 10,
          borderTop: '1px dashed var(--surface-border)',
        }}>
          {/* AEO badge row */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
            <span style={{
              padding: '2px 7px', fontSize: 9, fontWeight: 700,
              backgroundColor: 'var(--accent-ai-pill-bg)', color: 'var(--accent-ai-text)',
              borderRadius: 4,
            }}>
              AEO BRIEF
            </span>

            {item.aeo_content_format && (
              <span style={{
                padding: '2px 8px', fontSize: 10, fontWeight: 600,
                backgroundColor: 'var(--accent-info-bg)', color: 'var(--accent-info-text)',
                borderRadius: 5,
              }}>
                {item.aeo_content_format.replace(/_/g, ' ')}
              </span>
            )}

            {item.zero_click_risk && (() => {
              const zc = ZERO_CLICK_META[item.zero_click_risk] ?? ZERO_CLICK_META.low;
              return (
                <span style={{
                  padding: '2px 8px', fontSize: 10, fontWeight: 700,
                  textTransform: 'uppercase', backgroundColor: zc.bg, color: zc.fg,
                  borderRadius: 99,
                }}>
                  {item.zero_click_risk} zero-click
                </span>
              );
            })()}

            {item.estimated_citability_score_target != null && (
              <span style={{
                padding: '2px 8px', fontSize: 10, fontWeight: 700,
                backgroundColor: 'var(--accent-success-bg)', color: 'var(--accent-success-text)',
                border: '1px solid var(--accent-success-border)', borderRadius: 99,
              }}>
                target {item.estimated_citability_score_target}/100
              </span>
            )}

            {(item.schema_to_implement ?? []).map(s => (
              <span key={s} style={{
                padding: '2px 8px', fontSize: 10, fontWeight: 600,
                backgroundColor: 'var(--accent-teal-bg)', color: 'var(--accent-teal-text)',
                border: '1px solid #99f6e4', borderRadius: 5,
                fontFamily: 'ui-monospace, SF Mono, Monaco, Menlo, monospace',
              }}>
                {s}
              </span>
            ))}
          </div>

          {/* Answer-first opening */}
          {item.answer_first_opening_suggestion && (
            <div style={{
              marginBottom: 8, padding: '8px 10px',
              backgroundColor: 'var(--accent-ai-bg)',
              border: '1px solid var(--accent-info-border)',
              borderRadius: 6,
            }}>
              <div style={{
                fontSize: 9, fontWeight: 700, color: 'var(--accent-ai-text)',
                textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4,
              }}>
                Answer-First Opening
              </div>
              <div style={{
                fontSize: 12, color: 'var(--text-default)',
                lineHeight: 1.5, fontStyle: 'italic',
              }}>
                "{item.answer_first_opening_suggestion}"
              </div>
            </div>
          )}

          {/* FAQ questions */}
          {item.faq_questions_to_include && item.faq_questions_to_include.length > 0 && (
            <div style={{ marginBottom: 8 }}>
              <div style={{
                fontSize: 9, fontWeight: 700, color: 'var(--text-faint)',
                textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 5,
              }}>
                FAQ Questions ({item.faq_questions_to_include.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {item.faq_questions_to_include.map((qa, i) => (
                  <div key={i} style={{
                    padding: '7px 10px',
                    backgroundColor: 'var(--surface-mute)',
                    border: '1px solid var(--surface-border)',
                    borderRadius: 6, fontSize: 11,
                  }}>
                    <div style={{ fontWeight: 700, color: 'var(--text-strong)', marginBottom: 3 }}>
                      Q: {qa.question}
                    </div>
                    <div style={{ color: 'var(--text-default)', lineHeight: 1.45 }}>
                      A: {qa.answer}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Author signal */}
          {item.author_signal_needed && (
            <div style={{
              padding: '6px 10px',
              backgroundColor: 'var(--accent-orange-bg)',
              border: '1px solid #fed7aa',
              borderRadius: 6,
            }}>
              <div style={{
                fontSize: 11, color: 'var(--accent-orange-text)', lineHeight: 1.45,
              }}>
                <strong>AUTHOR NEEDED: </strong>
                {item.author_signal_reason || 'Strong author byline required for E-E-A-T.'}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Draft button */}
      <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--surface-border)' }}>
        {draftReady && (
          <div style={{
            fontSize: 10, fontWeight: 700, color: '#4ade80',
            textAlign: 'center', marginBottom: 6, letterSpacing: '0.05em',
          }}>
            DRAFT READY
          </div>
        )}
        <button
          onClick={() => item.topic_id && setShowDraft(true)}
          disabled={!item.topic_id}
          style={{
            width: '100%', padding: '9px 0', fontSize: 13, fontWeight: 700,
            background: draftReady
              ? 'linear-gradient(135deg, #15803d, #166534)'
              : !item.topic_id
              ? 'var(--surface-mute)'
              : 'linear-gradient(135deg, #1d4ed8, #4f46e5)',
            color: item.topic_id ? '#fff' : 'var(--text-muted)',
            border: 'none', borderRadius: 8,
            cursor: item.topic_id ? 'pointer' : 'not-allowed',
            letterSpacing: '0.01em', display: 'flex', alignItems: 'center',
            justifyContent: 'center', gap: 8,
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
          </svg>
          {draftReady ? 'View Generated Article' : 'Generate Full Article Draft'}
        </button>
      </div>

      {showDraft && item.topic_id && (
        <GapArticleDraftModal
          topicId={item.topic_id}
          topicTitle={item.content_title}
          onClose={handleModalClose}
          onDraftReady={() => setDraftReady(true)}
        />
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------

function MetricChip({ value, label, fg, bg }: { value: string; label: string; fg: string; bg: string }) {
  return (
    <div style={{
      padding: '4px 10px', backgroundColor: bg, borderRadius: 6,
      textAlign: 'center',
    }}>
      <div style={{
        fontSize: 14, fontWeight: 700, color: fg,
        fontVariantNumeric: 'tabular-nums', lineHeight: 1,
      }}>
        {value}
      </div>
      <div style={{
        fontSize: 9, color: fg, textTransform: 'uppercase',
        letterSpacing: '0.04em', marginTop: 2,
      }}>
        {label}
      </div>
    </div>
  );
}
