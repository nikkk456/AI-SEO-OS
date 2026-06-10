/**
 * PageCitabilitySection — "Page health".
 *
 * Top   : compact band-distribution strip (was the 4 big CitabilityBands cards).
 * Below : per-page list, worst-first. Each row expands to PLAIN-ENGLISH first
 *         ("Why this scores low" + the page's specific fixes + zero-click note),
 *         with the raw 11-factor scoring rubric tucked behind a "See score
 *         details" toggle.
 *
 * Deep-link: the parent can request a page open + scroll via expandPageId/expandTick
 * (fired from the Action Plan "Fix these first" rows).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CitabilityPage } from '../../../../lib/api';
import { SectionHeader, useFadeIn } from '../_primitives';
import { scoreColor, scoreBg } from './ReadinessHero';
import { queryTypeLabel } from './readinessScore';
import { rankPagesByPriority, isUtilityPage } from './pageRelevance';
import { PageRestructureModal } from './PageRestructureModal';

/** Rows rendered per "page" of the list — keeps the DOM small with 500+ pages. */
const PAGE_SIZE = 25;

interface Props {
  pages: CitabilityPage[];
  bandCounts: Record<string, number>;
  /** Page the parent wants opened + scrolled into view (from the action plan). */
  expandPageId?: string | null;
  /** Bumped each time a deep-link is requested, so repeat clicks re-trigger. */
  expandTick?: number;
}

const BAND_META: Record<string, { fg: string; bg: string; border: string; label: string; meaning: string }> = {
  highly_citable:    { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)', border: 'var(--accent-success-border)', label: 'Highly Citable', meaning: 'Ready to be cited by AI today.' },
  partially_citable: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)', label: 'Partially Citable', meaning: 'Close — a few fixes away from citation.' },
  needs_work:        { fg: 'var(--accent-orange-text)',  bg: 'var(--accent-orange-bg)',  border: 'var(--accent-orange-border)',  label: 'Needs Work', meaning: 'Structural gaps holding it back.' },
  not_ai_ready:      { fg: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-bg)',  border: 'var(--accent-danger-border)',  label: 'Not AI-Ready', meaning: 'Rebuild or consolidate — lowest priority.' },
};
const BAND_ORDER = ['highly_citable', 'partially_citable', 'needs_work', 'not_ai_ready'];

const RISK_META: Record<string, { fg: string; bg: string; border: string }> = {
  high:   { fg: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-bg)',  border: 'var(--accent-danger-border)' },
  medium: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)' },
  low:    { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)', border: 'var(--accent-success-border)' },
};

// Rubric factor labels (shown only behind "See score details"). Numbers are no
// longer baked in — weights are page-type specific, so the earned points are shown
// next to each factor at render time.
const BREAKDOWN_LABELS: Record<string, string> = {
  answer_first:       'Answer-first opening',
  faq_schema:         'FAQ schema',
  content_schema:     'Article/HowTo schema',
  schema:             'Structured data (schema)',
  question_headings:  'Question headings',
  citable_blocks:     'Citable block size',
  word_count:         'Word count in ideal range',
  author:             'Author byline',
  authority_links:    'Authority links',
  freshness:          'Freshness <12 mo',
  original_data:      'Original data/stats',
  meta_desc:          'Meta description',
};

// Plain-English "what's missing" for the same factors (default, client-facing view).
const WHY_LABELS: Record<string, string> = {
  answer_first:       'No direct answer in the opening paragraph',
  faq_schema:         'Missing FAQ structured data',
  content_schema:     'Missing Article/HowTo structured data',
  schema:             'Missing structured data (schema) for this page type',
  question_headings:  'Few question-style headings AI can match to searches',
  citable_blocks:     'Paragraphs are too long to quote cleanly',
  word_count:         'Content length is outside the ideal range',
  author:             'No named author or byline',
  authority_links:    'No links out to trusted sources',
  freshness:          'Content hasn’t been updated recently',
  original_data:      'No original data, stats, or research to cite',
  meta_desc:          'Missing meta description',
};

// Per-profile explanation of what the score is based on (transparency for the user).
const PROFILE_LABELS: Record<string, string> = {
  informational: 'Informational page — scored on the full AI-citation rubric',
  commercial:    'Commercial page — scored on offering-relevant signals only',
  navigational:  'Navigational page — scored on landing-page signals (clear value + schema), not blog signals',
  transactional: 'Transactional page — scored on conversion-page signals',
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

export function PageCitabilitySection({ pages, bandCounts, expandPageId, expandTick }: Props) {
  const ref = useFadeIn(160);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState<Record<string, boolean>>({});
  const [restructuringPage, setRestructuringPage] = useState<{ id: string; title: string } | null>(null);
  const [includeUtility, setIncludeUtility] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const pendingScroll = useRef<string | null>(null);

  // Rank once by business-relevance × score-gap (utility pages sink).
  const ranked = useMemo(() => rankPagesByPriority(pages ?? []), [pages]);
  const utilityCount = useMemo(() => ranked.filter(isUtilityPage).length, [ranked]);
  const filtered = useMemo(
    () => (includeUtility ? ranked : ranked.filter(p => !isUtilityPage(p))),
    [ranked, includeUtility],
  );
  // Only the first `visibleCount` rows are rendered — this is what kills the lag.
  const visible = filtered.slice(0, visibleCount);

  // Deep-link request from the Action Plan: reveal + remember to scroll.
  useEffect(() => {
    if (!expandPageId) return;
    const target = (pages ?? []).find(p => p.page_id === expandPageId);
    if (!target) return;
    const utility = isUtilityPage(target);
    if (utility && !includeUtility) setIncludeUtility(true);
    const list = utility ? ranked : filtered;
    const idx = list.findIndex(p => p.page_id === expandPageId);
    if (idx >= 0) setVisibleCount(c => Math.max(c, idx + 1));
    setExpanded(expandPageId);
    pendingScroll.current = expandPageId;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandTick, expandPageId]);

  // Perform the scroll once the target row has actually been rendered.
  useEffect(() => {
    const id = pendingScroll.current;
    if (!id) return;
    const el = rowRefs.current.get(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      pendingScroll.current = null;
    }
  }, [visible.length, expanded, includeUtility]);

  if (!pages || pages.length === 0) return null;

  const toggleUtility = () => {
    setIncludeUtility(v => !v);
    setVisibleCount(PAGE_SIZE);
  };

  return (
    <div ref={ref}>
      <SectionHeader
        eyebrow="Page Health"
        title={`${pages.length} ${pages.length === 1 ? 'page' : 'pages'} scored`}
        subtitle="Ranked by business impact — pages that matter to your business and score low sit at the top. Open a row for why it scores low and what to fix."
      />

      {/* Band distribution strip */}
      <BandStrip counts={bandCounts} total={pages.length} />

      {/* Controls: count + utility filter */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: 12, marginTop: 16, flexWrap: 'wrap',
      }}>
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          Showing <b style={{ color: 'var(--text-strong)' }}>{visible.length}</b> of {filtered.length} pages
        </div>
        {utilityCount > 0 && (
          <button
            onClick={toggleUtility}
            style={{
              padding: '5px 12px', fontSize: 11, fontWeight: 600,
              color: includeUtility ? 'var(--text-strong)' : 'var(--text-muted)',
              background: includeUtility ? 'var(--surface-2)' : 'var(--surface-mute)',
              border: '1px solid var(--surface-border)', borderRadius: 99, cursor: 'pointer',
            }}
          >
            {includeUtility ? `Hide ${utilityCount} utility pages` : `Show ${utilityCount} utility pages`}
          </button>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 12 }}>
        {visible.map(page => {
          const isOpen = expanded === page.page_id;
          const band = BAND_META[page.citability_band] ?? BAND_META.needs_work;
          const risk = page.zero_click_risk ? RISK_META[page.zero_click_risk] : null;
          const detailsOpen = !!showDetails[page.page_id];
          const missing = Object.entries(page.citability_breakdown)
            .filter(([, pts]) => pts <= 0)
            .map(([key]) => WHY_LABELS[key] ?? key);

          return (
            <div
              key={page.page_id}
              ref={el => { if (el) rowRefs.current.set(page.page_id, el); else rowRefs.current.delete(page.page_id); }}
              style={{
                backgroundColor: 'var(--surface)',
                border: `1px solid ${isOpen ? band.border : 'var(--surface-border)'}`,
                borderRadius: 12, overflow: 'hidden',
                transition: 'border-color 0.15s',
              }}
            >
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
                    {page.zero_click_risk} click-risk
                  </span>
                )}

                {/* Signal icons */}
                <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                  {page.has_faq_schema         && <span title="Has FAQ schema"     style={{ fontSize: 13 }}>❓</span>}
                  {page.has_article_schema      && <span title="Has Article schema" style={{ fontSize: 13 }}>📄</span>}
                  {page.has_answer_first_format && <span title="Answer-first format" style={{ fontSize: 13 }}>⚡</span>}
                  {page.has_author_byline       && <span title="Has author byline"  style={{ fontSize: 13 }}>✍️</span>}
                  {page.citability_fix_plan     && <span title="Has a fix plan"      style={{ fontSize: 13 }}>🛠️</span>}
                </div>

                <span style={{ fontSize: 12, color: 'var(--text-faint)', flexShrink: 0 }}>
                  {isOpen ? '▲' : '▼'}
                </span>

                {/* Restructure button */}
                <button
                  onClick={e => {
                    e.stopPropagation();
                    setRestructuringPage({ id: page.page_id, title: page.title || page.url });
                  }}
                  title="AI restructure this page for citation"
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

              {/* Expanded content — plain English first */}
              {isOpen && (
                <div style={{
                  borderTop: '1px solid var(--surface-border)',
                  padding: '16px 18px',
                  display: 'flex', flexDirection: 'column', gap: 16,
                }}>
                  {/* How this page was scored (page-type aware) */}
                  {page.citability_profile && PROFILE_LABELS[page.citability_profile] && (
                    <div style={{
                      fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.5,
                      padding: '8px 12px', background: 'var(--surface-mute)',
                      border: '1px solid var(--surface-border)', borderRadius: 8,
                    }}>
                      {PROFILE_LABELS[page.citability_profile]}
                    </div>
                  )}

                  {/* Why this scores low */}
                  {missing.length > 0 && (
                    <div>
                      <div style={{
                        fontSize: 10, fontWeight: 700, color: 'var(--text-faint)',
                        textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8,
                      }}>
                        Why this scores low
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                        {missing.map((m, i) => (
                          <div key={i} style={{
                            display: 'flex', alignItems: 'flex-start', gap: 8,
                            fontSize: 12, color: 'var(--text-default)', lineHeight: 1.5,
                          }}>
                            <span style={{ color: 'var(--accent-danger-text)', fontWeight: 700, flexShrink: 0 }}>✕</span>
                            <span>{m}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Zero-click note */}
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
                        Click protection{page.zero_click_query_type ? ` · ${queryTypeLabel(page.zero_click_query_type)}` : ''}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-default)', lineHeight: 1.55 }}>
                        {page.zero_click_reasoning}
                      </div>
                    </div>
                  )}

                  {/* What to fix (plain) */}
                  {page.citability_fix_plan && page.citability_fix_plan.fixes.length > 0 && (
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-strong)' }}>
                          What to fix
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
                        {page.citability_fix_plan.fixes.map((fix, i) => (
                          <div key={i} style={{
                            padding: '10px 12px',
                            backgroundColor: 'var(--surface)',
                            border: '1px solid var(--surface-border)',
                            borderRadius: 8,
                          }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                              <span style={{
                                padding: '2px 7px', fontSize: 10, fontWeight: 700,
                                backgroundColor: 'var(--accent-info-bg)', color: 'var(--accent-info-text)',
                                borderRadius: 4,
                              }}>
                                {FIX_AREA_LABELS[fix.area] ?? fix.area}
                              </span>
                              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-strong)' }}>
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
                                borderRadius: 5, fontSize: 11,
                                fontFamily: 'ui-monospace, SF Mono, Monaco, Menlo, monospace',
                                color: 'var(--text-strong)', lineHeight: 1.5,
                              }}>
                                {fix.example}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* See score details — raw rubric, hidden by default */}
                  <div>
                    <button
                      onClick={() => setShowDetails(s => ({ ...s, [page.page_id]: !detailsOpen }))}
                      style={{
                        fontSize: 11, fontWeight: 600, color: 'var(--text-muted)',
                        background: 'none', border: 'none', cursor: 'pointer', padding: 0,
                      }}
                    >
                      {detailsOpen ? '▲ Hide score details' : '▼ See score details'}
                    </button>
                    {detailsOpen && (
                      <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {Object.entries(page.citability_breakdown).map(([key, pts]) => (
                          <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                            <span style={{
                              width: 16, fontWeight: 700,
                              color: pts > 0 ? 'var(--accent-success-text)' : 'var(--surface-border)',
                            }}>
                              {pts > 0 ? '✓' : '○'}
                            </span>
                            <span style={{ flex: 1, color: pts > 0 ? 'var(--text-strong)' : 'var(--text-faint)' }}>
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
                        {page.schema_types_found.length > 0 && (
                          <div style={{ marginTop: 8, fontSize: 11, color: 'var(--text-muted)' }}>
                            Schema found: {page.schema_types_found.join(', ')}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Pagination — load the next chunk instead of rendering all 500 at once */}
      {visibleCount < filtered.length && (
        <button
          onClick={() => setVisibleCount(c => c + PAGE_SIZE)}
          style={{
            marginTop: 12, padding: '10px 14px', width: '100%',
            fontSize: 12, fontWeight: 600, color: 'var(--text-muted)',
            background: 'var(--surface-mute)', border: '1px solid var(--surface-border)',
            borderRadius: 8, cursor: 'pointer',
          }}
        >
          Show {Math.min(PAGE_SIZE, filtered.length - visibleCount)} more
          <span style={{ color: 'var(--text-faint)' }}> · {filtered.length - visibleCount} remaining</span>
        </button>
      )}

      {/* Restructure modal */}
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

// ---------------------------------------------------------------------------
// BandStrip — single horizontal stacked bar + legend (replaces 4 big cards).
// ---------------------------------------------------------------------------

function BandStrip({ counts, total }: { counts: Record<string, number>; total: number }) {
  const safeTotal = total > 0 ? total : 1;

  return (
    <div>
      {/* Stacked segment bar */}
      <div style={{
        display: 'flex', height: 38, borderRadius: 10, overflow: 'hidden',
        border: '1px solid var(--surface-border)',
      }}>
        {BAND_ORDER.map(key => {
          const meta = BAND_META[key];
          const count = counts[key] ?? 0;
          if (count === 0) return null;
          const pct = (count / safeTotal) * 100;
          return (
            <div
              key={key}
              title={`${meta.label}: ${count}`}
              style={{
                width: `${pct}%`,
                backgroundColor: meta.bg,
                borderRight: '1px solid var(--surface-border)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                minWidth: 28,
              }}
            >
              <span style={{
                fontSize: 12, fontWeight: 800, color: meta.fg,
                fontVariantNumeric: 'tabular-nums',
              }}>
                {count}
              </span>
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div style={{
        marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 16,
      }}>
        {BAND_ORDER.map(key => {
          const meta = BAND_META[key];
          const count = counts[key] ?? 0;
          return (
            <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 7, opacity: count === 0 ? 0.5 : 1 }}>
              <span style={{
                width: 9, height: 9, borderRadius: 3, backgroundColor: meta.fg, flexShrink: 0,
              }} />
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-strong)' }}>
                {meta.label}
              </span>
              <span style={{
                fontSize: 11, fontWeight: 700, color: meta.fg, fontVariantNumeric: 'tabular-nums',
              }}>
                {count}
              </span>
              <span style={{ fontSize: 11, color: 'var(--text-faint)' }}>
                {meta.meaning}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
