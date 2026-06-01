/**
 * MetricsRow — 4 high-signal numbers shown directly under the hero.
 *
 *   1. Pages Crawled
 *   2. Citation-Ready Pages (≥80 citability)
 *   3. Topics Mapped
 *   4. High-Risk Pages (zero-click=high OR citability<30)
 *
 * Each cell is clickable and jumps to the relevant tab.
 */
import type {
  WebsiteSummary, IntelligenceData, AiReadinessData, AuthorityData,
} from '../../../../lib/api';
import { Card, useFadeIn } from '../_primitives';

type JumpTab = 'overview' | 'intelligence' | 'authority' | 'gaps' | 'strategy' | 'plan' | 'ai_readiness';

interface Props {
  summary: WebsiteSummary;
  intelligence: IntelligenceData | null;
  aiReadiness: AiReadinessData | null;
  authority: AuthorityData | null;
  onJumpToTab: (tab: JumpTab) => void;
}

export function MetricsRow({ summary, aiReadiness, authority, onJumpToTab }: Props) {
  const ref = useFadeIn(80);

  const pages = summary.summary?.total_pages ?? 0;
  const ready = aiReadiness?.citability_summary?.pages_above_80 ?? 0;
  const topics = authority?.topics_scored ?? 0;
  const zcHigh = aiReadiness?.zero_click_summary?.counts?.high ?? 0;
  const critically = aiReadiness?.citability_summary?.pages_below_30 ?? 0;
  const atRisk = zcHigh + critically;

  return (
    <div
      ref={ref}
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(4, 1fr)',
        gap: 14,
      }}
    >
      <Metric
        icon={<DocsIcon />}
        label="Pages Analysed"
        value={pages}
        sub={`out of ${summary.summary?.total_pages ?? pages} discovered`}
        onClick={() => onJumpToTab('intelligence')}
      />
      <Metric
        icon={<CheckIcon />}
        label="Citation Ready"
        value={ready}
        sub={ready === 0 ? 'no pages cleared 80 yet' : `${Math.round((ready / Math.max(pages, 1)) * 100)}% of analysed`}
        accent="var(--accent-success-text)"
        onClick={() => onJumpToTab('ai_readiness')}
      />
      <Metric
        icon={<MapIcon />}
        label="Topic Clusters"
        value={topics}
        sub={topics > 0 ? 'mapped & zone-scored' : 'awaiting Phase 3'}
        accent="var(--accent-ai-text)"
        onClick={() => onJumpToTab('authority')}
      />
      <Metric
        icon={<AlertIcon />}
        label="Pages at Risk"
        value={atRisk}
        sub={atRisk === 0 ? 'all clear' : 'zero-click or low citability'}
        accent={atRisk > 0 ? 'var(--accent-danger-text)' : 'var(--accent-success-text)'}
        onClick={() => onJumpToTab('ai_readiness')}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------

interface MetricProps {
  icon: React.ReactNode;
  label: string;
  value: number | string;
  sub?: string;
  accent?: string;
  onClick?: () => void;
}

function Metric({ icon, label, value, sub, accent, onClick }: MetricProps) {
  return (
    <Card padding={20} hoverable={!!onClick}>
      <div
        onClick={onClick}
        style={{ cursor: onClick ? 'pointer' : 'default' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div style={{
            width: 30, height: 30, borderRadius: 8,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            backgroundColor: 'var(--surface-mute)',
            color: accent ?? 'var(--text-muted)',
          }}>
            {icon}
          </div>
          {onClick && (
            <span style={{
              fontSize: 11, color: 'var(--text-faint)',
              letterSpacing: '0.02em',
            }}>
              View →
            </span>
          )}
        </div>
        <div style={{
          fontSize: 30, fontWeight: 700, letterSpacing: '-0.02em',
          color: accent ?? 'var(--text-strong)', lineHeight: 1,
          fontVariantNumeric: 'tabular-nums',
        }}>
          {value}
        </div>
        <div style={{
          marginTop: 8,
          fontSize: 12, fontWeight: 600, color: 'var(--text-default)',
          letterSpacing: '-0.01em',
        }}>
          {label}
        </div>
        {sub && (
          <div style={{ marginTop: 2, fontSize: 11, color: 'var(--text-muted)' }}>
            {sub}
          </div>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Inline icons — keeps the file self-contained, no extra deps
// ---------------------------------------------------------------------------

function DocsIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
    </svg>
  );
}
function CheckIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}
function MapIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6" />
      <line x1="8" y1="2" x2="8" y2="18" />
      <line x1="16" y1="6" x2="16" y2="22" />
    </svg>
  );
}
function AlertIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  );
}
