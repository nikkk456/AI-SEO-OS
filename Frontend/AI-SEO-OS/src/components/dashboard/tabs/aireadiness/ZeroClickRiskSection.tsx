/**
 * ZeroClickRiskSection — Zero-Click Risk Map.
 *
 * 3-tile stat row (High / Medium / Low risk) +
 * list of high-risk pages with query type badges.
 */
import type { ZeroClickSummary } from '../../../../lib/api';
import { Card, SectionHeader, ScrollArea, useFadeIn } from '../_primitives';
import { queryTypeLabel } from './readinessScore';

interface Props {
  zeroClick: ZeroClickSummary;
}

const RISK_META = {
  high:   { fg: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-bg)',  border: 'var(--accent-danger-border)',  label: 'High Risk' },
  medium: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)', label: 'Medium Risk' },
  low:    { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)', border: 'var(--accent-success-border)', label: 'Low Risk' },
} as const;

export function ZeroClickRiskSection({ zeroClick }: Props) {
  const ref = useFadeIn(80);
  const totalHigh = zeroClick.counts.high;

  return (
    <div ref={ref}>
      <Card padding={24}>
        <SectionHeader
          eyebrow="Click Protection"
          title="Pages where AI may answer for you"
          subtitle="For these pages, AI can answer the question directly so users never click through. They need a unique angle, original data, or a stronger call-to-action to still earn the visit."
          right={
            <span style={{
              padding: '3px 9px', fontSize: 10, fontWeight: 700,
              backgroundColor: 'var(--accent-ai-pill-bg)', color: 'var(--accent-ai-text)',
              borderRadius: 4,
            }}>
              AI
            </span>
          }
        />

        {/* 3-tile stat row */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 12, marginBottom: totalHigh > 0 ? 20 : 0,
        }}>
          {(['high', 'medium', 'low'] as const).map(level => {
            const m = RISK_META[level];
            return (
              <div key={level} style={{
                padding: '18px 16px',
                backgroundColor: m.bg,
                border: `1.5px solid ${m.border}`,
                borderRadius: 12, textAlign: 'center',
              }}>
                <div style={{
                  fontSize: 36, fontWeight: 800, color: m.fg,
                  lineHeight: 1, fontVariantNumeric: 'tabular-nums',
                  opacity: zeroClick.counts[level] === 0 ? 0.35 : 1,
                }}>
                  {zeroClick.counts[level]}
                </div>
                <div style={{
                  marginTop: 8, fontSize: 11, fontWeight: 700,
                  color: m.fg, textTransform: 'uppercase', letterSpacing: '0.05em',
                }}>
                  {m.label}
                </div>
              </div>
            );
          })}
        </div>

        {/* High-risk pages list */}
        {totalHigh > 0 && (
          <>
            <div style={{
              fontSize: 10, fontWeight: 700, color: 'var(--text-faint)',
              textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8,
            }}>
              High-Risk Pages ({totalHigh})
            </div>
            <ScrollArea maxHeight={280}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {zeroClick.high_risk_pages.map(p => (
                  <div key={p.page_id} style={{
                    display: 'flex', alignItems: 'center', gap: 10,
                    padding: '10px 14px',
                    backgroundColor: 'var(--accent-danger-bg)',
                    border: '1px solid var(--accent-danger-border)',
                    borderRadius: 8,
                  }}>
                    <span style={{
                      flex: 1, minWidth: 0,
                      fontSize: 12, fontWeight: 600, color: 'var(--text-strong)',
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }}>
                      {p.title || p.url}
                    </span>
                    {p.query_type && (
                      <span style={{
                        padding: '2px 8px', fontSize: 10, fontWeight: 600,
                        backgroundColor: 'var(--surface)',
                        border: '1px solid var(--surface-border)',
                        color: 'var(--text-default)',
                        borderRadius: 5, flexShrink: 0,
                      }}>
                        {queryTypeLabel(p.query_type)}
                      </span>
                    )}
                    <span style={{
                      fontSize: 10, color: 'var(--accent-danger-text)',
                      fontFamily: 'ui-monospace, SF Mono, Monaco, Menlo, monospace',
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      maxWidth: 200, flexShrink: 0,
                    }}>
                      {p.url}
                    </span>
                  </div>
                ))}
              </div>
            </ScrollArea>
          </>
        )}
      </Card>
    </div>
  );
}
