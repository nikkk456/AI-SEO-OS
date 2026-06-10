/**
 * BusinessContextSection — 2-col grid: Business Deep Dive + Industry Analysis.
 *
 * Uses Card primitive and SectionHeader. Industry analysis shows
 * market maturity, competition intensity, key trends, and best formats.
 */
import type { BusinessDeepDive, IndustryAnalysis } from '../../../../lib/api';
import { Card, SectionHeader, ScrollArea, useFadeIn } from '../_primitives';

interface Props {
  businessDeepDive: BusinessDeepDive | null;
  industryAnalysis: IndustryAnalysis | null;
}

const COMPETITION_META: Record<string, { fg: string; bg: string; border: string }> = {
  high:   { fg: 'var(--accent-danger-text)',  bg: 'var(--accent-danger-bg)',  border: 'var(--accent-danger-border)' },
  medium: { fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)' },
  low:    { fg: 'var(--accent-success-text)', bg: 'var(--accent-success-bg)', border: 'var(--accent-success-border)' },
};

export function BusinessContextSection({ businessDeepDive, industryAnalysis }: Props) {
  const ref = useFadeIn(120);
  if (!businessDeepDive && !industryAnalysis) return null;

  return (
    <div ref={ref} style={{
      display: 'grid',
      gridTemplateColumns: businessDeepDive && industryAnalysis ? '1fr 1fr' : '1fr',
      gap: 16,
    }}>
      {businessDeepDive && <BusinessDeepDiveCard data={businessDeepDive} />}
      {industryAnalysis && <IndustryAnalysisCard data={industryAnalysis} />}
    </div>
  );
}

// ---------------------------------------------------------------------------

function BusinessDeepDiveCard({ data }: { data: BusinessDeepDive }) {
  return (
    <Card padding={0} style={{ display: 'flex', flexDirection: 'column', maxHeight: 380, minHeight: 0, overflow: 'hidden' }}>
      <div style={{ padding: 22, flexShrink: 0 }}>
        <SectionHeader
          eyebrow="Business Profile"
          title="Business Deep Dive"
        />
      </div>
      <ScrollArea>
        <div style={{ padding: '0 22px 22px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <FactBlock label="Business Model" value={data.business_model_summary} />
          <FactBlock label="Core Value Proposition" value={data.core_value_proposition} highlight />
          <FactBlock label="Competitive Position" value={data.competitive_position} />
        </div>
      </ScrollArea>
    </Card>
  );
}

function IndustryAnalysisCard({ data }: { data: IndustryAnalysis }) {
  const comp = COMPETITION_META[data.competitive_intensity] ?? COMPETITION_META.medium;
  return (
    <Card padding={0} style={{ display: 'flex', flexDirection: 'column', maxHeight: 380, minHeight: 0, overflow: 'hidden' }}>
      <div style={{ padding: 22, flexShrink: 0 }}>
        <SectionHeader
          eyebrow="Market Context"
          title={data.industry_name}
          right={
            <div style={{ display: 'flex', gap: 6 }}>
              <Pill fg="var(--accent-cyan-text)" bg="var(--accent-info-bg)" border="var(--accent-info-border)">
                {data.market_maturity}
              </Pill>
              <Pill fg={comp.fg} bg={comp.bg} border={comp.border}>
                {data.competitive_intensity} competition
              </Pill>
            </div>
          }
        />
      </div>

      <ScrollArea>
        <div style={{ padding: '0 22px 22px 22px' }}>
          {data.key_trends && data.key_trends.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <Label>Key Trends</Label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {data.key_trends.slice(0, 5).map((trend, i) => (
                  <div key={i} style={{
                    display: 'flex', gap: 8, alignItems: 'flex-start',
                    fontSize: 12, color: 'var(--text-default)', lineHeight: 1.5,
                  }}>
                    <span style={{ color: 'var(--accent-cyan-text)', fontWeight: 700, flexShrink: 0 }}>→</span>
                    {trend}
                  </div>
                ))}
              </div>
            </div>
          )}

          {data.best_content_formats && data.best_content_formats.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <Label>Best Content Formats</Label>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                {data.best_content_formats.map((fmt, i) => (
                  <span key={i} style={{
                    padding: '3px 9px', fontSize: 11,
                    backgroundColor: 'var(--surface-mute)',
                    color: 'var(--text-default)',
                    border: '1px solid var(--surface-border)',
                    borderRadius: 6,
                  }}>
                    {fmt}
                  </span>
                ))}
              </div>
            </div>
          )}

          {data.ideal_content_style && (
            <div>
              <Label>Ideal Style</Label>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--text-default)', lineHeight: 1.55 }}>
                {data.ideal_content_style}
              </p>
            </div>
          )}
        </div>
      </ScrollArea>
    </Card>
  );
}

// ---------------------------------------------------------------------------

function FactBlock({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div style={{
      padding: '10px 12px',
      backgroundColor: highlight ? 'var(--accent-success-bg)' : 'var(--surface-mute)',
      border: `1px solid ${highlight ? 'var(--accent-success-border)' : 'var(--surface-border)'}`,
      borderRadius: 8,
    }}>
      <Label color={highlight ? 'var(--accent-success-text)' : undefined}>{label}</Label>
      <p style={{ margin: 0, fontSize: 12, color: 'var(--text-default)', lineHeight: 1.55 }}>{value}</p>
    </div>
  );
}

function Label({ children, color }: { children: React.ReactNode; color?: string }) {
  return (
    <div style={{
      fontSize: 9, fontWeight: 700,
      textTransform: 'uppercase', letterSpacing: '0.08em',
      color: color ?? 'var(--text-faint)',
      marginBottom: 5,
    }}>
      {children}
    </div>
  );
}

function Pill({ children, fg, bg, border }: { children: React.ReactNode; fg: string; bg: string; border: string }) {
  return (
    <span style={{
      padding: '3px 9px', fontSize: 10, fontWeight: 700,
      backgroundColor: bg, color: fg,
      border: `1px solid ${border}`,
      borderRadius: 99,
    }}>
      {children}
    </span>
  );
}
