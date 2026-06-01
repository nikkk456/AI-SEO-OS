/**
 * ZoneMatrixSection — full-width 4-card zone breakdown.
 *
 * Each zone has a distinct color story and a one-line action hint. Clicking
 * a zone scrolls the topic-cluster list below to its matching block.
 */
import type { AuthorityData } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';

interface Props {
  authority: AuthorityData;
}

interface ZoneMeta {
  letter: 'A' | 'B' | 'C' | 'D';
  label: string;
  tagline: string;
  action: string;
  color: string;
  bg: string;
  border: string;
}

const ZONES: ZoneMeta[] = [
  {
    letter: 'A', label: 'Cited',
    tagline: 'High coverage · AI cites you',
    action: 'Keep optimising for citation',
    color: 'var(--accent-success-text)',
    bg: 'var(--accent-success-bg)',
    border: 'var(--accent-success-border)',
  },
  {
    letter: 'B', label: 'Protect Clicks',
    tagline: 'High coverage · AI answers itself',
    action: 'Add unique data to defend clicks',
    color: 'var(--accent-info-text)',
    bg: 'var(--accent-info-bg)',
    border: 'var(--accent-info-border)',
  },
  {
    letter: 'C', label: 'Skip / Rebuild',
    tagline: 'Low coverage · AI answers itself',
    action: 'Wasted ground — skip or pivot',
    color: 'var(--text-muted)',
    bg: 'var(--surface-mute)',
    border: 'var(--surface-border)',
  },
  {
    letter: 'D', label: 'Opportunity',
    tagline: "Low coverage · AI can't answer",
    action: 'Build content fast — highest leverage',
    color: 'var(--accent-warning-text)',
    bg: 'var(--accent-warning-bg)',
    border: 'var(--accent-warning-border)',
  },
];

export function ZoneMatrixSection({ authority }: Props) {
  const ref = useFadeIn(80);
  const counts = authority.zone_matrix?.counts ?? { A: 0, B: 0, C: 0, D: 0 };
  const computed = !!authority.zone_matrix?.computed;
  const total = ZONES.reduce((sum, z) => sum + (counts[z.letter] ?? 0), 0);

  return (
    <div ref={ref}>
      <Card padding={24}>
        <SectionHeader
          eyebrow="AEO Zone Matrix"
          title="Where every topic sits on the AI map"
          subtitle={
            computed
              ? `Each cluster classified by coverage × AI behaviour. ${total} ${total === 1 ? 'topic' : 'topics'} mapped.`
              : 'Awaiting zone classification.'
          }
        />

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 12,
        }}>
          {ZONES.map(z => (
            <ZoneCard key={z.letter} meta={z} count={counts[z.letter] ?? 0} computed={computed} />
          ))}
        </div>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------

function ZoneCard({ meta, count, computed }: { meta: ZoneMeta; count: number; computed: boolean }) {
  const isEmpty = !computed || count === 0;
  return (
    <div
      style={{
        position: 'relative',
        padding: '18px 18px 16px',
        backgroundColor: meta.bg,
        border: `1.5px solid ${meta.border}`,
        borderRadius: 12,
        display: 'flex',
        flexDirection: 'column',
        minHeight: 152,
      }}
    >
      {/* Zone letter badge top-right */}
      <div style={{
        position: 'absolute', top: 14, right: 14,
        width: 28, height: 28, borderRadius: 8,
        backgroundColor: 'var(--surface)',
        border: `1px solid ${meta.border}`,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 13, fontWeight: 800, color: meta.color,
        letterSpacing: '-0.02em',
      }}>
        {meta.letter}
      </div>

      <div style={{
        fontSize: 38, fontWeight: 700, color: meta.color,
        letterSpacing: '-0.03em', lineHeight: 1,
        fontVariantNumeric: 'tabular-nums',
        opacity: isEmpty ? 0.4 : 1,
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
