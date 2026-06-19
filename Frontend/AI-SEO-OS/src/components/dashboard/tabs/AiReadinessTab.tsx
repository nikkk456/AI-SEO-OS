/**
 * AiReadinessTab — the AEO Audit page of the client dashboard.
 *
 * Client-first order (top to bottom):
 *   1. ReadinessHero          — composite AI Readiness score (grade ring) + plain
 *                               verdict + 3 sub-scores + trend vs last audit
 *   2. ActionPlanSection      — "Fix these first": one ranked, plain-language to-do
 *                               list aggregated across every audit
 *   3. PageCitabilitySection  — "Page health": band strip + worst-first page list,
 *                               plain-English why+fix, raw rubric behind a toggle
 *   4. ZeroClickRiskSection   — "Click protection": pages AI may answer for
 *   5. CtrCitabilitySection   — CTR vs citability (only when GSC is connected)
 *   6. SchemaSection          — "Technical setup" (developer-facing, collapsed)
 *
 * The Action Plan deep-links into Page Health via expandPageId/expandTick.
 * All sections gracefully degrade when their backing data is absent.
 */
import { useState } from 'react';
import { Bot } from 'lucide-react';
import type { AiReadinessData, GscCtrCitabilityRow } from '../../../lib/api';
import { Card, SectionHeader } from './_primitives';

import { ReadinessHero }          from './aireadiness/ReadinessHero';
import { ActionPlanSection }      from './aireadiness/ActionPlanSection';
import { ZeroClickRiskSection }   from './aireadiness/ZeroClickRiskSection';
import { SchemaSection }          from './aireadiness/SchemaSection';
import { PageCitabilitySection }  from './aireadiness/PageCitabilitySection';

interface Props {
  aiReadiness: AiReadinessData | null;
  websiteId: string | null;
  onRefresh: () => void;
  gscCtrCitability?: GscCtrCitabilityRow[];
  /** Present only for capped tiers — shows the "restructure more pages" CTA. */
  onUpgrade?: () => void;
}

export function AiReadinessTab({ aiReadiness, onRefresh, gscCtrCitability = [], onUpgrade }: Props) {
  // Deep-link state: Action Plan rows request a page open + scroll in Page Health.
  const [expandPageId, setExpandPageId] = useState<string | null>(null);
  const [expandTick, setExpandTick] = useState(0);
  const openPage = (pageId: string) => {
    setExpandPageId(pageId);
    setExpandTick(t => t + 1);
  };

  if (!aiReadiness || !aiReadiness.computed) {
    return (
      <div style={{
        padding: '48px 32px', textAlign: 'center',
        backgroundColor: 'var(--surface)',
        border: '1px solid var(--surface-border)',
        borderRadius: 14,
      }}>
        <Bot size={40} strokeWidth={1.5} style={{ marginBottom: 14, color: 'var(--text-muted)' }} />
        <h3 style={{ margin: '0 0 10px', fontSize: 20, fontWeight: 700, color: 'var(--text-strong)' }}>
          AEO Audit
        </h3>
        <p style={{
          color: 'var(--text-muted)', maxWidth: 460,
          margin: '0 auto 20px', fontSize: 14, lineHeight: 1.6,
        }}>
          Per-page AI citability scores, trust signals, and schema coverage —
          everything needed to get cited in Google AI Overviews, ChatGPT, and Perplexity.
          Runs automatically as part of analysis.
        </p>
        <button
          onClick={onRefresh}
          style={{
            padding: '9px 20px', fontSize: 13, fontWeight: 600,
            backgroundColor: 'var(--shell-green)', color: '#000',
            border: 'none', borderRadius: 8, cursor: 'pointer',
          }}
        >
          Refresh
        </button>
      </div>
    );
  }

  const zc = aiReadiness.zero_click_summary;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <ReadinessHero aiReadiness={aiReadiness} />

      <ActionPlanSection aiReadiness={aiReadiness} onOpenPage={openPage} />

      <PageCitabilitySection
        pages={aiReadiness.pages}
        bandCounts={aiReadiness.citability_summary.band_counts}
        excludedSummary={aiReadiness.excluded_summary}
        expandPageId={expandPageId}
        expandTick={expandTick}
        restructureQuota={aiReadiness.restructure_quota}
        onUpgrade={onUpgrade}
      />

      {zc && zc.computed && (
        <ZeroClickRiskSection zeroClick={zc} />
      )}

      {gscCtrCitability.length > 0 && (
        <CtrCitabilitySection rows={gscCtrCitability} />
      )}

      <SchemaSection schemaAudit={aiReadiness.schema_audit} eeat={aiReadiness.eeat} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// CTR vs Citability cross-analysis — shown when GSC is connected
// ---------------------------------------------------------------------------

const LABEL_META: Record<string, { fg: string; bg: string; label: string }> = {
  at_risk:             { fg: '#f87171', bg: '#f8717118', label: 'At Risk' },
  zero_click_confirmed:{ fg: '#fb923c', bg: '#fb923c18', label: 'Zero-Click' },
  performing:          { fg: '#4ade80', bg: '#4ade8018', label: 'Performing' },
  needs_work:          { fg: '#94a3b8', bg: '#94a3b818', label: 'Needs Work' },
};

function CtrCitabilitySection({ rows }: { rows: GscCtrCitabilityRow[] }) {
  return (
    <Card padding={24}>
      <SectionHeader
        eyebrow="Real Search Data"
        title="Clicks vs citability"
        subtitle="Pages where real click-through rate diverges from their AI citability score. Powered by Google Search Console."
      />

      <div style={{
        overflowX: 'auto',
        border: '1px solid var(--surface-border)', borderRadius: 10,
      }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ background: 'var(--surface-mute)' }}>
              {['Page', 'Status', 'Citability', 'Avg CTR', 'Impressions', 'Action'].map(h => (
                <th key={h} style={{
                  padding: '8px 14px', textAlign: 'left',
                  fontWeight: 600, color: 'var(--text-muted)',
                  borderBottom: '1px solid var(--surface-border)',
                }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              const meta = LABEL_META[row.label] ?? LABEL_META.needs_work;
              return (
                <tr key={i} style={{ borderBottom: '1px solid var(--surface-border)' }}>
                  <td style={{ padding: '10px 14px', color: 'var(--text-muted)', maxWidth: 260 }}>
                    <div style={{
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      fontSize: 11,
                    }}>
                      {row.page_url.replace(/^https?:\/\/[^/]+/, '') || '/'}
                    </div>
                  </td>
                  <td style={{ padding: '10px 14px' }}>
                    <span style={{
                      padding: '2px 8px', borderRadius: 99, fontSize: 10, fontWeight: 700,
                      background: meta.bg, color: meta.fg,
                    }}>
                      {meta.label}
                    </span>
                  </td>
                  <td style={{ padding: '10px 14px', color: 'var(--text-strong)', fontWeight: 600 }}>
                    {row.citability_score}
                  </td>
                  <td style={{ padding: '10px 14px', color: 'var(--text-muted)' }}>
                    {row.avg_ctr}%
                  </td>
                  <td style={{ padding: '10px 14px', color: 'var(--text-muted)' }}>
                    {row.total_impressions.toLocaleString()}
                  </td>
                  <td style={{ padding: '10px 14px', color: 'var(--text-muted)', fontSize: 11, maxWidth: 220 }}>
                    {row.note}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
