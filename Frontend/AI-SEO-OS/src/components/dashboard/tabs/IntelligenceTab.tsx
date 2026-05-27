import type { IntelligenceData } from '../../../lib/api';
import { InfoCard } from '../InfoCard';
import { ListCard } from '../ListCard';

interface Props {
  intelligence: IntelligenceData | null;
  websiteId: string | null;
  onRefreshIntelligence: () => void;
  onResumePipeline: () => void;
}

export function IntelligenceTab({ intelligence, websiteId, onRefreshIntelligence, onResumePipeline }: Props) {
  if (!intelligence?.analysis_ready) {
    return (
      <div style={{ padding: 32, textAlign: 'center', backgroundColor: '#fafafa', border: '1px dashed #d1d5db', borderRadius: 10 }}>
        <div style={{ fontSize: 32, marginBottom: 12 }}>⏳</div>
        <p style={{ color: '#64748b', margin: '0 0 16px' }}>AI analysis is still running. It may take 1–3 minutes.</p>
        {websiteId && (
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
            <button onClick={onRefreshIntelligence}
              style={{ padding: '10px 20px', backgroundColor: '#2563eb', color: 'white', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 14 }}>
              Refresh Intelligence
            </button>
            <button onClick={onResumePipeline}
              style={{ padding: '10px 20px', backgroundColor: '#15803d', color: 'white', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 14 }}>
              ▶ Resume Pipeline
            </button>
          </div>
        )}
      </div>
    );
  }

  if (!intelligence.business_understanding) {
    return <div style={{ padding: 20, color: '#64748b', textAlign: 'center' }}>No business intelligence available yet.</div>;
  }

  const bu = intelligence.business_understanding;
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
        <InfoCard title="Business Model" value={bu.business_model} />
        <InfoCard title="Monetization" value={bu.monetization_model} />
        <InfoCard title="Brand Tone" value={bu.brand_tone} />
        <InfoCard title="Industry Vertical" value={(bu.raw_analysis?.industry_vertical as string) ?? null} />
      </div>
      <InfoCard title="Target Audience" value={bu.target_audience} wide />
      {(bu.raw_analysis?.competitive_positioning as string) && (
        <InfoCard title="Competitive Positioning" value={bu.raw_analysis.competitive_positioning as string} wide />
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16, marginTop: 20 }}>
        <ListCard title="Core Offers" items={bu.core_offers} color="#0369a1" />
        <ListCard title="Pain Points Solved" items={bu.pain_points} color="#b91c1c" />
        <ListCard title="Conversion Goals" items={bu.conversion_goals} color="#15803d" />
      </div>
      {(bu.raw_analysis?.value_propositions as string[])?.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <ListCard title="Value Propositions" items={(bu.raw_analysis.value_propositions as string[]) ?? []} color="#7e22ce" />
        </div>
      )}
    </div>
  );
}
