import type { IntelligenceData } from '../../../lib/api';

const C = {
  card: '#111', border: 'rgba(255,255,255,0.08)',
  text: '#fff', sub: 'rgba(255,255,255,0.6)', muted: 'rgba(255,255,255,0.3)',
  label: 'rgba(255,255,255,0.22)',
  green: '#00d97e', blue: '#38bdf8', purple: '#a78bfa', red: '#f87171',
};

function Card({ title, value, wide }: { title: string; value: string | null | undefined; wide?: boolean }) {
  return (
    <div style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: '16px 18px', gridColumn: wide ? '1 / -1' : undefined }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: C.label, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>{title}</div>
      <p style={{ margin: 0, fontSize: 14, color: value ? C.sub : C.muted, lineHeight: 1.6 }}>{value || 'Not available'}</p>
    </div>
  );
}

function ListBlock({ title, items, color }: { title: string; items: string[]; color: string }) {
  return (
    <div style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderTop: `2px solid ${color}`, borderRadius: 10, padding: '16px 18px' }}>
      <div style={{ fontSize: 10, fontWeight: 700, color, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 12 }}>{title}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {items.map((item, i) => (
          <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <span style={{ color, fontSize: 11, marginTop: 2, flexShrink: 0 }}>→</span>
            <span style={{ fontSize: 13, color: C.sub, lineHeight: 1.45 }}>{item}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

interface Props {
  intelligence: IntelligenceData | null;
  websiteId: string | null;
  onRefreshIntelligence: () => void;
  onResumePipeline: () => void;
}

export function AdminIntelligenceTab({ intelligence, websiteId, onRefreshIntelligence }: Props) {
  if (!intelligence?.analysis_ready) {
    return (
      <div style={{ padding: 48, textAlign: 'center', border: '1px dashed rgba(255,255,255,0.1)', borderRadius: 12 }}>
        <p style={{ color: C.muted, margin: '0 0 16px', fontSize: 14 }}>AI analysis is still running. It may take 1–3 minutes.</p>
        {websiteId && (
          <button onClick={onRefreshIntelligence} style={{ padding: '10px 22px', backgroundColor: C.green, color: '#080808', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>
            Refresh
          </button>
        )}
      </div>
    );
  }

  if (!intelligence.business_understanding) {
    return <div style={{ padding: 24, color: C.muted, textAlign: 'center', fontSize: 14 }}>No business intelligence available yet.</div>;
  }

  const bu = intelligence.business_understanding;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* 2-col info cards */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Card title="Business Model" value={bu.business_model} />
        <Card title="Monetization" value={bu.monetization_model} />
        <Card title="Brand Tone" value={bu.brand_tone} />
        <Card title="Industry Vertical" value={(bu.raw_analysis?.industry_vertical as string) ?? null} />
      </div>

      <Card title="Target Audience" value={bu.target_audience} wide />
      {(bu.raw_analysis?.competitive_positioning as string) && (
        <Card title="Competitive Positioning" value={bu.raw_analysis.competitive_positioning as string} wide />
      )}

      {/* List blocks */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginTop: 8 }}>
        <ListBlock title="Core Offers" items={bu.core_offers ?? []} color={C.blue} />
        <ListBlock title="Pain Points Solved" items={bu.pain_points ?? []} color={C.red} />
        <ListBlock title="Conversion Goals" items={bu.conversion_goals ?? []} color={C.green} />
      </div>

      {(bu.raw_analysis?.value_propositions as string[])?.length > 0 && (
        <ListBlock title="Value Propositions" items={(bu.raw_analysis.value_propositions as string[]) ?? []} color={C.purple} />
      )}
    </div>
  );
}
