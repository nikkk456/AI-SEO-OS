import type { WebsiteSummary, IntelligenceData } from '../../../lib/api';

const C = {
  card: '#111', border: 'rgba(255,255,255,0.08)',
  text: '#fff', sub: 'rgba(255,255,255,0.55)', muted: 'rgba(255,255,255,0.3)',
  label: 'rgba(255,255,255,0.22)',
  green: '#00d97e', blue: '#38bdf8', purple: '#a78bfa', amber: '#fbbf24',
};

function Stat({ label, value, color }: { label: string; value: string | number; color: string }) {
  return (
    <div style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: '20px 18px' }}>
      <div style={{ fontSize: 28, fontWeight: 800, color, marginBottom: 4 }}>{value}</div>
      <div style={{ fontSize: 11, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{label}</div>
    </div>
  );
}

function SectionLabel({ children }: { children: string }) {
  return (
    <div style={{ fontSize: 11, fontWeight: 700, color: C.label, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 12, marginTop: 28 }}>
      {children}
    </div>
  );
}

interface Props { summary: WebsiteSummary; intelligence: IntelligenceData | null; }

export function AdminOverviewTab({ summary, intelligence }: Props) {
  const intentColors: Record<string, string> = {
    informational: C.blue, commercial: C.green, transactional: C.amber, navigational: C.purple,
  };
  const funnelConfig = {
    TOFU: { label: 'Top of Funnel', color: C.blue },
    MOFU: { label: 'Middle', color: C.purple },
    BOFU: { label: 'Bottom of Funnel', color: C.green },
  };

  return (
    <div>
      {/* Primary stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
        <Stat label="Pages Crawled" value={summary.crawl_job.total_pages_crawled} color={C.blue} />
        <Stat label="Total Words" value={summary.summary.total_words.toLocaleString()} color={C.purple} />
        <Stat label="Semantic Chunks" value={intelligence?.chunks?.total ?? '—'} color={C.green} />
        <Stat label="Entities" value={intelligence?.entity_count ?? '—'} color={C.amber} />
      </div>

      {/* Page classifications */}
      <SectionLabel>Page Classifications</SectionLabel>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
        {Object.entries(summary.summary.classifications)
          .sort(([, a], [, b]) => b - a)
          .map(([cat, count]) => (
            <div key={cat} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 8 }}>
              <span style={{ fontSize: 13, color: C.sub, textTransform: 'capitalize' }}>{cat.replace('_', ' ')}</span>
              <span style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{count}</span>
            </div>
          ))}
      </div>

      {/* Intent distribution */}
      {intelligence?.intent_distribution && Object.keys(intelligence.intent_distribution).length > 0 && (
        <>
          <SectionLabel>Intent Distribution</SectionLabel>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
            {Object.entries(intelligence.intent_distribution).sort(([, a], [, b]) => b - a).map(([intent, count]) => {
              const color = intentColors[intent] ?? C.muted;
              return (
                <div key={intent} style={{ padding: '18px 12px', backgroundColor: C.card, border: `1px solid rgba(255,255,255,0.06)`, borderTop: `2px solid ${color}`, borderRadius: 10, textAlign: 'center' }}>
                  <div style={{ fontSize: 26, fontWeight: 800, color }}>{count}</div>
                  <div style={{ fontSize: 11, color: C.muted, marginTop: 5, textTransform: 'capitalize' }}>{intent}</div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Funnel distribution */}
      {intelligence?.funnel_distribution && Object.keys(intelligence.funnel_distribution).length > 0 && (
        <>
          <SectionLabel>Funnel Stage Distribution</SectionLabel>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
            {(['TOFU', 'MOFU', 'BOFU'] as const).map(stage => {
              const count = intelligence.funnel_distribution[stage] ?? 0;
              const cfg = funnelConfig[stage];
              return (
                <div key={stage} style={{ padding: '20px 16px', backgroundColor: C.card, border: `1px solid rgba(255,255,255,0.06)`, borderTop: `2px solid ${cfg.color}`, borderRadius: 10, textAlign: 'center' }}>
                  <div style={{ fontSize: 30, fontWeight: 800, color: cfg.color }}>{count}</div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: cfg.color, marginTop: 4 }}>{stage}</div>
                  <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{cfg.label}</div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Embeddings stats */}
      {intelligence?.chunks && (
        <>
          <SectionLabel>Vector Storage</SectionLabel>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
            <Stat label="Chunks" value={intelligence.chunks.total ?? '—'} color={C.blue} />
            <Stat label="With Embeddings" value={intelligence.chunks.with_embeddings ?? '—'} color={C.green} />
            <Stat label="Total Tokens" value={(intelligence.chunks.total_tokens || 0).toLocaleString()} color={C.purple} />
          </div>
        </>
      )}
    </div>
  );
}
