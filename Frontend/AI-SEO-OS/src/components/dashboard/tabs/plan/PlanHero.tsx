/**
 * PlanHero — opening hero for the Content Plan tab.
 *
 * Left : "X content briefs" title · "across Y weeks" subtitle · 4 sub-stats
 * Right: Easy-wins callout (count of low-difficulty keywords)
 */
import type { ContentPlanData } from '../../../../lib/api';
import { useFadeIn } from '../_primitives';

interface Props {
  contentPlan: ContentPlanData;
}

export function PlanHero({ contentPlan }: Props) {
  const ref = useFadeIn(0);
  const allItems = contentPlan.weeks.flatMap(w => w.items);

  const withVolume   = allItems.filter(i => i.search_volume != null).length;
  const easyKeywords = allItems.filter(i => i.keyword_difficulty != null && i.keyword_difficulty <= 30).length;
  const withSchema   = allItems.filter(i => i.schema_to_implement && i.schema_to_implement.length > 0).length;
  const withAuthor   = allItems.filter(i => i.author_signal_needed).length;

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
            Content Plan
          </div>
          <h1 style={{
            margin: 0, fontSize: 28, fontWeight: 700, color: 'var(--text-strong)',
            letterSpacing: '-0.02em', lineHeight: 1.15,
          }}>
            {contentPlan.total_items} content {contentPlan.total_items === 1 ? 'brief' : 'briefs'}
          </h1>
          <div style={{
            marginTop: 6, fontSize: 14, color: 'var(--text-muted)',
            lineHeight: 1.5, maxWidth: 520,
          }}>
            A {contentPlan.weeks.length}-week roadmap with keyword targets, AEO briefs, and FAQ structures.
          </div>

          {/* Sub-stat row */}
          <div style={{
            marginTop: 24,
            display: 'grid',
            gridTemplateColumns: 'repeat(4, max-content)',
            gap: 40,
          }}>
            <SubStat label="With Volume"   value={withVolume}   color="var(--accent-info-text)" />
            <SubStat label="Easy Wins"     value={easyKeywords} color="var(--accent-success-text)" />
            <SubStat label="With Schema"   value={withSchema}   color="var(--accent-teal-text)" />
            <SubStat label="Author Needed" value={withAuthor}   color="var(--accent-orange-text)" />
          </div>
        </div>

        {/* Right — easy-wins callout */}
        <EasyWinsCallout count={easyKeywords} />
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

function EasyWinsCallout({ count }: { count: number }) {
  const hasWins = count > 0;
  const fg = hasWins ? 'var(--accent-success-text)' : 'var(--text-muted)';
  const bg = hasWins ? 'var(--accent-success-bg)' : 'var(--surface-mute)';
  const border = hasWins ? 'var(--accent-success-border)' : 'var(--surface-border)';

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
        Easy Keywords
      </div>
      <div style={{
        fontSize: 48, fontWeight: 700, color: fg,
        letterSpacing: '-0.03em', lineHeight: 1,
        fontVariantNumeric: 'tabular-nums',
      }}>
        {count}
      </div>
      <div style={{
        marginTop: 10, fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5,
      }}>
        {hasWins ? 'KD ≤ 30 — rank quickly.' : 'No low-difficulty targets found.'}
      </div>
    </div>
  );
}
