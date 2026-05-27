import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { sleep } from '../../lib/utils';
import type {
  WebsiteSummary, IntelligenceData, TopicsData,
  AuthorityData, ContentGapsData, LinkSuggestionsData,
  SeoStrategyData, ContentPlanData, SeoAuditData,
} from '../../lib/api';
import {
  getWebsiteSummary, getIntelligence, getTopics,
  getAuthorityScores, getContentGaps, getLinkSuggestions,
  getSeoStrategy, getContentPlan, runPhase3,
  runSeoAudit, getSeoAudit,
} from '../../lib/api';

import { AdminOverviewTab }     from '../../components/admin/tabs/AdminOverviewTab';
import { AdminIntelligenceTab } from '../../components/admin/tabs/AdminIntelligenceTab';
import { AdminEntitiesTab }     from '../../components/admin/tabs/AdminEntitiesTab';
import { AdminTopicsTab }       from '../../components/admin/tabs/AdminTopicsTab';
import { AdminAuthorityTab }    from '../../components/admin/tabs/AdminAuthorityTab';
import { AdminGapsTab }         from '../../components/admin/tabs/AdminGapsTab';
import { AdminLinksTab }        from '../../components/admin/tabs/AdminLinksTab';
import { AdminStrategyTab }     from '../../components/admin/tabs/AdminStrategyTab';
import { AdminPlanTab }         from '../../components/admin/tabs/AdminPlanTab';
import { AdminAuditTab }        from '../../components/admin/tabs/AdminAuditTab';

type ActiveTab = 'overview' | 'intelligence' | 'entities' | 'topics' | 'authority' | 'gaps' | 'links' | 'strategy' | 'plan' | 'audit';

const GREEN = '#00d97e';
const SIDEBAR_W = 248;

// ---------------------------------------------------------------------------
// Sidebar pipeline status row
// ---------------------------------------------------------------------------

function StatusRow({ label, done, value }: { label: string; done: boolean; value?: string | number | null }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 0' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{
          width: 7, height: 7, borderRadius: '50%', flexShrink: 0,
          backgroundColor: done ? GREEN : 'rgba(255,255,255,0.15)',
        }} />
        <span style={{ fontSize: 12, color: done ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.3)' }}>
          {label}
        </span>
      </div>
      {value != null && (
        <span style={{ fontSize: 11, fontWeight: 600, color: done ? GREEN : 'rgba(255,255,255,0.2)' }}>
          {value}
        </span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sidebar tab item
// ---------------------------------------------------------------------------

function TabItem({
  label, badge, active, onClick,
}: { label: string; badge?: number; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '9px 16px',
        background: active ? 'rgba(0,217,126,0.08)' : 'transparent',
        border: 'none',
        borderLeft: `3px solid ${active ? GREEN : 'transparent'}`,
        cursor: 'pointer',
        textAlign: 'left',
        transition: 'background 0.15s',
      }}
      onMouseEnter={e => { if (!active) e.currentTarget.style.background = 'rgba(255,255,255,0.04)'; }}
      onMouseLeave={e => { if (!active) e.currentTarget.style.background = 'transparent'; }}
    >
      <span style={{ fontSize: 13, fontWeight: active ? 600 : 400, color: active ? GREEN : 'rgba(255,255,255,0.5)' }}>
        {label}
      </span>
      {badge != null && badge > 0 && (
        <span style={{
          fontSize: 10, fontWeight: 700,
          padding: '1px 6px',
          backgroundColor: active ? 'rgba(0,217,126,0.15)' : 'rgba(255,255,255,0.07)',
          color: active ? GREEN : 'rgba(255,255,255,0.3)',
          borderRadius: 99,
          flexShrink: 0,
        }}>
          {badge}
        </span>
      )}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Divider
// ---------------------------------------------------------------------------

function Divider() {
  return <div style={{ height: 1, backgroundColor: 'rgba(255,255,255,0.06)', margin: '12px 0' }} />;
}

// ---------------------------------------------------------------------------
// Section label
// ---------------------------------------------------------------------------

function SideLabel({ children }: { children: string }) {
  return (
    <div style={{
      fontSize: 10, fontWeight: 700, letterSpacing: '0.1em',
      textTransform: 'uppercase', color: 'rgba(255,255,255,0.25)',
      padding: '0 16px', marginBottom: 4,
    }}>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export default function AdminWebsitePage() {
  const { id: websiteId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { handleAdminLogout } = useAdminAuth();

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [summary, setSummary] = useState<WebsiteSummary | null>(null);
  const [intelligence, setIntelligence] = useState<IntelligenceData | null>(null);
  const [topics, setTopics] = useState<TopicsData | null>(null);
  const [authority, setAuthority] = useState<AuthorityData | null>(null);
  const [contentGaps, setContentGaps] = useState<ContentGapsData | null>(null);
  const [linkSuggestions, setLinkSuggestions] = useState<LinkSuggestionsData | null>(null);
  const [strategy, setStrategy] = useState<SeoStrategyData | null>(null);
  const [contentPlan, setContentPlan] = useState<ContentPlanData | null>(null);
  const [seoAudit, setSeoAudit] = useState<SeoAuditData | null>(null);
  const [phase3Loading, setPhase3Loading] = useState(false);
  const [auditRunning, setAuditRunning] = useState(false);
  const [gapFilter, setGapFilter] = useState<{ priority: string; funnel: string; type: string }>({ priority: '', funnel: '', type: '' });

  const phase3HasData = (authority?.topics_scored ?? 0) > 0;

  useEffect(() => {
    if (!websiteId) return;
    setLoading(true);
    Promise.allSettled([
      getWebsiteSummary(websiteId),
      getIntelligence(websiteId),
      getTopics(websiteId),
      getAuthorityScores(websiteId),
      getContentGaps(websiteId),
      getLinkSuggestions(websiteId),
      getSeoStrategy(websiteId),
      getContentPlan(websiteId),
      getSeoAudit(websiteId),
    ]).then(([s, i, t, auth, gaps, links, strat, plan, audit]) => {
      if (s.status === 'fulfilled') setSummary(s.value);
      if (i.status === 'fulfilled') setIntelligence(i.value);
      if (t.status === 'fulfilled') setTopics(t.value);
      if (auth.status === 'fulfilled') setAuthority(auth.value);
      if (gaps.status === 'fulfilled') setContentGaps(gaps.value);
      if (links.status === 'fulfilled') setLinkSuggestions(links.value);
      if (strat.status === 'fulfilled') setStrategy(strat.value);
      if (plan.status === 'fulfilled') setContentPlan(plan.value);
      if (audit.status === 'fulfilled' && audit.value) setSeoAudit(audit.value);
    }).catch(err => {
      if (err instanceof Error && err.message === 'UNAUTHORIZED') {
        handleAdminLogout();
        navigate('/admin', { replace: true });
      } else {
        setError('Failed to load website data');
      }
    }).finally(() => setLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [websiteId]);

  const handleRunPhase3 = async () => {
    if (!websiteId) return;
    setPhase3Loading(true);
    try {
      await runPhase3(websiteId);
      for (let i = 0; i < 48; i++) {
        await sleep(8000);
        const auth = await getAuthorityScores(websiteId);
        if (auth.topics_scored > 0) {
          setAuthority(auth);
          const [gaps, links, strat, plan] = await Promise.allSettled([
            getContentGaps(websiteId),
            getLinkSuggestions(websiteId),
            getSeoStrategy(websiteId),
            getContentPlan(websiteId),
          ]);
          if (gaps.status === 'fulfilled') setContentGaps(gaps.value);
          if (links.status === 'fulfilled') setLinkSuggestions(links.value);
          if (strat.status === 'fulfilled') setStrategy(strat.value);
          if (plan.status === 'fulfilled') setContentPlan(plan.value);
          break;
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Phase 3 failed');
    } finally {
      setPhase3Loading(false);
    }
  };

  const handleRunAudit = async () => {
    if (!websiteId) return;
    setAuditRunning(true);
    const prevComputedAt = seoAudit?.computed_at ?? null;
    try {
      await runSeoAudit(websiteId);
      for (let i = 0; i < 60; i++) {
        await sleep(5000);
        const data = await getSeoAudit(websiteId);
        if (data && data.computed_at && data.computed_at !== prevComputedAt) {
          setSeoAudit(data);
          break;
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Audit failed');
    } finally {
      setAuditRunning(false);
    }
  };

  const TABS: Array<{ key: ActiveTab; label: string; badge?: number }> = [
    { key: 'overview',     label: 'Overview' },
    { key: 'intelligence', label: 'Intelligence' },
    { key: 'entities',     label: 'Entities',      badge: intelligence?.entity_count },
    { key: 'topics',       label: 'Topics',         badge: topics?.total_topics },
    { key: 'authority',    label: 'Authority',      badge: authority?.topics_scored },
    { key: 'gaps',         label: 'Content Gaps',   badge: contentGaps?.total_gaps },
    { key: 'links',        label: 'Internal Links', badge: linkSuggestions?.total_suggestions },
    { key: 'strategy',     label: 'Strategy',       badge: strategy?.total_recommendations },
    { key: 'plan',         label: 'Content Plan',   badge: contentPlan?.total_items },
    { key: 'audit',        label: 'SEO Audit',      badge: seoAudit?.pages_audited },
  ];

  const TAB_TITLES: Record<ActiveTab, string> = {
    overview: 'Overview',
    intelligence: 'Intelligence',
    entities: 'Entities',
    topics: 'Topics',
    authority: 'Authority',
    gaps: 'Content Gaps',
    links: 'Internal Links',
    strategy: 'Strategy',
    plan: 'Content Plan',
    audit: 'SEO Audit',
  };

  return (
    <div style={{
      display: 'flex',
      minHeight: '100vh',
      backgroundColor: '#080808',
      fontFamily: 'system-ui, sans-serif',
    }}>
      {/* ------------------------------------------------------------------ */}
      {/* Sidebar                                                             */}
      {/* ------------------------------------------------------------------ */}
      <aside style={{
        width: SIDEBAR_W,
        minWidth: SIDEBAR_W,
        backgroundColor: '#0a0a0a',
        borderRight: '1px solid rgba(255,255,255,0.06)',
        display: 'flex',
        flexDirection: 'column',
        position: 'sticky',
        top: 0,
        height: '100vh',
        overflowY: 'auto',
        flexShrink: 0,
      }}>
        {/* Brand */}
        <div style={{ padding: '20px 16px 16px' }}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: GREEN, marginBottom: 2 }}>
            AI SEO OS
          </div>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.2)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            Admin Panel
          </div>
        </div>

        <Divider />

        {/* Website info */}
        <div style={{ padding: '12px 16px' }}>
          {loading ? (
            <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.2)' }}>Loading…</div>
          ) : summary ? (
            <>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#fff', marginBottom: 4, wordBreak: 'break-all', lineHeight: 1.3 }}>
                {summary.website.domain}
              </div>
              <a
                href={summary.website.root_url}
                target="_blank"
                rel="noreferrer"
                style={{ fontSize: 11, color: 'rgba(0,217,126,0.7)', textDecoration: 'none', wordBreak: 'break-all' }}
              >
                {summary.website.root_url}
              </a>
            </>
          ) : (
            <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.3)' }}>—</div>
          )}
        </div>

        <Divider />

        {/* Pipeline status */}
        <div style={{ padding: '4px 16px 4px' }}>
          <SideLabel>Pipeline</SideLabel>
          <StatusRow label="Crawled" done={!!summary} value={summary ? `${summary.summary.total_pages} pages` : null} />
          <StatusRow label="Analyzed" done={!!intelligence?.analysis_ready} />
          <StatusRow label="Phase 3" done={phase3HasData} value={authority?.topics_scored ? `${authority.topics_scored} topics` : null} />
          <StatusRow label="SEO Audit" done={!!seoAudit} value={seoAudit ? `score ${Math.round(seoAudit.avg_seo_score)}` : null} />
        </div>

        <Divider />

        {/* Tab navigation */}
        <div style={{ paddingTop: 4, flex: 1 }}>
          <SideLabel>Sections</SideLabel>
          <div style={{ marginTop: 4 }}>
            {TABS.map(tab => (
              <TabItem
                key={tab.key}
                label={tab.label}
                badge={tab.badge}
                active={activeTab === tab.key}
                onClick={() => setActiveTab(tab.key)}
              />
            ))}
          </div>
        </div>

        <Divider />

        {/* Bottom actions */}
        <div style={{ padding: '8px 16px 20px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <button
            onClick={() => navigate('/admin/dashboard')}
            style={{
              padding: '8px 12px',
              fontSize: 12,
              fontWeight: 500,
              backgroundColor: 'transparent',
              color: 'rgba(255,255,255,0.45)',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: 7,
              cursor: 'pointer',
              textAlign: 'left',
            }}
          >
            All Websites
          </button>
          <button
            onClick={() => { handleAdminLogout(); navigate('/admin', { replace: true }); }}
            style={{
              padding: '8px 12px',
              fontSize: 12,
              fontWeight: 500,
              backgroundColor: 'transparent',
              color: 'rgba(255,255,255,0.3)',
              border: '1px solid rgba(255,255,255,0.07)',
              borderRadius: 7,
              cursor: 'pointer',
              textAlign: 'left',
            }}
          >
            Sign out
          </button>
        </div>
      </aside>

      {/* ------------------------------------------------------------------ */}
      {/* Main content                                                        */}
      {/* ------------------------------------------------------------------ */}
      <main style={{
        flex: 1,
        minWidth: 0,
        backgroundColor: '#080808',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}>
        {/* Content topbar */}
        <div style={{
          height: 56,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 28px',
          backgroundColor: '#0a0a0a',
          borderBottom: '1px solid rgba(255,255,255,0.06)',
          flexShrink: 0,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{ fontSize: 12, color: 'rgba(255,255,255,0.3)', cursor: 'pointer' }}
              onClick={() => navigate('/admin/dashboard')}
            >
              Websites
            </span>
            <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.15)' }}>/</span>
            <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {summary?.website.domain ?? '…'}
            </span>
            <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.15)' }}>/</span>
            <span style={{ fontSize: 12, fontWeight: 600, color: '#fff' }}>
              {TAB_TITLES[activeTab]}
            </span>
          </div>

          {/* Quick stats strip */}
          {summary && (
            <div style={{ display: 'flex', gap: 24 }}>
              {[
                { label: 'Pages', value: summary.summary.total_pages },
                { label: 'Words', value: (summary.summary.total_words / 1000).toFixed(0) + 'k' },
                { label: 'Entities', value: intelligence?.entity_count ?? '—' },
              ].map(({ label, value }) => (
                <div key={label} style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#fff' }}>{value}</div>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Loading state */}
        {loading && (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12 }}>
            <div style={{ width: 36, height: 36, border: '3px solid rgba(255,255,255,0.1)', borderTopColor: GREEN, borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
            <div style={{ fontSize: 14, color: 'rgba(255,255,255,0.35)' }}>Loading website data…</div>
            <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
          </div>
        )}

        {/* Error state */}
        {!loading && error && (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ maxWidth: 480, padding: '20px 24px', backgroundColor: 'rgba(220,38,38,0.1)', border: '1px solid rgba(220,38,38,0.25)', borderRadius: 10, color: '#f87171', fontSize: 14 }}>
              {error}
            </div>
          </div>
        )}

        {/* Tab content */}
        {!loading && !error && summary && (
          <div style={{ flex: 1, padding: 28, overflowY: 'auto' }}>
            {activeTab === 'overview' && (
              <AdminOverviewTab summary={summary} intelligence={intelligence} />
            )}
            {activeTab === 'intelligence' && (
              <AdminIntelligenceTab
                intelligence={intelligence}
                websiteId={websiteId ?? null}
                onRefreshIntelligence={async () => { if (websiteId) setIntelligence(await getIntelligence(websiteId)); }}
                onResumePipeline={async () => {}}
              />
            )}
            {activeTab === 'entities' && <AdminEntitiesTab intelligence={intelligence} />}
            {activeTab === 'topics' && (
              <AdminTopicsTab topics={topics} websiteId={websiteId ?? null} onRefresh={async () => { if (websiteId) setTopics(await getTopics(websiteId)); }} />
            )}
            {activeTab === 'authority' && (
              <AdminAuthorityTab authority={authority} phase3HasData={phase3HasData} phase3Loading={phase3Loading} onRunPhase3={handleRunPhase3} onRefresh={async () => { if (websiteId) setAuthority(await getAuthorityScores(websiteId)); }} />
            )}
            {activeTab === 'gaps' && (
              <AdminGapsTab contentGaps={contentGaps} phase3HasData={phase3HasData} phase3Loading={phase3Loading} gapFilter={gapFilter} onFilterChange={partial => setGapFilter(f => ({ ...f, ...partial }))} onRunPhase3={handleRunPhase3} onRefresh={async () => { if (websiteId) setContentGaps(await getContentGaps(websiteId)); }} websiteId={websiteId ?? null} />
            )}
            {activeTab === 'links' && (
              <AdminLinksTab linkSuggestions={linkSuggestions} phase3HasData={phase3HasData} phase3Loading={phase3Loading} onRunPhase3={handleRunPhase3} onRefresh={async () => { if (websiteId) setLinkSuggestions(await getLinkSuggestions(websiteId)); }} websiteId={websiteId ?? null} />
            )}
            {activeTab === 'strategy' && (
              <AdminStrategyTab strategy={strategy} phase3HasData={phase3HasData} phase3Loading={phase3Loading} onRunPhase3={handleRunPhase3} onRefresh={async () => { if (websiteId) setStrategy(await getSeoStrategy(websiteId)); }} websiteId={websiteId ?? null} />
            )}
            {activeTab === 'plan' && (
              <AdminPlanTab contentPlan={contentPlan} phase3HasData={phase3HasData} phase3Loading={phase3Loading} onRunPhase3={handleRunPhase3} onRefresh={async () => { if (websiteId) setContentPlan(await getContentPlan(websiteId)); }} websiteId={websiteId ?? null} />
            )}
            {activeTab === 'audit' && (
              <AdminAuditTab seoAudit={seoAudit} auditRunning={auditRunning} websiteId={websiteId ?? null} error={error} onRunAudit={handleRunAudit} onRefreshAudit={async () => { if (websiteId) { const d = await getSeoAudit(websiteId); if (d) setSeoAudit(d); } }} />
            )}
          </div>
        )}
      </main>
    </div>
  );
}
