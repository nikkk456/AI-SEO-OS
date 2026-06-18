/**
 * BlogRecommendationsSection — grid of blog recommendation cards.
 *
 * Cards are sorted by urgency (publish_now → this_month → evergreen).
 * Each card uses the Card primitive with a left accent border keyed to urgency.
 * AEO badges (zero-click risk, format, schema, citation strategy) live in a
 * collapsible footer section.
 */
import { Newspaper, CalendarDays, FileText, Target, type LucideIcon } from 'lucide-react';
import type { SeoRecommendation } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';
import { PRIORITY_COLORS, FUNNEL_COLORS, REC_TYPE_COLORS } from '../../../../lib/constants';

interface Props {
  recommendations: SeoRecommendation[];
}

const URGENCY_META: Record<string, { fg: string; bg: string; border: string; label: string; accentBorder: string }> = {
  publish_now: {
    fg: 'var(--accent-danger-text)', bg: 'var(--accent-danger-bg)',
    border: 'var(--accent-danger-border)', label: 'Publish Now',
    accentBorder: 'var(--accent-danger-text)',
  },
  this_month: {
    fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)',
    border: 'var(--accent-warning-border)', label: 'This Month',
    accentBorder: 'var(--accent-warning-text)',
  },
  evergreen: {
    fg: 'var(--text-muted)', bg: 'var(--surface-mute)',
    border: 'var(--surface-border)', label: 'Evergreen',
    accentBorder: 'var(--surface-border)',
  },
};

const URGENCY_ORDER: Record<string, number> = { publish_now: 0, this_month: 1, evergreen: 2 };

const ZERO_CLICK_META: Record<string, { fg: string; bg: string }> = {
  high:   { fg: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-bg)' },
  medium: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)' },
  low:    { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)' },
};

const CITATION_META: Record<string, { fg: string; bg: string }> = {
  optimise_for_citation: { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-pill-bg)' },
  optimise_for_clicks:   { fg: 'var(--accent-info-text)',    bg: 'var(--accent-info-pill-bg)' },
  both:                  { fg: 'var(--accent-ai-text)',       bg: 'var(--accent-ai-pill-bg)' },
};

export function BlogRecommendationsSection({ recommendations }: Props) {
  const ref = useFadeIn(200);
  if (!recommendations || recommendations.length === 0) return null;

  const sorted = [...recommendations].sort((a, b) => {
    const ao = URGENCY_ORDER[a.urgency ?? 'evergreen'] ?? 2;
    const bo = URGENCY_ORDER[b.urgency ?? 'evergreen'] ?? 2;
    return ao - bo;
  });

  const publishNowCount = sorted.filter(r => r.urgency === 'publish_now').length;
  const thisMonthCount  = sorted.filter(r => r.urgency === 'this_month').length;

  return (
    <div ref={ref}>
      <SectionHeader
        eyebrow="Blog Recommendations"
        title={`${recommendations.length} posts for this month`}
        subtitle="Sorted by urgency — publish now items appear first."
        right={
          <div style={{ display: 'flex', gap: 8 }}>
            {publishNowCount > 0 && (
              <MiniStat label="Publish Now" count={publishNowCount}
                fg="var(--accent-danger-text)" bg="var(--accent-danger-bg)" />
            )}
            {thisMonthCount > 0 && (
              <MiniStat label="This Month" count={thisMonthCount}
                fg="var(--accent-warning-text)" bg="var(--accent-warning-bg)" />
            )}
          </div>
        }
      />

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(2, 1fr)',
        gap: 14,
      }}>
        {sorted.map((rec, i) => <BlogRecCard key={rec.id} rec={rec} index={i} />)}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function BlogRecCard({ rec, index }: { rec: SeoRecommendation; index: number }) {
  const urgency = rec.urgency ?? 'evergreen';
  const u = URGENCY_META[urgency] ?? URGENCY_META.evergreen;
  const pc = PRIORITY_COLORS[rec.priority] ?? PRIORITY_COLORS.low;
  const typeColor = REC_TYPE_COLORS[rec.type] ?? 'var(--text-muted)';

  const p = rec.payload ?? {};
  const funnelStage = (rec.funnel_stage ?? p['funnel_stage']) as string | undefined;
  const fColor = funnelStage ? (FUNNEL_COLORS[funnelStage] ?? null) : null;
  const newsHook = rec.news_hook ?? (p['news_hook'] as string | null | undefined);
  const eventHook = rec.event_hook ?? (p['event_hook'] as string | null | undefined);
  const audienceFit = rec.target_audience_fit ?? (p['target_audience_fit'] as string | undefined);
  const estimatedImpact = (p['estimated_impact'] as string | undefined);
  const blogNumber = (p['blog_number'] as number | undefined);
  const targetSegment = rec.target_segment ?? (p['target_segment'] as string | undefined);

  const hasAeoBadges = !!(
    rec.zero_click_risk || rec.content_format || rec.citation_vs_clicks ||
    (rec.schema_to_implement && rec.schema_to_implement.length > 0)
  );

  return (
    <Card padding={20} style={{ borderLeft: `3px solid ${u.accentBorder}` }}>
      {/* Top badge row */}
      <div style={{
        display: 'flex', gap: 6, marginBottom: 10,
        alignItems: 'center', flexWrap: 'wrap',
      }}>
        <IndexBadge n={blogNumber ?? index + 1} />
        <UrgencyBadge meta={u} />
        {fColor && funnelStage && (
          <Pill fg={fColor.text} bg={fColor.bg} border={fColor.border}>{funnelStage}</Pill>
        )}
        <span style={{
          padding: '2px 8px', fontSize: 10, fontWeight: 700,
          color: 'white', backgroundColor: typeColor,
          borderRadius: 99,
        }}>
          {rec.type.replace(/_/g, ' ')}
        </span>
        <Pill fg={pc.text} bg={pc.bg} border={pc.border} uppercase>{rec.priority}</Pill>
      </div>

      {/* Title */}
      <h3 style={{
        margin: '0 0 8px', fontSize: 15, fontWeight: 700, color: 'var(--text-strong)',
        letterSpacing: '-0.01em', lineHeight: 1.35,
      }}>
        {rec.title}
      </h3>

      {/* Target segment */}
      {targetSegment && (
        <div style={{
          display: 'inline-block', marginBottom: 8,
          padding: '3px 9px', fontSize: 11, fontWeight: 600,
          backgroundColor: 'var(--accent-info-bg)',
          border: '1px solid var(--accent-info-border)',
          color: 'var(--accent-cyan-text)', borderRadius: 6,
        }}>
          For: {targetSegment}
        </div>
      )}

      {/* Description */}
      {rec.description && (
        <p style={{
          margin: '0 0 10px', fontSize: 13, color: 'var(--text-default)', lineHeight: 1.55,
        }}>
          {rec.description}
        </p>
      )}

      {/* News / Event hooks */}
      {newsHook && (
        <HookBanner Icon={Newspaper} text={newsHook}
          bg="var(--accent-info-bg)" border="var(--accent-info-border)" fg="var(--accent-cyan-text)" />
      )}
      {eventHook && (
        <HookBanner Icon={CalendarDays} text={eventHook}
          bg="var(--accent-ai-bg)" border="var(--accent-info-border)" fg="var(--accent-ai-text)" />
      )}

      {/* Audience Fit + Impact */}
      {(audienceFit || estimatedImpact) && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: audienceFit && estimatedImpact ? '1fr 1fr' : '1fr',
          gap: 8, marginTop: 4, marginBottom: 10,
        }}>
          {audienceFit && (
            <MiniBlock label="Audience Fit" text={audienceFit}
              fg="var(--accent-cyan-text)" bg="var(--accent-info-bg)" />
          )}
          {estimatedImpact && (
            <MiniBlock label="Estimated Impact" text={estimatedImpact}
              fg="var(--accent-success-text)" bg="var(--accent-success-bg)" />
          )}
        </div>
      )}

      {/* AEO Footer */}
      {hasAeoBadges && (
        <div style={{
          marginTop: 10, paddingTop: 10,
          borderTop: '1px dashed var(--surface-border)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
            <span style={{
              padding: '2px 7px', fontSize: 9, fontWeight: 700,
              backgroundColor: 'var(--accent-ai-pill-bg)', color: 'var(--accent-ai-text)',
              borderRadius: 4,
            }}>
              AEO
            </span>

            {rec.zero_click_risk && (() => {
              const zc = ZERO_CLICK_META[rec.zero_click_risk] ?? ZERO_CLICK_META.low;
              return (
                <span style={{
                  padding: '2px 8px', fontSize: 10, fontWeight: 700,
                  textTransform: 'uppercase',
                  backgroundColor: zc.bg, color: zc.fg, borderRadius: 99,
                }}>
                  {rec.zero_click_risk} zero-click
                </span>
              );
            })()}

            {rec.content_format && (
              <span style={{
                padding: '2px 8px', fontSize: 10, fontWeight: 600,
                backgroundColor: 'var(--accent-info-bg)', color: 'var(--accent-info-text)',
                borderRadius: 5,
                display: 'inline-flex', alignItems: 'center', gap: 4,
              }}>
                <FileText size={11} /> {rec.content_format}
              </span>
            )}

            {rec.citation_vs_clicks && (() => {
              const cm = CITATION_META[rec.citation_vs_clicks] ?? CITATION_META.both;
              return (
                <span style={{
                  padding: '2px 8px', fontSize: 10, fontWeight: 600,
                  backgroundColor: cm.bg, color: cm.fg, borderRadius: 5,
                  display: 'inline-flex', alignItems: 'center', gap: 4,
                }}>
                  <Target size={11} /> {rec.citation_vs_clicks.replace(/_/g, ' ')}
                </span>
              );
            })()}

            {(rec.schema_to_implement ?? []).map(s => (
              <span key={s} style={{
                padding: '2px 8px', fontSize: 10, fontWeight: 600,
                backgroundColor: 'var(--accent-teal-bg)', color: 'var(--accent-teal-text)',
                border: '1px solid #99f6e4', borderRadius: 5,
                fontFamily: 'ui-monospace, SF Mono, Monaco, Menlo, monospace',
              }}>
                {s}
              </span>
            ))}
          </div>

          {rec.zero_click_risk === 'high' && rec.recommended_angle && (
            <div style={{
              padding: '6px 10px',
              backgroundColor: 'var(--accent-orange-bg)',
              border: '1px solid #fed7aa',
              borderRadius: 6, fontSize: 11,
              color: 'var(--accent-orange-text)', lineHeight: 1.45,
            }}>
              <strong>ANGLE: </strong>{rec.recommended_angle}
            </div>
          )}

          {rec.zero_click_risk_reason && (
            <div style={{
              marginTop: 4, fontSize: 11, color: 'var(--text-muted)',
              lineHeight: 1.45, fontStyle: 'italic',
            }}>
              {rec.zero_click_risk_reason}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Tiny reusable pieces

function IndexBadge({ n }: { n: number }) {
  return (
    <span style={{
      width: 24, height: 24,
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      backgroundColor: 'var(--surface-mute)',
      border: '1px solid var(--surface-border)',
      borderRadius: 6, fontSize: 11, fontWeight: 700,
      color: 'var(--text-muted)', flexShrink: 0,
      fontVariantNumeric: 'tabular-nums',
    }}>
      #{n}
    </span>
  );
}

function UrgencyBadge({ meta }: { meta: typeof URGENCY_META[keyof typeof URGENCY_META] }) {
  return (
    <span style={{
      padding: '2px 8px', fontSize: 10, fontWeight: 700,
      backgroundColor: meta.bg, color: meta.fg,
      border: `1px solid ${meta.border}`,
      borderRadius: 99,
    }}>
      {meta.label}
    </span>
  );
}

function Pill({ children, fg, bg, border, uppercase = false }: {
  children: React.ReactNode; fg: string; bg: string; border: string; uppercase?: boolean;
}) {
  return (
    <span style={{
      padding: '2px 8px', fontSize: 10, fontWeight: 700,
      backgroundColor: bg, color: fg,
      border: `1px solid ${border}`,
      borderRadius: 99,
      textTransform: uppercase ? 'capitalize' : undefined,
    }}>
      {children}
    </span>
  );
}

function HookBanner({ Icon, text, bg, border, fg }: {
  Icon: LucideIcon; text: string; bg: string; border: string; fg: string;
}) {
  return (
    <div style={{
      display: 'flex', gap: 7, alignItems: 'flex-start',
      padding: '6px 10px', marginBottom: 8,
      backgroundColor: bg, border: `1px solid ${border}`,
      borderRadius: 7,
    }}>
      <Icon size={13} style={{ flexShrink: 0, marginTop: 1, color: fg }} />
      <span style={{ fontSize: 11, color: fg, lineHeight: 1.45 }}>{text}</span>
    </div>
  );
}

function MiniBlock({ label, text, fg, bg }: { label: string; text: string; fg: string; bg: string }) {
  return (
    <div style={{ padding: '8px 10px', backgroundColor: bg, borderRadius: 7 }}>
      <div style={{
        fontSize: 9, fontWeight: 700, color: fg,
        textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 3,
      }}>
        {label}
      </div>
      <div style={{ fontSize: 11, color: fg, lineHeight: 1.45 }}>{text}</div>
    </div>
  );
}

function MiniStat({ label, count, fg, bg }: { label: string; count: number; fg: string; bg: string }) {
  return (
    <div style={{
      padding: '4px 10px', backgroundColor: bg, borderRadius: 8,
      display: 'flex', alignItems: 'center', gap: 5,
    }}>
      <span style={{ fontSize: 13, fontWeight: 700, color: fg, fontVariantNumeric: 'tabular-nums' }}>
        {count}
      </span>
      <span style={{ fontSize: 10, fontWeight: 600, color: fg, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
        {label}
      </span>
    </div>
  );
}
