export function ScoreBadge({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div style={{ textAlign: 'center' }}>
      <div style={{ fontSize: 18, fontWeight: 700, color }}>{Math.round(value)}</div>
      <div style={{ fontSize: 10, color: 'var(--text-faint)' }}>{label}</div>
    </div>
  );
}
