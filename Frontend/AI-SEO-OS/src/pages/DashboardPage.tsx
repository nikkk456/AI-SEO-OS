import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { sleep } from '../lib/utils';
import type {
  WebsiteSummary, IntelligenceData, TopicsData,
  AuthorityData, ContentGapsData, LinkSuggestionsData,
  SeoStrategyData, ContentPlanData, SeoAuditData,
} from '../lib/api';
import {
  submitWebsite, getCrawlJobs, getWebsiteSummary, getIntelligence,
  getTopics, resumePipeline,
  getAuthorityScores, getContentGaps, getLinkSuggestions, getSeoStrategy,
  getContentPlan, runPhase3,
  getMe, runSeoAudit, getSeoAudit,
} from '../lib/api';

import { OverviewTab }     from '../components/dashboard/tabs/OverviewTab';
import { IntelligenceTab } from '../components/dashboard/tabs/IntelligenceTab';
import { EntitiesTab }     from '../components/dashboard/tabs/EntitiesTab';
import { TopicsTab }       from '../components/dashboard/tabs/TopicsTab';
import { AuthorityTab }    from '../components/dashboard/tabs/AuthorityTab';
import { GapsTab }         from '../components/dashboard/tabs/GapsTab';
import { LinksTab }        from '../components/dashboard/tabs/LinksTab';
import { StrategyTab }     from '../components/dashboard/tabs/StrategyTab';
import { PlanTab }         from '../components/dashboard/tabs/PlanTab';
import { AuditTab }        from '../components/dashboard/tabs/AuditTab';

type AppState = 'idle' | 'submitting' | 'crawling' | 'classifying' | 'extracting' | 'analyzing' | 'done' | 'error';
type ActiveTab = 'overview' | 'intelligence' | 'entities' | 'topics' | 'authority' | 'gaps' | 'links' | 'strategy' | 'plan' | 'audit';

export default function DashboardPage() {
  const navigate = useNavigate();
  const { currentUser, handleLogout } = useAuth();

  const [url, setUrl] = useState('');
  const [state, setState] = useState<AppState>('idle');
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [websiteId, setWebsiteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');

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
  const isProcessing = state !== 'idle' && state !== 'done' && state !== 'error';

  // Restore session data on mount
  useEffect(() => {
    getMe()
      .then(({ website_id }) => {
        if (!website_id) return;
        setWebsiteId(website_id);
        Promise.allSettled([
          getWebsiteSummary(website_id),
          getIntelligence(website_id),
          getTopics(website_id),
        ]).then(([s, i, t]) => {
          if (s.status === 'fulfilled') setSummary(s.value);
          if (i.status === 'fulfilled') {
            setIntelligence(i.value);
            if (i.value.analysis_ready) setState('done');
          }
          if (t.status === 'fulfilled') setTopics(t.value);
        });
        loadPhase3Data(website_id);
        getSeoAudit(website_id).then(d => { if (d) setSeoAudit(d); }).catch(() => {});
        setState('done');
        setActiveTab('intelligence');
      })
      .catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadPhase3Data = async (wId: string) => {
    try {
      const [auth, gaps, links, strat, plan] = await Promise.allSettled([
        getAuthorityScores(wId),
        getContentGaps(wId),
        getLinkSuggestions(wId),
        getSeoStrategy(wId),
        getContentPlan(wId),
      ]);
      if (auth.status === 'fulfilled') setAuthority(auth.value);
      if (gaps.status === 'fulfilled') setContentGaps(gaps.value);
      if (links.status === 'fulfilled') setLinkSuggestions(links.value);
      if (strat.status === 'fulfilled') setStrategy(strat.value);
      if (plan.status === 'fulfilled') setContentPlan(plan.value);
    } catch (_) { /* silent */ }
  };

  const pollCrawlStatus = async (wId: string, jobId: string): Promise<void> => {
    await sleep(3000);
    for (;;) {
      const jobs = await getCrawlJobs(wId);
      const targetJob = jobs.find(j => j.id === jobId);
      if (targetJob) {
        const crawled = targetJob.total_pages_crawled || 0;
        const found = targetJob.total_pages_found || 0;
        setProgress(found > 0 ? Math.min(10 + (crawled / Math.max(found, 1)) * 60, 70) : 15);
        setStatusText(`Crawling... ${crawled} pages crawled${found > 0 ? ` / ${found} found` : ''}`);
        const status = (targetJob.status || '').toLowerCase();
        if (status === 'completed') return;
        if (status === 'failed') throw new Error('Crawl job failed');
      }
      await sleep(4000);
    }
  };

  const pollIntelligence = async (wId: string): Promise<IntelligenceData> => {
    for (let attempt = 0; attempt < 60; attempt++) {
      await sleep(5000);
      const intel = await getIntelligence(wId);
      if (intel.analysis_ready) return intel;
      const dots = '.'.repeat((attempt % 3) + 1);
      setStatusText(`AI analysis running${dots} (chunks: ${intel.chunks.total}, entities: ${intel.entity_count})`);
    }
    return await getIntelligence(wId);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setError(null);
    setSummary(null); setIntelligence(null); setTopics(null);
    setAuthority(null); setContentGaps(null); setLinkSuggestions(null);
    setStrategy(null); setContentPlan(null);
    setState('submitting'); setProgress(5);
    setStatusText('Submitting website for crawling...');
    try {
      let targetUrl = url.trim();
      if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) targetUrl = 'https://' + targetUrl;
      const submitRes = await submitWebsite(targetUrl);
      const wId = submitRes.website.id;
      const crawlJobId = submitRes.crawl_job.id;
      setWebsiteId(wId);
      setState('crawling'); setProgress(10);
      setStatusText('Crawling in progress... This may take a few minutes.');
      if ((submitRes.crawl_job.status || '').toLowerCase() !== 'completed') {
        await pollCrawlStatus(wId, crawlJobId);
      }
      setState('classifying'); setProgress(72);
      setStatusText('Running pipeline steps...');
      const resumeRes = await resumePipeline(wId);
      setProgress(85); setStatusText('Loading crawl summary...');
      const summaryData = await getWebsiteSummary(wId);
      setSummary(summaryData);
      if (resumeRes.analysis_queued || resumeRes.steps_run.includes('analyze')) {
        setState('analyzing'); setProgress(88);
        setStatusText('AI analysis in progress — chunking, embeddings, entity extraction...');
        const intel = await pollIntelligence(wId);
        setIntelligence(intel);
      } else {
        setIntelligence(await getIntelligence(wId));
      }
      try { setTopics(await getTopics(wId)); } catch (_) { /* non-fatal */ }
      setState('done'); setProgress(100); setStatusText('Complete!');
      setActiveTab('intelligence');
      loadPhase3Data(wId);
    } catch (err) {
      setState('error');
      setError(err instanceof Error ? err.message : 'Unknown error');
      setStatusText('');
    }
  };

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
          await loadPhase3Data(websiteId);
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
    } catch (e) { setError(e instanceof Error ? e.message : 'Audit failed'); }
    finally { setAuditRunning(false); }
  };

  const handleLogoutClick = () => {
    handleLogout();
    navigate('/');
  };

  const handleReset = () => {
    setUrl(''); setState('idle'); setProgress(0); setStatusText('');
    setWebsiteId(null); setSummary(null); setIntelligence(null); setTopics(null);
    setError(null); setActiveTab('overview');
    setAuthority(null); setContentGaps(null); setLinkSuggestions(null);
    setStrategy(null); setContentPlan(null); setSeoAudit(null); setAuditRunning(false);
  };

  const TABS: Array<{ key: ActiveTab; label: string; badge?: number }> = [
    { key: 'overview',     label: '📊 Overview' },
    { key: 'intelligence', label: '🧠 Intelligence' },
    { key: 'entities',     label: '🏷️ Entities',   badge: intelligence?.entity_count },
    { key: 'topics',       label: '🗂️ Topics',     badge: topics?.total_topics },
    { key: 'authority',    label: '📈 Authority',   badge: authority?.topics_scored },
    { key: 'gaps',         label: '🕳️ Gaps',       badge: contentGaps?.total_gaps },
    { key: 'links',        label: '🔗 Links',       badge: linkSuggestions?.total_suggestions },
    { key: 'strategy',     label: '🎯 Strategy',    badge: strategy?.total_recommendations },
    { key: 'plan',         label: '📅 Plan',        badge: contentPlan?.total_items },
    { key: 'audit',        label: '🔍 SEO Audit',   badge: seoAudit?.pages_audited },
  ];

  const pipelineOrder: AppState[] = ['submitting', 'crawling', 'classifying', 'extracting', 'analyzing'];
  const PIPELINE_STEPS = [
    { id: 'submitted',   label: 'Website Registered',     desc: 'Account created and crawl queued' },
    { id: 'crawling',    label: 'Crawling Pages',          desc: statusText || 'Discovering and downloading pages...' },
    { id: 'processing',  label: 'Processing Content',      desc: 'Classifying, extracting, intent analysis...' },
    { id: 'analysis',    label: 'AI Analysis',             desc: 'Embeddings, entities, topic mapping...' },
    { id: 'strategy',    label: 'SEO Strategy Generation', desc: 'Authority scoring, gap detection, content plan...' },
  ];
  const getStepStatus = (stepId: string): 'done' | 'active' | 'pending' => {
    if (state === 'done') {
      if (stepId === 'strategy') return phase3HasData ? 'done' : (phase3Loading ? 'active' : 'pending');
      return 'done';
    }
    const stateIdx = pipelineOrder.indexOf(state);
    if (stepId === 'submitted')  return stateIdx >= 0 ? 'done' : 'pending';
    if (stepId === 'crawling')   return stateIdx > 1 ? 'done' : stateIdx === 1 ? 'active' : 'pending';
    if (stepId === 'processing') return stateIdx > 2 ? 'done' : (stateIdx === 2 || stateIdx === 3) ? 'active' : 'pending';
    if (stepId === 'analysis')   return stateIdx === 4 ? 'active' : stateIdx > 4 ? 'done' : 'pending';
    if (stepId === 'strategy')   return phase3Loading ? 'active' : phase3HasData ? 'done' : 'pending';
    return 'pending';
  };

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto', padding: '32px 24px', fontFamily: 'system-ui, sans-serif' }}>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 32 }}>
        <div>
          <h1 style={{ margin: '0 0 4px', fontSize: 24, fontWeight: 700, color: '#1e293b' }}>AI SEO Operating System</h1>
          {currentUser && (
            <p style={{ margin: 0, color: '#64748b', fontSize: 14 }}>
              {currentUser.company_name} · {currentUser.email}
            </p>
          )}
        </div>
        <button onClick={handleLogoutClick}
          style={{ padding: '7px 16px', fontSize: 13, backgroundColor: 'transparent', color: '#64748b', border: '1px solid #e2e8f0', borderRadius: 7, cursor: 'pointer' }}>
          Sign out
        </button>
      </div>

      {/* URL Submit form (idle state) */}
      {state === 'idle' && (
        <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 10, marginBottom: 32 }}>
          <input
            type="text" value={url} onChange={e => setUrl(e.target.value)}
            placeholder="https://yourwebsite.com"
            style={{ flex: 1, padding: '12px 16px', fontSize: 15, border: '1px solid #e2e8f0', borderRadius: 8, outline: 'none' }}
          />
          <button type="submit"
            style={{ padding: '12px 24px', fontSize: 15, fontWeight: 600, backgroundColor: '#2563eb', color: 'white', border: 'none', borderRadius: 8, cursor: 'pointer' }}>
            Analyse
          </button>
        </form>
      )}

      {/* Pipeline Progress */}
      {isProcessing && (
        <div style={{ marginBottom: 32, padding: '20px 24px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <span style={{ fontSize: 14, fontWeight: 600, color: '#1e293b' }}>Pipeline Running</span>
            <span style={{ fontSize: 13, color: '#64748b' }}>{Math.round(progress)}%</span>
          </div>
          <div style={{ width: '100%', height: 6, backgroundColor: '#e2e8f0', borderRadius: 99, marginBottom: 20 }}>
            <div style={{ width: `${progress}%`, height: '100%', backgroundColor: state === 'analyzing' ? '#7c3aed' : '#2563eb', borderRadius: 99, transition: 'width 0.5s ease' }} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {PIPELINE_STEPS.map(step => {
              const status = getStepStatus(step.id);
              return (
                <div key={step.id} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{
                    width: 28, height: 28, borderRadius: '50%', flexShrink: 0,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700,
                    backgroundColor: status === 'done' ? '#dcfce7' : status === 'active' ? '#dbeafe' : '#f1f5f9',
                    color: status === 'done' ? '#15803d' : status === 'active' ? '#2563eb' : '#94a3b8',
                    border: `2px solid ${status === 'done' ? '#86efac' : status === 'active' ? '#93c5fd' : '#e2e8f0'}`,
                  }}>
                    {status === 'done' ? '✓' : status === 'active' ? '⟳' : '·'}
                  </div>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: status === 'pending' ? '#94a3b8' : '#1e293b' }}>{step.label}</div>
                    {status === 'active' && <div style={{ fontSize: 11, color: '#64748b', marginTop: 1 }}>{step.desc}</div>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Error */}
      {state === 'error' && (
        <div style={{ padding: 16, backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, marginBottom: 24 }}>
          <strong style={{ color: '#dc2626' }}>Error: </strong>{error}
          <button onClick={handleReset} style={{ marginLeft: 12, fontSize: 13, color: '#2563eb', background: 'none', border: 'none', cursor: 'pointer' }}>
            Try again
          </button>
        </div>
      )}

      {/* Dashboard */}
      {state === 'done' && summary && (
        <div>
          {/* Website header */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, padding: '16px 20px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10 }}>
            <div>
              <h2 style={{ margin: '0 0 4px', fontSize: 20 }}>{summary.website.domain}</h2>
              <a href={summary.website.root_url} target="_blank" rel="noreferrer" style={{ fontSize: 13, color: '#2563eb' }}>
                {summary.website.root_url}
              </a>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {intelligence?.analysis_ready && (
                <div style={{ padding: '6px 14px', backgroundColor: '#dcfce7', border: '1px solid #86efac', borderRadius: 99, fontSize: 13, fontWeight: 600, color: '#15803d' }}>
                  ✓ Phase 2 Complete
                </div>
              )}
              {phase3HasData && (
                <div style={{ padding: '6px 14px', backgroundColor: '#ede9fe', border: '1px solid #c4b5fd', borderRadius: 99, fontSize: 13, fontWeight: 600, color: '#7c3aed' }}>
                  ✓ Phase 3 Complete
                </div>
              )}
              <button onClick={handleReset}
                style={{ padding: '6px 14px', fontSize: 13, backgroundColor: 'transparent', color: '#64748b', border: '1px solid #e2e8f0', borderRadius: 7, cursor: 'pointer' }}>
                New analysis
              </button>
            </div>
          </div>

          {/* Tab Navigation */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 0, marginBottom: 24, borderBottom: '2px solid #e2e8f0' }}>
            {TABS.map(({ key, label, badge }) => (
              <button key={key} onClick={() => setActiveTab(key)}
                style={{
                  padding: '10px 18px', fontSize: 13, fontWeight: 500,
                  background: 'none', border: 'none', cursor: 'pointer',
                  borderBottom: activeTab === key ? '2px solid #2563eb' : '2px solid transparent',
                  color: activeTab === key ? '#2563eb' : '#64748b',
                  marginBottom: -2, whiteSpace: 'nowrap',
                }}
              >
                {label}
                {badge != null && badge > 0 && (
                  <span style={{
                    marginLeft: 5, padding: '1px 6px',
                    backgroundColor: activeTab === key ? '#dbeafe' : '#f1f5f9',
                    color: activeTab === key ? '#1d4ed8' : '#475569',
                    borderRadius: 99, fontSize: 11, fontWeight: 600,
                  }}>{badge}</span>
                )}
              </button>
            ))}
          </div>

          {/* Tab content */}
          {activeTab === 'overview' && (
            <OverviewTab summary={summary} intelligence={intelligence} />
          )}
          {activeTab === 'intelligence' && (
            <IntelligenceTab
              intelligence={intelligence}
              websiteId={websiteId}
              onRefreshIntelligence={async () => { if (websiteId) setIntelligence(await getIntelligence(websiteId)); }}
              onResumePipeline={async () => {
                if (!websiteId) return;
                try {
                  setState('analyzing'); setStatusText('Resuming...');
                  await resumePipeline(websiteId);
                  setIntelligence(await pollIntelligence(websiteId));
                  setState('done'); setStatusText('Complete!');
                } catch (e) {
                  setState('error'); setError(e instanceof Error ? e.message : 'Resume failed');
                }
              }}
            />
          )}
          {activeTab === 'entities' && <EntitiesTab intelligence={intelligence} />}
          {activeTab === 'topics' && (
            <TopicsTab
              topics={topics}
              websiteId={websiteId}
              onRefresh={async () => { if (websiteId) setTopics(await getTopics(websiteId)); }}
            />
          )}
          {activeTab === 'authority' && (
            <AuthorityTab
              authority={authority}
              phase3HasData={phase3HasData}
              phase3Loading={phase3Loading}
              onRunPhase3={handleRunPhase3}
              onRefresh={() => websiteId && loadPhase3Data(websiteId)}
            />
          )}
          {activeTab === 'gaps' && (
            <GapsTab
              contentGaps={contentGaps}
              phase3HasData={phase3HasData}
              phase3Loading={phase3Loading}
              gapFilter={gapFilter}
              onFilterChange={partial => setGapFilter(f => ({ ...f, ...partial }))}
              onRunPhase3={handleRunPhase3}
              onRefresh={async () => { if (websiteId) setContentGaps(await getContentGaps(websiteId)); }}
              websiteId={websiteId}
            />
          )}
          {activeTab === 'links' && (
            <LinksTab
              linkSuggestions={linkSuggestions}
              phase3HasData={phase3HasData}
              phase3Loading={phase3Loading}
              onRunPhase3={handleRunPhase3}
              onRefresh={async () => { if (websiteId) setLinkSuggestions(await getLinkSuggestions(websiteId)); }}
              websiteId={websiteId}
            />
          )}
          {activeTab === 'strategy' && (
            <StrategyTab
              strategy={strategy}
              phase3HasData={phase3HasData}
              phase3Loading={phase3Loading}
              onRunPhase3={handleRunPhase3}
              onRefresh={async () => { if (websiteId) setStrategy(await getSeoStrategy(websiteId)); }}
              websiteId={websiteId}
            />
          )}
          {activeTab === 'plan' && (
            <PlanTab
              contentPlan={contentPlan}
              phase3HasData={phase3HasData}
              phase3Loading={phase3Loading}
              onRunPhase3={handleRunPhase3}
              onRefresh={async () => { if (websiteId) setContentPlan(await getContentPlan(websiteId)); }}
              websiteId={websiteId}
            />
          )}
          {activeTab === 'audit' && (
            <AuditTab
              seoAudit={seoAudit}
              auditRunning={auditRunning}
              websiteId={websiteId}
              error={error}
              onRunAudit={handleRunAudit}
              onRefreshAudit={async () => { if (websiteId) { const d = await getSeoAudit(websiteId); if (d) setSeoAudit(d); } }}
            />
          )}
        </div>
      )}
    </div>
  );
}
