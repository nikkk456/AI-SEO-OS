/**
 * AudienceProfile — side-by-side cards covering who the site is for
 * and how it positions vs competitors.
 */
import type { BusinessUnderstanding } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';

interface Props {
  bu: BusinessUnderstanding;
}

export function AudienceProfile({ bu }: Props) {
  const ref = useFadeIn(80);
  const competitive = bu.raw_analysis?.competitive_positioning as string | undefined;

  if (!bu.target_audience && !competitive) return null;

  return (
    <div
      ref={ref}
      style={{
        display: 'grid',
        gridTemplateColumns: bu.target_audience && competitive ? '1fr 1fr' : '1fr',
        gap: 14,
      }}
    >
      {bu.target_audience && (
        <Card padding={22}>
          <SectionHeader
            eyebrow="Who"
            title="Target Audience"
            subtitle="The customer profile the site speaks to."
          />
          <p style={{
            margin: 0, fontSize: 13, color: 'var(--text-default)',
            lineHeight: 1.65, letterSpacing: '-0.005em',
          }}>
            {bu.target_audience}
          </p>
        </Card>
      )}

      {competitive && (
        <Card padding={22}>
          <SectionHeader
            eyebrow="Position"
            title="Competitive Positioning"
            subtitle="How this business differentiates in its market."
          />
          <p style={{
            margin: 0, fontSize: 13, color: 'var(--text-default)',
            lineHeight: 1.65, letterSpacing: '-0.005em',
          }}>
            {competitive}
          </p>
        </Card>
      )}
    </div>
  );
}
