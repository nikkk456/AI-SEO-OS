/**
 * PlanTab — the 12-Week Content Plan page.
 *
 * Sections (top to bottom):
 *   1. PlanHero      — eyebrow · total briefs · 4 sub-stats · easy-wins callout
 *   2. WeekSection×N — one section per week, each with a header + grid of briefs
 *
 * Sub-components live in ./plan/ for clarity.
 */
import type { ContentPlanData } from '../../../lib/api';
import { Phase3Empty } from '../Phase3Empty';

import { PlanHero }    from './plan/PlanHero';
import { WeekSection } from './plan/WeekSection';

interface Props {
  contentPlan: ContentPlanData | null;
  phase3HasData: boolean;
  phase3Loading: boolean;
  onRunPhase3: () => void;
  onRefresh: () => void;
  websiteId: string | null;
}

export function PlanTab({
  contentPlan, phase3HasData, phase3Loading,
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

  if (!contentPlan || contentPlan.total_items === 0) {
    return (
      <div style={{
        padding: '48px 32px', textAlign: 'center',
        backgroundColor: 'var(--surface)',
        border: '1px solid var(--surface-border)',
        borderRadius: 14,
        color: 'var(--text-muted)', fontSize: 14,
      }}>
        Content plan not yet generated.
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <PlanHero contentPlan={contentPlan} />

      {contentPlan.weeks.map((week, i) => (
        <WeekSection
          key={week.week_number}
          weekNumber={week.week_number}
          items={week.items}
          delay={Math.min(i * 60, 300)}
        />
      ))}
    </div>
  );
}
