/**
 * GapsTab — the Content Gaps page of the client dashboard.
 *
 * Sections (top to bottom):
 *   1. GapsHero          — eyebrow · total count · 4 sub-stats · high-priority callout
 *   2. StrategicBuckets  — 3-card summary (AI Citation · Click-Worthy · Quick Wins)
 *   3. AiCitationSection — cards for topics to build for AI citation
 *   4. ClickWorthySection— cards for topics that still earn clicks
 *   5. QuickWinsSection  — cards for existing pages to improve
 *   6. RuleBasedSection  — filtered grid of rule-based structural gaps
 *
 * All sections gracefully degrade when their backing data is absent.
 * Sub-components live in ./gaps/ for clarity.
 */
import type { ContentGapsData, StrategicContentGapsData } from '../../../lib/api';
import { Phase3Empty } from '../Phase3Empty';

import { GapsHero }           from './gaps/GapsHero';
import { StrategicBuckets }   from './gaps/StrategicBuckets';
import { AiCitationSection }  from './gaps/AiCitationSection';
import { ClickWorthySection } from './gaps/ClickWorthySection';
import { QuickWinsSection }   from './gaps/QuickWinsSection';
import { RuleBasedSection }   from './gaps/RuleBasedSection';

interface GapFilter { priority: string; funnel: string; type: string; }

interface Props {
  contentGaps: ContentGapsData | null;
  strategicGaps?: StrategicContentGapsData | null;
  phase3HasData: boolean;
  phase3Loading: boolean;
  gapFilter: GapFilter;
  onFilterChange: (f: Partial<GapFilter>) => void;
  onRunPhase3: () => void;
  onRefresh: () => void;
  websiteId: string | null;
}

export function GapsTab({
  contentGaps, strategicGaps,
  phase3HasData, phase3Loading,
  gapFilter, onFilterChange,
  onRunPhase3, onRefresh, websiteId,
}: Props) {
  if (!phase3HasData) {
    return (
      <Phase3Empty
        onRun={onRunPhase3}
        loading={phase3Loading}
        canRefresh={false}
        onRefresh={onRefresh}
      />
    );
  }

  const hasStrategic = !!(strategicGaps?.computed && (
    strategicGaps.ai_citation_gaps.length ||
    strategicGaps.click_worthy_gaps.length ||
    strategicGaps.quick_win_gaps.length
  ));
  const hasRuleBased = !!(contentGaps && contentGaps.total_gaps > 0);

  if (!hasStrategic && !hasRuleBased) {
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
      {/* Hero — always shown when there's any data */}
      <GapsHero contentGaps={contentGaps} strategicGaps={strategicGaps ?? null} />

      {/* Strategic section */}
      {hasStrategic && strategicGaps && (
        <>
          <StrategicBuckets strategicGaps={strategicGaps} />

          <AiCitationSection gaps={strategicGaps.ai_citation_gaps} />

          <ClickWorthySection gaps={strategicGaps.click_worthy_gaps} />

          <QuickWinsSection gaps={strategicGaps.quick_win_gaps} />
        </>
      )}

      {/* Rule-based section */}
      {hasRuleBased && contentGaps && (
        <RuleBasedSection
          contentGaps={contentGaps}
          gapFilter={gapFilter}
          onFilterChange={onFilterChange}
        />
      )}
    </div>
  );
}
