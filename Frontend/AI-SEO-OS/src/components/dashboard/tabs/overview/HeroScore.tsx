/**
 * HeroScore — full-width hero card with the composite AI Readiness score
 * (circular ring) plus the three component sub-scores it's built from.
 *
 * The composite score is a weighted blend:
 *   60% AI Citability   (avg per-page citability)
 *   25% E-E-A-T         (site-wide trust signal score)
 *   15% Schema Coverage (% of pages with valid schema)
 *
 * Renders gracefully when any sub-score is missing.
 */
import type { AiReadinessData } from '../../../../lib/api';
import { useFadeIn, scoreToGrade } from '../_primitives';

interface Props {
  domain: string;
  companyName?: string;
  computedAt?: string | null;
  aiReadiness: AiReadinessData | null;
}

function computeComposite(ar: AiReadinessData | null): number | null {
  if (!ar) return null;
  const cit  = ar.citability_summary?.avg_score ?? null;
  const eeat = ar.eeat?.score ?? null;
  const sch  = ar.schema_audit?.summary?.schema_coverage_percent ?? null;
  if (cit == null && eeat == null && sch == null) return null;
  let weighted = 0; let totalWeight = 0;
  if (cit  != null) { weighted += cit  * 0.60; totalWeight += 0.60; }
  if (eeat != null) { weighted += eeat * 0.25; totalWeight += 0.25; }
  if (sch  != null) { weighted += sch  * 0.15; totalWeight += 0.15; }
  return totalWeight > 0 ? Math.round(weighted / totalWeight) : null;
}

export function HeroScore({ domain, companyName, computedAt, aiReadiness }: Props) {
  const ref = useFadeIn(0);
  const score = computeComposite(aiReadiness);
  const cit = aiReadiness?.citability_summary?.avg_score ?? null;
  const eeat = aiReadiness?.eeat?.score ?? null;
  const schemaPct = aiReadiness?.schema_audit?.summary?.schema_coverage_percent ?? null;
  const grade = score != null ? scoreToGrade(score) : null;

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
      {/* Decorative ambient glow */}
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
        {/* Left — header info + sub-scores */}
        <div style={{ minWidth: 0 }}>
          <div style={{
            fontSize: 11, fontWeight: 700, letterSpacing: '0.12em',
            textTransform: 'uppercase', color: 'var(--shell-green)',
            marginBottom: 6,
          }}>
            Executive Overview
          </div>
          <h1 style={{
            margin: 0, fontSize: 28, fontWeight: 700, color: 'var(--text-strong)',
            letterSpacing: '-0.02em', lineHeight: 1.1,
          }}>
            {companyName ?? domain}
          </h1>
          <div style={{
            marginTop: 6, fontSize: 13, color: 'var(--text-muted)',
            display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
          }}>
            <a href={`https://${domain}`} target="_blank" rel="noreferrer"
              style={{ color: 'var(--accent-info-text)', textDecoration: 'none' }}>
              {domain}
            </a>
            {computedAt && (
              <>
                <span>·</span>
                <span>Last analysed {new Date(computedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
              </>
            )}
          </div>

          {/* Sub-score row */}
          <div style={{
            marginTop: 24, display: 'grid',
            gridTemplateColumns: 'repeat(3, max-content)', gap: 32,
          }}>
            <SubScore label="AI Citability"  value={cit}       suffix="/100" />
            <SubScore label="E-E-A-T"        value={eeat}      suffix="/100" />
            <SubScore label="Schema Coverage" value={schemaPct} suffix="%"    />
          </div>
        </div>

        {/* Right — composite score ring */}
        {score != null && grade && (
          <ScoreRing score={score} grade={grade} />
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function SubScore({ label, value, suffix }: { label: string; value: number | null; suffix: string }) {
  return (
    <div>
      <div style={{
        fontSize: 10, fontWeight: 700, letterSpacing: '0.08em',
        textTransform: 'uppercase', color: 'var(--text-faint)',
        marginBottom: 4,
      }}>
        {label}
      </div>
      <div style={{
        fontSize: 22, fontWeight: 700, color: 'var(--text-strong)',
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

interface ScoreRingProps {
  score: number;
  grade: { letter: string; color: string; label: string };
}

function ScoreRing({ score, grade }: ScoreRingProps) {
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
          fill="none"
          stroke="var(--surface-border)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2} cy={size / 2} r={radius}
          fill="none"
          stroke={grade.color}
          strokeWidth={stroke}
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 1s cubic-bezier(0.4, 0, 0.2, 1)' }}
        />
      </svg>
      <div style={{
        position: 'absolute', inset: 0,
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        textAlign: 'center',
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
          textTransform: 'uppercase', color: grade.color, marginTop: 7,
          lineHeight: 1.1,
        }}>
          Grade {grade.letter}
        </div>
        <div style={{
          fontSize: 9, fontWeight: 600, letterSpacing: '0.06em',
          textTransform: 'uppercase', color: 'var(--text-muted)', marginTop: 3,
          lineHeight: 1.1,
        }}>
          {grade.label}
        </div>
      </div>
    </div>
  );
}
