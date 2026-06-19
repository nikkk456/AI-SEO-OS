/**
 * CompetitorGapSection — competitor keyword-gap (DataForSEO Domain Intersection).
 *
 * The primary, client-facing gap view: keywords the client's #1 competitor
 * ranks for that the client doesn't. Backed by real search volume + difficulty,
 * capped to the top ≤15 by the backend. Easy wins are floated up and badged.
 */
import type { CompetitorGapData, CompetitorGapItem } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';
import { Zap, TrendingUp } from 'lucide-react';

interface Props {
  data: CompetitorGapData;
}

const PRIORITY_META: Record<string, { fg: string; bg: string; border: string }> = {
  high:   { fg: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-bg)',  border: 'var(--accent-danger-border)' },
  medium: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)' },
  low:    { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)', border: 'var(--accent-success-border)' },
};

function difficultyColor(kd: number | null): string {
  if (kd === null) return 'var(--text-muted)';
  if (kd <= 30) return 'var(--accent-success-text)';
  if (kd <= 60) return 'var(--accent-warning-text)';
  return 'var(--accent-danger-text)';
}

export function CompetitorGapSection({ data }: Props) {
  const ref = useFadeIn(120);
  if (!data.computed || data.gaps.length === 0) return null;

  const competitor = data.competitor_name || data.competitor_domain || 'your competitor';

  return (
    <div ref={ref}>
      <SectionHeader
        eyebrow="Competitor Keyword Gaps"
        title={`${data.gaps.length} keywords ${competitor} ranks for that you don't`}
        subtitle={data.summary || 'Real search demand your competitor is capturing and you are missing. Easy wins are flagged.'}
      />

      <Card padding={0} style={{ overflow: 'hidden' }}>
        {/* Header row */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(180px, 2.5fr) 1fr 1fr 1fr 1.3fr',
          gap: 8,
          padding: '12px 16px',
          backgroundColor: 'var(--surface-mute)',
          borderBottom: '1px solid var(--surface-border)',
          fontSize: 10, fontWeight: 700, letterSpacing: '0.06em',
          textTransform: 'uppercase', color: 'var(--text-muted)',
        }}>
          <span>Keyword</span>
          <span style={{ textAlign: 'right' }}>Volume / mo</span>
          <span style={{ textAlign: 'right' }}>Difficulty</span>
          <span style={{ textAlign: 'center' }}>Their rank</span>
          <span style={{ textAlign: 'right' }}>Opportunity</span>
        </div>

        {data.gaps.map((gap, i) => <GapRow key={i} gap={gap} last={i === data.gaps.length - 1} />)}
      </Card>

      {data.total_gaps_found > data.gaps.length && (
        <p style={{
          margin: '10px 2px 0', fontSize: 12, color: 'var(--text-muted)',
        }}>
          Showing the top {data.gaps.length} by priority — {competitor} ranks for{' '}
          {data.total_gaps_found.toLocaleString()} keywords you don't in total.
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function GapRow({ gap, last }: { gap: CompetitorGapItem; last: boolean }) {
  const p = PRIORITY_META[gap.priority] ?? PRIORITY_META.medium;

  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: 'minmax(180px, 2.5fr) 1fr 1fr 1fr 1.3fr',
      gap: 8,
      padding: '12px 16px',
      alignItems: 'center',
      borderBottom: last ? 'none' : '1px solid var(--surface-border)',
      backgroundColor: gap.is_easy_win ? 'var(--accent-success-pill-bg)' : 'transparent',
    }}>
      {/* Keyword + priority pill */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
        <span style={{
          fontSize: 13, fontWeight: 600, color: 'var(--text-strong)',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>
          {gap.keyword}
        </span>
        <span style={{
          alignSelf: 'flex-start',
          padding: '1px 7px', fontSize: 9, fontWeight: 700,
          textTransform: 'uppercase', letterSpacing: '0.04em',
          backgroundColor: p.bg, color: p.fg, border: `1px solid ${p.border}`,
          borderRadius: 99,
        }}>
          {gap.priority} priority
        </span>
      </div>

      {/* Volume */}
      <span style={{
        textAlign: 'right', fontSize: 14, fontWeight: 700,
        color: 'var(--text-strong)', fontVariantNumeric: 'tabular-nums',
      }}>
        {gap.search_volume.toLocaleString()}
      </span>

      {/* Difficulty */}
      <span style={{
        textAlign: 'right', fontSize: 13, fontWeight: 600,
        color: difficultyColor(gap.keyword_difficulty),
        fontVariantNumeric: 'tabular-nums',
      }}>
        {gap.keyword_difficulty === null ? '—' : `${gap.keyword_difficulty}/100`}
      </span>

      {/* Their rank */}
      <span style={{
        textAlign: 'center', fontSize: 13, color: 'var(--text-default)',
        fontVariantNumeric: 'tabular-nums',
      }}>
        {gap.competitor_position ? `#${gap.competitor_position}` : '—'}
      </span>

      {/* Opportunity badge */}
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        {gap.is_easy_win ? (
          <span style={{
            display: 'inline-flex', alignItems: 'center', gap: 4,
            padding: '3px 9px', fontSize: 10, fontWeight: 700,
            backgroundColor: 'var(--accent-success-bg)',
            color: 'var(--accent-success-text)',
            border: '1px solid var(--accent-success-border)',
            borderRadius: 6, whiteSpace: 'nowrap',
          }}>
            <Zap size={10} />
            Easy win
          </span>
        ) : gap.opportunity_type === 'high_volume' ? (
          <span style={{
            display: 'inline-flex', alignItems: 'center', gap: 4,
            padding: '3px 9px', fontSize: 10, fontWeight: 700,
            backgroundColor: 'var(--accent-info-bg)',
            color: 'var(--accent-info-text)',
            borderRadius: 6, whiteSpace: 'nowrap',
          }}>
            <TrendingUp size={10} />
            High volume
          </span>
        ) : (
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>—</span>
        )}
      </div>
    </div>
  );
}
