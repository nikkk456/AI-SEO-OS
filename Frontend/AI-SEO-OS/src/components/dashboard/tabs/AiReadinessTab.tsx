/**
 * AiReadinessTab — the AEO Audit page of the client dashboard.
 *
 * Sections (top to bottom):
 *   1. ReadinessHero          — eyebrow · pages scored · 4 sub-stats · E-E-A-T callout
 *   2. CitabilityBandsSection — 4-card band distribution (Highly Citable → Not AI-Ready)
 *   3. ZeroClickRiskSection   — 3-tile risk map + high-risk page list
 *   4. EEATSection            — trust signal chips + improvement plan (critical/quick wins/long-term)
 *   5. SchemaSection          — 4-tile audit stats + priority pages with copy-paste JSON-LD
 *   6. PageCitabilitySection  — expandable per-page list, worst first
 *
 * All sections gracefully degrade when their backing data is absent.
 * Sub-components live in ./aireadiness/ for clarity.
 */
import type { AiReadinessData, GscCtrCitabilityRow } from '../../../lib/api';

import { ReadinessHero }          from './aireadiness/ReadinessHero';
import { CitabilityBandsSection } from './aireadiness/CitabilityBandsSection';
import { ZeroClickRiskSection }   from './aireadiness/ZeroClickRiskSection';
import { EEATSection }            from './aireadiness/EEATSection';
import { SchemaSection }          from './aireadiness/SchemaSection';
import { PageCitabilitySection }  from './aireadiness/PageCitabilitySection';

interface Props {
  aiReadiness: AiReadinessData | null;
  websiteId: string | null;
  onRefresh: () => void;
  gscCtrCitability?: GscCtrCitabilityRow[];
}

export function AiReadinessTab({ aiReadiness, onRefresh, gscCtrCitability = [] }: Props) {
  if (!aiReadiness || !aiReadiness.computed) {
    return (
      <div style={{
        padding: '48px 32px', textAlign: 'center',
        backgroundColor: 'var(--surface)',
        border: '1px solid var(--surface-border)',
        borderRadius: 14,
      }}>
        <div style={{ fontSize: 40, marginBottom: 14 }}>🤖</div>
        <h3 style={{ margin: '0 0 10px', fontSize: 20, fontWeight: 700, color: 'var(--text-strong)' }}>
          AEO Audit
        </h3>
        <p style={{
          color: 'var(--text-muted)', maxWidth: 460,
          margin: '0 auto 20px', fontSize: 14, lineHeight: 1.6,
        }}>
          Per-page AI citability scores, E-E-A-T trust signals, and schema coverage —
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

      <CitabilityBandsSection aiReadiness={aiReadiness} />

      {zc && zc.computed && (
        <ZeroClickRiskSection zeroClick={zc} />
      )}

      {aiReadiness.eeat && (
        <EEATSection eeat={aiReadiness.eeat} />
      )}

      <SchemaSection schemaAudit={aiReadiness.schema_audit} />

      {gscCtrCitability.length > 0 && (
        <CtrCitabilitySection rows={gscCtrCitability} />
      )}

      <PageCitabilitySection pages={aiReadiness.pages} />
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
    <div style={{
      background: 'var(--surface)',
      border: '1px solid var(--surface-border)',
      borderRadius: 14, overflow: 'hidden',
    }}>
      <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--surface-border)' }}>
        <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-strong)', marginBottom: 3 }}>
          CTR vs Citability
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          Pages where real click-through rate diverges from AI citability score. Powered by Google Search Console.
        </div>
      </div>

      <div style={{ overflowX: 'auto' }}>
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
    </div>
  );
}
