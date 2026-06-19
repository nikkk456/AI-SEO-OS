/**
 * buildActionPlan — merge every audit's fixes into ONE ranked, plain-language
 * to-do list ("Fix these first").
 *
 * Sources:
 *   1. Site-wide E-E-A-T improvement plan  (eeat.improvement_plan buckets)
 *   2. Per-page citability fix plans        (worst pages first)
 *
 * Ranked by payoff-vs-effort so the cheapest high-impact wins float to the top.
 */
import type { AiReadinessData, CitabilityPage } from '../../../../lib/api';
import { signalLabel } from './readinessScore';
import { rankPagesByPriority, isUtilityPage } from './pageRelevance';

export type Effort = 'low' | 'medium' | 'high';

export interface ActionItem {
  id: string;
  /** Plain-language action ("Add author bios"). */
  title: string;
  /** One supporting line. */
  detail: string;
  effort: Effort;
  /** Estimated score lift in points (0 if unknown). Drives sort + badge. */
  impact: number;
  source: 'trust' | 'page';
  /** Set for page-scoped items so the row can deep-link into Page Health. */
  pageId?: string;
  pageTitle?: string;
}

const EFFORT_WEIGHT: Record<Effort, number> = { low: 1, medium: 1.7, high: 2.6 };

/** Higher = do sooner. Cheap + high-impact wins rank first. */
function priorityValue(item: ActionItem): number {
  const base = item.impact > 0 ? item.impact : 1;
  return base / EFFORT_WEIGHT[item.effort];
}

function effortFromFixCount(n: number): Effort {
  if (n <= 2) return 'low';
  if (n <= 4) return 'medium';
  return 'high';
}

export function buildActionPlan(ar: AiReadinessData, opts?: { maxPages?: number }): ActionItem[] {
  const maxPages = opts?.maxPages ?? 6;
  const items: ActionItem[] = [];

  // --- 1. Site-wide trust (E-E-A-T) fixes ---
  const plan = ar.eeat?.improvement_plan;
  if (plan) {
    const buckets: Array<keyof typeof plan> = ['critical_fixes', 'quick_wins', 'long_term'];
    for (const bucket of buckets) {
      const bucketItems = plan[bucket];
      if (!Array.isArray(bucketItems)) continue;
      bucketItems.forEach((it, i) => {
        items.push({
          id: `trust-${String(bucket)}-${i}`,
          title: it.title || signalLabel(it.target_signal),
          detail: it.description || (it.target_signal ? signalLabel(it.target_signal) : ''),
          effort: (it.effort as Effort) ?? 'medium',
          impact: it.impact_points ?? 0,
          source: 'trust',
        });
      });
    }
  }

  // --- 2. Per-page citability fixes (most business-relevant low scorers first) ---
  // Rank by business-relevance × score-gap and skip utility pages so we never
  // tell the client to "restructure /contact".
  const candidates = (ar.pages ?? [])
    .filter((p): p is CitabilityPage & { citability_fix_plan: NonNullable<CitabilityPage['citability_fix_plan']> } =>
      !!p.citability_fix_plan && p.citability_fix_plan.fixes.length > 0 && !isUtilityPage(p));
  const pagesWithPlans = rankPagesByPriority(candidates).slice(0, maxPages);

  for (const page of pagesWithPlans) {
    const fp = page.citability_fix_plan;
    if (!fp) continue; // ranking widens the type back to nullable
    const fixCount = fp.fixes.length;
    const topFix = fp.fixes[0];
    const label = page.title || page.url;
    items.push({
      id: `page-${page.page_id}`,
      title: `Improve “${truncate(label, 48)}”`,
      detail: fixCount === 1
        ? topFix.title
        : `${fixCount} fixes · starting with “${topFix.title}”`,
      effort: effortFromFixCount(fixCount),
      impact: fp.estimated_lift ?? 0,
      source: 'page',
      pageId: page.page_id,
      pageTitle: label,
    });
  }

  // --- Rank by payoff-vs-effort, then by raw impact ---
  return items.sort((a, b) => {
    const pv = priorityValue(b) - priorityValue(a);
    if (Math.abs(pv) > 0.001) return pv;
    return b.impact - a.impact;
  });
}

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
