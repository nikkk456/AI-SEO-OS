/**
 * AuthorityTab — the AEO/topical-authority page.
 *
 * Sections (top to bottom):
 *   1. AuthorityHero       — eyebrow · "X topics mapped" · sub-stats · Zone D callout
 *   2. ZoneMatrixSection   — full 4-zone breakdown
 *   3. FunnelRiskSection   — TOFU/MOFU/BOFU stats + TOFU action plan + protection
 *   4. TopicClusters       — per-cluster detail, sorted by action priority
 *
 * Every sub-component lives in ./authority/ and gracefully renders an empty
 * state when its backing data isn't computed yet.
 *
 * Client view caps TopicClusters at the top highest-priority clusters (5 by
 * default, fewer on lower tiers — see `maxClusters`); the rest stay hidden here
 * but remain fully visible in the admin dashboard.
 */
import type { AuthorityData, FunnelRiskData } from '../../../lib/api';
import { PipelinePendingPanel } from '../PipelinePendingPanel';

import { AuthorityHero }      from './authority/AuthorityHero';
import { ZoneMatrixSection }  from './authority/ZoneMatrixSection';
import { FunnelRiskSection }  from './authority/FunnelRiskSection';
import { TopicClusters }      from './authority/TopicClusters';

interface Props {
  authority: AuthorityData | null;
  funnelRisk?: FunnelRiskData | null;
  phase3HasData: boolean;
  onRefresh: () => void;
  /** Tier cap on visible clusters. Defaults to 5 (Pro+); Starter passes 3. */
  maxClusters?: number;
  /** Present only for capped tiers — shows the "unlock all clusters" CTA. */
  onUpgrade?: () => void;
}

export function AuthorityTab({
  authority, funnelRisk, phase3HasData, onRefresh, maxClusters = 5, onUpgrade,
}: Props) {
  if (!phase3HasData || !authority) {
    return <PipelinePendingPanel onRefresh={onRefresh} />;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <AuthorityHero authority={authority} />

      <ZoneMatrixSection authority={authority} />

      {funnelRisk && funnelRisk.computed && (
        <FunnelRiskSection funnelRisk={funnelRisk} />
      )}

      <TopicClusters authority={authority} maxClusters={maxClusters} onUpgrade={onUpgrade} />
    </div>
  );
}
