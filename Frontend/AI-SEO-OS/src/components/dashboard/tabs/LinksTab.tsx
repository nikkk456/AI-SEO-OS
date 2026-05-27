import type { LinkSuggestionsData } from '../../../lib/api';
import { Phase3Empty } from '../Phase3Empty';

interface Props {
  linkSuggestions: LinkSuggestionsData | null;
  phase3HasData: boolean;
  phase3Loading: boolean;
  onRunPhase3: () => void;
  onRefresh: () => void;
  websiteId: string | null;
}

export function LinksTab({ linkSuggestions, phase3HasData, phase3Loading, onRunPhase3, onRefresh, websiteId }: Props) {
  if (!phase3HasData) {
    return <Phase3Empty onRun={onRunPhase3} loading={phase3Loading} canRefresh={false} onRefresh={onRefresh} />;
  }

  if (!linkSuggestions || linkSuggestions.total_suggestions === 0) {
    return (
      <div style={{ padding: 32, textAlign: 'center', color: '#64748b' }}>
        No link suggestions yet.{' '}
        {websiteId && (
          <button onClick={onRefresh}
            style={{ marginLeft: 8, padding: '6px 12px', fontSize: 13, backgroundColor: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer' }}>
            Refresh
          </button>
        )}
      </div>
    );
  }

  return (
    <div>
      <p style={{ margin: '0 0 16px', fontSize: 13, color: '#64748b' }}>{linkSuggestions.total_suggestions} link opportunities — ordered by semantic relevance.</p>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ backgroundColor: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
              <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600, color: '#475569' }}>Source Page</th>
              <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600, color: '#475569' }}>Anchor Text</th>
              <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600, color: '#475569' }}>Target Page</th>
              <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 600, color: '#475569' }}>Relevance</th>
            </tr>
          </thead>
          <tbody>
            {linkSuggestions.link_suggestions.map(s => (
              <tr key={s.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                <td style={{ padding: '10px 12px', color: '#2563eb', maxWidth: 220 }}>
                  <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={s.source_page.url}>
                    {s.source_page.title || s.source_page.url}
                  </div>
                  <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.source_page.url}</div>
                </td>
                <td style={{ padding: '10px 12px' }}>
                  <span style={{ padding: '3px 10px', backgroundColor: '#f0fdf4', border: '1px solid #bbf7d0', color: '#15803d', borderRadius: 6, fontStyle: 'italic', fontSize: 12 }}>"{s.anchor_text}"</span>
                </td>
                <td style={{ padding: '10px 12px', color: '#374151', maxWidth: 220 }}>
                  <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={s.target_page.url ?? ''}>
                    {s.target_page.title || s.target_page.url || '—'}
                  </div>
                </td>
                <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                  <span style={{
                    padding: '3px 10px', borderRadius: 99, fontSize: 12, fontWeight: 700,
                    backgroundColor: s.relevance_score >= 0.85 ? '#dcfce7' : s.relevance_score >= 0.75 ? '#dbeafe' : '#fefce8',
                    color: s.relevance_score >= 0.85 ? '#15803d' : s.relevance_score >= 0.75 ? '#1d4ed8' : '#854d0e',
                  }}>
                    {Math.round(s.relevance_score * 100)}%
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
