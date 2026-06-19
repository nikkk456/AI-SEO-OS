/**
 * AudiencePersonasSection — persona cards with rich behavioral data.
 *
 * Each card uses the Card primitive with a gradient header showing
 * the persona name, segment, and demographic pills, then a body
 * with motivations, pain points, and trust signals.
 */
import type { PersonaSegment } from '../../../../lib/api';
import { Card, SectionHeader, ScrollArea, useFadeIn } from '../_primitives';

interface Props {
  personas: PersonaSegment[];
}

const SEGMENT_META: Record<string, { fg: string; bg: string; border: string }> = {
  primary:   { fg: 'var(--accent-cyan-text)',    bg: 'var(--accent-info-bg)',    border: 'var(--accent-info-border)' },
  secondary: { fg: 'var(--accent-ai-text)',      bg: 'var(--accent-ai-bg)',      border: 'var(--accent-info-border)' },
  niche:     { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)' },
};

const EC_COLORS: Record<string, string> = {
  elite:        'var(--accent-ai-text)',
  upper_middle: 'var(--accent-cyan-text)',
  middle:       'var(--accent-success-text)',
  mass_market:  'var(--accent-warning-text)',
};

export function AudiencePersonasSection({ personas }: Props) {
  const ref = useFadeIn(140);
  if (!personas || personas.length === 0) return null;

  return (
    <div ref={ref}>
      <SectionHeader
        eyebrow="Audience Personas"
        title={`${personas.length} audience ${personas.length === 1 ? 'segment' : 'segments'} identified`}
        subtitle="Behavioural profiles to guide content angle, tone, and distribution."
      />
      <div style={{
        display: 'flex',
        gap: 14,
        overflowX: 'auto',
        paddingBottom: 8,
        scrollbarWidth: 'thin',
        scrollbarColor: 'var(--surface-border) transparent',
      }}>
        {personas.map((persona, i) => <PersonaCard key={i} persona={persona} />)}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function PersonaCard({ persona }: { persona: PersonaSegment }) {
  const sc = SEGMENT_META[persona.segment_size] ?? SEGMENT_META.secondary;
  const ecColor = EC_COLORS[persona.economic_class] ?? 'var(--text-muted)';

  return (
    <Card padding={0} style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column', minWidth: 300, maxHeight: 380, minHeight: 0 }}>
      {/* Header */}
      <div style={{
        padding: '16px 18px',
        background: 'linear-gradient(135deg, var(--surface-mute) 0%, var(--surface-2) 100%)',
        borderBottom: '1px solid var(--surface-border)',
        flexShrink: 0,
      }}>
        <div style={{
          display: 'flex', justifyContent: 'space-between',
          alignItems: 'flex-start', marginBottom: 6,
        }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-strong)', lineHeight: 1.3 }}>
              {persona.persona_name}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, marginTop: 2 }}>
              {persona.segment_name}
            </div>
          </div>
          <span style={{
            padding: '2px 9px', fontSize: 10, fontWeight: 700,
            backgroundColor: sc.bg, color: sc.fg,
            border: `1px solid ${sc.border}`,
            borderRadius: 99, flexShrink: 0, marginLeft: 8,
          }}>
            {persona.segment_size}
          </span>
        </div>

        {/* Demographic chips */}
        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 8 }}>
          <DemoChip color={ecColor}>{persona.economic_class?.replace(/_/g, ' ')}</DemoChip>
          {persona.age_range && <DemoChip>{persona.age_range}</DemoChip>}
          {persona.content_preference && (
            <DemoChip>{persona.content_preference.replace(/_/g, ' ')}</DemoChip>
          )}
        </div>
      </div>

      {/* Body with scrollable content */}
      <ScrollArea>
        <div style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {persona.occupation && (
            <div style={{
              padding: '8px 11px',
              backgroundColor: 'var(--surface-mute)',
              borderLeft: '3px solid var(--surface-border)',
              borderRadius: 6,
              fontSize: 12, color: 'var(--text-default)', lineHeight: 1.5,
            }}>
              <strong>Who:</strong> {persona.occupation}
              {persona.location_profile && <><br /><strong>Where:</strong> {persona.location_profile}</>}
            </div>
          )}

          {persona.identity_motivations && persona.identity_motivations.length > 0 && (
            <BulletList
              label="Identity Motivations"
              labelColor="var(--accent-info-text)"
              bulletColor="var(--accent-info-text)"
              items={persona.identity_motivations}
            />
          )}

          {persona.real_pain_points && persona.real_pain_points.length > 0 && (
            <BulletList
              label="Real Pain Points"
              labelColor="var(--accent-ai-text)"
              bulletColor="var(--accent-ai-text)"
              bullet="!"
              items={persona.real_pain_points}
            />
          )}

          {persona.emotional_triggers && persona.emotional_triggers.length > 0 && (
            <div>
              <ChipListLabel color="var(--accent-danger-text)">Emotional Triggers</ChipListLabel>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                {persona.emotional_triggers.map((t, i) => (
                  <span key={i} style={{
                    padding: '2px 8px', fontSize: 10,
                    backgroundColor: 'var(--accent-danger-bg)',
                    border: '1px solid var(--accent-danger-border)',
                    color: 'var(--accent-danger-text)', borderRadius: 99,
                  }}>
                    {t}
                  </span>
                ))}
              </div>
            </div>
          )}

          {persona.trust_signals && persona.trust_signals.length > 0 && (
            <div>
              <ChipListLabel color="var(--accent-success-text)">Trust Signals</ChipListLabel>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                {persona.trust_signals.map((ts, i) => (
                  <span key={i} style={{
                    padding: '2px 8px', fontSize: 10,
                    backgroundColor: 'var(--accent-success-bg)',
                    border: '1px solid var(--accent-success-border)',
                    color: 'var(--accent-success-text)', borderRadius: 4,
                  }}>
                    {ts}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </ScrollArea>
    </Card>
  );
}

// ---------------------------------------------------------------------------

function DemoChip({ children, color }: { children: React.ReactNode; color?: string }) {
  return (
    <span style={{
      padding: '2px 8px', fontSize: 10,
      backgroundColor: 'var(--surface)',
      border: '1px solid var(--surface-border)',
      color: color ?? 'var(--text-default)',
      borderRadius: 99,
    }}>
      {children}
    </span>
  );
}

function ChipListLabel({ children, color }: { children: React.ReactNode; color: string }) {
  return (
    <div style={{
      fontSize: 9, fontWeight: 700, color,
      textTransform: 'uppercase', letterSpacing: '0.08em',
      marginBottom: 5,
    }}>
      {children}
    </div>
  );
}

function BulletList({ label, labelColor, bulletColor, bullet = '•', items }: {
  label: string; labelColor: string; bulletColor: string; bullet?: string; items: string[];
}) {
  return (
    <div>
      <ChipListLabel color={labelColor}>{label}</ChipListLabel>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {items.map((item, i) => (
          <div key={i} style={{
            display: 'flex', gap: 7, alignItems: 'flex-start',
            fontSize: 11, color: 'var(--text-default)', lineHeight: 1.5,
          }}>
            <span style={{ color: bulletColor, fontWeight: 700, flexShrink: 0, fontSize: 12 }}>{bullet}</span>
            {item}
          </div>
        ))}
      </div>
    </div>
  );
}
