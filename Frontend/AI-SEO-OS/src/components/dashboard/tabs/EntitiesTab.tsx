import type { IntelligenceData } from '../../../lib/api';
import { ENTITY_COLORS } from '../../../lib/constants';

interface Props {
  intelligence: IntelligenceData | null;
}

export function EntitiesTab({ intelligence }: Props) {
  if (!intelligence || intelligence.entity_count === 0) {
    return <div style={{ padding: 32, textAlign: 'center', color: '#64748b' }}>No entities extracted yet.</div>;
  }

  return (
    <div>
      {Object.entries(intelligence.entities).sort(([, a], [, b]) => b.length - a.length).map(([type, items]) => {
        const colors = ENTITY_COLORS[type] ?? { bg: '#f8fafc', border: '#e2e8f0', text: '#334155' };
        return (
          <div key={type} style={{ marginBottom: 24 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <span style={{ padding: '3px 12px', borderRadius: 99, fontSize: 12, fontWeight: 600, backgroundColor: colors.bg, border: `1px solid ${colors.border}`, color: colors.text, textTransform: 'capitalize' }}>
                {type.replace('_', ' ')}
              </span>
              <span style={{ fontSize: 12, color: '#94a3b8' }}>{items.length} found</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8 }}>
              {items.map((item, i) => (
                <div key={i} style={{ padding: '10px 14px', backgroundColor: colors.bg, border: `1px solid ${colors.border}`, borderRadius: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
                    <strong style={{ fontSize: 14, color: '#1e293b' }}>{item.name}</strong>
                    <div style={{ display: 'flex', gap: 4, flexShrink: 0, marginLeft: 6 }}>
                      {item.page_count > 1 && (
                        <span style={{ fontSize: 11, fontWeight: 600, color: '#0369a1', padding: '1px 6px', backgroundColor: '#e0f2fe', border: '1px solid #bae6fd', borderRadius: 99 }}>
                          {item.page_count}p
                        </span>
                      )}
                      <span style={{ fontSize: 11, fontWeight: 600, color: colors.text, padding: '1px 6px', backgroundColor: 'white', border: `1px solid ${colors.border}`, borderRadius: 99 }}>
                        {Math.round(item.confidence * 100)}%
                      </span>
                    </div>
                  </div>
                  {item.description && <p style={{ margin: 0, fontSize: 12, color: '#64748b', lineHeight: 1.4 }}>{item.description}</p>}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
