/**
 * OverviewTab — the executive landing page of the client dashboard.
 *
 * Renders a sequenced narrative of the website's health:
 *
 *   1. HeroScore          — composite AI Readiness grade
 *   2. MetricsRow         — 4 headline numbers
 *   3. PrioritiesGrid     — what to act on next
 *   4. DistributionsRow   — distributional health snapshots
 *   5. BottomGrid         — Zone matrix · Upcoming content · Progress
 *
 * All sections gracefully degrade when their backing module hasn't run yet.
 * Sub-components live in ./overview/ for clarity.
 */
import type {
  WebsiteSummary, IntelligenceData, AiReadinessData, AuthorityData,
  FunnelRiskData, StrategicContentGapsData, EntityOptimizationData,
  ContentPlanData, SeoStrategyData, GscInsights,
} from '../../../lib/api';

import { HeroScore }         from './overview/HeroScore';
import { MetricsRow }        from './overview/MetricsRow';
import { PrioritiesGrid }    from './overview/PrioritiesGrid';
import { DistributionsRow }  from './overview/DistributionsRow';
import { BottomGrid }        from './overview/BottomGrid';

// ---------------------------------------------------------------------------
// GSC Panel — shown between PrioritiesGrid and DistributionsRow
// ---------------------------------------------------------------------------

function GscPanel({
  connected, oauthDone, properties, insights, onConnect, onSelectProperty,
}: {
  connected: boolean;
  oauthDone: boolean;
  properties: string[];
  insights: GscInsights | null;
  onConnect: () => void;
  onSelectProperty: (p: string) => void;
}) {
  // State 1 — not yet authorized
  if (!oauthDone && !connected) {
    return (
      <div style={{
        padding: '16px 20px',
        background: 'var(--surface)',
        border: '1px dashed var(--surface-border)',
        borderRadius: 12,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16,
        flexWrap: 'wrap',
      }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-strong)', marginBottom: 3 }}>
            Connect Google Search Console
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Unlock real keyword positions, quick wins at ranks 5–15, and CTR vs citability analysis.
          </div>
        </div>
        <button
          onClick={onConnect}
          style={{
            padding: '8px 18px', fontSize: 13, fontWeight: 600, borderRadius: 8,
            background: '#2563eb', color: '#fff', border: 'none', cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          Connect GSC
        </button>
      </div>
    );
  }

  // State 2 — authorized but property not yet chosen
  if (oauthDone && !connected) {
    return (
      <div style={{
        padding: '18px 20px',
        background: 'var(--surface)',
        border: '1px solid #2563eb55',
        borderRadius: 12,
      }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-strong)', marginBottom: 4 }}>
          Select your Search Console property
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>
          Google account connected. Choose the property that matches your website.
        </div>
        {properties.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Loading properties… if nothing appears, make sure your website is verified in Google Search Console.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {properties.map(p => (
              <button
                key={p}
                onClick={() => onSelectProperty(p)}
                style={{
                  padding: '10px 16px', textAlign: 'left', fontSize: 13,
                  background: 'var(--surface-mute)',
                  border: '1px solid var(--surface-border)',
                  borderRadius: 8, cursor: 'pointer',
                  color: 'var(--text-strong)',
                  fontWeight: 500,
                }}
              >
                {p}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  const wins = insights?.quick_wins?.slice(0, 3) ?? [];

  return (
    <div style={{
      background: 'var(--surface)',
      border: '1px solid var(--surface-border)',
      borderRadius: 12, overflow: 'hidden',
    }}>
      <div style={{
        padding: '12px 20px',
        borderBottom: '1px solid var(--surface-border)',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{
            width: 8, height: 8, borderRadius: '50%',
            background: '#22c55e', display: 'inline-block',
          }} />
          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-strong)' }}>
            GSC Quick Wins
          </span>
          {insights?.summary && (
            <span style={{
              fontSize: 11, color: 'var(--text-muted)',
              background: 'var(--surface-mute)',
              padding: '2px 8px', borderRadius: 20,
            }}>
              {insights.summary.total_pages_tracked} pages tracked
            </span>
          )}
        </div>
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          Positions 5–15 · low CTR
        </span>
      </div>

      {wins.length === 0 ? (
        <div style={{ padding: '24px 20px', fontSize: 13, color: 'var(--text-muted)', textAlign: 'center' }}>
          No quick wins found yet. Data syncs weekly.
        </div>
      ) : (
        <div>
          {wins.map((w, i) => (
            <div key={i} style={{
              padding: '12px 20px',
              borderBottom: i < wins.length - 1 ? '1px solid var(--surface-border)' : undefined,
              display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12,
              flexWrap: 'wrap',
            }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                  fontSize: 12, fontWeight: 600, color: 'var(--text-strong)',
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                  {w.keyword}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                  {w.page_url.replace(/^https?:\/\/[^/]+/, '')}
                </div>
                <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>
                  {w.recommended_action}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
                <Chip label={`#${w.position}`} color="#f59e0b" />
                <Chip label={`${w.impressions.toLocaleString()} imp`} color="#64748b" />
                <Chip label={`${w.ctr}% CTR`} color="#64748b" />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Chip({ label, color }: { label: string; color: string }) {
  return (
    <span style={{
      fontSize: 11, fontWeight: 600, padding: '3px 8px',
      borderRadius: 6, background: color + '22', color: color,
      whiteSpace: 'nowrap',
    }}>
      {label}
    </span>
  );
}

type JumpTab = 'overview' | 'intelligence' | 'authority' | 'gaps' | 'strategy' | 'ai_readiness' | 'calendar';

interface Props {
  summary: WebsiteSummary;
  intelligence: IntelligenceData | null;
  aiReadiness?: AiReadinessData | null;
  authority?: AuthorityData | null;
  funnelRisk?: FunnelRiskData | null;
  strategicGaps?: StrategicContentGapsData | null;
  entityOptimization?: EntityOptimizationData | null;
  contentPlan?: ContentPlanData | null;
  strategy?: SeoStrategyData | null;
  gscInsights?: GscInsights | null;
  gscConnected?: boolean;
  gscOauthDone?: boolean;
  gscProperties?: string[];
  onConnectGsc?: () => void;
  onSelectGscProperty?: (property: string) => void;
  onJumpToTab?: (tab: JumpTab) => void;
  isFreeUser?: boolean;
}

export function OverviewTab({
  summary, intelligence,
  aiReadiness = null,
  authority = null,
  funnelRisk = null,
  strategicGaps = null,
  entityOptimization = null,
  contentPlan = null,
  gscInsights = null,
  gscConnected = false,
  gscOauthDone = false,
  gscProperties = [],
  onConnectGsc = () => {},
  onSelectGscProperty = () => {},
  onJumpToTab = () => {},
  isFreeUser = false,
}: Props) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <HeroScore
        domain={summary.website.domain}
        companyName={intelligence?.business_understanding?.business_model ?? undefined}
        computedAt={aiReadiness?.eeat?.computed_at ?? null}
        aiReadiness={aiReadiness}
      />

      <MetricsRow
        summary={summary}
        intelligence={intelligence}
        aiReadiness={aiReadiness}
        authority={authority}
        onJumpToTab={onJumpToTab}
      />

      <PrioritiesGrid
        funnelRisk={funnelRisk}
        entityOptimization={entityOptimization}
        businessUnderstanding={intelligence?.business_understanding ?? null}
        strategicGaps={strategicGaps}
        aiReadiness={aiReadiness}
        onJumpToTab={onJumpToTab}
      />

      {!isFreeUser && (
        <GscPanel
          connected={gscConnected}
          oauthDone={gscOauthDone}
          properties={gscProperties}
          insights={gscInsights}
          onConnect={onConnectGsc}
          onSelectProperty={onSelectGscProperty}
        />
      )}

      <DistributionsRow
        aiReadiness={aiReadiness}
        intelligence={intelligence}
      />

      <BottomGrid
        authority={authority}
        contentPlan={contentPlan}
        aiReadiness={aiReadiness}
        onJumpToTab={onJumpToTab}
      />
    </div>
  );
}
