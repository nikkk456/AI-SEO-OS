/**
 * ContentMixSection — monthly content mix 3-bucket breakdown.
 *
 * Mirrors StrategicBuckets / ZoneMatrixSection visual rhythm:
 * three cards (Citation-Optimised · Click-Protected · Conversion)
 * with count, tagline, action hint, and reasoning below.
 */
import type { MonthlyContentMix } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';

interface Props {
  mix: MonthlyContentMix;
}

interface BucketMeta {
  key: keyof Pick<MonthlyContentMix, 'citation_optimised_content' | 'click_protected_content' | 'conversion_content'>;
  emoji: string;
  label: string;
  tagline: string;
  action: string;
  color: string;
  bg: string;
  border: string;
}

const BUCKETS: BucketMeta[] = [
  {
    key: 'citation_optimised_content',
    emoji: '🤖',
    label: 'Citation-Optimised',
    tagline: 'Built to be cited by AI engines',
    action: 'Use schema markup, answer-first structure, and authoritative sourcing.',
    color: 'var(--accent-success-text)',
    bg: 'var(--accent-success-bg)',
    border: 'var(--accent-success-border)',
  },
  {
    key: 'click_protected_content',
    emoji: '👆',
    label: 'Click-Protected',
    tagline: 'AI summarises it, but users still click',
    action: 'Add unique data, tools, case studies — content AI cannot replicate.',
    color: 'var(--accent-info-text)',
    bg: 'var(--accent-info-bg)',
    border: 'var(--accent-info-border)',
  },
  {
    key: 'conversion_content',
    emoji: '💰',
    label: 'Conversion',
    tagline: 'BOFU pages that close the deal',
    action: 'Target high-intent searchers ready to act or buy.',
    color: 'var(--accent-warning-text)',
    bg: 'var(--accent-warning-bg)',
    border: 'var(--accent-warning-border)',
  },
];

export function ContentMixSection({ mix }: Props) {
  const ref = useFadeIn(60);

  return (
    <div ref={ref}>
      <Card padding={24}>
        <SectionHeader
          eyebrow="Monthly Content Mix"
          title="How to split your output this month"
          subtitle={mix.mix_reasoning || 'AI-recommended split across citation, click-protected, and conversion content.'}
        />

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 12,
        }}>
          {BUCKETS.map(b => (
            <BucketCard key={b.key} meta={b} value={mix[b.key]} />
          ))}
        </div>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------

function BucketCard({ meta, value }: { meta: BucketMeta; value: string }) {
  return (
    <div style={{
      position: 'relative',
      padding: '18px 18px 16px',
      backgroundColor: meta.bg,
      border: `1.5px solid ${meta.border}`,
      borderRadius: 12,
      display: 'flex',
      flexDirection: 'column',
      minHeight: 155,
    }}>
      {/* Emoji badge top-right */}
      <div style={{
        position: 'absolute', top: 14, right: 14,
        fontSize: 18, lineHeight: 1,
      }}>
        {meta.emoji}
      </div>

      <div style={{
        fontSize: 44, fontWeight: 700, color: meta.color,
        letterSpacing: '-0.03em', lineHeight: 1,
        fontVariantNumeric: 'tabular-nums',
      }}>
        {value}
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
