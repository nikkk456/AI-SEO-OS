import { FolderOpen } from 'lucide-react';
import type { TopicsData } from '../../../lib/api';

interface Props {
  topics: TopicsData | null;
  websiteId: string | null;
  onRefresh: () => void;
}

export function TopicsTab({ topics, websiteId, onRefresh }: Props) {
  if (!topics || topics.total_topics === 0) {
    return (
      <div style={{ padding: 32, textAlign: 'center', backgroundColor: '#fafafa', border: '1px dashed #d1d5db', borderRadius: 10 }}>
        <FolderOpen size={32} strokeWidth={1.5} style={{ marginBottom: 12, color: '#64748b' }} />
        <p style={{ color: '#64748b', margin: '0 0 16px' }}>Topics are extracted during AI analysis.</p>
        {websiteId && (
          <button onClick={onRefresh}
            style={{ padding: '10px 20px', backgroundColor: '#2563eb', color: 'white', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 14 }}>
            Refresh Topics
          </button>
        )}
      </div>
    );
  }

  return (
    <div>
      <p style={{ margin: '0 0 20px', fontSize: 13, color: '#64748b' }}>{topics.total_topics} topics extracted.</p>
      {topics.topics.map(topic => (
        <div key={topic.id} style={{ marginBottom: 16, padding: '16px 20px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
            <div>
              <span style={{ fontSize: 16, fontWeight: 700, color: '#1e293b' }}>{topic.name}</span>
              {topic.description && <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b', lineHeight: 1.4 }}>{topic.description}</p>}
            </div>
            <span style={{ padding: '3px 10px', backgroundColor: '#dcfce7', border: '1px solid #86efac', borderRadius: 99, fontSize: 12, fontWeight: 600, color: '#15803d', flexShrink: 0, marginLeft: 12 }}>
              {topic.page_count} pages
            </span>
          </div>
          {topic.subtopics.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              {topic.subtopics.map(sub => (
                <div key={sub.id} style={{ padding: '5px 12px', backgroundColor: 'white', border: '1px solid #d1d5db', borderRadius: 8, fontSize: 13 }}>
                  <span style={{ color: '#374151', fontWeight: 500 }}>{sub.name}</span>
                  {sub.page_count > 0 && <span style={{ marginLeft: 6, fontSize: 11, color: '#94a3b8' }}>{sub.page_count}p</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
