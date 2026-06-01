export function StatCard({ label, value, color = '#0369a1' }: { label: string; value: string | number; color?: string }) {
  return (
    <div style={{ padding: '16px 20px', backgroundColor: 'var(--surface-soft)', border: '1px solid #e2e8f0', borderRadius: 10, textAlign: 'center' }}>
      <div style={{ fontSize: 26, fontWeight: 700, color }}>{value}</div>
      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>{label}</div>
    </div>
  );
}
