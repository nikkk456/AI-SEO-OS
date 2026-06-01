/**
 * OverviewTab — the executive landing page of the client dashboard.
 *
 * Renders a sequenced narrative of the website's health:
 *
 *   1. HeroScore          — composite AI Readiness grade
 *   2. MetricsRow         — 4 headline numbers
 *   3. PrioritiesGrid     — what to act on next
 *   4. DistributionsRow   — distributional health snapshots
 *   5. BottomGrid         — Zone matrix · Upcoming content · Progress
 *
 * All sections gracefully degrade when their backing module hasn't run yet.
 * Sub-components live in ./overview/ for clarity.
 */
import type {
  WebsiteSummary, IntelligenceData, AiReadinessData, AuthorityData,
  FunnelRiskData, StrategicContentGapsData, EntityOptimizationData,
  ContentPlanData, SeoStrategyData,
} from '../../../lib/api';

import { HeroScore }         from './overview/HeroScore';
import { MetricsRow }        from './overview/MetricsRow';
import { PrioritiesGrid }    from './overview/PrioritiesGrid';
import { DistributionsRow }  from './overview/DistributionsRow';
import { BottomGrid }        from './overview/BottomGrid';

type JumpTab = 'overview' | 'intelligence' | 'authority' | 'gaps' | 'strategy' | 'plan' | 'ai_readiness';

interface Props {
  summary: WebsiteSummary;
  intelligence: IntelligenceData | null;
  aiReadiness?: AiReadinessData | null;
  authority?: AuthorityData | null;
  funnelRisk?: FunnelRiskData | null;
  strategicGaps?: StrategicContentGapsData | null;
  entityOptimization?: EntityOptimizationData | null;
  contentPlan?: ContentPlanData | null;
  strategy?: SeoStrategyData | null;
  onJumpToTab?: (tab: JumpTab) => void;
}

export function OverviewTab({
  summary, intelligence,
  aiReadiness = null,
  authority = null,
  funnelRisk = null,
  strategicGaps = null,
  entityOptimization = null,
  contentPlan = null,
  onJumpToTab = () => {},
}: Props) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <HeroScore
        domain={summary.website.domain}
        companyName={intelligence?.business_understanding?.business_model ?? undefined}
        computedAt={aiReadiness?.eeat?.computed_at ?? null}
        aiReadiness={aiReadiness}
      />

      <MetricsRow
        summary={summary}
        intelligence={intelligence}
        aiReadiness={aiReadiness}
        authority={authority}
        onJumpToTab={onJumpToTab}
      />

      <PrioritiesGrid
        funnelRisk={funnelRisk}
        entityOptimization={entityOptimization}
        strategicGaps={strategicGaps}
        aiReadiness={aiReadiness}
        onJumpToTab={onJumpToTab}
      />

      <DistributionsRow
        aiReadiness={aiReadiness}
        intelligence={intelligence}
      />

      <BottomGrid
        authority={authority}
        contentPlan={contentPlan}
        aiReadiness={aiReadiness}
        onJumpToTab={onJumpToTab}
      />
    </div>
  );
}
