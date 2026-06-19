/**
 * ReadinessHero — opening verdict hero for the AEO Audit tab.
 *
 * Left : plain-English verdict headline + support line + 3 sub-scores
 *        (Citability · Trust signals · Schema).
 * Right: composite AI Readiness Score as a circular grade ring + trend pill.
 *
 * The composite + verdict + trend come from ./readinessScore (canonical with
 * the Overview tab's HeroScore).
 */
import type { AiReadinessData } from '../../../../lib/api';
import { useFadeIn, scoreToGrade, DeltaPill } from '../_primitives';
import {
  computeReadinessScore, readinessVerdict, readinessTrend, readinessParts,
} from './readinessScore';

interface Props {
  aiReadiness: AiReadinessData;
}

// Per-score colour ramp — shared with PageCitabilitySection / SchemaSection.
function scoreColor(s: number) {
  return s >= 80 ? 'var(--accent-success-text)'
    : s >= 55   ? 'var(--accent-warning-text)'
    : s >= 30   ? 'var(--accent-orange-text)'
    : 'var(--accent-danger-text)';
}
function scoreBg(s: number) {
  return s >= 80 ? 'var(--accent-success-bg)'
    : s >= 55   ? 'var(--accent-warning-bg)'
    : s >= 30   ? 'var(--accent-orange-bg)'
    : 'var(--accent-danger-bg)';
}
function scoreBorder(s: number) {
  return s >= 80 ? 'var(--accent-success-border)'
    : s >= 55   ? 'var(--accent-warning-border)'
    : s >= 30   ? 'var(--accent-orange-border)'
    : 'var(--accent-danger-border)';
}

export { scoreColor, scoreBg, scoreBorder };

export function ReadinessHero({ aiReadiness }: Props) {
  const ref = useFadeIn(0);
  const score = computeReadinessScore(aiReadiness);
  const grade = score != null ? scoreToGrade(score) : null;
  const verdict = score != null ? readinessVerdict(score, aiReadiness) : null;
  const trend = readinessTrend(aiReadiness);
  const parts = readinessParts(aiReadiness);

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
        {/* Left — verdict + sub-scores */}
        <div style={{ minWidth: 0 }}>
          <div style={{
            fontSize: 11, fontWeight: 700, letterSpacing: '0.12em',
            textTransform: 'uppercase', color: 'var(--shell-green)',
            marginBottom: 6,
          }}>
            AEO Audit
          </div>
          <h1 style={{
            margin: 0, fontSize: 28, fontWeight: 700, color: 'var(--text-strong)',
            letterSpacing: '-0.02em', lineHeight: 1.15,
          }}>
            {verdict?.headline ?? 'AI Readiness'}
          </h1>
          <div style={{
            marginTop: 8, fontSize: 14, color: 'var(--text-muted)',
            lineHeight: 1.55, maxWidth: 560,
          }}>
            {verdict?.support
              ?? 'Per-page citability, trust signals, and schema coverage — everything needed to get cited in AI answers.'}
          </div>

          {/* Sub-score row */}
          <div style={{
            marginTop: 24,
            display: 'grid',
            gridTemplateColumns: 'repeat(3, max-content)',
            gap: 36,
          }}>
            <SubScore label="Citability"     value={round(parts.citability)} suffix="/100" />
            <SubScore label="Trust Signals"  value={round(parts.trust)}      suffix="/100" />
            <SubScore label="Schema"         value={round(parts.schema)}     suffix="%" />
          </div>
        </div>

        {/* Right — composite readiness ring */}
        {score != null && grade && (
          <div style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12,
            flexShrink: 0,
          }}>
            <ScoreRing score={score} grade={grade} />
            {trend && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{
                  fontSize: 10, fontWeight: 700, letterSpacing: '0.06em',
                  textTransform: 'uppercase', color: 'var(--text-faint)',
                }}>
                  vs last audit
                </span>
                <DeltaPill change={trend} />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function round(v: number | null): number | null {
  return v == null ? null : Math.round(v);
}

function SubScore({ label, value, suffix }: { label: string; value: number | null; suffix: string }) {
  return (
    <div>
      <div style={{
        fontSize: 10, fontWeight: 700, letterSpacing: '0.08em',
        textTransform: 'uppercase', color: 'var(--text-faint)', marginBottom: 4,
      }}>
        {label}
      </div>
      <div style={{
        fontSize: 22, fontWeight: 700, color: value != null ? scoreColor(value) : 'var(--text-faint)',
        fontVariantNumeric: 'tabular-nums', lineHeight: 1,
        display: 'flex', alignItems: 'baseline', gap: 2,
      }}>
        <span>{value ?? '—'}</span>
        {value != null && (
          <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-muted)' }}>{suffix}</span>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Circular grade ring — mirrors overview/HeroScore.tsx ScoreRing.
// ---------------------------------------------------------------------------

function ScoreRing({ score, grade }: { score: number; grade: { letter: string; color: string; label: string } }) {
  const size = 156;
  const stroke = 12;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (Math.min(score, 100) / 100) * circumference;

  return (
    <div style={{ position: 'relative', width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle
          cx={size / 2} cy={size / 2} r={radius}
          fill="none" stroke="var(--surface-border)" strokeWidth={stroke}
        />
        <circle
          cx={size / 2} cy={size / 2} r={radius}
          fill="none" stroke={grade.color} strokeWidth={stroke}
          strokeDasharray={circumference} strokeDashoffset={dashOffset}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 1s cubic-bezier(0.4, 0, 0.2, 1)' }}
        />
      </svg>
      <div style={{
        position: 'absolute', inset: 0,
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center', textAlign: 'center',
        padding: '0 14px',
      }}>
        <div style={{
          fontSize: 38, fontWeight: 700, color: 'var(--text-strong)',
          letterSpacing: '-0.03em', lineHeight: 1, fontVariantNumeric: 'tabular-nums',
        }}>
          {score}
        </div>
        <div style={{
          fontSize: 11, fontWeight: 700, letterSpacing: '0.10em',
          textTransform: 'uppercase', color: grade.color, marginTop: 7, lineHeight: 1.1,
        }}>
          Grade {grade.letter}
        </div>
        <div style={{
          fontSize: 9, fontWeight: 600, letterSpacing: '0.06em',
          textTransform: 'uppercase', color: 'var(--text-muted)', marginTop: 3, lineHeight: 1.1,
        }}>
          AI Readiness
        </div>
      </div>
    </div>
  );
}
