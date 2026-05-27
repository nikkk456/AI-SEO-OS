import type { IntelligenceData } from '../../../lib/api';

const C = { border: 'rgba(255,255,255,0.08)', sub: 'rgba(255,255,255,0.55)', muted: 'rgba(255,255,255,0.3)', label: 'rgba(255,255,255,0.22)' };

const ENTITY_STYLE: Record<string, { accent: string; bg: string }> = {
  product:     { accent: '#38bdf8', bg: 'rgba(56,189,248,0.08)' },
  service:     { accent: '#00d97e', bg: 'rgba(0,217,126,0.08)' },
  technology:  { accent: '#a78bfa', bg: 'rgba(167,139,250,0.08)' },
  brand:       { accent: '#fb923c', bg: 'rgba(251,146,60,0.08)' },
  pain_point:  { accent: '#f87171', bg: 'rgba(248,113,113,0.08)' },
  industry:    { accent: '#fbbf24', bg: 'rgba(251,191,36,0.08)' },
  feature:     { accent: '#34d399', bg: 'rgba(52,211,153,0.08)' },
  competitor:  { accent: '#f472b6', bg: 'rgba(244,114,182,0.08)' },
  audience:    { accent: '#60a5fa', bg: 'rgba(96,165,250,0.08)' },
};

interface Props { intelligence: IntelligenceData | null; }

export function AdminEntitiesTab({ intelligence }: Props) {
  if (!intelligence || intelligence.entity_count === 0) {
    return <div style={{ padding: 40, textAlign: 'center', color: C.muted, fontSize: 14 }}>No entities extracted yet.</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      {Object.entries(intelligence.entities).sort(([, a], [, b]) => b.length - a.length).map(([type, items]) => {
        const style = ENTITY_STYLE[type] ?? { accent: 'rgba(255,255,255,0.4)', bg: 'rgba(255,255,255,0.04)' };
        return (
          <div key={type}>
            {/* Section header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', backgroundColor: style.accent, flexShrink: 0 }} />
              <span style={{ fontSize: 12, fontWeight: 700, color: style.accent, textTransform: 'capitalize', letterSpacing: '0.05em' }}>
                {type.replace('_', ' ')}
              </span>
              <span style={{ fontSize: 11, color: C.muted }}>{items.length} found</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 8 }}>
              {items.map((item, i) => (
                <div key={i} style={{ padding: '11px 14px', backgroundColor: style.bg, border: `1px solid rgba(255,255,255,0.06)`, borderLeft: `2px solid ${style.accent}`, borderRadius: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: '#fff' }}>{item.name}</span>
                    <div style={{ display: 'flex', gap: 4, flexShrink: 0, marginLeft: 8 }}>
                      {item.page_count > 1 && (
                        <span style={{ fontSize: 10, fontWeight: 600, color: style.accent, padding: '1px 5px', backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 99 }}>
                          {item.page_count}p
                        </span>
                      )}
                      <span style={{ fontSize: 10, fontWeight: 600, color: C.muted, padding: '1px 5px', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 99 }}>
                        {Math.round(item.confidence * 100)}%
                      </span>
                    </div>
                  </div>
                  {item.description && (
                    <p style={{ margin: 0, fontSize: 11, color: C.sub, lineHeight: 1.4 }}>{item.description}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
