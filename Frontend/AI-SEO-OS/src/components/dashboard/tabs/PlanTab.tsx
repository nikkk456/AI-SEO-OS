/**
 * PlanTab — the 12-Week Content Plan page.
 *
 * Sections (top to bottom):
 *   1. PlanHero      — eyebrow · total briefs · 4 sub-stats · easy-wins callout
 *   2. WeekSection×N — one section per week, each with a header + grid of briefs
 *
 * Sub-components live in ./plan/ for clarity.
 */
import type { ContentPlanData, GscInsights } from '../../../lib/api';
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
  gscInsights?: GscInsights | null;
}

export function PlanTab({
  contentPlan, phase3HasData, phase3Loading,
  onRunPhase3, onRefresh, websiteId,
  gscInsights = null,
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

  const enrichment = gscInsights?.roadmap_enrichment ?? {};
  const quickWinCount = Object.values(enrichment).filter(e => e.urgency_boost === 'quick_win').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <PlanHero contentPlan={contentPlan} />

      {quickWinCount > 0 && (
        <div style={{
          padding: '12px 18px',
          background: '#16a34a18',
          border: '1px solid #16a34a44',
          borderRadius: 10,
          fontSize: 13,
          color: '#4ade80',
          display: 'flex', alignItems: 'center', gap: 8,
        }}>
          <strong>{quickWinCount} brief{quickWinCount > 1 ? 's' : ''}</strong> in your roadmap already rank positions 5–15 in Google — prioritise these first.
        </div>
      )}

      {contentPlan.weeks.map((week, i) => (
        <WeekSection
          key={week.week_number}
          weekNumber={week.week_number}
          items={week.items}
          delay={Math.min(i * 60, 300)}
          gscEnrichment={enrichment}
        />
      ))}
    </div>
  );
}
