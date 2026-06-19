/**
 * AuthorityHero — opening card for the Authority tab.
 *
 * Mirrors the Overview/Intelligence hero rhythm: gradient surface, eyebrow,
 * big title, sub-stats row, and a headline-stat callout on the right.
 *
 *  - Left  : "X topics mapped" + avg coverage / depth sub-stats
 *  - Right : Opportunity callout — count of Zone D topics (the highest
 *            leverage cluster category), with action hint.
 */
import type { AuthorityData } from '../../../../lib/api';
import { useFadeIn } from '../_primitives';

interface Props {
  authority: AuthorityData;
}

export function AuthorityHero({ authority }: Props) {
  const ref = useFadeIn(0);
  const total = authority.topics_scored;
  const scores = authority.authority_scores ?? [];
  const avgOverall  = avgOf(scores.map(s => s.overall_score));
  const avgCoverage = avgOf(scores.map(s => s.coverage_score));
  const avgDepth    = avgOf(scores.map(s => s.depth_score));

  // Headline opportunity: count of Zone D topics
  const zoneCounts = authority.zone_matrix?.counts ?? { A: 0, B: 0, C: 0, D: 0 };
  const opportunity = zoneCounts.D ?? 0;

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
            Topical Authority
          </div>
          <h1 style={{
            margin: 0, fontSize: 28, fontWeight: 700, color: 'var(--text-strong)',
            letterSpacing: '-0.02em', lineHeight: 1.15,
          }}>
            {total} {total === 1 ? 'topic' : 'topics'} mapped
          </h1>
          <div style={{
            marginTop: 6, fontSize: 14, color: 'var(--text-muted)',
            lineHeight: 1.5, maxWidth: 540,
          }}>
            Where the site has authority, where AI cites it, and the clusters that need urgent work.
          </div>

          {/* Sub-stat row */}
          <div style={{
            marginTop: 24, display: 'grid',
            gridTemplateColumns: 'repeat(3, max-content)', gap: 40,
          }}>
            <SubStat label="Avg Overall"  value={avgOverall} suffix="/100" />
            <SubStat label="Avg Coverage" value={avgCoverage} suffix="/100" />
            <SubStat label="Avg Depth"    value={avgDepth} suffix="/100" />
          </div>
        </div>

        {/* Right — opportunity callout */}
        <OpportunityCallout count={opportunity} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function SubStat({ label, value, suffix }: { label: string; value: number | null; suffix: string }) {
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

function OpportunityCallout({ count }: { count: number }) {
  const isOpportunity = count > 0;
  const fg = isOpportunity ? 'var(--accent-warning-text)' : 'var(--text-muted)';
  const bg = isOpportunity ? 'var(--accent-warning-bg)' : 'var(--surface-mute)';
  const border = isOpportunity ? 'var(--accent-warning-border)' : 'var(--surface-border)';

  return (
    <div style={{
      width: 220,
      padding: '20px 22px',
      backgroundColor: bg,
      border: `1px solid ${border}`,
      borderRadius: 14,
      textAlign: 'center',
    }}>
      <div style={{
        fontSize: 10, fontWeight: 700, letterSpacing: '0.10em',
        textTransform: 'uppercase', color: fg,
        marginBottom: 8,
      }}>
        Zone D — Opportunity
      </div>
      <div style={{
        fontSize: 48, fontWeight: 700, color: fg,
        letterSpacing: '-0.03em', lineHeight: 1,
        fontVariantNumeric: 'tabular-nums',
      }}>
        {count}
      </div>
      <div style={{
        marginTop: 10, fontSize: 11, color: 'var(--text-muted)',
        lineHeight: 1.5,
      }}>
        {isOpportunity
          ? 'Topics AI can\'t fully answer — build content fast.'
          : 'No untapped opportunity clusters detected.'}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function avgOf(values: number[]): number | null {
  if (!values.length) return null;
  return Math.round(values.reduce((s, v) => s + v, 0) / values.length);
}
