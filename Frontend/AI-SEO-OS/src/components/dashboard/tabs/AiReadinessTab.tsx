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
import type { AiReadinessData } from '../../../lib/api';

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
}

export function AiReadinessTab({ aiReadiness, onRefresh }: Props) {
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

      <PageCitabilitySection pages={aiReadiness.pages} />
    </div>
  );
}
