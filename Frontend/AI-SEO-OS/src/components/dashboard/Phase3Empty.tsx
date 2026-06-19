import { Rocket, Loader, Play } from 'lucide-react';

interface Props {
  onRun: () => void;
  loading: boolean;
  canRefresh: boolean;
  onRefresh: () => void;
}

export function Phase3Empty({ onRun, loading, canRefresh, onRefresh }: Props) {
  return (
    <div style={{
      padding: 40, textAlign: 'center', backgroundColor: '#fafafa',
      border: '1px dashed #d1d5db', borderRadius: 10,
    }}>
      <style>{`@keyframes _p3spin { to { transform: rotate(360deg); } }`}</style>
      <Rocket size={36} strokeWidth={1.5} style={{ marginBottom: 12, color: '#7c3aed' }} />
      <h3 style={{ margin: '0 0 8px', fontSize: 18, color: 'var(--text-strong)' }}>Phase 3 Strategy Analysis</h3>
      <p style={{ color: 'var(--text-muted)', margin: '0 0 20px', maxWidth: 420, marginLeft: 'auto', marginRight: 'auto' }}>
        Generate topical authority scores, content gaps, internal link opportunities,
        and a prioritised SEO action plan.
      </p>
      <button
        onClick={onRun}
        disabled={loading}
        style={{
          padding: '12px 28px', fontSize: 15, fontWeight: 600,
          backgroundColor: loading ? 'var(--text-faint)' : '#7c3aed',
          color: 'white', border: 'none', borderRadius: 8,
          cursor: loading ? 'not-allowed' : 'pointer',
          display: 'inline-flex', alignItems: 'center', gap: 8,
        }}
      >
        {loading
          ? <><Loader size={16} style={{ animation: '_p3spin 1s linear infinite' }} /> Analysing… (may take 2–5 min)</>
          : <><Play size={16} /> Run Phase 3 Analysis</>}
      </button>
      {canRefresh && (
        <button
          onClick={onRefresh}
          style={{
            marginLeft: 10, padding: '12px 20px', fontSize: 14,
            backgroundColor: 'transparent', color: '#2563eb',
            border: '1px solid #bfdbfe', borderRadius: 8, cursor: 'pointer',
          }}
        >
          Refresh
        </button>
      )}
    </div>
  );
}
