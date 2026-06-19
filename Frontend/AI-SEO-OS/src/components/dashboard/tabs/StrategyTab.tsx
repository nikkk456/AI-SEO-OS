/**
 * StrategyTab — the 1-month SEO strategy page.
 *
 * Sections (top to bottom):
 *   1. StrategyHero              — eyebrow · rec count · summary · monthly mix callout
 *   2. ContentMixSection         — 3-bucket monthly split (citation / click-protected / conversion)
 *   3. AudiencePersonasSection   — persona cards grid
 *   5. FunnelDistributionSection — TOFU/MOFU/BOFU distribution bar
 *   6. BlogRecommendationsSection— prioritised blog recommendation cards
 *
 * All sections gracefully degrade when their backing data is absent.
 * Sub-components live in ./strategy/ for clarity.
 */
import type { SeoStrategyData } from '../../../lib/api';
import { PipelinePendingPanel } from '../PipelinePendingPanel';
import { UpgradeCallout } from '../UpgradeCallout';

import { StrategyHero }             from './strategy/StrategyHero';
import { ContentMixSection }        from './strategy/ContentMixSection';
import { AudiencePersonasSection }  from './strategy/AudiencePersonasSection';
import { FunnelDistributionSection }from './strategy/FunnelDistributionSection';
import { BlogRecommendationsSection }from './strategy/BlogRecommendationsSection';

interface Props {
  strategy: SeoStrategyData | null;
  phase3HasData: boolean;
  onRefresh: () => void;
  websiteId: string | null;
  /** Present only for capped tiers — shows the "unlock the full strategy" CTA. */
  onUpgrade?: () => void;
}

export function StrategyTab({
  strategy, phase3HasData, onRefresh, websiteId, onUpgrade,
}: Props) {
  if (!phase3HasData) {
    return <PipelinePendingPanel onRefresh={onRefresh} />;
  }

  if (!strategy || strategy.total_recommendations === 0) {
    return (
      <div style={{
        padding: '48px 32px', textAlign: 'center',
        backgroundColor: 'var(--surface)',
        border: '1px solid var(--surface-border)',
        borderRadius: 14,
        color: 'var(--text-muted)', fontSize: 14,
      }}>
        Strategy not yet generated.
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
      <StrategyHero strategy={strategy} />

      {strategy.recommended_monthly_mix && (
        <ContentMixSection mix={strategy.recommended_monthly_mix} />
      )}

      {strategy.audience_personas && strategy.audience_personas.length > 0 && (
        <AudiencePersonasSection personas={strategy.audience_personas} />
      )}

      {strategy.funnel_distribution && (
        <FunnelDistributionSection distribution={strategy.funnel_distribution} />
      )}

      {strategy.recommendations && strategy.recommendations.length > 0 && (
        <BlogRecommendationsSection recommendations={strategy.recommendations} />
      )}

      {/* Tier cap — unlock the recommendations hidden behind the plan limit. */}
      {strategy.capped && onUpgrade && (() => {
        const hidden = Math.max(
          (strategy.total_available ?? 0) - strategy.recommendations.length,
          1,
        );
        return (
          <UpgradeCallout
            onUpgrade={onUpgrade}
            title={`${hidden} more SEO ${hidden === 1 ? 'recommendation is' : 'recommendations are'} ready`}
            subtitle="Your plan shows your top-priority recommendations only. Upgrade your plan to see your complete SEO strategy."
          />
        );
      })()}
    </div>
  );
}
