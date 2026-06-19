import { Sparkles, ArrowRight, Lock } from 'lucide-react';

/**
 * UpgradeCallout — an inline "you've hit your plan's limit" banner.
 *
 * Unlike PremiumBlur (which gates a whole locked section behind blurred content),
 * this sits *below* content the user can already see and nudges them to upgrade
 * for more of it — e.g. "Showing 3 of 12 gaps. Unlock the rest on Pro."
 *
 * Used everywhere a capped tier (Starter and below) is shown a truncated slice:
 * Topical Authority clusters, Content Gaps, SEO Strategy recs, Content Schedule
 * roadmap and AI page restructures. The backend stays the security boundary; this
 * is purely the conversion prompt.
 */
interface Props {
  onUpgrade: () => void;
  /** Bold headline, e.g. "9 more content gaps are ready". */
  title: string;
  /** Supporting line under the title. */
  subtitle?: string;
  ctaLabel?: string;
  /** Compact one-line variant (no icon block) for tight spots. */
  compact?: boolean;
}

export function UpgradeCallout({
  onUpgrade,
  title,
  subtitle,
  ctaLabel = 'Upgrade plan',
  compact = false,
}: Props) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        flexWrap: 'wrap',
        padding: compact ? '12px 16px' : '16px 20px',
        borderRadius: 14,
        background: 'var(--accent-success-bg)',
        border: '1px solid var(--accent-success-border)',
      }}
    >
      {!compact && (
        <div
          aria-hidden
          style={{
            width: 38,
            height: 38,
            borderRadius: 10,
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'var(--accent-success-pill-bg)',
            color: 'var(--shell-green)',
          }}
        >
          <Lock size={18} strokeWidth={2.4} />
        </div>
      )}

      <div style={{ flex: 1, minWidth: 200 }}>
        <div
          style={{
            fontSize: compact ? 13 : 14.5,
            fontWeight: 750,
            color: 'var(--text-strong)',
            letterSpacing: '-0.01em',
          }}
        >
          {title}
        </div>
        {subtitle && (
          <div
            style={{
              marginTop: 3,
              fontSize: 12.5,
              color: 'var(--text-muted)',
              lineHeight: 1.5,
            }}
          >
            {subtitle}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onUpgrade}
        onMouseEnter={(e) => { e.currentTarget.style.opacity = '0.9'; }}
        onMouseLeave={(e) => { e.currentTarget.style.opacity = '1'; }}
        style={{
          flexShrink: 0,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 7,
          padding: '10px 18px',
          background: 'var(--shell-green)',
          color: 'var(--shell-bg)',
          border: 'none',
          borderRadius: 10,
          fontSize: 13,
          fontWeight: 750,
          cursor: 'pointer',
          transition: 'opacity 0.15s',
        }}
      >
        <Sparkles size={14} strokeWidth={2.5} />
        {ctaLabel}
        <ArrowRight size={14} strokeWidth={2.5} />
      </button>
    </div>
  );
}
