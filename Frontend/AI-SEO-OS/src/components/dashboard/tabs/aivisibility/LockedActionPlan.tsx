/**
 * LockedActionPlan — a non-functional teaser of the off-page action plan, shown
 * blurred under PremiumBlur for free accounts. The real plan (and its measured
 * "why") is gated to Audit Unlock+; the recommendations are stripped server-side
 * for free, so this stands in purely to tease the value behind the upgrade CTA.
 */
import { Card, SectionHeader } from '../_primitives';

const TEASER = [
  {
    title: 'Earn a citation on the domains AI already trusts',
    priority: 'high',
    effort: 'medium',
  },
  {
    title: 'Publish the answer engines quote you for',
    priority: 'high',
    effort: 'high',
  },
  {
    title: 'Build brand presence where engines look for entities',
    priority: 'medium',
    effort: 'medium',
  },
];

const PRIORITY_META: Record<string, { fg: string; bg: string }> = {
  high:   { fg: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-bg)' },
  medium: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)' },
  low:    { fg: 'var(--text-muted)',          bg: 'var(--surface-mute)' },
};

export function LockedActionPlan() {
  return (
    <Card padding={24}>
      <SectionHeader
        eyebrow="Win Citations"
        title="How to get cited — off-page plan"
        subtitle="Built from this run's measurements. These are the distribution moves that earn the trust AI engines route citations through."
      />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }} aria-hidden>
        {TEASER.map((a, i) => {
          const pm = PRIORITY_META[a.priority] ?? PRIORITY_META.medium;
          return (
            <div key={i} style={{
              padding: '14px 16px', borderRadius: 10,
              border: '1px solid var(--surface-border)',
              backgroundColor: 'var(--surface-mute)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-strong)' }}>
                  {i + 1}. {a.title}
                </span>
                <span style={{
                  fontSize: 9, fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase',
                  padding: '2px 8px', borderRadius: 99, color: pm.fg, backgroundColor: pm.bg,
                }}>
                  {a.priority} priority
                </span>
                <span style={{
                  fontSize: 9, fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase',
                  padding: '2px 8px', borderRadius: 99,
                  color: 'var(--text-muted)', border: '1px solid var(--surface-border)',
                }}>
                  {a.effort} effort
                </span>
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.6, marginBottom: 6 }}>
                <strong style={{ color: 'var(--text-strong)' }}>Why:</strong> Measured from your live
                engine results — the exact reason this move moves your citations.
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.6 }}>
                <strong style={{ color: 'var(--text-strong)' }}>How:</strong> Step-by-step instructions
                tailored to your site, unlocked with your plan.
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
