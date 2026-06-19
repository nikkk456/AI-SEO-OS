/**
 * GapsTab — the Content Gaps page of the client dashboard.
 *
 * PRIMARY (new): ValidatedGapsSection — the Signal-Validated Gap Architecture
 * output. A single ranked top-5 (each with a content brief), a reserve pool, and
 * "pages to strengthen". This replaces the old volume-ranked competitor keyword
 * list, which surfaced high-volume but off-business noise.
 *
 * SECONDARY: the strategic AEO buckets (AI-citation / click-worthy / quick wins)
 * remain below as supplementary ideas. The old CompetitorGapSection is retired
 * once validated gaps exist; it (and the old hero) still render as a fallback for
 * websites whose pipeline predates the new architecture.
 */
import type { StrategicContentGapsData, CompetitorGapData, ValidatedGapsData } from '../../../lib/api';
import { PipelinePendingPanel } from '../PipelinePendingPanel';
import { UpgradeCallout } from '../UpgradeCallout';

import { GapsHero }              from './gaps/GapsHero';
import { ValidatedGapsSection }  from './gaps/ValidatedGapsSection';
import { CompetitorGapSection}   from './gaps/CompetitorGapSection';
import { StrategicBuckets }      from './gaps/StrategicBuckets';
import { AiCitationSection }     from './gaps/AiCitationSection';
import { ClickWorthySection }    from './gaps/ClickWorthySection';
import { QuickWinsSection }      from './gaps/QuickWinsSection';

interface Props {
  validatedGaps?: ValidatedGapsData | null;
  strategicGaps?: StrategicContentGapsData | null;
  competitorGaps?: CompetitorGapData | null;
  phase3HasData: boolean;
  onRefresh: () => void;
  websiteId: string | null;
  /** Present only for capped tiers — shows the "unlock all gaps" CTA. */
  onUpgrade?: () => void;
}

export function GapsTab({
  validatedGaps, strategicGaps, competitorGaps,
  phase3HasData, onRefresh, websiteId, onUpgrade,
}: Props) {
  if (!phase3HasData) {
    return <PipelinePendingPanel onRefresh={onRefresh} />;
  }

  const hasValidated = !!(validatedGaps?.computed && validatedGaps.top_gaps.length > 0);
  const hasCompetitor = !!(competitorGaps?.computed && competitorGaps.gaps.length > 0);
  const hasStrategic = !!(strategicGaps?.computed && (
    strategicGaps.ai_citation_gaps.length ||
    strategicGaps.click_worthy_gaps.length ||
    strategicGaps.quick_win_gaps.length
  ));

  if (!hasValidated && !hasCompetitor && !hasStrategic) {
    return (
      <div style={{
        padding: '48px 32px', textAlign: 'center',
        backgroundColor: 'var(--surface)',
        border: '1px solid var(--surface-border)',
        borderRadius: 14,
        color: 'var(--text-muted)', fontSize: 14,
      }}>
        No content gaps detected.
        {websiteId && (
          <button
            onClick={onRefresh}
            style={{
              marginLeft: 12, padding: '6px 14px', fontSize: 13, fontWeight: 600,
              backgroundColor: 'var(--surface-mute)',
              border: '1px solid var(--surface-border)',
              borderRadius: 8, cursor: 'pointer',
              color: 'var(--text-strong)',
            }}
          >
            Refresh
          </button>
        )}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* PRIMARY — validated gaps + content briefs (new architecture) */}
      {hasValidated && validatedGaps && (
        <ValidatedGapsSection data={validatedGaps} />
      )}

      {/* Tier cap — nudge to unlock the gaps hidden behind the plan limit. */}
      {hasValidated && validatedGaps?.capped && onUpgrade && (() => {
        const hidden = Math.max(
          (validatedGaps.total_available ?? 0) - validatedGaps.top_gaps.length,
          1,
        );
        return (
          <UpgradeCallout
            onUpgrade={onUpgrade}
            title={`${hidden} more validated content ${hidden === 1 ? 'gap is' : 'gaps are'} waiting`}
            subtitle="Your plan reveals only your highest-priority gaps. Upgrade your plan to unlock every validated gap and its full content brief."
          />
        );
      })()}

      {/* Fallback for pre-architecture data: old hero + competitor keyword gaps */}
      {!hasValidated && (
        <>
          <GapsHero strategicGaps={strategicGaps ?? null} competitorGaps={competitorGaps ?? null} />
          {hasCompetitor && competitorGaps && (
            <CompetitorGapSection data={competitorGaps} />
          )}
        </>
      )}

      {/* SECONDARY — strategic AEO ideas (supplementary, shown under a divider) */}
      {hasStrategic && strategicGaps && (
        <>
          {hasValidated && (
            <div style={{
              marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--surface-border)',
            }} />
          )}
          <StrategicBuckets strategicGaps={strategicGaps} />
          <AiCitationSection gaps={strategicGaps.ai_citation_gaps} />
          <ClickWorthySection gaps={strategicGaps.click_worthy_gaps} />
          <QuickWinsSection gaps={strategicGaps.quick_win_gaps} />
        </>
      )}
    </div>
  );
}
