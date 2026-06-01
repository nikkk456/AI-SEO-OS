import type {
  ContentGapsData,
  StrategicContentGapsData,
  AiCitationGap,
  ClickWorthyGap,
  QuickWinGap,
} from '../../../lib/api';
import { Phase3Empty } from '../Phase3Empty';
import { PRIORITY_COLORS, FUNNEL_COLORS, GAP_TYPE_COLORS } from '../../../lib/constants';

interface GapFilter { priority: string; funnel: string; type: string; }

interface Props {
  contentGaps: ContentGapsData | null;
  strategicGaps?: StrategicContentGapsData | null;
  phase3HasData: boolean;
  phase3Loading: boolean;
  gapFilter: GapFilter;
  onFilterChange: (f: Partial<GapFilter>) => void;
  onRunPhase3: () => void;
  onRefresh: () => void;
  websiteId: string | null;
}

const SG_PRIORITY_COLORS: Record<string, { bg: string; text: string }> = {
  high:   { bg: 'var(--accent-danger-bg)', text: 'var(--accent-danger-text)' },
  medium: { bg: 'var(--accent-warning-bg)', text: 'var(--accent-warning-text)' },
  low:    { bg: 'var(--accent-success-bg)', text: 'var(--accent-success-text)' },
};

const POTENTIAL_COLORS: Record<string, { bg: string; text: string }> = {
  high:   { bg: 'var(--accent-success-pill-bg)', text: 'var(--accent-success-text)' },
  medium: { bg: 'var(--accent-warning-pill-bg)', text: 'var(--accent-warning-text)' },
};

const ZC_RISK_COLORS: Record<string, { bg: string; text: string }> = {
  low:    { bg: 'var(--accent-success-pill-bg)', text: 'var(--accent-success-text)' },
  medium: { bg: 'var(--accent-warning-pill-bg)', text: 'var(--accent-warning-text)' },
};

const EFFORT_COLORS: Record<string, { bg: string; text: string }> = {
  low:    { bg: 'var(--accent-success-bg)', text: 'var(--accent-success-text)' },
  medium: { bg: 'var(--accent-warning-bg)', text: 'var(--accent-warning-text)' },
  high:   { bg: 'var(--accent-danger-bg)', text: 'var(--accent-danger-text)' },
};

function AiCitationCard({ gap }: { gap: AiCitationGap }) {
  const p = SG_PRIORITY_COLORS[gap.priority] ?? SG_PRIORITY_COLORS.medium;
  const cp = POTENTIAL_COLORS[gap.citability_potential] ?? POTENTIAL_COLORS.medium;
  return (
    <div style={{ padding: '12px 14px', backgroundColor: 'var(--surface)', border: '1px solid #e2e8f0', borderRadius: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
        <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 700, color: 'var(--text-strong)' }}>{gap.topic}</span>
        <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', backgroundColor: p.bg, color: p.text, borderRadius: 99 }}>
          {gap.priority}
        </span>
        <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, backgroundColor: cp.bg, color: cp.text, borderRadius: 99 }}>
          {gap.citability_potential} citability
        </span>
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-default)', lineHeight: 1.5, marginBottom: 8 }}>{gap.why_ai_cites_this}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ padding: '3px 9px', fontSize: 11, fontWeight: 600, backgroundColor: 'var(--accent-info-bg)', color: 'var(--accent-info-text)', borderRadius: 5 }}>
          📝 {gap.recommended_format}
        </span>
        {gap.schema_to_use.map(s => (
          <span key={s} style={{ padding: '3px 9px', fontSize: 11, fontWeight: 600, backgroundColor: 'var(--accent-teal-bg)', color: 'var(--accent-teal-text)', border: '1px solid #99f6e4', borderRadius: 5, fontFamily: 'monospace' }}>
            {s}
          </span>
        ))}
      </div>
    </div>
  );
}

function ClickWorthyCard({ gap }: { gap: ClickWorthyGap }) {
  const p = SG_PRIORITY_COLORS[gap.priority] ?? SG_PRIORITY_COLORS.medium;
  const zr = ZC_RISK_COLORS[gap.zero_click_risk] ?? ZC_RISK_COLORS.medium;
  return (
    <div style={{ padding: '12px 14px', backgroundColor: 'var(--surface)', border: '1px solid #bfdbfe', borderRadius: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
        <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 700, color: 'var(--text-strong)' }}>{gap.topic}</span>
        <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', backgroundColor: p.bg, color: p.text, borderRadius: 99 }}>
          {gap.priority}
        </span>
        <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, backgroundColor: zr.bg, color: zr.text, borderRadius: 99 }}>
          {gap.zero_click_risk} zero-click
        </span>
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-default)', lineHeight: 1.5, marginBottom: 8 }}>{gap.why_this_drives_clicks}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ padding: '3px 9px', fontSize: 11, fontWeight: 600, backgroundColor: 'var(--accent-info-bg)', color: 'var(--accent-info-text)', borderRadius: 5 }}>
          📝 {gap.recommended_format}
        </span>
        <span title="See DataForSEO badge top-right of the dashboard for status" style={{ padding: '3px 9px', fontSize: 11, fontWeight: 600, backgroundColor: 'var(--accent-warning-pill-bg)', color: 'var(--accent-warning-text)', borderRadius: 5 }}>
          📊 Keyword volume: DataForSEO required
        </span>
      </div>
    </div>
  );
}

function QuickWinCard({ gap }: { gap: QuickWinGap }) {
  const e = EFFORT_COLORS[gap.effort] ?? EFFORT_COLORS.low;
  return (
    <div style={{ padding: '12px 14px', backgroundColor: 'var(--surface)', border: '1px solid #fde68a', borderRadius: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <a href={gap.existing_page_url} target="_blank" rel="noopener noreferrer" style={{ flex: 1, minWidth: 0, fontSize: 12, color: 'var(--accent-info-text)', textDecoration: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: 'monospace' }}>
          🔗 {gap.existing_page_url}
        </a>
        <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, backgroundColor: e.bg, color: e.text, borderRadius: 99 }}>
          {gap.effort} effort
        </span>
      </div>
      <div style={{ marginBottom: 6 }}>
        <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>Missing</div>
        <div style={{ fontSize: 12, color: 'var(--text-default)', lineHeight: 1.5 }}>{gap.gap_within_page}</div>
      </div>
      <div>
        <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent-success-text)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>Add</div>
        <div style={{ fontSize: 12, color: 'var(--text-strong)', lineHeight: 1.5 }}>{gap.fix}</div>
      </div>
    </div>
  );
}

function StrategicGapsSection({ sg }: { sg: StrategicContentGapsData }) {
  const hasContent = sg.ai_citation_gaps.length > 0 || sg.click_worthy_gaps.length > 0 || sg.quick_win_gaps.length > 0;
  if (!hasContent) return null;
  return (
    <div style={{ marginBottom: 28 }}>
      <div style={{ marginBottom: 14, padding: '14px 18px', backgroundColor: 'var(--accent-ai-bg)', border: '1px solid #e0e7ff', borderRadius: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: sg.summary ? 8 : 0 }}>
          <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-strong)' }}>Strategic Content Gaps</span>
          <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, backgroundColor: 'var(--accent-ai-pill-bg)', color: 'var(--accent-ai-text)', borderRadius: 99 }}>AI</span>
          <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-faint)' }}>
            AI citation · click-worthy · quick wins
          </span>
        </div>
        {sg.summary && (
          <div style={{ fontSize: 13, color: 'var(--text-default)', lineHeight: 1.55 }}>{sg.summary}</div>
        )}
      </div>

      {sg.ai_citation_gaps.length > 0 && (
        <div style={{ marginBottom: 18 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent-success-text)', marginBottom: 10 }}>
            🤖 AI Citation Gaps <span style={{ color: 'var(--text-faint)', fontWeight: 500 }}>({sg.ai_citation_gaps.length}) — build to BE cited by AI engines</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 10 }}>
            {sg.ai_citation_gaps.map((g, i) => <AiCitationCard key={i} gap={g} />)}
          </div>
        </div>
      )}

      {sg.click_worthy_gaps.length > 0 && (
        <div style={{ marginBottom: 18 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent-info-text)', marginBottom: 10 }}>
            👆 Click-Worthy Gaps <span style={{ color: 'var(--text-faint)', fontWeight: 500 }}>({sg.click_worthy_gaps.length}) — AI can't fully answer, you can still earn clicks</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 10 }}>
            {sg.click_worthy_gaps.map((g, i) => <ClickWorthyCard key={i} gap={g} />)}
          </div>
        </div>
      )}

      {sg.quick_win_gaps.length > 0 && (
        <div style={{ marginBottom: 8 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent-warning-text)', marginBottom: 10 }}>
            ⚡ Quick Wins <span style={{ color: 'var(--text-faint)', fontWeight: 500 }}>({sg.quick_win_gaps.length}) — add a section to an existing page, no new page needed</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: 10 }}>
            {sg.quick_win_gaps.map((g, i) => <QuickWinCard key={i} gap={g} />)}
          </div>
        </div>
      )}
    </div>
  );
}

export function GapsTab({ contentGaps, strategicGaps, phase3HasData, phase3Loading, gapFilter, onFilterChange, onRunPhase3, onRefresh, websiteId }: Props) {
  if (!phase3HasData) {
    return <Phase3Empty onRun={onRunPhase3} loading={phase3Loading} canRefresh={false} onRefresh={onRefresh} />;
  }

  const hasStrategic = !!(strategicGaps && strategicGaps.computed && (
    strategicGaps.ai_citation_gaps.length || strategicGaps.click_worthy_gaps.length || strategicGaps.quick_win_gaps.length
  ));

  if ((!contentGaps || contentGaps.total_gaps === 0) && !hasStrategic) {
    return (
      <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>
        No content gaps detected.{' '}
        {websiteId && (
          <button onClick={onRefresh}
            style={{ marginLeft: 8, padding: '6px 12px', fontSize: 13, backgroundColor: 'var(--surface-mute)', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer' }}>
            Refresh
          </button>
        )}
      </div>
    );
  }

  const filtered = (contentGaps?.content_gaps ?? []).filter(g =>
    (!gapFilter.priority || g.priority === gapFilter.priority) &&
    (!gapFilter.funnel || g.funnel_stage === gapFilter.funnel)
  );
  const hasRuleBased = !!(contentGaps && contentGaps.total_gaps > 0);

  return (
    <div>
      {/* === Phase 3 Module 8 — Strategic Content Gaps (LLM, 3 buckets) === */}
      {strategicGaps && strategicGaps.computed && <StrategicGapsSection sg={strategicGaps} />}

      {hasRuleBased && (
        <>
      <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          {contentGaps!.total_gaps} rule-based gaps — filter:
        </span>
        {(['', 'high', 'medium', 'low'] as const).map(p => (
          <button key={p} onClick={() => onFilterChange({ priority: p })}
            style={{ padding: '4px 12px', fontSize: 12, borderRadius: 99, cursor: 'pointer', border: '1px solid', borderColor: gapFilter.priority === p ? '#2563eb' : 'var(--surface-border)', backgroundColor: gapFilter.priority === p ? 'var(--accent-info-pill-bg)' : 'white', color: gapFilter.priority === p ? '#2563eb' : 'var(--text-muted)' }}>
            {p || 'All priorities'}
          </button>
        ))}
        {(['', 'TOFU', 'MOFU', 'BOFU'] as const).map(f => (
          <button key={f} onClick={() => onFilterChange({ funnel: f })}
            style={{ padding: '4px 12px', fontSize: 12, borderRadius: 99, cursor: 'pointer', border: '1px solid', borderColor: gapFilter.funnel === f ? 'var(--accent-ai-text)' : 'var(--surface-border)', backgroundColor: gapFilter.funnel === f ? 'var(--accent-ai-pill-bg)' : 'white', color: gapFilter.funnel === f ? 'var(--accent-ai-text)' : 'var(--text-muted)' }}>
            {f || 'All stages'}
          </button>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 12 }}>
        {filtered.map(gap => {
          const pc = PRIORITY_COLORS[gap.priority] ?? PRIORITY_COLORS.low;
          const fc = FUNNEL_COLORS[gap.funnel_stage] ?? FUNNEL_COLORS.TOFU;
          return (
            <div key={gap.id} style={{ padding: '14px 16px', backgroundColor: 'var(--surface-soft)', border: '1px solid #e2e8f0', borderRadius: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-strong)' }}>{gap.topic}</div>
                  {gap.subtopic && <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>↳ {gap.subtopic}</div>}
                </div>
                <span style={{ padding: '2px 8px', fontSize: 11, fontWeight: 700, backgroundColor: pc.bg, border: `1px solid ${pc.border}`, color: pc.text, borderRadius: 99, flexShrink: 0, marginLeft: 8, textTransform: 'capitalize' }}>{gap.priority}</span>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                <span style={{ padding: '2px 8px', fontSize: 11, backgroundColor: fc.bg, border: `1px solid ${fc.border}`, color: fc.text, borderRadius: 99 }}>{gap.funnel_stage}</span>
                <span style={{ padding: '2px 8px', fontSize: 11, backgroundColor: 'var(--surface-mute)', color: 'var(--text-muted)', borderRadius: 99, textTransform: 'capitalize' }}>{gap.intent}</span>
                <span style={{ padding: '2px 8px', fontSize: 11, color: 'white', backgroundColor: GAP_TYPE_COLORS[gap.gap_type] ?? 'var(--text-muted)', borderRadius: 99 }}>{gap.gap_type.replace('_', ' ')}</span>
              </div>
              {gap.reason && <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.4 }}>{gap.reason}</p>}
            </div>
          );
        })}
      </div>
        </>
      )}
    </div>
  );
}
