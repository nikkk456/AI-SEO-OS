export function InfoCard({ title, value, wide = false }: { title: string; value: string | null; wide?: boolean }) {
  if (!value) return null;
  return (
    <div style={{ padding: '14px 18px', backgroundColor: 'var(--surface-soft)', border: '1px solid #e2e8f0', borderRadius: 10, gridColumn: wide ? '1 / -1' : undefined }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>{title}</div>
      <div style={{ fontSize: 14, color: 'var(--text-strong)', lineHeight: 1.5 }}>{value}</div>
    </div>
  );
}
