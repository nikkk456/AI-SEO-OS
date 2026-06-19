/**
 * BusinessIdentity — Intelligence-tab hero.
 *
 * Left column:  Business model · Industry vertical (the AI's headline read)
 *               + secondary stat row (Brand tone · Monetization · Schema type)
 * Right column: Brand Entity Strength badge with reasoning.
 *
 * Mirrors the visual rhythm of the Overview HeroScore so the two pages feel
 * like part of one product.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import type { BusinessUnderstanding } from '../../../../lib/api';
import { useFadeIn } from '../_primitives';

interface Props {
  bu: BusinessUnderstanding;
}

const STRENGTH_META: Record<'weak' | 'medium' | 'strong', {
  label: string; color: string; bg: string; border: string; intensity: number;
}> = {
  weak:   { label: 'Weak',   color: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-bg)',  border: 'var(--accent-danger-border)',  intensity: 1 },
  medium: { label: 'Medium', color: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)', intensity: 2 },
  strong: { label: 'Strong', color: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)', border: 'var(--accent-success-border)', intensity: 3 },
};

export function BusinessIdentity({ bu }: Props) {
  const ref = useFadeIn(0);
  const industry = (bu.raw_analysis?.industry_vertical as string | undefined) ?? null;
  const businessModel = bu.business_model ?? 'Business profile';
  const strength = bu.brand_entity_strength as 'weak' | 'medium' | 'strong' | null;
  const strengthMeta = strength ? STRENGTH_META[strength] : null;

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
        gridTemplateColumns: 'minmax(0, 1fr) 260px',
        gap: 32,
        alignItems: 'start',
        position: 'relative',
      }}>
        {/* Left — headline + facts */}
        <div style={{ minWidth: 0 }}>
          <div style={{
            fontSize: 11, fontWeight: 700, letterSpacing: '0.12em',
            textTransform: 'uppercase', color: 'var(--shell-green)',
            marginBottom: 6,
          }}>
            Business Intelligence
          </div>

          <h1 style={{
            margin: 0, fontSize: 28, fontWeight: 700, color: 'var(--text-strong)',
            letterSpacing: '-0.02em', lineHeight: 1.15,
          }}>
            {businessModel}
          </h1>

          {industry && (
            <div style={{
              marginTop: 6, fontSize: 14, color: 'var(--text-muted)',
              lineHeight: 1.5, maxWidth: 560,
            }}>
              {industry}
            </div>
          )}

          {/* Sub-fact row */}
          <div style={{
            marginTop: 24,
            display: 'flex',
            flexWrap: 'wrap',
            gap: '14px 40px',
          }}>
            <Fact label="Schema Type" value={bu.entity_type ?? '—'} mono />
            <Fact label="Brand Tone" value={bu.brand_tone ?? '—'} />
            <Fact label="Monetization" value={bu.monetization_model ?? '—'} />
          </div>
        </div>

        {/* Right — Brand Entity Strength panel */}
        {strengthMeta && (
          <BrandStrengthPanel
            label={strengthMeta.label}
            color={strengthMeta.color}
            bg={strengthMeta.bg}
            border={strengthMeta.border}
            intensity={strengthMeta.intensity}
            reason={bu.brand_entity_strength_reason ?? null}
          />
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Fact({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div style={{ minWidth: 0, maxWidth: 260 }}>
      <div style={{
        fontSize: 10, fontWeight: 700, letterSpacing: '0.08em',
        textTransform: 'uppercase', color: 'var(--text-faint)',
        marginBottom: 4,
      }}>
        {label}
      </div>
      <ExpandableText
        text={value}
        lines={2}
        toggleColor="var(--shell-green)"
        style={{
          fontSize: 13, fontWeight: 600, color: 'var(--text-strong)',
          lineHeight: 1.4,
          fontFamily: mono ? 'ui-monospace, SF Mono, Monaco, Menlo, monospace' : undefined,
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------

/**
 * ExpandableText — clamps to `lines` rows by default and only reveals a
 * "Show more / Show less" toggle when the text actually overflows that clamp.
 * Short values render as plain text with no dangling button.
 */
function ExpandableText({ text, lines, style, toggleColor }: {
  text: string;
  lines: number;
  style?: React.CSSProperties;
  toggleColor: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Measure only while collapsed: scrollHeight (full content) vs clientHeight
  // (the clamped box). Re-runs if the text or window width changes.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || expanded) return;
    const check = () => setOverflowing(el.scrollHeight > el.clientHeight + 1);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, [text, expanded, lines]);

  const clampStyle: React.CSSProperties = expanded ? {} : {
    overflow: 'hidden',
    display: '-webkit-box',
    WebkitLineClamp: lines,
    WebkitBoxOrient: 'vertical',
  };

  return (
    <>
      <div ref={ref} style={{ ...style, ...clampStyle }}>
        {text}
      </div>
      {(overflowing || expanded) && (
        <button
          type="button"
          onClick={() => setExpanded(e => !e)}
          style={{
            marginTop: 4,
            padding: 0,
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            fontSize: 11,
            fontWeight: 600,
            color: toggleColor,
          }}
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------

interface BrandStrengthPanelProps {
  label: string;
  color: string;
  bg: string;
  border: string;
  intensity: number;
  reason: string | null;
}

function BrandStrengthPanel({ label, color, bg, border, intensity, reason }: BrandStrengthPanelProps) {
  return (
    <div style={{
      width: 260,
      padding: '18px 18px 16px',
      backgroundColor: bg,
      border: `1px solid ${border}`,
      borderRadius: 14,
    }}>
      <div style={{
        fontSize: 10, fontWeight: 700, letterSpacing: '0.10em',
        textTransform: 'uppercase', color: color,
        marginBottom: 10,
      }}>
        Brand Entity Strength
      </div>

      {/* Three-bar intensity indicator */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
        {[1, 2, 3].map(i => (
          <div
            key={i}
            style={{
              flex: 1, height: 6, borderRadius: 4,
              backgroundColor: i <= intensity ? color : 'rgba(255,255,255,0.08)',
              transition: 'background-color 0.4s ease',
            }}
          />
        ))}
      </div>

      <div style={{
        fontSize: 26, fontWeight: 700, color: color,
        letterSpacing: '-0.02em', lineHeight: 1, marginBottom: 12,
      }}>
        {label}
      </div>

      {reason && (
        <ExpandableText
          text={reason}
          lines={4}
          toggleColor={color}
          style={{ fontSize: 12, color: 'var(--text-default)', lineHeight: 1.55 }}
        />
      )}
    </div>
  );
}
