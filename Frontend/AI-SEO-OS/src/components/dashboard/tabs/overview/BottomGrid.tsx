/**
 * BottomGrid — three side-by-side cards on the bottom of the Overview:
 *
 *   1. Zone Matrix  — Topic clusters by AEO Zone A/B/C/D
 *   2. Upcoming     — Next 4 weeks of the content plan
 *   3. Progress     — Before/after vs baseline snapshot
 */
import type {
  AuthorityData, ContentPlanData, AiReadinessData,
} from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';

type JumpTab = 'overview' | 'intelligence' | 'authority' | 'gaps' | 'strategy' | 'plan' | 'ai_readiness' | 'calendar';

interface Props {
  authority: AuthorityData | null;
  contentPlan: ContentPlanData | null;
  aiReadiness: AiReadinessData | null;
  onJumpToTab: (tab: JumpTab) => void;
}

export function BottomGrid({ authority, contentPlan, aiReadiness, onJumpToTab }: Props) {
  const ref = useFadeIn(320);
  return (
    <div
      ref={ref}
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(3, 1fr)',
        gap: 14,
      }}
    >
      <ZoneMatrix authority={authority} onJumpToTab={onJumpToTab} />
      <UpcomingContent contentPlan={contentPlan} onJumpToTab={onJumpToTab} />
      <ProgressVsBaseline aiReadiness={aiReadiness} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// ZoneMatrix — 2x2 grid of topic-cluster zone counts
// ---------------------------------------------------------------------------

function ZoneMatrix({
  authority, onJumpToTab,
}: { authority: AuthorityData | null; onJumpToTab: (t: JumpTab) => void }) {
  const counts = authority?.zone_matrix?.counts ?? { A: 0, B: 0, C: 0, D: 0 };
  const total = (counts.A ?? 0) + (counts.B ?? 0) + (counts.C ?? 0) + (counts.D ?? 0);

  const ZONES: Array<{ key: 'A' | 'B' | 'C' | 'D'; label: string; sub: string; color: string }> = [
    { key: 'A', label: 'Zone A', sub: 'AI cites',          color: 'var(--accent-success-text)' },
    { key: 'B', label: 'Zone B', sub: 'Protect clicks',    color: 'var(--accent-info-text)' },
    { key: 'C', label: 'Zone C', sub: 'Skip / rebuild',    color: 'var(--text-muted)' },
    { key: 'D', label: 'Zone D', sub: 'Opportunity',       color: 'var(--accent-warning-text)' },
  ];

  return (
    <Card padding={20}>
      <SectionHeader
        title="Topic Zone Matrix"
        subtitle="Where topics sit on the AEO map."
        right={
          <button onClick={() => onJumpToTab('authority')} style={chipBtn}>
            Open →
          </button>
        }
      />
      {total === 0 ? (
        <div style={{
          padding: '40px 8px', textAlign: 'center',
          fontSize: 13, color: 'var(--text-muted)',
        }}>
          Awaiting Phase 3 zone scoring.
        </div>
      ) : (
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 10,
        }}>
          {ZONES.map(z => {
            const v = counts[z.key] ?? 0;
            return (
              <div
                key={z.key}
                style={{
                  padding: '16px 14px',
                  backgroundColor: 'var(--surface-mute)',
                  border: '1px solid var(--surface-border)',
                  borderRadius: 10,
                  borderLeft: `3px solid ${z.color}`,
                }}
              >
                <div style={{
                  fontSize: 26, fontWeight: 700, color: z.color,
                  letterSpacing: '-0.02em', lineHeight: 1,
                  fontVariantNumeric: 'tabular-nums',
                }}>
                  {v}
                </div>
                <div style={{
                  marginTop: 6, fontSize: 11, fontWeight: 600,
                  color: 'var(--text-default)',
                }}>
                  {z.label}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>
                  {z.sub}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// UpcomingContent — first N items from the publishing plan
// ---------------------------------------------------------------------------

function UpcomingContent({
  contentPlan, onJumpToTab,
}: { contentPlan: ContentPlanData | null; onJumpToTab: (t: JumpTab) => void }) {
  const upcoming: Array<{ week: number; title: string; topic: string; stage: string }> = [];
  contentPlan?.weeks?.forEach(wk => {
    wk.items.forEach(item => {
      if (upcoming.length < 4) {
        upcoming.push({
          week: wk.week_number,
          title: item.content_title,
          topic: item.target_topic,
          stage: item.target_funnel_stage,
        });
      }
    });
  });

  return (
    <Card padding={20}>
      <SectionHeader
        title="Upcoming Content"
        subtitle={contentPlan ? `${contentPlan.total_items} pieces planned` : 'No plan yet'}
        right={
          <button onClick={() => onJumpToTab('calendar')} style={chipBtn}>
            Open →
          </button>
        }
      />
      {upcoming.length === 0 ? (
        <div style={{
          padding: '40px 8px', textAlign: 'center',
          fontSize: 13, color: 'var(--text-muted)',
        }}>
          No content scheduled yet.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {upcoming.map((item, i) => (
            <button key={i} onClick={() => onJumpToTab('calendar')} style={{
              display: 'flex', alignItems: 'flex-start', gap: 12,
              padding: '10px 12px',
              backgroundColor: 'var(--surface-mute)',
              border: '1px solid var(--surface-border)',
              borderRadius: 9,
              cursor: 'pointer', textAlign: 'left', width: '100%',
              transition: 'border-color 0.15s, background 0.15s',
            }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--shell-green)'; e.currentTarget.style.background = 'var(--accent-success-bg)'; }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--surface-border)'; e.currentTarget.style.background = 'var(--surface-mute)'; }}
            >
              <div style={{
                width: 32, height: 32, borderRadius: 8,
                backgroundColor: 'var(--surface)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 10, fontWeight: 700,
                color: 'var(--accent-info-text)',
                flexShrink: 0,
              }}>
                W{item.week}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                  fontSize: 13, fontWeight: 600, color: 'var(--text-strong)',
                  lineHeight: 1.4, overflow: 'hidden',
                  display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
                }}>
                  {item.title}
                </div>
                <div style={{
                  marginTop: 3, fontSize: 11, color: 'var(--text-muted)',
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                  {item.stage} · {item.topic}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// ProgressVsBaseline
// ---------------------------------------------------------------------------

const PROGRESS_FIELDS: Array<{ key: string; label: string }> = [
  { key: 'avg_citability_score',  label: 'Avg Citability' },
  { key: 'pages_above_80',        label: 'Pages ≥ 80' },
  { key: 'pages_with_any_schema', label: 'w/ Schema' },
  { key: 'eeat_score',            label: 'E-E-A-T' },
];

function ProgressVsBaseline({ aiReadiness }: { aiReadiness: AiReadinessData | null }) {
  const p = aiReadiness?.progress;
  return (
    <Card padding={20}>
      <SectionHeader
        title="Progress vs Baseline"
        subtitle={
          p?.baseline_date
            ? `Since ${new Date(p.baseline_date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
            : 'Re-analyse to capture a second snapshot'
        }
      />
      {!p ? (
        <div style={{
          padding: '40px 8px', textAlign: 'center',
          fontSize: 13, color: 'var(--text-muted)',
        }}>
          No baseline comparison yet.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {PROGRESS_FIELDS.map(({ key, label }) => {
            const v = p.improvements?.[key];
            if (!v) return null;
            const change = String(v.change ?? '');
            const isUp = change.startsWith('+') && !change.startsWith('+0');
            const isDown = change.startsWith('-') && !change.startsWith('-0');
            const trendColor = isUp ? 'var(--accent-success-text)'
              : isDown ? 'var(--accent-danger-text)'
              : 'var(--text-muted)';
            return (
              <div key={key} style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '10px 12px',
                backgroundColor: 'var(--surface-mute)',
                border: '1px solid var(--surface-border)',
                borderRadius: 9,
              }}>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{label}</div>
                <div style={{
                  display: 'flex', alignItems: 'baseline', gap: 8,
                  fontVariantNumeric: 'tabular-nums',
                }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-strong)' }}>
                    {String(v.before)} → {String(v.after)}
                  </span>
                  <span style={{ fontSize: 12, fontWeight: 700, color: trendColor }}>
                    {change}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------

const chipBtn: React.CSSProperties = {
  padding: '4px 10px',
  fontSize: 11, fontWeight: 600,
  backgroundColor: 'transparent',
  color: 'var(--shell-green)',
  border: '1px solid var(--surface-border)',
  borderRadius: 7, cursor: 'pointer',
};
