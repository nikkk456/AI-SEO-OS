/**
 * ReadinessHero — opening hero for the AEO Audit tab.
 *
 * Left : "X pages scored" title · sub-stats (avg citability · ≥80 · <30 · schema %)
 * Right: E-E-A-T score callout (or avg citability if no E-E-A-T)
 */
import type { AiReadinessData } from '../../../../lib/api';
import { useFadeIn } from '../_primitives';

interface Props {
  aiReadiness: AiReadinessData;
}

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
  const cs = aiReadiness.citability_summary;
  const avg = Math.round(cs.avg_score);
  const eeat = aiReadiness.eeat;
  const schemaPct = aiReadiness.schema_audit.summary.schema_coverage_percent;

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
            AEO Audit
          </div>
          <h1 style={{
            margin: 0, fontSize: 28, fontWeight: 700, color: 'var(--text-strong)',
            letterSpacing: '-0.02em', lineHeight: 1.15,
          }}>
            {cs.pages_scored} {cs.pages_scored === 1 ? 'page' : 'pages'} scored
          </h1>
          <div style={{
            marginTop: 6, fontSize: 14, color: 'var(--text-muted)',
            lineHeight: 1.5, maxWidth: 540,
          }}>
            Per-page AI citability, E-E-A-T trust signals, and schema coverage — everything needed to be cited in AI answers.
          </div>

          {/* Sub-stat row */}
          <div style={{
            marginTop: 24,
            display: 'grid',
            gridTemplateColumns: 'repeat(4, max-content)',
            gap: 40,
          }}>
            <SubStat label="Avg Citability" value={avg}    color={scoreColor(avg)} />
            <SubStat label="Pages ≥ 80"    value={cs.pages_above_80}  color="var(--accent-success-text)" />
            <SubStat label="Pages < 30"    value={cs.pages_below_30}  color="var(--accent-danger-text)" />
            <SubStat label="Schema Cover"  value={`${schemaPct}%`}    color="var(--accent-teal-text)" />
          </div>
        </div>

        {/* Right — E-E-A-T or avg citability callout */}
        {eeat ? (
          <EEATCallout score={eeat.score} band={eeat.band} />
        ) : (
          <AvgCallout score={avg} />
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function SubStat({ label, value, color }: { label: string; value: number | string; color: string }) {
  return (
    <div>
      <div style={{
        fontSize: 10, fontWeight: 700, letterSpacing: '0.08em',
        textTransform: 'uppercase', color: 'var(--text-faint)', marginBottom: 4,
      }}>
        {label}
      </div>
      <div style={{
        fontSize: 22, fontWeight: 700, color,
        fontVariantNumeric: 'tabular-nums', lineHeight: 1,
      }}>
        {value}
      </div>
    </div>
  );
}

function EEATCallout({ score, band }: { score: number; band: string }) {
  const fg = scoreColor(score);
  const bg = scoreBg(score);
  const border = scoreBorder(score);
  return (
    <div style={{
      width: 200,
      padding: '20px 22px',
      backgroundColor: bg,
      border: `1px solid ${border}`,
      borderRadius: 14,
      textAlign: 'center',
      flexShrink: 0,
    }}>
      <div style={{
        fontSize: 10, fontWeight: 700, letterSpacing: '0.10em',
        textTransform: 'uppercase', color: fg, marginBottom: 8,
      }}>
        E-E-A-T Score
      </div>
      <div style={{
        fontSize: 48, fontWeight: 700, color: fg,
        letterSpacing: '-0.03em', lineHeight: 1,
        fontVariantNumeric: 'tabular-nums',
      }}>
        {score}
      </div>
      <div style={{
        marginTop: 10, fontSize: 12, fontWeight: 700, color: fg,
        textTransform: 'capitalize',
      }}>
        {band}
      </div>
    </div>
  );
}

function AvgCallout({ score }: { score: number }) {
  const fg = scoreColor(score);
  const bg = scoreBg(score);
  const border = scoreBorder(score);
  return (
    <div style={{
      width: 200,
      padding: '20px 22px',
      backgroundColor: bg,
      border: `1px solid ${border}`,
      borderRadius: 14,
      textAlign: 'center',
      flexShrink: 0,
    }}>
      <div style={{
        fontSize: 10, fontWeight: 700, letterSpacing: '0.10em',
        textTransform: 'uppercase', color: fg, marginBottom: 8,
      }}>
        Avg Citability
      </div>
      <div style={{
        fontSize: 48, fontWeight: 700, color: fg,
        letterSpacing: '-0.03em', lineHeight: 1,
        fontVariantNumeric: 'tabular-nums',
      }}>
        {score}
      </div>
      <div style={{
        marginTop: 10, fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5,
      }}>
        out of 100
      </div>
    </div>
  );
}
