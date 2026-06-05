/**
 * CompetitorsSection — displays AI-identified competitor websites.
 * Shown on the Business Intelligence tab after the AudienceProfile card.
 */
import type { BusinessUnderstanding, Competitor } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';

interface Props {
  bu: BusinessUnderstanding;
}

export function CompetitorsSection({ bu }: Props) {
  const ref = useFadeIn(100);
  const competitors: Competitor[] = bu.competitors || [];

  if (competitors.length === 0) return null;

  return (
    <div ref={ref}>
      <Card padding={22}>
        <SectionHeader
          eyebrow="Competitive Landscape"
          title="Identified Competitors"
          subtitle="Websites competing for the same audience and search queries."
        />

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
          gap: 12,
          marginTop: 4,
        }}>
          {competitors.map((c) => (
            <CompetitorCard key={c.url} competitor={c} />
          ))}
        </div>
      </Card>
    </div>
  );
}

function CompetitorCard({ competitor }: { competitor: Competitor }) {
  const initials = competitor.name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div style={{
      display: 'flex',
      gap: 12,
      alignItems: 'flex-start',
      padding: '14px 16px',
      backgroundColor: 'var(--surface-mute)',
      border: '1px solid var(--surface-border)',
      borderRadius: 10,
    }}>
      {/* Avatar */}
      <div style={{
        width: 36,
        height: 36,
        borderRadius: 8,
        backgroundColor: 'var(--shell-green-faded)',
        border: '1px solid var(--shell-green)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        fontSize: 12,
        fontWeight: 700,
        color: 'var(--shell-green)',
        letterSpacing: '0.04em',
      }}>
        {initials || '?'}
      </div>

      {/* Content */}
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
          <span style={{
            fontSize: 13,
            fontWeight: 600,
            color: 'var(--text-strong)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}>
            {competitor.name}
          </span>
          <a
            href={`https://${competitor.url}`}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              fontSize: 10,
              color: 'var(--shell-green)',
              textDecoration: 'none',
              flexShrink: 0,
              fontFamily: 'monospace',
              opacity: 0.85,
            }}
            title={`Open ${competitor.url}`}
          >
            ↗ {competitor.url}
          </a>
        </div>

        {competitor.why_competitor && (
          <p style={{
            margin: 0,
            fontSize: 12,
            color: 'var(--text-muted)',
            lineHeight: 1.55,
          }}>
            {competitor.why_competitor}
          </p>
        )}
      </div>
    </div>
  );
}
