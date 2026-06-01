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
 */
import type { AuthorityData, FunnelRiskData } from '../../../lib/api';
import { Phase3Empty } from '../Phase3Empty';

import { AuthorityHero }      from './authority/AuthorityHero';
import { ZoneMatrixSection }  from './authority/ZoneMatrixSection';
import { FunnelRiskSection }  from './authority/FunnelRiskSection';
import { TopicClusters }      from './authority/TopicClusters';

interface Props {
  authority: AuthorityData | null;
  funnelRisk?: FunnelRiskData | null;
  phase3HasData: boolean;
  phase3Loading: boolean;
  onRunPhase3: () => void;
  onRefresh: () => void;
}

export function AuthorityTab({
  authority, funnelRisk, phase3HasData, phase3Loading, onRunPhase3, onRefresh,
}: Props) {
  if (!phase3HasData || !authority) {
    return (
      <Phase3Empty
        onRun={onRunPhase3}
        loading={phase3Loading}
        canRefresh={phase3HasData}
        onRefresh={onRefresh}
      />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <AuthorityHero authority={authority} />

      <ZoneMatrixSection authority={authority} />

      {funnelRisk && funnelRisk.computed && (
        <FunnelRiskSection funnelRisk={funnelRisk} />
      )}

      <TopicClusters authority={authority} />
    </div>
  );
}
