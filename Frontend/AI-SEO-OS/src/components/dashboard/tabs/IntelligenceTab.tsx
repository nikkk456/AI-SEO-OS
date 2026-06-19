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
import { Lock, Hourglass } from 'lucide-react';
import type {
  IntelligenceData, EntityOptimizationData, HomepageOrgSchema,
} from '../../../lib/api';

import { BusinessIdentity }    from './intelligence/BusinessIdentity';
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
  brandPlanLocked?: boolean;
  onUpgrade?: () => void;
}

export function IntelligenceTab({
  intelligence, entityOptimization, websiteId,
  onRefreshIntelligence, onResumePipeline,
  brandPlanLocked = false, onUpgrade,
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
          {brandPlanLocked ? (
            <LockedBrandPlan
              data={entityOptimization}
              schema={homepageSchema}
              onUpgrade={onUpgrade}
            />
          ) : (
            <>
              <BrandEntityPlan data={entityOptimization} />
              {homepageSchema && <HomepageSchemaCode schema={homepageSchema} />}
            </>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function LockedBrandPlan({
  data, schema, onUpgrade,
}: {
  data: EntityOptimizationData;
  schema: HomepageOrgSchema | null;
  onUpgrade?: () => void;
}) {
  return (
    <div style={{ position: 'relative' }}>
      {/* blurred preview so user sees there's real content beneath */}
      <div style={{ filter: 'blur(5px)', pointerEvents: 'none', opacity: 0.45, userSelect: 'none' }}>
        <BrandEntityPlan data={data} />
        {schema && <HomepageSchemaCode schema={schema} />}
      </div>

      {/* overlay */}
      <div style={{
        position: 'absolute', inset: 0,
        background: 'linear-gradient(180deg, rgba(10,12,16,0) 0%, rgba(10,12,16,0.72) 22%, rgba(10,12,16,0.97) 48%)',
        borderRadius: 12,
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        gap: 14, padding: '0 32px',
        textAlign: 'center',
      }}>
        <div style={{
          width: 48, height: 48, borderRadius: '50%',
          backgroundColor: 'rgba(255,255,255,0.06)',
          border: '1px solid rgba(255,255,255,0.12)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Lock size={20} style={{ color: 'var(--text-muted)' }} />
        </div>

        <div>
          <div style={{
            fontSize: 18, fontWeight: 700,
            color: 'var(--text-strong)',
            marginBottom: 8, lineHeight: 1.3,
          }}>
            AI engines are citing your competitors — not you.
          </div>
          <div style={{
            fontSize: 13, color: 'var(--text-muted)',
            lineHeight: 1.6, maxWidth: 420,
          }}>
            Your Brand Action Plan and deploy-ready JSON-LD schema are waiting.
            Every day without them is a day a rival gets cited in your place.
          </div>
        </div>

        <div style={{
          display: 'flex', gap: 10, marginTop: 4, flexWrap: 'wrap', justifyContent: 'center',
        }}>
          {(['Schema markup', 'sameAs links', 'Knowledge Graph fixes', 'Copy-paste JSON-LD'] as const).map(tag => (
            <span key={tag} style={{
              padding: '4px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600,
              backgroundColor: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.1)',
              color: 'var(--text-muted)',
            }}>{tag}</span>
          ))}
        </div>

        <button
          onClick={onUpgrade}
          style={{
            marginTop: 6,
            padding: '11px 28px', fontSize: 14, fontWeight: 700,
            backgroundColor: 'var(--shell-green)', color: '#000',
            border: 'none', borderRadius: 10, cursor: 'pointer',
            letterSpacing: 0.2,
          }}
        >
          Upgrade to Starter — ₹3,299/mo →
        </button>
        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: -6 }}>
          Includes full Brand Plan, AI content strategy, gap analysis & more
        </div>
      </div>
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
      <Hourglass size={32} strokeWidth={1.5} style={{ marginBottom: 12, color: 'var(--text-muted)' }} />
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
