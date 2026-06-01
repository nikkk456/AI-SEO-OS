/**
 * BrandEntityPlan — Phase 3 Module 3 brand-strengthening plan.
 *
 *   - Summary banner
 *   - Recommendations (ordered by priority)
 *   - sameAs links to add (chip cloud)
 */
import type {
  EntityOptimizationData, BrandRecommendation,
} from '../../../../lib/api';
import { SectionHeader, StackedCard, useFadeIn } from '../_primitives';

interface Props {
  data: EntityOptimizationData;
}

const CATEGORY_LABELS: Record<string, string> = {
  schema: 'Schema',
  sameAs: 'sameAs Links',
  about_page: 'About / Team',
  knowledge_graph: 'Knowledge Graph',
  external_mentions: 'External Mentions',
  content: 'Content',
};

const PRIORITY_META: Record<'critical' | 'high' | 'medium' | 'low', { fg: string; bg: string }> = {
  critical: { fg: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-bg)' },
  high:     { fg: 'var(--accent-orange-text)',  bg: 'var(--accent-orange-bg)' },
  medium:   { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)' },
  low:      { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)' },
};

const EFFORT_META: Record<'low' | 'medium' | 'high', { fg: string; bg: string }> = {
  low:    { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)' },
  medium: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)' },
  high:   { fg: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-bg)' },
};

export function BrandEntityPlan({ data }: Props) {
  const ref = useFadeIn(400);
  const plan = data.brand_plan;
  const recs = plan?.recommendations ?? [];
  const sameAs = plan?.sameAs_links_to_add ?? [];

  if (!recs.length && !sameAs.length && !plan?.summary) return null;

  return (
    <div ref={ref}>
      <div style={{ marginBottom: 14 }}>
        <SectionHeader
          eyebrow="Brand Plan"
          title="Strengthen the brand entity"
          subtitle={plan?.summary || 'Actions ordered by priority — critical fixes first.'}
        />
      </div>

      <div style={{
        display: 'grid',
        gridTemplateColumns: sameAs.length > 0 ? '2fr 1fr' : '1fr',
        gap: 14,
        alignItems: 'stretch',
      }}>
        {recs.length > 0 && (
          <StackedCard
            maxHeight={620}
            gap={10}
            header={
              <SectionHeader
                title="Recommendations"
                subtitle="Ordered by priority — critical fixes first."
                right={
                  <span style={{
                    padding: '3px 9px', fontSize: 11, fontWeight: 700,
                    backgroundColor: 'var(--surface-mute)', color: 'var(--text-default)',
                    borderRadius: 99, fontVariantNumeric: 'tabular-nums',
                  }}>
                    {recs.length}
                  </span>
                }
              />
            }
          >
            {recs.map((r, i) => <Rec key={i} r={r} />)}
          </StackedCard>
        )}

        {sameAs.length > 0 && (
          <StackedCard
            maxHeight={620}
            header={
              <SectionHeader
                title="🔗 sameAs Links to Add"
                subtitle="Connect the brand to authoritative external profiles."
              />
            }
          >
            {sameAs.map((s, i) => (
              <div
                key={i}
                style={{
                  padding: '9px 12px',
                  backgroundColor: 'var(--surface-mute)',
                  border: '1px solid var(--surface-border)',
                  borderRadius: 8,
                  fontSize: 12, color: 'var(--text-default)',
                  lineHeight: 1.5,
                }}
              >
                {s}
              </div>
            ))}
          </StackedCard>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Rec({ r }: { r: BrandRecommendation }) {
  const pri = PRIORITY_META[r.priority] ?? PRIORITY_META.medium;
  const eff = EFFORT_META[r.effort] ?? EFFORT_META.medium;
  return (
    <div style={{
      padding: '12px 14px',
      backgroundColor: 'var(--surface-mute)',
      border: '1px solid var(--surface-border)',
      borderRadius: 10,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
        <Pill bg="var(--accent-indigo-bg)" fg="var(--accent-indigo-text)">
          {CATEGORY_LABELS[r.category] || r.category}
        </Pill>
        <Pill bg={pri.bg} fg={pri.fg} bold>{r.priority}</Pill>
        <span style={{ marginLeft: 'auto' }}>
          <Pill bg={eff.bg} fg={eff.fg}>{r.effort} effort</Pill>
        </span>
      </div>
      <div style={{
        fontSize: 13, fontWeight: 700, color: 'var(--text-strong)',
        marginBottom: 6, lineHeight: 1.4,
      }}>
        {r.action}
      </div>
      <div style={{
        fontSize: 12, color: 'var(--text-default)', lineHeight: 1.55, marginBottom: 8,
      }}>
        {r.reason}
      </div>
      {r.implementation && (
        <div style={{
          padding: '8px 10px',
          backgroundColor: 'var(--surface)',
          border: '1px dashed var(--surface-border)',
          borderRadius: 7,
          fontSize: 11, color: 'var(--text-default)', lineHeight: 1.55,
        }}>
          <span style={{
            fontWeight: 700, marginRight: 6,
            fontSize: 10, letterSpacing: '0.06em', textTransform: 'uppercase',
            color: 'var(--text-faint)',
          }}>
            How
          </span>
          {r.implementation}
        </div>
      )}
    </div>
  );
}

function Pill({ children, bg, fg, bold = false }: {
  children: React.ReactNode; bg: string; fg: string; bold?: boolean;
}) {
  return (
    <span style={{
      padding: '2px 8px', fontSize: 10, fontWeight: bold ? 700 : 600,
      textTransform: bold ? 'uppercase' : undefined,
      letterSpacing: bold ? '0.04em' : undefined,
      backgroundColor: bg, color: fg, borderRadius: 99,
    }}>
      {children}
    </span>
  );
}
