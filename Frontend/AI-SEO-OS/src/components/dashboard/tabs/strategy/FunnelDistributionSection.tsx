/**
 * FunnelDistributionSection — TOFU / MOFU / BOFU content split for the month.
 *
 * 3-tile stat row (mirrors FunnelRiskSection StatTile pattern) +
 * a proportional bar + reasoning block.
 */
import type { FunnelDistribution } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';
import { FUNNEL_COLORS } from '../../../../lib/constants';

interface Props {
  distribution: FunnelDistribution;
}

const FUNNEL_META = [
  { key: 'tofu' as const, label: 'TOFU', desc: 'Top of Funnel — Awareness',      fk: 'TOFU' },
  { key: 'mofu' as const, label: 'MOFU', desc: 'Middle of Funnel — Consideration', fk: 'MOFU' },
  { key: 'bofu' as const, label: 'BOFU', desc: 'Bottom of Funnel — Decision',      fk: 'BOFU' },
];

export function FunnelDistributionSection({ distribution }: Props) {
  const ref = useFadeIn(180);
  const total = distribution.tofu + distribution.mofu + distribution.bofu || 1;

  return (
    <div ref={ref}>
      <Card padding={24}>
        <SectionHeader
          eyebrow="Funnel Distribution"
          title="Content split this month"
          subtitle="Recommended balance across funnel stages based on your current gaps and authority."
        />

        {/* 3-tile grid */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 12, marginBottom: 16,
        }}>
          {FUNNEL_META.map(({ key, label, desc, fk }) => {
            const fc = FUNNEL_COLORS[fk];
            const count = distribution[key];
            return (
              <div key={key} style={{
                padding: '18px 16px',
                backgroundColor: fc.bg,
                border: `1px solid ${fc.border}`,
                borderRadius: 10,
                textAlign: 'center',
              }}>
                <div style={{
                  fontSize: 36, fontWeight: 800, color: fc.text,
                  lineHeight: 1, fontVariantNumeric: 'tabular-nums',
                }}>
                  {count}
                </div>
                <div style={{
                  fontSize: 14, fontWeight: 700, color: fc.text,
                  marginTop: 4, marginBottom: 2,
                }}>
                  {label}
                </div>
                <div style={{ fontSize: 10, color: fc.text, opacity: 0.7 }}>
                  {desc}
                </div>
              </div>
            );
          })}
        </div>

        {/* Proportional bar */}
        <div style={{ marginBottom: 14 }}>
          <div style={{
            display: 'flex', height: 8,
            borderRadius: 99, overflow: 'hidden',
            backgroundColor: 'var(--surface-mute)',
          }}>
            {FUNNEL_META.map(({ key, fk }) => {
              const pct = (distribution[key] / total) * 100;
              const fc = FUNNEL_COLORS[fk];
              return pct > 0 ? (
                <div key={key} style={{
                  width: `${pct}%`,
                  backgroundColor: fc.text,
                  transition: 'width 0.6s ease',
                }} />
              ) : null;
            })}
          </div>
          <div style={{
            display: 'flex', gap: 16, marginTop: 8,
            fontSize: 11, fontVariantNumeric: 'tabular-nums',
          }}>
            {FUNNEL_META.map(({ key, label, fk }) => {
              const fc = FUNNEL_COLORS[fk];
              const pct = Math.round((distribution[key] / total) * 100);
              return (
                <span key={key} style={{ color: fc.text, fontWeight: 600 }}>
                  {label} <span style={{ color: 'var(--text-faint)' }}>{pct}%</span>
                </span>
              );
            })}
          </div>
        </div>

        {/* Reasoning */}
        {distribution.reasoning && (
          <div style={{
            padding: '10px 14px',
            backgroundColor: 'var(--surface-mute)',
            border: '1px dashed var(--surface-border)',
            borderRadius: 8,
            fontSize: 12, color: 'var(--text-default)',
            lineHeight: 1.6, fontStyle: 'italic',
          }}>
            {distribution.reasoning}
          </div>
        )}
      </Card>
    </div>
  );
}
