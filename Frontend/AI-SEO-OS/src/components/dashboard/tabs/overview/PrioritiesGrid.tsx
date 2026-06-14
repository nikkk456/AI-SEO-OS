/**
 * PrioritiesGrid — two-column "what to do next" panel.
 *
 *  Left  — 🚨 Critical Actions  (high-urgency, often blocking)
 *  Right — ✨ Quick Wins         (small, easy lifts from strategic gaps)
 *
 *  Both columns are derived from existing module data — funnel risk,
 *  brand entity plan, strategic gaps. Each item links to the relevant
 *  tab so the user can drill in.
 */
import type {
  FunnelRiskData, EntityOptimizationData, StrategicContentGapsData,
  AiReadinessData, BusinessUnderstanding,
} from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';

type JumpTab = 'overview' | 'intelligence' | 'authority' | 'gaps' | 'strategy' | 'ai_readiness';

interface Props {
  funnelRisk: FunnelRiskData | null;
  entityOptimization: EntityOptimizationData | null;
  /** Free tier has no entity-optimization (LLM) — the brand-entity tip falls
   *  back to this rule-based business-understanding judgment. */
  businessUnderstanding?: BusinessUnderstanding | null;
  strategicGaps: StrategicContentGapsData | null;
  aiReadiness: AiReadinessData | null;
  onJumpToTab: (tab: JumpTab) => void;
}

interface PriorityItem {
  label: string;
  detail?: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  jumpTab: JumpTab;
}

interface QuickWinItem {
  title: string;
  url: string;
  effort: 'low' | 'medium' | 'high';
}

export function PrioritiesGrid({
  funnelRisk, entityOptimization, businessUnderstanding = null,
  strategicGaps, aiReadiness, onJumpToTab,
}: Props) {
  const ref = useFadeIn(160);
  const critical = collectCritical(funnelRisk, entityOptimization, aiReadiness, businessUnderstanding);
  const quickWins = collectQuickWins(strategicGaps);

  return (
    <div
      ref={ref}
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
        gap: 14,
      }}
    >
      <Card padding={22}>
        <SectionHeader
          eyebrow="🚨 Needs Attention"
          title="Critical Actions"
          subtitle="The highest-leverage fixes the analysis surfaced."
          right={<Pill>{critical.length}</Pill>}
        />
        {critical.length === 0 ? (
          <EmptyState message="No critical issues. Excellent." />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {critical.map((item, i) => (
              <PriorityRow key={i} item={item} onClick={() => onJumpToTab(item.jumpTab)} />
            ))}
          </div>
        )}
      </Card>

      <Card padding={22}>
        <SectionHeader
          eyebrow="✨ Easy Lifts"
          title="Quick Wins"
          subtitle="Page-level edits, no new content required."
          right={<Pill>{quickWins.length}</Pill>}
        />
        {quickWins.length === 0 ? (
          <EmptyState message="No quick wins available yet. Run a deeper analysis." />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {quickWins.map((win, i) => (
              <QuickWinRow key={i} win={win} onClick={() => onJumpToTab('gaps')} />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Data collectors
// ---------------------------------------------------------------------------

function collectCritical(
  fr: FunnelRiskData | null,
  eo: EntityOptimizationData | null,
  ar: AiReadinessData | null,
  bu: BusinessUnderstanding | null = null,
): PriorityItem[] {
  const out: PriorityItem[] = [];

  // 1. High-risk TOFU pages from Funnel Risk
  if (fr && fr.stats?.high_risk_tofu_pages > 0) {
    out.push({
      label: `${fr.stats.high_risk_tofu_pages} TOFU pages are losing clicks and not being cited`,
      detail: 'Add unique data or rebuild as comparisons.',
      severity: 'critical',
      jumpTab: 'authority',
    });
  }

  // 2. Dead-weight TOFU pages
  if (fr && fr.stats?.tofu_neither_citable_nor_click_worthy > 0) {
    out.push({
      label: `${fr.stats.tofu_neither_citable_nor_click_worthy} pages are neither citable nor click-worthy`,
      detail: 'Consolidate or remove.',
      severity: 'high',
      jumpTab: 'authority',
    });
  }

  // 3. Brand entity weakness — prefer the LLM brand plan (paid). On the free
  //    tier that plan isn't generated, so fall back to the rule-based
  //    business-understanding judgment with a templated fix.
  const brand = eo?.brand_plan;
  if (brand?.strength === 'weak' && (brand.recommendations?.length ?? 0) > 0) {
    const topRec = brand.recommendations.find(r => r.priority === 'critical') ?? brand.recommendations[0];
    out.push({
      label: 'Brand entity strength is weak',
      detail: topRec?.action,
      severity: 'critical',
      jumpTab: 'intelligence',
    });
  } else if (bu?.brand_entity_strength === 'weak') {
    out.push({
      label: 'Brand entity strength is weak',
      detail: bu.brand_entity_strength_reason
        || 'Add Organization schema on your homepage (name, logo, contact, sameAs links, founding date) so AI engines recognise your brand.',
      severity: 'critical',
      jumpTab: 'intelligence',
    });
  }

  // 4. Pages below 30 citability
  const veryLow = ar?.citability_summary?.pages_below_30 ?? 0;
  if (veryLow > 5) {
    out.push({
      label: `${veryLow} pages have AI Citability below 30`,
      detail: 'These pages cannot be cited in AI Overviews — review the per-page fix plans.',
      severity: 'high',
      jumpTab: 'ai_readiness',
    });
  }

  // 5. MOFU/BOFU protection
  if (fr?.mofu_bofu_protection_score === 'low') {
    out.push({
      label: 'MOFU / BOFU protection is low',
      detail: 'Few commercial / transactional pages exist — revenue is exposed to AI cannibalisation.',
      severity: 'high',
      jumpTab: 'authority',
    });
  }

  return out.slice(0, 5);
}

function collectQuickWins(sg: StrategicContentGapsData | null): QuickWinItem[] {
  if (!sg?.quick_win_gaps?.length) return [];
  return sg.quick_win_gaps.slice(0, 5).map(g => ({
    title: g.gap_within_page,
    url: g.existing_page_url,
    effort: g.effort,
  }));
}

// ---------------------------------------------------------------------------
// Row components
// ---------------------------------------------------------------------------

function PriorityRow({ item, onClick }: { item: PriorityItem; onClick: () => void }) {
  const severityColors = {
    critical: { dot: 'var(--accent-danger-text)', bg: 'var(--accent-danger-bg)' },
    high:     { dot: 'var(--accent-orange-text)', bg: 'var(--accent-orange-bg)' },
    medium:   { dot: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)' },
    low:      { dot: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)' },
  }[item.severity];

  return (
    <button
      onClick={onClick}
      style={{
        display: 'flex', alignItems: 'flex-start', gap: 12,
        padding: '12px 14px',
        backgroundColor: 'var(--surface-mute)',
        border: '1px solid var(--surface-border)',
        borderRadius: 10, cursor: 'pointer', textAlign: 'left',
        transition: 'background 0.15s, border-color 0.15s',
        width: '100%',
      }}
      onMouseEnter={e => {
        e.currentTarget.style.background = severityColors.bg;
        e.currentTarget.style.borderColor = severityColors.dot;
      }}
      onMouseLeave={e => {
        e.currentTarget.style.background = 'var(--surface-mute)';
        e.currentTarget.style.borderColor = 'var(--surface-border)';
      }}
    >
      <div style={{
        width: 8, height: 8, borderRadius: '50%', flexShrink: 0,
        backgroundColor: severityColors.dot, marginTop: 6,
      }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-strong)', lineHeight: 1.4 }}>
          {item.label}
        </div>
        {item.detail && (
          <div style={{ marginTop: 4, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            {item.detail}
          </div>
        )}
      </div>
      <span style={{
        fontSize: 11, color: 'var(--text-faint)', flexShrink: 0, marginTop: 4,
      }}>→</span>
    </button>
  );
}

function QuickWinRow({ win, onClick }: { win: QuickWinItem; onClick: () => void }) {
  const effortColors = {
    low:    { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)' },
    medium: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)' },
    high:   { fg: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-bg)' },
  }[win.effort];

  return (
    <button
      onClick={onClick}
      style={{
        display: 'flex', alignItems: 'flex-start', gap: 12,
        padding: '12px 14px',
        backgroundColor: 'var(--surface-mute)',
        border: '1px solid var(--surface-border)',
        borderRadius: 10, cursor: 'pointer', textAlign: 'left',
        transition: 'background 0.15s, border-color 0.15s',
        width: '100%',
      }}
      onMouseEnter={e => {
        e.currentTarget.style.background = effortColors.bg;
        e.currentTarget.style.borderColor = effortColors.fg;
      }}
      onMouseLeave={e => {
        e.currentTarget.style.background = 'var(--surface-mute)';
        e.currentTarget.style.borderColor = 'var(--surface-border)';
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-strong)', lineHeight: 1.4 }}>
          {win.title}
        </div>
        <div style={{
          marginTop: 4, fontSize: 11, color: 'var(--text-muted)',
          fontFamily: 'ui-monospace, SF Mono, Monaco, Menlo, monospace',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>
          {win.url}
        </div>
      </div>
      <span style={{
        flexShrink: 0, padding: '2px 8px', fontSize: 10, fontWeight: 700,
        textTransform: 'uppercase', letterSpacing: '0.04em',
        backgroundColor: effortColors.bg, color: effortColors.fg,
        borderRadius: 99,
      }}>
        {win.effort}
      </span>
    </button>
  );
}

// ---------------------------------------------------------------------------

function Pill({ children }: { children: React.ReactNode }) {
  return (
    <span style={{
      padding: '3px 9px', fontSize: 11, fontWeight: 700,
      backgroundColor: 'var(--surface-mute)', color: 'var(--text-default)',
      borderRadius: 99, fontVariantNumeric: 'tabular-nums',
    }}>
      {children}
    </span>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div style={{
      padding: '24px 8px', textAlign: 'center',
      fontSize: 13, color: 'var(--text-muted)',
    }}>
      {message}
    </div>
  );
}
