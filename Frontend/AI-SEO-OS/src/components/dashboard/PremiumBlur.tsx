import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';

/**
 * Wraps locked content: renders the real children blurred + non-interactive
 * under a centered upgrade CTA. Used to gate dashboard tabs/sections for the
 * free (and Audit-Unlock) tiers. The blurred content underneath is real — it
 * teases the value without revealing it.
 *
 * The backend still enforces access (require_feature → 403); this is UX only.
 */
interface PremiumBlurProps {
  children: ReactNode;
  onUpgrade: () => void;
  title?: string;
  subtitle?: string;
  ctaLabel?: string;
  /** Lock icon + chip label shown above the title. */
  badge?: string;
  minHeight?: number;
}

export function PremiumBlur({
  children,
  onUpgrade,
  title = 'Unlock the full report',
  subtitle = 'Upgrade to see this section.',
  ctaLabel = 'Unlock for ₹1499 + GST',
  badge = 'Locked',
  minHeight = 320,
}: PremiumBlurProps) {
  return (
    <div style={{ position: 'relative', minHeight, borderRadius: 14, overflow: 'hidden' }}>
      {/* Real content, blurred + inert */}
      <div
        aria-hidden
        style={{
          filter: 'blur(9px)',
          opacity: 0.5,
          pointerEvents: 'none',
          userSelect: 'none',
          transform: 'scale(1.02)', // hide blurred edges
        }}
      >
        {children}
      </div>

      {/* Upgrade overlay */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          gap: 10,
          padding: 24,
          background: 'var(--premium-overlay-bg)',
          backdropFilter: 'blur(2px)',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: 0.6,
            textTransform: 'uppercase',
            color: 'var(--shell-green)',
            border: '1px solid var(--surface-border)',
            borderRadius: 999,
            padding: '4px 10px',
            background: 'var(--premium-badge-bg)',
          }}
        >
          <Lock size={11} aria-hidden style={{ marginRight: 1, verticalAlign: -1 }} />
          {badge}
        </div>
        <div style={{ fontSize: 19, fontWeight: 750, color: 'var(--shell-text-strong)', maxWidth: 420 }}>
          {title}
        </div>
        <div style={{ fontSize: 13.5, color: 'var(--premium-subtitle-color)', maxWidth: 440, lineHeight: 1.5 }}>
          {subtitle}
        </div>
        <button
          type="button"
          onClick={onUpgrade}
          style={{
            marginTop: 6,
            padding: '11px 22px',
            background: 'var(--shell-green)',
            color: 'var(--shell-bg)',
            border: 'none',
            borderRadius: 10,
            fontSize: 14,
            fontWeight: 750,
            cursor: 'pointer',
          }}
        >
          {ctaLabel}
        </button>
      </div>
    </div>
  );
}
