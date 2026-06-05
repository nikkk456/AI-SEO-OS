/**
 * PageCitabilitySection — per-page citability list, worst-first.
 *
 * Each row is expandable and reveals:
 *   - Score breakdown checklist
 *   - Schema types found
 *   - Zero-click reasoning
 *   - AI fix plan (if present)
 */
import { useState } from 'react';
import type { CitabilityPage } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';
import { scoreColor, scoreBg } from './ReadinessHero';
import { PageRestructureModal } from './PageRestructureModal';

interface Props {
  pages: CitabilityPage[];
}

const BAND_META: Record<string, { fg: string; bg: string; border: string; label: string }> = {
  highly_citable:    { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)', border: 'var(--accent-success-border)', label: 'Highly Citable' },
  partially_citable: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)', label: 'Partially Citable' },
  needs_work:        { fg: 'var(--accent-orange-text)',  bg: 'var(--accent-orange-bg)',  border: 'var(--accent-orange-border)',  label: 'Needs Work' },
  not_ai_ready:      { fg: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-bg)',  border: 'var(--accent-danger-border)',  label: 'Not AI-Ready' },
};

const RISK_META: Record<string, { fg: string; bg: string; border: string }> = {
  high:   { fg: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-bg)',  border: 'var(--accent-danger-border)' },
  medium: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)' },
  low:    { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)', border: 'var(--accent-success-border)' },
};

const BREAKDOWN_LABELS: Record<string, string> = {
  answer_first:       'Answer-first opening (15)',
  faq_schema:         'FAQ schema (15)',
  content_schema:     'Article/HowTo schema (10)',
  question_headings:  'Question headings (10)',
  citable_blocks:     'Citable block size (10)',
  word_count:         'Word count 600–2500 (5)',
  author:             'Author byline (10)',
  authority_links:    'Authority links (5)',
  freshness:          'Freshness <12 mo (5)',
  original_data:      'Original data/stats (10)',
  meta_desc:          'Meta description (5)',
};

const FIX_AREA_LABELS: Record<string, string> = {
  answer_first:   'Answer-First',
  schema:         'Schema',
  headings:       'Headings',
  author:         'Author',
  freshness:      'Freshness',
  authority_links:'Authority Links',
  meta_desc:      'Meta Description',
  original_data:  'Original Data',
  structure:      'Structure',
};

const EFFORT_META: Record<string, { fg: string; bg: string }> = {
  low:    { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)' },
  medium: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)' },
  high:   { fg: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-bg)' },
};

export function PageCitabilitySection({ pages }: Props) {
  const ref = useFadeIn(200);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [restructuringPage, setRestructuringPage] = useState<{ id: string; title: string } | null>(null);
  if (!pages || pages.length === 0) return null;

  return (
    <div ref={ref}>
      <SectionHeader
        eyebrow="Page Scores"
        title={`${pages.length} pages — worst first`}
        subtitle="Click any row to see the score breakdown, zero-click analysis, and AI fix plan."
      />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {pages.map(page => {
          const isOpen = expanded === page.page_id;
          const band = BAND_META[page.citability_band] ?? BAND_META.needs_work;
          const risk = page.zero_click_risk ? RISK_META[page.zero_click_risk] : null;

          return (
            <div key={page.page_id} style={{
              backgroundColor: 'var(--surface)',
              border: '1px solid var(--surface-border)',
              borderRadius: 12, overflow: 'hidden',
            }}>
              {/* Row header */}
              <div
                onClick={() => setExpanded(isOpen ? null : page.page_id)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 12,
                  padding: '12px 16px', cursor: 'pointer', userSelect: 'none',
                }}
              >
                {/* Score circle */}
                <div style={{
                  width: 46, height: 46, borderRadius: '50%', flexShrink: 0,
                  backgroundColor: scoreBg(page.citability_score),
                  border: `2px solid ${scoreColor(page.citability_score)}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <span style={{
                    fontSize: 13, fontWeight: 800,
                    color: scoreColor(page.citability_score),
                    fontVariantNumeric: 'tabular-nums',
                  }}>
                    {page.citability_score}
                  </span>
                </div>

                {/* Title + URL */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{
                    fontSize: 13, fontWeight: 600, color: 'var(--text-strong)',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>
                    {page.title || page.url}
                  </div>
                  <div style={{
                    fontSize: 11, color: 'var(--text-faint)',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    fontFamily: 'ui-monospace, SF Mono, Monaco, Menlo, monospace',
                  }}>
                    {page.url}
                  </div>
                </div>

                {/* Band pill */}
                <span style={{
                  padding: '3px 9px', fontSize: 10, fontWeight: 700,
                  backgroundColor: band.bg, border: `1px solid ${band.border}`,
                  color: band.fg, borderRadius: 99, flexShrink: 0,
                }}>
                  {band.label}
                </span>

                {/* Zero-click risk */}
                {risk && page.zero_click_risk && (
                  <span style={{
                    padding: '3px 9px', fontSize: 10, fontWeight: 700,
                    backgroundColor: risk.bg, border: `1px solid ${risk.border}`,
                    color: risk.fg, borderRadius: 99, flexShrink: 0,
                    textTransform: 'uppercase',
                  }}>
                    {page.zero_click_risk} zero-click
                  </span>
                )}

                {/* Signal icons */}
                <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                  {page.has_faq_schema         && <span title="FAQ schema"     style={{ fontSize: 13 }}>❓</span>}
                  {page.has_article_schema      && <span title="Article schema" style={{ fontSize: 13 }}>📄</span>}
                  {page.has_answer_first_format && <span title="Answer-first"   style={{ fontSize: 13 }}>⚡</span>}
                  {page.has_author_byline       && <span title="Author byline"  style={{ fontSize: 13 }}>✍️</span>}
                  {page.citability_fix_plan     && <span title="Has fix plan"   style={{ fontSize: 13 }}>🛠️</span>}
                </div>

                <span style={{ fontSize: 12, color: 'var(--text-faint)', flexShrink: 0 }}>
                  {isOpen ? '▲' : '▼'}
                </span>

                {/* Restructure button — stops row click propagation */}
                <button
                  onClick={e => {
                    e.stopPropagation();
                    setRestructuringPage({ id: page.page_id, title: page.title || page.url });
                  }}
                  title="AI Restructure for citation"
                  style={{
                    padding: '5px 12px', fontSize: 11, fontWeight: 700, flexShrink: 0,
                    background: 'var(--shell-green)', color: '#000',
                    border: 'none', borderRadius: 7, cursor: 'pointer',
                    letterSpacing: '-0.01em',
                  }}
                >
                  Restructure
                </button>
              </div>

              {/* Expanded content */}
              {isOpen && (
                <div style={{
                  borderTop: '1px solid var(--surface-border)',
                  padding: '16px 18px',
                  display: 'flex', flexDirection: 'column', gap: 16,
                }}>
                  {/* Score breakdown */}
                  <div>
                    <div style={{
                      fontSize: 10, fontWeight: 700, color: 'var(--text-faint)',
                      textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8,
                    }}>
                      Score Breakdown
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {Object.entries(page.citability_breakdown).map(([key, pts]) => (
                        <div key={key} style={{
                          display: 'flex', alignItems: 'center', gap: 8, fontSize: 12,
                        }}>
                          <span style={{
                            width: 16,
                            color: pts > 0 ? 'var(--accent-success-text)' : 'var(--surface-border)',
                            fontWeight: 700,
                          }}>
                            {pts > 0 ? '✓' : '○'}
                          </span>
                          <span style={{
                            flex: 1,
                            color: pts > 0 ? 'var(--text-strong)' : 'var(--text-faint)',
                          }}>
                            {BREAKDOWN_LABELS[key] ?? key}
                          </span>
                          <span style={{
                            fontWeight: 700, fontVariantNumeric: 'tabular-nums',
                            color: pts > 0 ? 'var(--accent-success-text)' : 'var(--surface-border)',
                          }}>
                            +{pts}
                          </span>
                        </div>
                      ))}
                    </div>
                    {page.schema_types_found.length > 0 && (
                      <div style={{
                        marginTop: 10, fontSize: 11, color: 'var(--text-muted)',
                      }}>
                        Schema found: {page.schema_types_found.join(', ')}
                      </div>
                    )}
                  </div>

                  {/* Zero-click analysis */}
                  {page.zero_click_reasoning && (
                    <div style={{
                      padding: '10px 12px',
                      backgroundColor: 'var(--surface-mute)',
                      border: '1px solid var(--surface-border)',
                      borderRadius: 8,
                    }}>
                      <div style={{
                        fontSize: 10, fontWeight: 700, color: 'var(--text-faint)',
                        textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 5,
                      }}>
                        Zero-Click Analysis{page.zero_click_query_type ? ` · ${page.zero_click_query_type}` : ''}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-default)', lineHeight: 1.55 }}>
                        {page.zero_click_reasoning}
                      </div>
                    </div>
                  )}

                  {/* AI fix plan */}
                  {page.citability_fix_plan && page.citability_fix_plan.fixes.length > 0 && (
                    <div>
                      <div style={{
                        display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10,
                      }}>
                        <span style={{
                          fontSize: 12, fontWeight: 700, color: 'var(--text-strong)',
                        }}>
                          AI Fix Plan
                        </span>
                        <span style={{
                          padding: '2px 7px', fontSize: 9, fontWeight: 700,
                          backgroundColor: 'var(--accent-ai-pill-bg)', color: 'var(--accent-ai-text)',
                          borderRadius: 4,
                        }}>
                          AI
                        </span>
                        {page.citability_fix_plan.estimated_lift > 0 && (
                          <span style={{
                            marginLeft: 'auto', padding: '3px 9px', fontSize: 11, fontWeight: 700,
                            backgroundColor: 'var(--accent-success-pill-bg)', color: 'var(--accent-success-text)',
                            borderRadius: 99,
                          }}>
                            +{page.citability_fix_plan.estimated_lift} pts possible
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {page.citability_fix_plan.fixes.map((fix, i) => {
                          const e = EFFORT_META[fix.area] ?? EFFORT_META.medium;
                          return (
                            <div key={i} style={{
                              padding: '10px 12px',
                              backgroundColor: 'var(--surface)',
                              border: '1px solid var(--surface-border)',
                              borderRadius: 8,
                            }}>
                              <div style={{
                                display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6,
                              }}>
                                <span style={{
                                  padding: '2px 7px', fontSize: 10, fontWeight: 700,
                                  backgroundColor: 'var(--accent-ai-bg)', color: 'var(--accent-ai-text)',
                                  borderRadius: 4,
                                }}>
                                  {FIX_AREA_LABELS[fix.area] ?? fix.area}
                                </span>
                                <span style={{
                                  fontSize: 12, fontWeight: 700, color: 'var(--text-strong)',
                                }}>
                                  {fix.title}
                                </span>
                              </div>
                              <div style={{
                                fontSize: 12, color: 'var(--text-default)',
                                lineHeight: 1.5, marginBottom: fix.example ? 6 : 0,
                              }}>
                                {fix.instruction}
                              </div>
                              {fix.example && (
                                <div style={{
                                  padding: '6px 9px',
                                  backgroundColor: 'var(--surface-mute)',
                                  border: '1px dashed var(--surface-border)',
                                  borderRadius: 5,
                                  fontSize: 11,
                                  fontFamily: 'ui-monospace, SF Mono, Monaco, Menlo, monospace',
                                  color: 'var(--text-strong)',
                                  lineHeight: 1.5,
                                }}>
                                  {fix.example}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Restructure modal — rendered outside the list so it overlays everything */}
      {restructuringPage && (
        <PageRestructureModal
          pageId={restructuringPage.id}
          pageTitle={restructuringPage.title}
          onClose={() => setRestructuringPage(null)}
        />
      )}
    </div>
  );
}
