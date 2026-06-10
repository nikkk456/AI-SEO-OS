/**
 * StrategicBuckets — 3-card summary of the strategic gap categories.
 *
 * Mirrors the ZoneMatrixSection layout from Authority tab:
 * one card per bucket (AI Citation · Click-Worthy · Quick Wins),
 * each with a count, tagline and action hint.
 */
import type { StrategicContentGapsData } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';
import { Info, Activity, Zap } from 'lucide-react';
import type React from 'react';

interface Props {
  strategicGaps: StrategicContentGapsData;
}

interface BucketMeta {
  key: 'ai_citation' | 'click_worthy' | 'quick_win';
  icon: React.ReactNode;
  label: string;
  tagline: string;
  action: string;
  color: string;
  bg: string;
  border: string;
}

const BUCKETS: BucketMeta[] = [
  {
    key: 'ai_citation',
    icon: <Info size={15} />,
    label: 'AI Citation Gaps',
    tagline: 'Topics AI answers — build to be cited',
    action: 'Create authoritative content with schema markup to capture AI citations.',
    color: 'var(--accent-success-text)',
    bg: 'var(--accent-success-bg)',
    border: 'var(--accent-success-border)',
  },
  {
    key: 'click_worthy',
    icon: <Activity size={15} />,
    label: 'Click-Worthy Gaps',
    tagline: "AI can't fully answer — you can earn clicks",
    action: 'Publish content AI cannot replicate: original data, tools, or experiences.',
    color: 'var(--accent-info-text)',
    bg: 'var(--accent-info-bg)',
    border: 'var(--accent-info-border)',
  },
  {
    key: 'quick_win',
    icon: <Zap size={15} />,
    label: 'Quick Wins',
    tagline: 'Existing pages missing key sections',
    action: 'Add a section or paragraph — no new page needed, immediate impact.',
    color: 'var(--accent-warning-text)',
    bg: 'var(--accent-warning-bg)',
    border: 'var(--accent-warning-border)',
  },
];

export function StrategicBuckets({ strategicGaps }: Props) {
  const ref = useFadeIn(60);

  const counts: Record<BucketMeta['key'], number> = {
    ai_citation: strategicGaps.ai_citation_gaps.length,
    click_worthy: strategicGaps.click_worthy_gaps.length,
    quick_win: strategicGaps.quick_win_gaps.length,
  };

  return (
    <div ref={ref}>
      <Card padding={24}>
        <SectionHeader
          eyebrow="Strategic Gap Map"
          title="Three ways to win missing traffic"
          subtitle={
            strategicGaps.summary
              ? strategicGaps.summary
              : 'AI-identified gaps across citation, clicks, and page optimisation.'
          }
        />

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 12,
        }}>
          {BUCKETS.map(b => (
            <BucketCard key={b.key} meta={b} count={counts[b.key]} />
          ))}
        </div>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------

function BucketCard({ meta, count }: { meta: BucketMeta; count: number }) {
  const isEmpty = count === 0;
  return (
    <div style={{
      position: 'relative',
      padding: '18px 18px 16px',
      backgroundColor: meta.bg,
      border: `1.5px solid ${meta.border}`,
      borderRadius: 12,
      display: 'flex',
      flexDirection: 'column',
      minHeight: 160,
    }}>
      {/* Icon badge top-right */}
      <div style={{
        position: 'absolute', top: 14, right: 14,
        color: meta.color, opacity: 0.7,
      }}>
        {meta.icon}
      </div>

      <div style={{
        fontSize: 38, fontWeight: 700, color: meta.color,
        letterSpacing: '-0.03em', lineHeight: 1,
        fontVariantNumeric: 'tabular-nums',
        opacity: isEmpty ? 0.35 : 1,
      }}>
        {count}
      </div>

      <div style={{
        marginTop: 10,
        fontSize: 12, fontWeight: 700, color: meta.color,
        textTransform: 'uppercase', letterSpacing: '0.05em',
      }}>
        {meta.label}
      </div>

      <div style={{
        marginTop: 4, fontSize: 11, color: 'var(--text-muted)',
        lineHeight: 1.45, flex: 1,
      }}>
        {meta.tagline}
      </div>

      <div style={{
        marginTop: 10, paddingTop: 10,
        borderTop: `1px dashed ${meta.border}`,
        fontSize: 11, color: 'var(--text-default)',
        fontWeight: 500, lineHeight: 1.4,
      }}>
        {meta.action}
      </div>
    </div>
  );
}
