/**
 * StrategyTab — the 1-month SEO strategy page.
 *
 * Sections (top to bottom):
 *   1. StrategyHero              — eyebrow · rec count · summary · monthly mix callout
 *   2. ContentMixSection         — 3-bucket monthly split (citation / click-protected / conversion)
 *   3. BusinessContextSection    — Business Deep Dive + Industry Analysis (2-col)
 *   4. AudiencePersonasSection   — persona cards grid
 *   5. NewsCalendarSection       — News Signals + Calendar Hooks (2-col)
 *   6. FunnelDistributionSection — TOFU/MOFU/BOFU distribution bar
 *   7. BlogRecommendationsSection— prioritised blog recommendation cards
 *
 * All sections gracefully degrade when their backing data is absent.
 * Sub-components live in ./strategy/ for clarity.
 */
import type { SeoStrategyData } from '../../../lib/api';
import { Phase3Empty } from '../Phase3Empty';

import { StrategyHero }             from './strategy/StrategyHero';
import { ContentMixSection }        from './strategy/ContentMixSection';
import { BusinessContextSection }   from './strategy/BusinessContextSection';
import { AudiencePersonasSection }  from './strategy/AudiencePersonasSection';
import { NewsCalendarSection }      from './strategy/NewsCalendarSection';
import { FunnelDistributionSection }from './strategy/FunnelDistributionSection';
import { BlogRecommendationsSection }from './strategy/BlogRecommendationsSection';

interface Props {
  strategy: SeoStrategyData | null;
  phase3HasData: boolean;
  phase3Loading: boolean;
  onRunPhase3: () => void;
  onRefresh: () => void;
  websiteId: string | null;
}

export function StrategyTab({
  strategy, phase3HasData, phase3Loading,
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

  if (!strategy || (strategy.total_recommendations === 0 && !strategy.business_deep_dive)) {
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

      <BusinessContextSection
        businessDeepDive={strategy.business_deep_dive}
        industryAnalysis={strategy.industry_analysis}
      />

      {strategy.audience_personas && strategy.audience_personas.length > 0 && (
        <AudiencePersonasSection personas={strategy.audience_personas} />
      )}

      {((strategy.news_insights && strategy.news_insights.length > 0) ||
        (strategy.calendar_opportunities && strategy.calendar_opportunities.length > 0)) && (
        <NewsCalendarSection
          newsInsights={strategy.news_insights ?? []}
          calendarOpportunities={strategy.calendar_opportunities ?? []}
        />
      )}

      {strategy.funnel_distribution && (
        <FunnelDistributionSection distribution={strategy.funnel_distribution} />
      )}

      {strategy.recommendations && strategy.recommendations.length > 0 && (
        <BlogRecommendationsSection recommendations={strategy.recommendations} />
      )}
    </div>
  );
}
