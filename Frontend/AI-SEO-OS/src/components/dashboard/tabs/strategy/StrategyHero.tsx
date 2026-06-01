/**
 * StrategyHero — opening hero for the Strategy tab.
 *
 * Left : "X blog recommendations" title · strategic summary · sub-stats
 * Right: Monthly content mix callout (citation / click-protected / conversion counts)
 */
import type { SeoStrategyData } from '../../../../lib/api';
import { useFadeIn } from '../_primitives';

interface Props {
  strategy: SeoStrategyData;
}

export function StrategyHero({ strategy }: Props) {
  const ref = useFadeIn(0);
  const mix = strategy.recommended_monthly_mix;

  return (
    <div
      ref={ref}
      style={{
        position: 'relative',
        padding: '32px 36px',
        borderRadius: 18,
        border: '1px solid var(--surface-border)',
        background: 'linear-gradient(135deg, var(--surface) 0%, var(--surface-2) 100%)',
        overflow: 'hidden',
      }}
    >
      {/* Ambient glow */}
      <div style={{
        position: 'absolute', top: -120, right: -120, width: 320, height: 320,
        borderRadius: '50%',
        background: 'radial-gradient(circle, var(--shell-green-soft) 0%, transparent 70%)',
        pointerEvents: 'none',
      }} />

      <div style={{
        display: 'grid',
        gridTemplateColumns: '1fr auto',
        gap: 32,
        alignItems: 'center',
        position: 'relative',
      }}>
        {/* Left */}
        <div style={{ minWidth: 0 }}>
          <div style={{
            fontSize: 11, fontWeight: 700, letterSpacing: '0.12em',
            textTransform: 'uppercase', color: 'var(--shell-green)',
            marginBottom: 6,
          }}>
            SEO Strategy
          </div>
          <h1 style={{
            margin: 0, fontSize: 28, fontWeight: 700, color: 'var(--text-strong)',
            letterSpacing: '-0.02em', lineHeight: 1.15,
          }}>
            {strategy.total_recommendations} blog recommendations
          </h1>
          {strategy.strategic_summary && (
            <div style={{
              marginTop: 8, fontSize: 14, color: 'var(--text-muted)',
              lineHeight: 1.6, maxWidth: 580,
            }}>
              {strategy.strategic_summary}
            </div>
          )}

          {/* Sub-stat row */}
          <div style={{
            marginTop: 24,
            display: 'grid',
            gridTemplateColumns: 'repeat(4, max-content)',
            gap: 40,
          }}>
            <SubStat label="Focus Areas"    value={strategy.focus_areas?.length ?? 0} />
            <SubStat label="Personas"       value={strategy.audience_personas?.length ?? 0} />
            <SubStat label="News Signals"   value={strategy.news_insights?.length ?? 0} />
            <SubStat label="Calendar Hooks" value={strategy.calendar_opportunities?.length ?? 0} />
          </div>
        </div>

        {/* Right — monthly mix callout */}
        {mix ? (
          <MixCallout
            citation={mix.citation_optimised_content}
            click={mix.click_protected_content}
            conversion={mix.conversion_content}
          />
        ) : (
          <RecsCallout count={strategy.total_recommendations} />
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function SubStat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div style={{
        fontSize: 10, fontWeight: 700, letterSpacing: '0.08em',
        textTransform: 'uppercase', color: 'var(--text-faint)', marginBottom: 4,
      }}>
        {label}
      </div>
      <div style={{
        fontSize: 22, fontWeight: 700, color: 'var(--text-strong)',
        fontVariantNumeric: 'tabular-nums', lineHeight: 1,
      }}>
        {value}
      </div>
    </div>
  );
}

function MixCallout({ citation, click, conversion }: { citation: string; click: string; conversion: string }) {
  return (
    <div style={{
      width: 220,
      padding: '18px 20px',
      backgroundColor: 'var(--accent-ai-bg)',
      border: '1px solid var(--accent-info-border)',
      borderRadius: 14,
      flexShrink: 0,
    }}>
      <div style={{
        fontSize: 10, fontWeight: 700, letterSpacing: '0.10em',
        textTransform: 'uppercase', color: 'var(--accent-ai-text)',
        marginBottom: 12,
      }}>
        Monthly Mix
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <MixRow emoji="🤖" label="Citation" value={citation} color="var(--accent-success-text)" />
        <MixRow emoji="👆" label="Click-Protect" value={click} color="var(--accent-info-text)" />
        <MixRow emoji="💰" label="Conversion" value={conversion} color="var(--accent-warning-text)" />
      </div>
    </div>
  );
}

function MixRow({ emoji, label, value, color }: { emoji: string; label: string; value: string; color: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ fontSize: 14, lineHeight: 1 }}>{emoji}</span>
      <span style={{ flex: 1, fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>{label}</span>
      <span style={{
        fontSize: 16, fontWeight: 700, color,
        fontVariantNumeric: 'tabular-nums',
      }}>
        {value}
      </span>
    </div>
  );
}

function RecsCallout({ count }: { count: number }) {
  return (
    <div style={{
      width: 200,
      padding: '20px 22px',
      backgroundColor: 'var(--accent-success-bg)',
      border: '1px solid var(--accent-success-border)',
      borderRadius: 14,
      textAlign: 'center',
      flexShrink: 0,
    }}>
      <div style={{
        fontSize: 10, fontWeight: 700, letterSpacing: '0.10em',
        textTransform: 'uppercase', color: 'var(--accent-success-text)',
        marginBottom: 8,
      }}>
        This Month
      </div>
      <div style={{
        fontSize: 48, fontWeight: 700, color: 'var(--accent-success-text)',
        letterSpacing: '-0.03em', lineHeight: 1,
        fontVariantNumeric: 'tabular-nums',
      }}>
        {count}
      </div>
      <div style={{
        marginTop: 10, fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5,
      }}>
        blog posts recommended
      </div>
    </div>
  );
}
