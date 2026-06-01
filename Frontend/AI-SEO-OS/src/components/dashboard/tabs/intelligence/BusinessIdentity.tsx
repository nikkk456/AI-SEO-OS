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
        gridTemplateColumns: '1fr auto',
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
            display: 'grid',
            gridTemplateColumns: 'repeat(3, max-content)',
            columnGap: 40, rowGap: 14,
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
      <div style={{
        fontSize: 13, fontWeight: 600, color: 'var(--text-strong)',
        lineHeight: 1.4,
        fontFamily: mono ? 'ui-monospace, SF Mono, Monaco, Menlo, monospace' : undefined,
        overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
      }}>
        {value}
      </div>
    </div>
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
        <div style={{
          fontSize: 12, color: 'var(--text-default)', lineHeight: 1.55,
          overflow: 'hidden',
          display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical',
        }}>
          {reason}
        </div>
      )}
    </div>
  );
}
