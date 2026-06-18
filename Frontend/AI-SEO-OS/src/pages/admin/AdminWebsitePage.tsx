import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { LogoLoader } from '../../components/LogoLoader';
import {
  getAdminWebsiteOverview, adminRecrawl, type AdminWebsiteOverview,
} from '../../lib/adminApi';

import {
  DashboardShell,
  SidebarStatusRow,
  SidebarButton,
  TopbarStatStrip,
  ThemeToggle,
  shellTheme as T,
  type SidebarTab,
} from '../../components/shell';

import {
  InspectorOverview, InspectorPages, InspectorEntities, InspectorTopics,
  InspectorAuthority, InspectorGaps, InspectorStrategy, InspectorLinks,
  InspectorAiReadiness, InspectorAiVisibility, InspectorArticles,
  InspectorCalendar, InspectorRestructures, InspectorGsc,
} from '../../components/admin/inspector/InspectorTabs';

type ActiveTab =
  | 'overview' | 'ai_readiness' | 'ai_visibility' | 'articles' | 'calendar'
  | 'restructures' | 'pages' | 'entities' | 'topics' | 'authority'
  | 'gaps' | 'strategy' | 'links' | 'gsc';

const TAB_TITLES: Record<ActiveTab, string> = {
  overview: 'Overview',
  ai_readiness: 'AI Readiness (AEO Audit)',
  ai_visibility: 'AI Visibility',
  articles: 'Generated Articles',
  calendar: 'Content Calendar',
  restructures: 'Page Restructures',
  pages: 'Crawled Pages',
  entities: 'Entities',
  topics: 'Topics',
  authority: 'Authority',
  gaps: 'Content Gaps',
  strategy: 'Strategy',
  links: 'Internal Links',
  gsc: 'Search Console',
};

export default function AdminWebsitePage() {
  const { id: websiteId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { handleAdminLogout } = useAdminAuth();

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<AdminWebsiteOverview | null>(null);

  const [recrawling, setRecrawling] = useState(false);
  const [recrawlMsg, setRecrawlMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!websiteId) return;
    setLoading(true);
    getAdminWebsiteOverview(websiteId)
      .then(setOverview)
      .catch(err => {
        if (err instanceof Error && err.message === 'UNAUTHORIZED') {
          handleAdminLogout();
          navigate('/admin', { replace: true });
        } else {
          setError('Failed to load website data');
        }
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [websiteId]);

  const handleRecrawl = async () => {
    if (!websiteId || recrawling) return;
    setRecrawling(true);
    setRecrawlMsg(null);
    try {
      const res = await adminRecrawl(websiteId);
      setRecrawlMsg(res.message || 'Re-crawl dispatched.');
    } catch (err) {
      setRecrawlMsg(err instanceof Error ? err.message : 'Re-crawl failed');
    } finally {
      setRecrawling(false);
    }
  };

  const counts = overview?.counts ?? {};
  const TABS: Array<{ key: ActiveTab; label: string; badge?: number }> = [
    { key: 'overview',      label: 'Overview' },
    { key: 'ai_readiness',  label: 'AI Readiness',   badge: counts.eeat_scores },
    { key: 'ai_visibility', label: 'AI Visibility',  badge: counts.ai_visibility_runs },
    { key: 'articles',      label: 'Generated Articles', badge: counts.article_drafts },
    { key: 'calendar',      label: 'Content Calendar',   badge: counts.content_calendar_items },
    { key: 'restructures',  label: 'Page Restructures',  badge: counts.page_restructures },
    { key: 'pages',         label: 'Crawled Pages',  badge: counts.pages },
    { key: 'entities',      label: 'Entities',       badge: counts.entities },
    { key: 'topics',        label: 'Topics',         badge: counts.topics },
    { key: 'authority',     label: 'Authority',      badge: counts.authority_scores },
    { key: 'gaps',          label: 'Content Gaps',   badge: counts.content_gaps },
    { key: 'strategy',      label: 'Strategy',       badge: counts.seo_recommendations },
    { key: 'links',         label: 'Internal Links', badge: counts.internal_link_suggestions },
    { key: 'gsc',           label: 'Search Console', badge: counts.gsc_keyword_snapshots },
  ];

  const website = overview?.website;
  const domain = website ? String(website.domain ?? '') : '';
  const rootUrl = website ? String(website.root_url ?? '') : '';

  const websiteInfo = loading ? (
    <LogoLoader inline size={20} label="Loading…" />
  ) : website ? (
    <>
      <div style={{ fontSize: 14, fontWeight: 700, color: T.textStrong, marginBottom: 4, wordBreak: 'break-all', lineHeight: 1.3 }}>
        {domain}
      </div>
      <a href={rootUrl} target="_blank" rel="noreferrer"
        style={{ fontSize: 11, color: T.greenFaded, textDecoration: 'none', wordBreak: 'break-all' }}>
        {rootUrl}
      </a>
    </>
  ) : (
    <div style={{ fontSize: 13, color: T.textMuted }}>—</div>
  );

  const pipelineStatus = (
    <>
      <SidebarStatusRow label="Pages"    done={(counts.pages ?? 0) > 0} value={counts.pages ? `${counts.pages}` : null} />
      <SidebarStatusRow label="Analyzed" done={!!overview?.business_understanding} />
      <SidebarStatusRow label="Authority" done={(counts.authority_scores ?? 0) > 0} value={counts.authority_scores ? `${counts.authority_scores} topics` : null} />
      <SidebarStatusRow label="Articles" done={(counts.article_drafts ?? 0) > 0} value={counts.article_drafts ? `${counts.article_drafts}` : null} />
    </>
  );

  const footer = (
    <>
      <SidebarButton onClick={() => navigate('/admin/dashboard')}>All Websites</SidebarButton>
      <SidebarButton emphasis="subtle" onClick={() => { handleAdminLogout(); navigate('/admin', { replace: true }); }}>
        Sign out
      </SidebarButton>
    </>
  );

  const breadcrumb = [
    { label: 'Websites', onClick: () => navigate('/admin/dashboard') },
    { label: domain || '…' },
    { label: TAB_TITLES[activeTab] },
  ];

  const topbarRight = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      {recrawlMsg && (
        <span style={{ fontSize: 11, color: T.greenFaded, maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {recrawlMsg}
        </span>
      )}
      {website && (
        <button
          onClick={handleRecrawl}
          disabled={recrawling}
          title="Re-crawl + re-run the full pipeline (no limits)"
          style={{
            fontSize: 12, fontWeight: 600, padding: '6px 12px', borderRadius: 8,
            cursor: recrawling ? 'default' : 'pointer',
            background: T.green, color: 'var(--on-green)', border: 'none',
            opacity: recrawling ? 0.6 : 1,
          }}
        >
          {recrawling ? 'Dispatching…' : '↻ Re-crawl'}
        </button>
      )}
      {overview && (
        <TopbarStatStrip stats={[
          { label: 'Pages',    value: counts.pages ?? 0 },
          { label: 'Articles', value: counts.article_drafts ?? 0 },
          { label: 'AIV runs', value: counts.ai_visibility_runs ?? 0 },
        ]} />
      )}
      <ThemeToggle />
    </div>
  );

  return (
    <DashboardShell
      brand="OPSYRA"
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
      {overview && activeTab === 'overview' && <InspectorOverview data={overview} />}
      {websiteId && activeTab === 'ai_readiness'  && <InspectorAiReadiness websiteId={websiteId} />}
      {websiteId && activeTab === 'ai_visibility' && <InspectorAiVisibility websiteId={websiteId} />}
      {websiteId && activeTab === 'articles'      && <InspectorArticles websiteId={websiteId} />}
      {websiteId && activeTab === 'calendar'      && <InspectorCalendar websiteId={websiteId} />}
      {websiteId && activeTab === 'restructures'  && <InspectorRestructures websiteId={websiteId} />}
      {websiteId && activeTab === 'pages'         && <InspectorPages websiteId={websiteId} />}
      {websiteId && activeTab === 'entities'      && <InspectorEntities websiteId={websiteId} />}
      {websiteId && activeTab === 'topics'        && <InspectorTopics websiteId={websiteId} />}
      {websiteId && activeTab === 'authority'     && <InspectorAuthority websiteId={websiteId} />}
      {websiteId && activeTab === 'gaps'          && <InspectorGaps websiteId={websiteId} />}
      {websiteId && activeTab === 'strategy'      && <InspectorStrategy websiteId={websiteId} />}
      {websiteId && activeTab === 'links'         && <InspectorLinks websiteId={websiteId} />}
      {websiteId && activeTab === 'gsc'           && <InspectorGsc websiteId={websiteId} />}
    </DashboardShell>
  );
}
