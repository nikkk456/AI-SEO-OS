import type { AuthorityData } from '../../../lib/api';
import { Phase3Empty } from '../Phase3Empty';
import { ScoreBadge } from '../ScoreBadge';

interface Props {
  authority: AuthorityData | null;
  phase3HasData: boolean;
  phase3Loading: boolean;
  onRunPhase3: () => void;
  onRefresh: () => void;
}

export function AuthorityTab({ authority, phase3HasData, phase3Loading, onRunPhase3, onRefresh }: Props) {
  if (!phase3HasData) {
    return (
      <Phase3Empty
        onRun={onRunPhase3}
        loading={phase3Loading}
        canRefresh={phase3HasData}
        onRefresh={onRefresh}
      />
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <p style={{ margin: 0, fontSize: 13, color: '#64748b' }}>{authority!.topics_scored} topics scored — ordered by overall authority (lowest first).</p>
        <button onClick={onRefresh}
          style={{ padding: '6px 14px', fontSize: 13, backgroundColor: 'transparent', color: '#2563eb', border: '1px solid #bfdbfe', borderRadius: 8, cursor: 'pointer' }}>
          Refresh
        </button>
      </div>
      {[...authority!.authority_scores].sort((a, b) => a.overall_score - b.overall_score).map(score => (
        <div key={score.topic_name} style={{ marginBottom: 16, padding: '18px 20px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
            <h3 style={{ margin: 0, fontSize: 16, color: '#1e293b' }}>{score.topic_name}</h3>
            <div style={{ display: 'flex', gap: 8, flexShrink: 0, marginLeft: 12 }}>
              <ScoreBadge label="Overall" value={score.overall_score} color="#7c3aed" />
              <ScoreBadge label="Coverage" value={score.coverage_score} color="#0369a1" />
              <ScoreBadge label="Depth" value={score.depth_score} color="#0f766e" />
            </div>
          </div>

          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>Funnel Balance</div>
            <div style={{ display: 'flex', height: 8, borderRadius: 99, overflow: 'hidden', backgroundColor: '#e2e8f0' }}>
              <div style={{ width: `${(score.funnel_balance.tofu ?? 0) * 100}%`, backgroundColor: '#0369a1' }} />
              <div style={{ width: `${(score.funnel_balance.mofu ?? 0) * 100}%`, backgroundColor: '#7c3aed' }} />
              <div style={{ width: `${(score.funnel_balance.bofu ?? 0) * 100}%`, backgroundColor: '#15803d' }} />
            </div>
            <div style={{ display: 'flex', gap: 12, marginTop: 4 }}>
              {([['TOFU', score.funnel_balance.tofu, '#0369a1'], ['MOFU', score.funnel_balance.mofu, '#7c3aed'], ['BOFU', score.funnel_balance.bofu, '#15803d']] as const).map(([label, val, color]) => (
                <span key={label} style={{ fontSize: 11, color }}>{label} {Math.round((val as number) * 100)}%</span>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            {score.found_subtopics.length > 0 && (
              <div style={{ flex: 1, minWidth: 200 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: '#15803d', marginBottom: 6 }}>✓ Covered Subtopics ({score.found_subtopics.length})</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {score.found_subtopics.map(s => (
                    <span key={s} style={{ padding: '2px 8px', fontSize: 12, backgroundColor: '#dcfce7', border: '1px solid #86efac', color: '#15803d', borderRadius: 99 }}>{s}</span>
                  ))}
                </div>
              </div>
            )}
            {score.missing_subtopics.length > 0 && (
              <div style={{ flex: 1, minWidth: 200 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: '#b91c1c', marginBottom: 6 }}>✗ Missing Subtopics ({score.missing_subtopics.length})</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {score.missing_subtopics.map(s => (
                    <span key={s} style={{ padding: '2px 8px', fontSize: 12, backgroundColor: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', borderRadius: 99 }}>{s}</span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {score.llm_assessment && (
            <p style={{ margin: '12px 0 0', fontSize: 13, color: '#64748b', fontStyle: 'italic', lineHeight: 1.5 }}>{score.llm_assessment}</p>
          )}

          <div style={{ display: 'flex', gap: 12, marginTop: 10, fontSize: 12, color: '#94a3b8' }}>
            <span>{score.page_count} pages</span>
            <span>~{score.avg_word_count.toLocaleString()} avg words</span>
            {score.weak_pages.length > 0 && <span style={{ color: '#c2410c' }}>{score.weak_pages.length} thin pages</span>}
          </div>
        </div>
      ))}
    </div>
  );
}
