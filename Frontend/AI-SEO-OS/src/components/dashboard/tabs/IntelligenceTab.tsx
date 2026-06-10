/**
 * IntelligenceTab — the AI's analyst report on the business.
 *
 * Sections (top to bottom):
 *   1. BusinessIdentity   — hero (business model · industry · entity type · brand strength)
 *   2. AudienceProfile    — target audience + competitive positioning
 *   3. ValueArchitecture  — core offers · pain points · conversion goals (+ value props)
 *   4. AISearchLandscape  — queries that trigger AI Overviews · citation formats · click-safe
 *   5. EntityGaps         — missing + weakly-defined entities (Phase 3 M3)
 *   6. BrandEntityPlan    — recommendations + sameAs links (Phase 3 M3)
 *   7. HomepageSchemaCode — copy-paste JSON-LD
 *
 * Every section is composed of its own file in ./intelligence/ and degrades
 * gracefully when its backing data is missing.
 */
import type {
  IntelligenceData, EntityOptimizationData,
} from '../../../lib/api';

import { BusinessIdentity }    from './intelligence/BusinessIdentity';
import { AudienceProfile }     from './intelligence/AudienceProfile';
import { CompetitorsSection }  from './intelligence/CompetitorsSection';
import { ValueArchitecture }   from './intelligence/ValueArchitecture';
import { AISearchLandscape }   from './intelligence/AISearchLandscape';
import { EntityGaps }          from './intelligence/EntityGaps';
import { BrandEntityPlan }     from './intelligence/BrandEntityPlan';
import { HomepageSchemaCode }  from './intelligence/HomepageSchemaCode';

interface Props {
  intelligence: IntelligenceData | null;
  entityOptimization?: EntityOptimizationData | null;
  websiteId: string | null;
  onRefreshIntelligence: () => void;
  onResumePipeline: () => void;
}

export function IntelligenceTab({
  intelligence, entityOptimization, websiteId,
  onRefreshIntelligence, onResumePipeline,
}: Props) {
  // ─── Empty / loading states ────────────────────────────────────────────
  if (!intelligence?.analysis_ready) {
    return (
      <EmptyState
        websiteId={websiteId}
        onRefresh={onRefreshIntelligence}
        onResume={onResumePipeline}
      />
    );
  }
  if (!intelligence.business_understanding) {
    return (
      <div style={{
        padding: 48, textAlign: 'center',
        backgroundColor: 'var(--surface)',
        border: '1px solid var(--surface-border)',
        borderRadius: 12,
        color: 'var(--text-muted)', fontSize: 14,
      }}>
        No business intelligence available yet.
      </div>
    );
  }

  const bu = intelligence.business_understanding;
  const homepageSchema = entityOptimization?.computed
    ? entityOptimization.homepage_org_schema
    : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <BusinessIdentity bu={bu} />

      {/* Hidden from client dashboard — data still feeds downstream pipeline */}
      {/* <AudienceProfile bu={bu} /> */}
      {/* <CompetitorsSection bu={bu} /> */}
      {/* <ValueArchitecture bu={bu} /> */}

      <AISearchLandscape bu={bu} />

      {entityOptimization?.computed && (
        <>
          <EntityGaps data={entityOptimization} />
          <BrandEntityPlan data={entityOptimization} />
          {homepageSchema && <HomepageSchemaCode schema={homepageSchema} />}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function EmptyState({
  websiteId, onRefresh, onResume,
}: { websiteId: string | null; onRefresh: () => void; onResume: () => void }) {
  return (
    <div style={{
      padding: '48px 32px', textAlign: 'center',
      backgroundColor: 'var(--surface)',
      border: '1px solid var(--surface-border)',
      borderRadius: 14,
    }}>
      <div style={{ fontSize: 32, marginBottom: 12 }}>⏳</div>
      <p style={{ margin: '0 0 20px', color: 'var(--text-muted)', fontSize: 14, lineHeight: 1.5 }}>
        AI analysis is still running. It may take 1–3 minutes.
      </p>
      {websiteId && (
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
          <button onClick={onRefresh}
            style={{
              padding: '9px 18px', fontSize: 13, fontWeight: 600,
              backgroundColor: 'var(--surface-mute)',
              color: 'var(--text-strong)',
              border: '1px solid var(--surface-border)',
              borderRadius: 8, cursor: 'pointer',
            }}>
            Refresh
          </button>
          <button onClick={onResume}
            style={{
              padding: '9px 18px', fontSize: 13, fontWeight: 600,
              backgroundColor: 'var(--shell-green)',
              color: '#000',
              border: 'none', borderRadius: 8, cursor: 'pointer',
            }}>
            ▶ Resume Pipeline
          </button>
        </div>
      )}
    </div>
  );
}
