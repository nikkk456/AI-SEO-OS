import type { WebsiteSummary, IntelligenceData } from '../../../lib/api';
import { StatCard } from '../StatCard';

interface Props {
  summary: WebsiteSummary;
  intelligence: IntelligenceData | null;
}

export function OverviewTab({ summary, intelligence }: Props) {
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 24 }}>
        <StatCard label="Pages Crawled" value={summary.crawl_job.total_pages_crawled} color="#0369a1" />
        <StatCard label="Total Words" value={summary.summary.total_words.toLocaleString()} color="#7e22ce" />
        <StatCard label="Chunks" value={intelligence?.chunks?.total ?? '—'} color="#0f766e" />
        <StatCard label="Entities" value={intelligence?.entity_count ?? '—'} color="#b45309" />
      </div>

      <h3 style={{ marginBottom: 12, fontSize: 16 }}>Page Classifications</h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 28 }}>
        {Object.entries(summary.summary.classifications)
          .sort(([, a], [, b]) => b - a)
          .map(([cat, count]) => (
            <div key={cat} style={{ padding: '10px 14px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ textTransform: 'capitalize', fontSize: 14 }}>{cat.replace('_', ' ')}</span>
              <strong style={{ fontSize: 14 }}>{count}</strong>
            </div>
          ))}
      </div>

      {intelligence && intelligence.chunks && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 24 }}>
          <StatCard label="Semantic Chunks" value={intelligence.chunks.total ?? '—'} color="#0369a1" />
          <StatCard label="Embeddings" value={intelligence.chunks.with_embeddings ?? '—'} color="#7e22ce" />
          <StatCard label="Total Tokens" value={(intelligence.chunks.total_tokens || 0).toLocaleString()} color="#0f766e" />
        </div>
      )}

      {intelligence?.intent_distribution && Object.keys(intelligence.intent_distribution).length > 0 && (
        <>
          <h3 style={{ marginBottom: 12, fontSize: 16 }}>Intent Distribution</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginBottom: 24 }}>
            {Object.entries(intelligence.intent_distribution).sort(([, a], [, b]) => b - a).map(([intent, count]) => {
              const c = ({
                informational: { bg: '#f0f9ff', border: '#bae6fd', text: '#0369a1' },
                commercial:    { bg: '#f0fdf4', border: '#bbf7d0', text: '#15803d' },
                transactional: { bg: '#fff7ed', border: '#fed7aa', text: '#c2410c' },
                navigational:  { bg: '#faf5ff', border: '#e9d5ff', text: '#7e22ce' },
              } as Record<string, { bg: string; border: string; text: string }>)[intent] ?? { bg: '#f8fafc', border: '#e2e8f0', text: '#334155' };
              return (
                <div key={intent} style={{ padding: '14px 12px', backgroundColor: c.bg, border: `1px solid ${c.border}`, borderRadius: 8, textAlign: 'center' }}>
                  <div style={{ fontSize: 24, fontWeight: 700, color: c.text }}>{count}</div>
                  <div style={{ fontSize: 11, color: '#64748b', marginTop: 4, textTransform: 'capitalize' }}>{intent}</div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {intelligence?.funnel_distribution && Object.keys(intelligence.funnel_distribution).length > 0 && (
        <>
          <h3 style={{ marginBottom: 12, fontSize: 16 }}>Funnel Stage Distribution</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 24 }}>
            {(['TOFU', 'MOFU', 'BOFU'] as const).map(stage => {
              const count = intelligence.funnel_distribution[stage] ?? 0;
              const c = ({
                TOFU: { bg: '#f0f9ff', border: '#bae6fd', text: '#0369a1', label: 'Top of Funnel' },
                MOFU: { bg: '#faf5ff', border: '#e9d5ff', text: '#7e22ce', label: 'Middle of Funnel' },
                BOFU: { bg: '#f0fdf4', border: '#bbf7d0', text: '#15803d', label: 'Bottom of Funnel' },
              })[stage];
              return (
                <div key={stage} style={{ padding: '16px 12px', backgroundColor: c.bg, border: `1px solid ${c.border}`, borderRadius: 8, textAlign: 'center' }}>
                  <div style={{ fontSize: 28, fontWeight: 700, color: c.text }}>{count}</div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: c.text, marginTop: 2 }}>{stage}</div>
                  <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>{c.label}</div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
