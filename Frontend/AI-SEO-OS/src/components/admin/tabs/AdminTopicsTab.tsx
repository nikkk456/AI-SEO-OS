import type { TopicsData } from '../../../lib/api';

const C = { card: '#111', border: 'rgba(255,255,255,0.08)', text: '#fff', sub: 'rgba(255,255,255,0.55)', muted: 'rgba(255,255,255,0.3)', green: '#00d97e' };

interface Props { topics: TopicsData | null; websiteId: string | null; onRefresh: () => void; }

export function AdminTopicsTab({ topics, websiteId, onRefresh }: Props) {
  if (!topics || topics.total_topics === 0) {
    return (
      <div style={{ padding: 48, textAlign: 'center', border: '1px dashed rgba(255,255,255,0.1)', borderRadius: 12 }}>
        <p style={{ color: C.muted, margin: '0 0 16px', fontSize: 14 }}>Topics are extracted during AI analysis.</p>
        {websiteId && (
          <button onClick={onRefresh} style={{ padding: '9px 20px', backgroundColor: C.green, color: '#080808', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>
            Refresh Topics
          </button>
        )}
      </div>
    );
  }

  return (
    <div>
      <div style={{ fontSize: 12, color: C.muted, marginBottom: 20 }}>{topics.total_topics} topics extracted from crawled pages.</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {topics.topics.map(topic => (
          <div key={topic.id} style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: '18px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: topic.description ? 6 : 0 }}>
              <span style={{ fontSize: 15, fontWeight: 700, color: C.text }}>{topic.name}</span>
              <span style={{ padding: '3px 10px', backgroundColor: 'rgba(0,217,126,0.12)', border: '1px solid rgba(0,217,126,0.2)', borderRadius: 99, fontSize: 11, fontWeight: 600, color: C.green, flexShrink: 0, marginLeft: 12 }}>
                {topic.page_count} pages
              </span>
            </div>
            {topic.description && (
              <p style={{ margin: '0 0 12px', fontSize: 13, color: C.sub, lineHeight: 1.5 }}>{topic.description}</p>
            )}
            {topic.subtopics.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: topic.description ? 0 : 10 }}>
                {topic.subtopics.map(sub => (
                  <div key={sub.id} style={{ padding: '4px 11px', backgroundColor: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 6, fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
                    <span style={{ color: C.sub }}>{sub.name}</span>
                    {sub.page_count > 0 && <span style={{ fontSize: 10, color: C.muted }}>{sub.page_count}p</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
