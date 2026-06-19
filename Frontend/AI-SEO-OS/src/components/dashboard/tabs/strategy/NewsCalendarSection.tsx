/**
 * NewsCalendarSection — 2-col grid: News Insights + Calendar Opportunities.
 *
 * News cards have a cyan accent border.
 * Calendar cards show urgency badges and funnel stage pills.
 */
import { Lightbulb } from 'lucide-react';
import type { NewsInsight, CalendarOpportunity } from '../../../../lib/api';
import { Card, SectionHeader, ScrollArea, useFadeIn } from '../_primitives';
import { FUNNEL_COLORS } from '../../../../lib/constants';

interface Props {
  newsInsights: NewsInsight[];
  calendarOpportunities: CalendarOpportunity[];
}

const URGENCY_META: Record<string, { fg: string; bg: string; border: string }> = {
  high:   { fg: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-bg)',  border: 'var(--accent-danger-border)' },
  medium: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)' },
  low:    { fg: 'var(--text-muted)',          bg: 'var(--surface-mute)',       border: 'var(--surface-border)' },
};

export function NewsCalendarSection({ newsInsights, calendarOpportunities }: Props) {
  const ref = useFadeIn(160);
  const hasNews = newsInsights.length > 0;
  const hasCal = calendarOpportunities.length > 0;
  if (!hasNews && !hasCal) return null;

  return (
    <div ref={ref} style={{
      display: 'grid',
      gridTemplateColumns: hasNews && hasCal ? '1fr 1fr' : '1fr',
      gap: 16,
      alignItems: 'start',
    }}>
      {hasNews && <NewsCard items={newsInsights} />}
      {hasCal && <CalendarCard items={calendarOpportunities} />}
    </div>
  );
}

// ---------------------------------------------------------------------------

function NewsCard({ items }: { items: NewsInsight[] }) {
  return (
    <Card padding={22} style={{ display: 'flex', flexDirection: 'column', maxHeight: 480 }}>
      <div style={{ flexShrink: 0 }}>
        <SectionHeader
          eyebrow="News Signals"
          title={`${items.length} industry ${items.length === 1 ? 'signal' : 'signals'}`}
          subtitle="Recent news you can turn into timely content."
        />
      </div>
      <ScrollArea>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {items.map((item, i) => (
            <div key={i} style={{
              padding: '12px 14px',
              backgroundColor: 'var(--accent-info-bg)',
              border: '1px solid var(--accent-info-border)',
              borderLeft: '3px solid var(--accent-cyan-text)',
              borderRadius: 8,
            }}>
              <div style={{
                fontSize: 13, fontWeight: 700, color: 'var(--text-strong)',
                marginBottom: 5, lineHeight: 1.4,
              }}>
                {item.headline}
              </div>
              <div style={{
                fontSize: 11, color: 'var(--text-muted)',
                marginBottom: 8, lineHeight: 1.45,
              }}>
                {item.relevance_to_business}
              </div>
              <div style={{
                padding: '5px 9px',
                backgroundColor: 'var(--surface)',
                border: '1px solid var(--accent-info-border)',
                borderRadius: 6,
                fontSize: 11, color: 'var(--accent-cyan-text)',
                lineHeight: 1.4,
                display: 'flex', alignItems: 'flex-start', gap: 5,
              }}>
                <Lightbulb size={12} style={{ flexShrink: 0, marginTop: 1 }} /> {item.content_opportunity}
              </div>
            </div>
          ))}
        </div>
      </ScrollArea>
    </Card>
  );
}

function CalendarCard({ items }: { items: CalendarOpportunity[] }) {
  const sorted = [...items].sort((a, b) => {
    const order = { high: 0, medium: 1, low: 2 };
    return (order[a.urgency as keyof typeof order] ?? 1) - (order[b.urgency as keyof typeof order] ?? 1);
  });

  return (
    <Card padding={22} style={{ display: 'flex', flexDirection: 'column', maxHeight: 480 }}>
      <div style={{ flexShrink: 0 }}>
        <SectionHeader
          eyebrow="Calendar Hooks"
          title={`${items.length} ${items.length === 1 ? 'event' : 'events'} to capitalise on`}
          subtitle="Upcoming moments that give you a timely content angle."
        />
      </div>
      <ScrollArea>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {sorted.map((item, i) => {
            const u = URGENCY_META[item.urgency] ?? URGENCY_META.low;
            const fc = FUNNEL_COLORS[item.funnel_stage] ?? FUNNEL_COLORS.TOFU;
            return (
              <div key={i} style={{
                padding: '12px 14px',
                backgroundColor: 'var(--surface-mute)',
                border: `1px solid ${u.border}`,
                borderLeft: `3px solid ${u.fg}`,
                borderRadius: 8,
              }}>
                <div style={{
                  display: 'flex', justifyContent: 'space-between',
                  alignItems: 'flex-start', marginBottom: 4,
                }}>
                  <div style={{
                    fontSize: 13, fontWeight: 700, color: 'var(--text-strong)',
                    lineHeight: 1.3, flex: 1,
                  }}>
                    {item.event}
                  </div>
                  <span style={{
                    padding: '2px 7px', fontSize: 10, fontWeight: 700,
                    backgroundColor: u.bg, color: u.fg,
                    border: `1px solid ${u.border}`,
                    borderRadius: 99, flexShrink: 0, marginLeft: 8,
                    textTransform: 'uppercase',
                  }}>
                    {item.urgency}
                  </span>
                </div>
                <div style={{
                  fontSize: 11, color: 'var(--accent-ai-text)',
                  fontWeight: 600, marginBottom: 6,
                }}>
                  {item.date}
                </div>
                <div style={{ display: 'flex', gap: 7, alignItems: 'flex-start' }}>
                  <span style={{
                    padding: '2px 7px', fontSize: 10,
                    backgroundColor: fc.bg, border: `1px solid ${fc.border}`,
                    color: fc.text, borderRadius: 99, flexShrink: 0,
                  }}>
                    {item.funnel_stage}
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--text-default)', lineHeight: 1.4 }}>
                    {item.content_angle}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </ScrollArea>
    </Card>
  );
}
