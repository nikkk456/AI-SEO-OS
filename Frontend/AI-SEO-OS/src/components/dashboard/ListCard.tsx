export function ListCard({ title, items, color = '#0369a1' }: { title: string; items: string[]; color?: string }) {
  if (!items?.length) return null;
  return (
    <div style={{ padding: '14px 18px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10 }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 }}>{title}</div>
      <ul style={{ margin: 0, padding: '0 0 0 16px' }}>
        {items.map((item, i) => (
          <li key={i} style={{ fontSize: 13, color: '#334155', marginBottom: 4, lineHeight: 1.4 }}>
            <span style={{ color }}>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
