/**
 * TopicClusters — the per-cluster narrative.
 *
 * Each cluster card shows:
 *   - Title + zone badge + priority pill + citability pill
 *   - "Why" reason
 *   - Overall / Coverage / Depth score badges
 *   - Funnel balance bar
 *   - Covered / Missing subtopic chips
 *   - LLM assessment + footer stats
 *
 * Sorted by action_priority (1 = most urgent) ascending.
 */
import { useState } from 'react';
import type { AuthorityData, AuthorityScore } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';
import { UpgradeCallout } from '../../UpgradeCallout';

/** How many subtopic chips to show before collapsing the rest behind a toggle. */
const SUBTOPIC_COLLAPSE_AT = 3;

interface Props {
  authority: AuthorityData;
  /**
   * When set, only the top-N clusters (by action priority) are rendered.
   * The rest are hidden from the client view — but never discarded; the
   * admin dashboard renders the full list via its own component.
   */
  maxClusters?: number;
  /** Present only for capped tiers — shows the "unlock all clusters" CTA. */
  onUpgrade?: () => void;
}

const ZONE_META: Record<'A' | 'B' | 'C' | 'D', { color: string; bg: string; border: string; label: string }> = {
  A: { color: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)', border: 'var(--accent-success-border)', label: 'A · Cited' },
  B: { color: 'var(--accent-info-text)',    bg: 'var(--accent-info-bg)',    border: 'var(--accent-info-border)',    label: 'B · Protect' },
  C: { color: 'var(--text-muted)',          bg: 'var(--surface-mute)',      border: 'var(--surface-border)',        label: 'C · Skip' },
  D: { color: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)', label: 'D · Opportunity' },
};

const POTENTIAL_META: Record<string, { fg: string; bg: string }> = {
  high:   { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-pill-bg)' },
  medium: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-pill-bg)' },
  low:    { fg: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-pill-bg)' },
};

export function TopicClusters({ authority, maxClusters, onUpgrade }: Props) {
  const ref = useFadeIn(240);
  const zonesAvailable = !!authority.zone_matrix?.computed;

  const sorted = [...authority.authority_scores].sort((a, b) => {
    if (zonesAvailable) {
      const ap = a.action_priority ?? 99;
      const bp = b.action_priority ?? 99;
      if (ap !== bp) return ap - bp;
    }
    return a.overall_score - b.overall_score;
  });

  if (sorted.length === 0) return null;

  // Show only the top-N highest-priority clusters when capped; the rest stay
  // hidden (not removed) so the user focuses on what to fix first.
  const visible = maxClusters != null ? sorted.slice(0, maxClusters) : sorted;
  const hiddenCount = sorted.length - visible.length;
  const capped = hiddenCount > 0;

  return (
    <div ref={ref}>
      <div style={{ marginBottom: 14 }}>
        <SectionHeader
          eyebrow="Cluster Detail"
          title={
            capped
              ? `Top ${visible.length} priority ${visible.length === 1 ? 'cluster' : 'clusters'}`
              : `${visible.length} topic ${visible.length === 1 ? 'cluster' : 'clusters'}`
          }
          subtitle={
            capped
              ? `Your ${visible.length} highest-priority clusters to fix first — ${hiddenCount} more tracked behind the scenes.`
              : zonesAvailable
              ? 'Ordered by action priority — the most urgent fixes appear first.'
              : 'Ordered by overall authority — weakest topics appear first.'
          }
        />
      </div>

      <div style={{
        // Capped (client) view shows a short, fully-visible list; the full
        // list keeps the fixed-height scroll container.
        ...(capped ? {} : {
          height: 680,
          overflowY: 'auto',
          paddingRight: 4,
          scrollbarWidth: 'thin',
          scrollbarColor: 'var(--surface-border) transparent',
        }),
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      } as React.CSSProperties}>
        {visible.map(score => <TopicClusterCard key={score.topic_name} score={score} />)}
      </div>

      {capped && onUpgrade && (
        <div style={{ marginTop: 14 }}>
          <UpgradeCallout
            onUpgrade={onUpgrade}
            title={`${hiddenCount} more topic ${hiddenCount === 1 ? 'cluster is' : 'clusters are'} mapped on your site`}
            subtitle="Your plan shows your top-priority clusters only. Upgrade your plan to see every topic cluster, its zone and its full action plan."
          />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function TopicClusterCard({ score }: { score: AuthorityScore }) {
  const zone = score.zone;
  const zMeta = zone ? ZONE_META[zone] : null;
  const potential = score.citability_potential
    ? POTENTIAL_META[score.citability_potential]
    : null;

  return (
    <Card padding={22} style={zMeta ? { borderLeft: `3px solid ${zMeta.color}` } : undefined}>
      {/* Header */}
      <div style={{
        display: 'flex', justifyContent: 'space-between',
        alignItems: 'flex-start', gap: 16, marginBottom: 14,
        flexWrap: 'wrap',
      }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          {/* Pills row */}
          <div style={{
            display: 'flex', alignItems: 'center', gap: 8,
            marginBottom: 8, flexWrap: 'wrap',
          }}>
            {score.action_priority != null && (
              <PriorityChip priority={score.action_priority} />
            )}
            {zMeta && (
              <Pill bg={zMeta.bg} fg={zMeta.color} border={zMeta.border}>
                {zMeta.label}
              </Pill>
            )}
            {potential && score.citability_potential && (
              <Pill bg={potential.bg} fg={potential.fg}>
                {score.citability_potential} citability
              </Pill>
            )}
          </div>

          <h3 style={{
            margin: 0, fontSize: 17, fontWeight: 700, color: 'var(--text-strong)',
            letterSpacing: '-0.01em', lineHeight: 1.3,
          }}>
            {score.topic_name}
          </h3>

          {score.zone_reason && (
            <div style={{
              marginTop: 6, fontSize: 13, color: 'var(--text-default)',
              lineHeight: 1.55, display: 'flex', gap: 6,
            }}>
              <span style={{
                fontSize: 9, fontWeight: 700, letterSpacing: '0.10em',
                textTransform: 'uppercase', color: 'var(--accent-ai-text)',
                marginTop: 2, flexShrink: 0,
              }}>
                Why
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>{score.zone_reason}</span>
            </div>
          )}
        </div>

        {/* Score badges */}
        <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
          <ScorePill label="Overall"  value={score.overall_score}  color="var(--accent-ai-text)" />
          <ScorePill label="Coverage" value={score.coverage_score} color="var(--accent-cyan-text)" />
          <ScorePill label="Depth"    value={score.depth_score}    color="var(--accent-teal-text)" />
        </div>
      </div>

      {/* Funnel balance bar */}
      <div style={{ marginBottom: 16 }}>
        <div style={{
          fontSize: 10, fontWeight: 700, letterSpacing: '0.08em',
          textTransform: 'uppercase', color: 'var(--text-faint)',
          marginBottom: 6,
        }}>
          Funnel Balance
        </div>
        <div style={{
          display: 'flex', height: 8,
          borderRadius: 99, overflow: 'hidden',
          backgroundColor: 'var(--surface-mute)',
        }}>
          <Seg pct={score.funnel_balance.tofu ?? 0} color="var(--accent-cyan-text)" />
          <Seg pct={score.funnel_balance.mofu ?? 0} color="var(--accent-ai-text)" />
          <Seg pct={score.funnel_balance.bofu ?? 0} color="var(--accent-success-text)" />
        </div>
        <div style={{
          display: 'flex', gap: 14, marginTop: 6, fontSize: 11,
          fontVariantNumeric: 'tabular-nums',
        }}>
          <FunnelLabel label="TOFU" pct={score.funnel_balance.tofu ?? 0} color="var(--accent-cyan-text)" />
          <FunnelLabel label="MOFU" pct={score.funnel_balance.mofu ?? 0} color="var(--accent-ai-text)" />
          <FunnelLabel label="BOFU" pct={score.funnel_balance.bofu ?? 0} color="var(--accent-success-text)" />
        </div>
      </div>

      {/* Covered / Missing */}
      {(score.found_subtopics.length > 0 || score.missing_subtopics.length > 0) && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
          {score.found_subtopics.length > 0 && (
            <SubtopicChips
              label={`Covered (${score.found_subtopics.length})`}
              labelColor="var(--accent-success-text)"
              chipBg="var(--accent-success-bg)"
              chipBorder="var(--accent-success-border)"
              chipFg="var(--accent-success-text)"
              items={score.found_subtopics}
            />
          )}
          {score.missing_subtopics.length > 0 && (
            <SubtopicChips
              label={`Missing (${score.missing_subtopics.length})`}
              labelColor="var(--accent-danger-text)"
              chipBg="var(--accent-danger-bg)"
              chipBorder="var(--accent-danger-border)"
              chipFg="var(--accent-danger-text)"
              items={score.missing_subtopics}
            />
          )}
        </div>
      )}

      {/* LLM assessment */}
      {score.llm_assessment && (
        <div style={{
          padding: '10px 12px', marginBottom: 12,
          backgroundColor: 'var(--surface-mute)',
          border: '1px dashed var(--surface-border)',
          borderRadius: 8,
          fontSize: 12, color: 'var(--text-default)',
          lineHeight: 1.55, fontStyle: 'italic',
        }}>
          {score.llm_assessment}
        </div>
      )}

      {/* Footer stats */}
      <div style={{
        display: 'flex', gap: 14, fontSize: 11,
        color: 'var(--text-faint)',
      }}>
        <FooterStat>{score.page_count} pages</FooterStat>
        <FooterStat>~{score.avg_word_count.toLocaleString()} avg words</FooterStat>
        {score.weak_pages.length > 0 && (
          <FooterStat color="var(--accent-orange-text)">
            {score.weak_pages.length} thin
          </FooterStat>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------

function PriorityChip({ priority }: { priority: number }) {
  return (
    <span
      title="Action priority (1 = most urgent)"
      style={{
        padding: '3px 8px', fontSize: 10, fontWeight: 700,
        letterSpacing: '0.02em',
        backgroundColor: 'var(--text-strong)',
        color: 'var(--surface)',
        borderRadius: 5,
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      P{priority}
    </span>
  );
}

function Pill({ children, bg, fg, border }: {
  children: React.ReactNode; bg: string; fg: string; border?: string;
}) {
  return (
    <span style={{
      padding: '3px 9px', fontSize: 10, fontWeight: 700,
      letterSpacing: '0.04em', textTransform: 'uppercase',
      backgroundColor: bg, color: fg,
      border: border ? `1px solid ${border}` : undefined,
      borderRadius: 99,
    }}>
      {children}
    </span>
  );
}

function ScorePill({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div style={{
      padding: '8px 12px',
      backgroundColor: 'var(--surface-mute)',
      border: '1px solid var(--surface-border)',
      borderRadius: 9,
      textAlign: 'center',
      minWidth: 64,
    }}>
      <div style={{
        fontSize: 18, fontWeight: 700, color,
        letterSpacing: '-0.02em', lineHeight: 1,
        fontVariantNumeric: 'tabular-nums',
      }}>
        {Math.round(value)}
      </div>
      <div style={{
        marginTop: 4, fontSize: 9, fontWeight: 600,
        color: 'var(--text-faint)', textTransform: 'uppercase',
        letterSpacing: '0.06em',
      }}>
        {label}
      </div>
    </div>
  );
}

function Seg({ pct, color }: { pct: number; color: string }) {
  if (pct === 0) return null;
  return (
    <div style={{
      width: `${pct * 100}%`,
      backgroundColor: color,
      transition: 'width 0.6s ease',
    }} />
  );
}

function FunnelLabel({ label, pct, color }: { label: string; pct: number; color: string }) {
  return (
    <span style={{ color, fontWeight: 600 }}>
      {label} <span style={{ color: 'var(--text-faint)' }}>{Math.round(pct * 100)}%</span>
    </span>
  );
}

function SubtopicChips({ label, labelColor, chipBg, chipBorder, chipFg, items }: {
  label: string; labelColor: string; chipBg: string; chipBorder: string; chipFg: string; items: string[];
}) {
  const [expanded, setExpanded] = useState(false);
  const overflow = items.length - SUBTOPIC_COLLAPSE_AT;
  const collapsible = overflow > 0;
  // Keep the card compact by default: long chip lists collapse to the first
  // few items and reveal the rest only when the user opts in.
  const visible = expanded || !collapsible ? items : items.slice(0, SUBTOPIC_COLLAPSE_AT);

  return (
    <div>
      <div style={{
        fontSize: 10, fontWeight: 700, color: labelColor,
        textTransform: 'uppercase', letterSpacing: '0.06em',
        marginBottom: 6,
      }}>
        {label}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
        {visible.map(s => (
          <span
            key={s}
            style={{
              padding: '3px 9px', fontSize: 11,
              backgroundColor: chipBg,
              border: `1px solid ${chipBorder}`,
              color: chipFg,
              borderRadius: 99,
            }}
          >
            {s}
          </span>
        ))}
        {collapsible && (
          <button
            type="button"
            onClick={() => setExpanded(e => !e)}
            style={{
              padding: '3px 9px', fontSize: 11, fontWeight: 600,
              backgroundColor: 'transparent',
              border: `1px dashed ${chipBorder}`,
              color: labelColor,
              borderRadius: 99,
              cursor: 'pointer',
              lineHeight: 1.4,
            }}
          >
            {expanded ? 'Show less' : `+${overflow} more`}
          </button>
        )}
      </div>
    </div>
  );
}

function FooterStat({ children, color }: { children: React.ReactNode; color?: string }) {
  return (
    <span style={{ color: color ?? 'var(--text-faint)' }}>
      {children}
    </span>
  );
}
