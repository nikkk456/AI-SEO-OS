import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { sleep } from '../../lib/utils';
import type {
  WebsiteSummary, IntelligenceData, TopicsData,
  AuthorityData, ContentGapsData, LinkSuggestionsData,
  SeoStrategyData, ContentPlanData,
} from '../../lib/api';
import {
  getWebsiteSummary, getIntelligence, getTopics,
  getAuthorityScores, getContentGaps, getLinkSuggestions,
  getSeoStrategy, getContentPlan, runPhase3,
} from '../../lib/api';

import {
  DashboardShell,
  SidebarStatusRow,
  SidebarButton,
  TopbarStatStrip,
  ThemeToggle,
  shellTheme as T,
  type SidebarTab,
} from '../../components/shell';

import { AdminOverviewTab }     from '../../components/admin/tabs/AdminOverviewTab';
import { AdminIntelligenceTab } from '../../components/admin/tabs/AdminIntelligenceTab';
import { AdminEntitiesTab }     from '../../components/admin/tabs/AdminEntitiesTab';
import { AdminTopicsTab }       from '../../components/admin/tabs/AdminTopicsTab';
import { AdminAuthorityTab }    from '../../components/admin/tabs/AdminAuthorityTab';
import { AdminGapsTab }         from '../../components/admin/tabs/AdminGapsTab';
import { AdminLinksTab }        from '../../components/admin/tabs/AdminLinksTab';
import { AdminStrategyTab }     from '../../components/admin/tabs/AdminStrategyTab';
import { AdminPlanTab }         from '../../components/admin/tabs/AdminPlanTab';

type ActiveTab = 'overview' | 'intelligence' | 'entities' | 'topics' | 'authority' | 'gaps' | 'links' | 'strategy' | 'plan';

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
  const [phase3Loading, setPhase3Loading] = useState(false);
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
    ]).then(([s, i, t, auth, gaps, links, strat, plan]) => {
      if (s.status === 'fulfilled') setSummary(s.value);
      if (i.status === 'fulfilled') setIntelligence(i.value);
      if (t.status === 'fulfilled') setTopics(t.value);
      if (auth.status === 'fulfilled') setAuthority(auth.value);
      if (gaps.status === 'fulfilled') setContentGaps(gaps.value);
      if (links.status === 'fulfilled') setLinkSuggestions(links.value);
      if (strat.status === 'fulfilled') setStrategy(strat.value);
      if (plan.status === 'fulfilled') setContentPlan(plan.value);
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
  };

  // Sidebar: website info block (shown after summary loads)
  const websiteInfo = loading ? (
    <div style={{ fontSize: 13, color: T.textFaint }}>Loading…</div>
  ) : summary ? (
    <>
      <div style={{ fontSize: 14, fontWeight: 700, color: T.textStrong, marginBottom: 4, wordBreak: 'break-all', lineHeight: 1.3 }}>
        {summary.website.domain}
      </div>
      <a href={summary.website.root_url} target="_blank" rel="noreferrer"
        style={{ fontSize: 11, color: T.greenFaded, textDecoration: 'none', wordBreak: 'break-all' }}>
        {summary.website.root_url}
      </a>
    </>
  ) : (
    <div style={{ fontSize: 13, color: T.textMuted }}>—</div>
  );

  // Sidebar: pipeline status rows
  const pipelineStatus = (
    <>
      <SidebarStatusRow label="Crawled"  done={!!summary} value={summary ? `${summary.summary.total_pages} pages` : null} />
      <SidebarStatusRow label="Analyzed" done={!!intelligence?.analysis_ready} />
      <SidebarStatusRow label="Phase 3"  done={phase3HasData} value={authority?.topics_scored ? `${authority.topics_scored} topics` : null} />
    </>
  );

  // Sidebar footer: back + sign out
  const footer = (
    <>
      <SidebarButton onClick={() => navigate('/admin/dashboard')}>All Websites</SidebarButton>
      <SidebarButton emphasis="subtle" onClick={() => { handleAdminLogout(); navigate('/admin', { replace: true }); }}>
        Sign out
      </SidebarButton>
    </>
  );

  // Topbar: breadcrumb + quick stats
  const breadcrumb = [
    { label: 'Websites', onClick: () => navigate('/admin/dashboard') },
    { label: summary?.website.domain ?? '…' },
    { label: TAB_TITLES[activeTab] },
  ];

  const topbarRight = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
      {summary && (
        <TopbarStatStrip stats={[
          { label: 'Pages',    value: summary.summary.total_pages },
          { label: 'Words',    value: `${(summary.summary.total_words / 1000).toFixed(0)}k` },
          { label: 'Entities', value: intelligence?.entity_count ?? '—' },
        ]} />
      )}
      <ThemeToggle />
    </div>
  );

  return (
    <DashboardShell
      brand="AI SEO OS"
      brandSubtitle="Admin Panel"
      websiteInfo={websiteInfo}
      pipelineStatus={pipelineStatus}
      tabs={TABS as ReadonlyArray<SidebarTab<ActiveTab>>}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      footer={footer}
      breadcrumb={breadcrumb}
      topbarRight={topbarRight}
      loading={loading}
      loadingMessage="Loading website data…"
      error={error}
    >
      {summary && activeTab === 'overview' && (
        <AdminOverviewTab summary={summary} intelligence={intelligence} />
      )}
      {summary && activeTab === 'intelligence' && (
        <AdminIntelligenceTab
          intelligence={intelligence}
          websiteId={websiteId ?? null}
          onRefreshIntelligence={async () => { if (websiteId) setIntelligence(await getIntelligence(websiteId)); }}
          onResumePipeline={async () => {}}
        />
      )}
      {summary && activeTab === 'entities' && <AdminEntitiesTab intelligence={intelligence} />}
      {summary && activeTab === 'topics' && (
        <AdminTopicsTab topics={topics} websiteId={websiteId ?? null} onRefresh={async () => { if (websiteId) setTopics(await getTopics(websiteId)); }} />
      )}
      {summary && activeTab === 'authority' && (
        <AdminAuthorityTab authority={authority} phase3HasData={phase3HasData} phase3Loading={phase3Loading} onRunPhase3={handleRunPhase3} onRefresh={async () => { if (websiteId) setAuthority(await getAuthorityScores(websiteId)); }} />
      )}
      {summary && activeTab === 'gaps' && (
        <AdminGapsTab contentGaps={contentGaps} phase3HasData={phase3HasData} phase3Loading={phase3Loading} gapFilter={gapFilter} onFilterChange={partial => setGapFilter(f => ({ ...f, ...partial }))} onRunPhase3={handleRunPhase3} onRefresh={async () => { if (websiteId) setContentGaps(await getContentGaps(websiteId)); }} websiteId={websiteId ?? null} />
      )}
      {summary && activeTab === 'links' && (
        <AdminLinksTab linkSuggestions={linkSuggestions} phase3HasData={phase3HasData} phase3Loading={phase3Loading} onRunPhase3={handleRunPhase3} onRefresh={async () => { if (websiteId) setLinkSuggestions(await getLinkSuggestions(websiteId)); }} websiteId={websiteId ?? null} />
      )}
      {summary && activeTab === 'strategy' && (
        <AdminStrategyTab strategy={strategy} phase3HasData={phase3HasData} phase3Loading={phase3Loading} onRunPhase3={handleRunPhase3} onRefresh={async () => { if (websiteId) setStrategy(await getSeoStrategy(websiteId)); }} websiteId={websiteId ?? null} />
      )}
      {summary && activeTab === 'plan' && (
        <AdminPlanTab contentPlan={contentPlan} phase3HasData={phase3HasData} phase3Loading={phase3Loading} onRunPhase3={handleRunPhase3} onRefresh={async () => { if (websiteId) setContentPlan(await getContentPlan(websiteId)); }} websiteId={websiteId ?? null} />
      )}
    </DashboardShell>
  );
}
