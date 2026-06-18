/**
 * FunnelRiskSection — TOFU/MOFU/BOFU funnel health + zero-click cross-reference.
 *
 *   1. Six-tile stat row (TOFU/MOFU/BOFU + at-risk derivatives)
 *   2. Urgent message banner (if any)
 *   3. TOFU action plan (4 bucket cards, scrollable URL lists)
 *   4. MOFU/BOFU protection card
 */
import { AlertTriangle } from 'lucide-react';
import type { FunnelRiskData, TofuActionPlan } from '../../../../lib/api';
import {
  Card, ScrollArea, SectionHeader, StackedCard, useFadeIn,
} from '../_primitives';

interface Props {
  funnelRisk: FunnelRiskData;
}

const PROTECTION_META: Record<string, { fg: string; bg: string; border: string; label: string }> = {
  high:   { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)', border: 'var(--accent-success-border)', label: 'Protected' },
  medium: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)', label: 'Partially Protected' },
  low:    { fg: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-bg)',  border: 'var(--accent-danger-border)',  label: 'Exposed' },
};

const TOFU_BUCKETS: Record<keyof TofuActionPlan, {
  label: string; description: string; fg: string; bg: string; border: string;
}> = {
  optimise_for_citation: {
    label: 'Optimise for Citation', description: 'High citability — push it over the line to get cited.',
    fg: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)', border: 'var(--accent-success-border)',
  },
  add_unique_data_to_protect_clicks: {
    label: 'Add Unique Data', description: 'AI answers itself — add original stats/opinion to keep clicks.',
    fg: 'var(--accent-info-text)', bg: 'var(--accent-info-bg)', border: 'var(--accent-info-border)',
  },
  rebuild_as_comparison: {
    label: 'Rebuild as Comparison', description: 'Generic content — rewrite as comparison / case study.',
    fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)',
  },
  consolidate_or_remove: {
    label: 'Consolidate or Remove', description: 'Neither citable nor click-worthy — merge or delete.',
    fg: 'var(--accent-danger-text)', bg: 'var(--accent-danger-bg)', border: 'var(--accent-danger-border)',
  },
};

export function FunnelRiskSection({ funnelRisk }: Props) {
  const ref = useFadeIn(160);
  const s = funnelRisk.stats;
  const totalInPlan = (Object.values(funnelRisk.tofu_action_plan) as string[][])
    .reduce((sum, arr) => sum + arr.length, 0);
  const protection = funnelRisk.mofu_bofu_protection_score
    ? PROTECTION_META[funnelRisk.mofu_bofu_protection_score]
    : null;

  return (
    <div ref={ref}>
      <Card padding={24}>
        <SectionHeader
          eyebrow="Funnel Risk Report"
          title="TOFU × Zero-Click × Citability"
          subtitle="Where pages are losing both citations and clicks — and what to do about each."
        />

        {/* 6-tile stat row */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(6, minmax(0, 1fr))',
          gap: 10, marginBottom: 16,
        }}>
          <StatTile label="TOFU"          value={s.total_tofu_pages}                    fg="var(--accent-cyan-text)"    bg="var(--accent-info-bg)" />
          <StatTile label="MOFU"          value={s.total_mofu_pages}                    fg="var(--accent-ai-text)"      bg="var(--accent-ai-pill-bg)" />
          <StatTile label="BOFU"          value={s.total_bofu_pages}                    fg="var(--accent-success-text)" bg="var(--accent-success-bg)" />
          <StatTile label="High Risk TOFU" value={s.high_risk_tofu_pages}              fg="var(--accent-danger-text)"  bg="var(--accent-danger-bg)" />
          <StatTile label="Citation Ready" value={s.tofu_citation_ready}                fg="var(--accent-success-text)" bg="var(--accent-success-bg)" />
          <StatTile label="Dead Weight"    value={s.tofu_neither_citable_nor_click_worthy} fg="var(--text-default)"      bg="var(--surface-mute)" />
        </div>

        {/* Urgent message */}
        {funnelRisk.urgent_message && (
          <div style={{
            display: 'flex', alignItems: 'flex-start', gap: 10,
            padding: '12px 14px', marginBottom: 16,
            backgroundColor: 'var(--accent-orange-bg)',
            border: '1px solid var(--accent-orange-border)',
            borderRadius: 10,
          }}>
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1, color: 'var(--accent-orange-text)' }} />
            <div style={{
              flex: 1, fontSize: 13, color: 'var(--accent-orange-text)',
              lineHeight: 1.55,
            }}>
              {funnelRisk.urgent_message}
            </div>
          </div>
        )}

        {/* TOFU action plan grid */}
        {totalInPlan > 0 && (
          <div style={{ marginBottom: protection ? 16 : 0 }}>
            <div style={{
              fontSize: 11, fontWeight: 700, letterSpacing: '0.08em',
              textTransform: 'uppercase', color: 'var(--text-faint)',
              marginBottom: 10,
            }}>
              TOFU Action Plan
            </div>
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: 10,
              alignItems: 'stretch',
            }}>
              {(Object.keys(TOFU_BUCKETS) as Array<keyof TofuActionPlan>).map(key => {
                const meta = TOFU_BUCKETS[key];
                const urls = funnelRisk.tofu_action_plan[key] ?? [];
                if (urls.length === 0) return null;
                return (
                  <BucketCard key={key} meta={meta} urls={urls} />
                );
              })}
            </div>
          </div>
        )}

        {/* MOFU/BOFU protection */}
        {protection && (
          <div style={{
            padding: '14px 16px',
            backgroundColor: protection.bg,
            border: `1px solid ${protection.border}`,
            borderRadius: 10,
          }}>
            <div style={{
              fontSize: 11, fontWeight: 700, letterSpacing: '0.08em',
              textTransform: 'uppercase', color: protection.fg,
              marginBottom: 6,
            }}>
              MOFU / BOFU Protection · {protection.label}
            </div>
            {funnelRisk.mofu_bofu_reasoning && (
              <div style={{ fontSize: 13, color: 'var(--text-default)', lineHeight: 1.55 }}>
                {funnelRisk.mofu_bofu_reasoning}
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------

function StatTile({ label, value, fg, bg }: { label: string; value: number; fg: string; bg: string }) {
  return (
    <div style={{
      padding: '14px 12px',
      backgroundColor: bg,
      borderRadius: 10,
      textAlign: 'center',
    }}>
      <div style={{
        fontSize: 26, fontWeight: 700, color: fg,
        letterSpacing: '-0.02em', lineHeight: 1,
        fontVariantNumeric: 'tabular-nums',
      }}>
        {value}
      </div>
      <div style={{
        marginTop: 6, fontSize: 10, fontWeight: 600,
        color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em',
      }}>
        {label}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

interface BucketCardProps {
  meta: typeof TOFU_BUCKETS[keyof TofuActionPlan];
  urls: string[];
}

function BucketCard({ meta, urls }: BucketCardProps) {
  return (
    <div style={{
      padding: 14,
      backgroundColor: meta.bg,
      border: `1px solid ${meta.border}`,
      borderRadius: 10,
      display: 'flex',
      flexDirection: 'column',
      minHeight: 0,
      maxHeight: 280,
      overflow: 'hidden',
      minWidth: 0,
    }}>
      <div style={{ marginBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
          <span style={{
            fontSize: 13, fontWeight: 700, color: meta.fg,
            letterSpacing: '-0.005em',
          }}>
            {meta.label}
          </span>
          <span style={{
            fontSize: 11, fontWeight: 600, color: meta.fg, opacity: 0.7,
            fontVariantNumeric: 'tabular-nums',
          }}>
            · {urls.length}
          </span>
        </div>
        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3, lineHeight: 1.4 }}>
          {meta.description}
        </div>
      </div>

      <ScrollArea>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {urls.map(url => (
            <a
              key={url}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'block',
                padding: '6px 9px',
                fontSize: 11, fontFamily: 'ui-monospace, SF Mono, Monaco, Menlo, monospace',
                color: 'var(--accent-info-text)',
                backgroundColor: 'var(--surface)',
                border: '1px solid var(--surface-border)',
                borderRadius: 6,
                textDecoration: 'none',
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                width: '100%', boxSizing: 'border-box', minWidth: 0,
              }}
            >
              {url}
            </a>
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}

// Re-export StackedCard so unused-import lint stays quiet if you add it later.
export { StackedCard };
