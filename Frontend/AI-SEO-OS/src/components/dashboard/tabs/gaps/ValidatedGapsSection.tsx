/**
 * ValidatedGapsSection — the Signal-Validated Gap Architecture output.
 */
import { useState } from 'react';
import type { ValidatedGap, ValidatedGapsData } from '../../../../lib/api';
import { SectionHeader, useFadeIn } from '../_primitives';
import {
  Sparkles, MousePointerClick, Building2, Search, Users,
  ChevronDown, FileText, Code2, Filter, BarChart2,
  ArrowRight, Quote,
} from 'lucide-react';

interface Props {
  data: ValidatedGapsData;
}

// ---------------------------------------------------------------------------
// Meta maps
// ---------------------------------------------------------------------------

const AEO_META = {
  citation: {
    label: 'AI Citation',
    icon: Sparkles,
    fg: 'var(--shell-green)',
    bg: 'var(--accent-success-bg)',
    border: 'var(--accent-success-border)',
    accent: 'var(--shell-green)',
  },
  click_protection: {
    label: 'Click-Worthy',
    icon: MousePointerClick,
    fg: 'var(--accent-info-text)',
    bg: 'var(--accent-info-bg)',
    border: 'var(--accent-info-border)',
    accent: 'var(--accent-info-text)',
  },
} as const;

const FUNNEL_META: Record<string, { fg: string; bg: string }> = {
  TOFU: { fg: 'var(--accent-cyan-text)',    bg: 'var(--accent-info-bg)' },
  MOFU: { fg: 'var(--accent-ai-text)',      bg: 'var(--accent-ai-bg)' },
  BOFU: { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)' },
};

const SIGNAL_ICONS: Record<string, React.ElementType> = {
  structural: Building2,
  serp:       Search,
  community:  Users,
};

const SIGNAL_LABELS: Record<string, string> = {
  structural: 'Site structure',
  serp:       'SERP data',
  community:  'Community demand',
};

// ---------------------------------------------------------------------------

export function ValidatedGapsSection({ data }: Props) {
  const ref = useFadeIn(120);
  if (!data.computed || data.top_gaps.length === 0) return null;

  return (
    <div ref={ref}>
      <SectionHeader
        eyebrow="Your Top Content Opportunities"
        title={`${data.top_gaps.length} validated gaps — ready to write`}
        subtitle="Each opportunity passed market-demand validation across site structure, competitor SERP, and real community discussion, then was ranked by fit to your business."
      />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {data.top_gaps.map(g => <TopGapCard key={g.rank} gap={g} />)}
      </div>

      {/* Reserve Pool — hidden from client, available in admin panel */}
      {/* {data.reserve_gaps.length > 0 && (...)} */}
    </div>
  );
}

// ---------------------------------------------------------------------------

function TopGapCard({ gap }: { gap: ValidatedGap }) {
  const [open, setOpen] = useState(false);
  const brief = gap.brief;

  const aeoType = brief?.aeo_classification?.type;
  const aeo = aeoType ? AEO_META[aeoType] : null;
  const funnel = brief?.funnel_stage ? FUNNEL_META[brief.funnel_stage] : null;
  const accentColor = aeo?.accent ?? 'var(--surface-border)';
  const score = gap.unified_score ?? 0;
  const scorePct = Math.min(100, Math.max(0, (score / 100) * 100));

  return (
    <div style={{
      borderRadius: 12,
      border: '1px solid var(--surface-border)',
      borderLeft: `3px solid ${accentColor}`,
      backgroundColor: 'var(--surface)',
      overflow: 'hidden',
      transition: 'border-color 0.15s',
    }}>
      {/* ── Collapsed header ── */}
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          width: '100%', textAlign: 'left', cursor: 'pointer',
          background: 'transparent', border: 'none',
          padding: '18px 20px',
          display: 'flex', alignItems: 'center', gap: 16,
        }}
      >
        {/* Rank */}
        <div style={{
          flexShrink: 0,
          width: 36, height: 36, borderRadius: 8,
          backgroundColor: 'var(--surface-mute)',
          border: '1px solid var(--surface-border)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontFamily: 'ui-monospace, SF Mono, Monaco, monospace',
          fontSize: 13, fontWeight: 700,
          color: accentColor,
        }}>
          {String(gap.rank).padStart(2, '0')}
        </div>

        {/* Main content */}
        <div style={{ flex: 1, minWidth: 0 }}>
          {/* AEO badge + funnel */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 7, flexWrap: 'wrap' }}>
            {aeo && (
              <span style={{
                display: 'inline-flex', alignItems: 'center', gap: 4,
                padding: '3px 8px', fontSize: 10, fontWeight: 700,
                letterSpacing: '0.04em', textTransform: 'uppercase',
                backgroundColor: aeo.bg, color: aeo.fg,
                border: `1px solid ${aeo.border}`,
                borderRadius: 6,
              }}>
                <aeo.icon size={10} />
                {aeo.label}
              </span>
            )}
            {funnel && brief?.funnel_stage && (
              <span style={{
                padding: '3px 8px', fontSize: 10, fontWeight: 700,
                letterSpacing: '0.04em', textTransform: 'uppercase',
                backgroundColor: funnel.bg, color: funnel.fg,
                borderRadius: 6,
              }}>
                {brief.funnel_stage}
              </span>
            )}
            {brief?.content_format && (
              <span style={{
                padding: '3px 8px', fontSize: 10, fontWeight: 600,
                color: 'var(--text-faint)',
                backgroundColor: 'var(--surface-mute)',
                borderRadius: 6, textTransform: 'capitalize',
              }}>
                {brief.content_format}
              </span>
            )}
          </div>

          {/* Topic title */}
          <div style={{
            fontSize: 15, fontWeight: 700,
            color: 'var(--text-strong)',
            lineHeight: 1.3,
            letterSpacing: '-0.01em',
          }}>
            {gap.topic}
          </div>

          {/* Signal icons row */}
          {gap.signals.length > 0 && (
            <div style={{
              display: 'flex', alignItems: 'center', gap: 10, marginTop: 8,
            }}>
              {gap.signals.map(s => {
                const Icon = SIGNAL_ICONS[s];
                return Icon ? (
                  <span key={s} style={{
                    display: 'inline-flex', alignItems: 'center', gap: 4,
                    fontSize: 10, color: 'var(--text-faint)', fontWeight: 500,
                  }}>
                    <Icon size={10} />
                    {SIGNAL_LABELS[s]}
                  </span>
                ) : null;
              })}
            </div>
          )}
        </div>

        {/* Score + chevron */}
        <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ textAlign: 'right' }}>
            <div style={{
              fontSize: 22, fontWeight: 800, color: 'var(--text-strong)',
              letterSpacing: '-0.03em', lineHeight: 1,
              fontVariantNumeric: 'tabular-nums',
            }}>
              {score > 0 ? score : '—'}
            </div>
            <div style={{ marginTop: 5, width: 56, height: 3, borderRadius: 99, backgroundColor: 'var(--surface-mute)', overflow: 'hidden' }}>
              <div style={{
                height: '100%', borderRadius: 99,
                width: `${scorePct}%`,
                backgroundColor: accentColor,
                transition: 'width 0.6s ease',
              }} />
            </div>
            <div style={{
              marginTop: 3, fontSize: 9, fontWeight: 700,
              textTransform: 'uppercase', letterSpacing: '0.08em',
              color: 'var(--text-faint)',
            }}>
              score
            </div>
          </div>

          <ChevronDown
            size={16}
            style={{
              color: 'var(--text-faint)',
              transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 0.2s ease',
              flexShrink: 0,
            }}
          />
        </div>
      </button>

      {/* ── Expanded brief ── */}
      {open && (
        <div style={{
          borderTop: '1px solid var(--surface-border)',
          backgroundColor: 'var(--surface-soft)',
        }}>
          {!brief ? (
            <div style={{ padding: '20px 24px', fontSize: 13, color: 'var(--text-muted)' }}>
              Content brief is being generated.
            </div>
          ) : (
            <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 18 }}>

              {/* Answer-first opening */}
              {brief.answer_first_opening && (
                <div style={{
                  display: 'flex', gap: 12, alignItems: 'flex-start',
                  padding: '14px 16px',
                  backgroundColor: 'var(--surface)',
                  border: '1px solid var(--surface-border)',
                  borderLeft: `3px solid ${accentColor}`,
                  borderRadius: 8,
                }}>
                  <Quote size={14} style={{ color: accentColor, flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <div style={{
                      fontSize: 9, fontWeight: 700, textTransform: 'uppercase',
                      letterSpacing: '0.10em', color: 'var(--text-faint)', marginBottom: 6,
                    }}>
                      Answer-first opening · ready to paste
                    </div>
                    <p style={{
                      margin: 0, fontSize: 13, lineHeight: 1.65,
                      color: 'var(--text-default)', fontStyle: 'italic',
                    }}>
                      {brief.answer_first_opening}
                    </p>
                  </div>
                </div>
              )}

              {/* 4 meta stats */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                gap: 8,
              }}>
                <MetaTile icon={FileText} label="Format"  value={brief.content_format} />
                <MetaTile icon={Code2}    label="Schema"  value={brief.schema_to_implement} />
                <MetaTile icon={Filter}   label="Funnel"  value={brief.funnel_stage} />
                <MetaTile
                  icon={BarChart2}
                  label="Keyword data"
                  value={brief.search_volume != null
                    ? `${brief.search_volume.toLocaleString()}/mo`
                    : `${brief.data_confidence ?? 'community'} confidence`}
                />
              </div>

              {/* Entity cluster */}
              {brief.entity_cluster && brief.entity_cluster.length > 0 && (
                <div>
                  <div style={{
                    fontSize: 9, fontWeight: 700, textTransform: 'uppercase',
                    letterSpacing: '0.10em', color: 'var(--text-faint)', marginBottom: 8,
                  }}>
                    Must cover to win topical authority
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {brief.entity_cluster.map((e, i) => (
                      <span key={i} style={{
                        display: 'inline-flex', alignItems: 'center', gap: 5,
                        padding: '4px 10px', fontSize: 11, fontWeight: 500,
                        backgroundColor: 'var(--surface)',
                        border: '1px solid var(--surface-border)',
                        color: 'var(--text-default)',
                        borderRadius: 6,
                      }}>
                        <ArrowRight size={9} style={{ color: accentColor, flexShrink: 0 }} />
                        {e}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Why it converts + rationale */}
              {(brief.conversion_logic || brief.rationale) && (
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: brief.conversion_logic && brief.rationale ? '1fr 1fr' : '1fr',
                  gap: 10,
                }}>
                  {brief.conversion_logic && (
                    <InsightBlock label="Why it converts" text={brief.conversion_logic} />
                  )}
                  {brief.rationale && (
                    <InsightBlock label="Why this, why now" text={brief.rationale} />
                  )}
                </div>
              )}

            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function MetaTile({ icon: Icon, label, value }: {
  icon: React.ElementType; label: string; value?: string | null;
}) {
  return (
    <div style={{
      padding: '10px 12px',
      backgroundColor: 'var(--surface)',
      border: '1px solid var(--surface-border)',
      borderRadius: 8,
    }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 5,
        fontSize: 9, fontWeight: 700, textTransform: 'uppercase',
        letterSpacing: '0.08em', color: 'var(--text-faint)', marginBottom: 5,
      }}>
        <Icon size={9} />
        {label}
      </div>
      <div style={{
        fontSize: 12, fontWeight: 600, color: 'var(--text-strong)',
        textTransform: 'capitalize',
      }}>
        {value || '—'}
      </div>
    </div>
  );
}

function InsightBlock({ label, text }: { label: string; text: string }) {
  return (
    <div style={{
      padding: '12px 14px',
      backgroundColor: 'var(--surface)',
      border: '1px solid var(--surface-border)',
      borderRadius: 8,
    }}>
      <div style={{
        fontSize: 9, fontWeight: 700, textTransform: 'uppercase',
        letterSpacing: '0.10em', color: 'var(--text-faint)', marginBottom: 6,
      }}>
        {label}
      </div>
      <p style={{ margin: 0, fontSize: 12, lineHeight: 1.65, color: 'var(--text-default)' }}>
        {text}
      </p>
    </div>
  );
}
