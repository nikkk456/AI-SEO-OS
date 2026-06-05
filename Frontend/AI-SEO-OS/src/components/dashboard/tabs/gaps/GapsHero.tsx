/**
 * GapsHero — opening card for the Content Gaps tab.
 *
 * Mirrors the Authority / Intelligence hero rhythm:
 *   Left  : "X content gaps identified" + subtitle + 4 sub-stats
 *   Right : Callout showing quick-win count (lowest friction wins)
 */
import type { StrategicContentGapsData, CompetitorGapData } from '../../../../lib/api';
import { useFadeIn } from '../_primitives';

interface Props {
  strategicGaps: StrategicContentGapsData | null;
  competitorGaps: CompetitorGapData | null;
}

export function GapsHero({ strategicGaps, competitorGaps }: Props) {
  const ref = useFadeIn(0);

  const competitorCount = competitorGaps?.gaps?.length ?? 0;
  const easyWinCount = (competitorGaps?.gaps ?? []).filter(g => g.is_easy_win).length;
  const aiCitationCount = strategicGaps?.ai_citation_gaps?.length ?? 0;
  const clickWorthyCount = strategicGaps?.click_worthy_gaps?.length ?? 0;
  const quickWinCount = strategicGaps?.quick_win_gaps?.length ?? 0;
  const totalAll = competitorCount + aiCitationCount + clickWorthyCount + quickWinCount;

  const highPriorityCount = [
    ...(competitorGaps?.gaps ?? []),
    ...(strategicGaps?.ai_citation_gaps ?? []),
    ...(strategicGaps?.click_worthy_gaps ?? []),
  ].filter(g => g.priority === 'high').length;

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
            Content Gaps
          </div>
          <h1 style={{
            margin: 0, fontSize: 28, fontWeight: 700, color: 'var(--text-strong)',
            letterSpacing: '-0.02em', lineHeight: 1.15,
          }}>
            {totalAll} {totalAll === 1 ? 'gap' : 'gaps'} identified
          </h1>
          <div style={{
            marginTop: 6, fontSize: 14, color: 'var(--text-muted)',
            lineHeight: 1.5, maxWidth: 540,
          }}>
            Topics AI is answering that you're not covering — and existing pages with easy wins.
          </div>

          {/* Sub-stat row */}
          <div style={{
            marginTop: 24,
            display: 'grid',
            gridTemplateColumns: 'repeat(4, max-content)',
            gap: 40,
          }}>
            <SubStat label="Competitor" value={competitorCount} color="var(--accent-danger-text)" />
            <SubStat label="Easy Wins" value={easyWinCount} color="var(--accent-success-text)" />
            <SubStat label="AI Citation" value={aiCitationCount} color="var(--accent-info-text)" />
            <SubStat label="Click-Worthy" value={clickWorthyCount} color="var(--accent-warning-text)" />
          </div>
        </div>

        {/* Right — high priority callout */}
        <HighPriorityCallout count={highPriorityCount} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function SubStat({ label, value, color }: { label: string; value: number; color: string }) {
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
        fontSize: 22, fontWeight: 700, color,
        fontVariantNumeric: 'tabular-nums', lineHeight: 1,
      }}>
        {value}
      </div>
    </div>
  );
}

function HighPriorityCallout({ count }: { count: number }) {
  const hasUrgent = count > 0;
  const fg = hasUrgent ? 'var(--accent-danger-text)' : 'var(--text-muted)';
  const bg = hasUrgent ? 'var(--accent-danger-bg)' : 'var(--surface-mute)';
  const border = hasUrgent ? 'var(--accent-danger-border)' : 'var(--surface-border)';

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
        textTransform: 'uppercase', color: fg,
        marginBottom: 8,
      }}>
        High Priority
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
        {hasUrgent
          ? 'Urgent gaps to act on first.'
          : 'No critical gaps detected.'}
      </div>
    </div>
  );
}
