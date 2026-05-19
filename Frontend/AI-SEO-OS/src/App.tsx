import { useState, useEffect } from 'react';
import LandingPage from './LandingPage';
import type {
  WebsiteSummary, IntelligenceData, TopicsData,
  AuthorityData, ContentGapsData, LinkSuggestionsData, SeoStrategyData, ContentPlanData,
  AuthUser,
} from './api';
import {
  submitWebsite, getCrawlJobs, getWebsiteSummary, getIntelligence,
  getTopics, resumePipeline,
  getAuthorityScores, getContentGaps, getLinkSuggestions, getSeoStrategy,
  getContentPlan, runPhase3,
  registerUser, loginUser, getMe, getToken,
} from './api';
import './App.css';

type AppState = 'idle' | 'submitting' | 'crawling' | 'classifying' | 'extracting' | 'analyzing' | 'done' | 'error';
type ActiveTab = 'overview' | 'intelligence' | 'entities' | 'topics' | 'authority' | 'gaps' | 'links' | 'strategy' | 'plan';

const ENTITY_COLORS: Record<string, { bg: string; border: string; text: string }> = {
  product:    { bg: '#eff6ff', border: '#bfdbfe', text: '#1d4ed8' },
  service:    { bg: '#f0fdf4', border: '#bbf7d0', text: '#15803d' },
  technology: { bg: '#faf5ff', border: '#e9d5ff', text: '#7e22ce' },
  brand:      { bg: '#fff7ed', border: '#fed7aa', text: '#c2410c' },
  pain_point: { bg: '#fef2f2', border: '#fecaca', text: '#b91c1c' },
  industry:   { bg: '#f0f9ff', border: '#bae6fd', text: '#0369a1' },
  feature:    { bg: '#fefce8', border: '#fef08a', text: '#854d0e' },
  competitor: { bg: '#fff1f2', border: '#fecdd3', text: '#be123c' },
  audience:   { bg: '#f0fdfa', border: '#99f6e4', text: '#0f766e' },
};

const PRIORITY_COLORS: Record<string, { bg: string; border: string; text: string }> = {
  critical: { bg: '#fef2f2', border: '#fecaca', text: '#b91c1c' },
  high:     { bg: '#fff7ed', border: '#fed7aa', text: '#c2410c' },
  medium:   { bg: '#fefce8', border: '#fef08a', text: '#854d0e' },
  low:      { bg: '#f8fafc', border: '#e2e8f0', text: '#64748b' },
};

const FUNNEL_COLORS: Record<string, { bg: string; border: string; text: string }> = {
  TOFU: { bg: '#f0f9ff', border: '#bae6fd', text: '#0369a1' },
  MOFU: { bg: '#faf5ff', border: '#e9d5ff', text: '#7e22ce' },
  BOFU: { bg: '#f0fdf4', border: '#bbf7d0', text: '#15803d' },
};

const GAP_TYPE_COLORS: Record<string, string> = {
  subtopic:     '#2563eb',
  funnel:       '#7c3aed',
  faq:          '#0891b2',
  entity:       '#b45309',
  thin_cluster: '#64748b',
};

const REC_TYPE_COLORS: Record<string, string> = {
  content_gap:   '#2563eb',
  internal_link: '#0891b2',
  authority:     '#7c3aed',
  refresh:       '#b45309',
  funnel:        '#15803d',
  news_driven:   '#0ea5e9',
  event_driven:  '#8b5cf6',
};

function App() {
  // Auth state
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('aiseo_token'));
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authView, setAuthView] = useState<'login' | 'register'>('login');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  // Register form fields
  const [regCompany, setRegCompany] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regUrl, setRegUrl] = useState('');
  // Login form fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  const [url, setUrl] = useState('');
  const [state, setState] = useState<AppState>('idle');
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [websiteIdState, setWebsiteIdState] = useState<string | null>(null);
  const [summary, setSummary] = useState<WebsiteSummary | null>(null);
  const [intelligence, setIntelligence] = useState<IntelligenceData | null>(null);
  const [topics, setTopics] = useState<TopicsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');

  // Phase 3 state
  const [authority, setAuthority] = useState<AuthorityData | null>(null);
  const [contentGaps, setContentGaps] = useState<ContentGapsData | null>(null);
  const [linkSuggestions, setLinkSuggestions] = useState<LinkSuggestionsData | null>(null);
  const [strategy, setStrategy] = useState<SeoStrategyData | null>(null);
  const [contentPlan, setContentPlan] = useState<ContentPlanData | null>(null);
  const [phase3Loading, setPhase3Loading] = useState(false);
  const [gapFilter, setGapFilter] = useState<{ priority: string; funnel: string; type: string }>({ priority: '', funnel: '', type: '' });
  const [showLanding, setShowLanding] = useState(true);

  // On app load: verify token and restore dashboard state
  useEffect(() => {
    const storedToken = getToken();
    if (!storedToken) { setAuthChecking(false); return; }
    getMe()
      .then(({ user, website_id }) => {
        setCurrentUser(user);
        if (website_id) {
          setWebsiteIdState(website_id);
          // Load all data silently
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
          setState('done');
          setActiveTab('intelligence');
        }
        setAuthChecking(false);
      })
      .catch(() => {
        // Token expired or invalid
        localStorage.removeItem('aiseo_token');
        setToken(null);
        setAuthChecking(false);
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      setWebsiteIdState(wId);
      localStorage.setItem('aiseo_website_id', wId);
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
        const intel = await getIntelligence(wId);
        setIntelligence(intel);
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

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await registerUser({ company_name: regCompany, email: regEmail, password: regPassword, website_url: regUrl });
      localStorage.setItem('aiseo_token', res.token);
      setToken(res.token);
      setCurrentUser(res.user);
      if (res.website_id) {
        setWebsiteIdState(res.website_id);
        if (res.already_crawled) {
          // Data already exists — load directly, no re-crawl needed
          const [s, i, t] = await Promise.allSettled([
            getWebsiteSummary(res.website_id),
            getIntelligence(res.website_id),
            getTopics(res.website_id),
          ]);
          if (s.status === 'fulfilled') setSummary(s.value);
          if (i.status === 'fulfilled') setIntelligence(i.value);
          if (t.status === 'fulfilled') setTopics(t.value);
          loadPhase3Data(res.website_id);
          setState('done');
          setActiveTab('intelligence');
        } else {
          setState('crawling');
          setProgress(10);
          setStatusText('Crawl started...');
          if (res.crawl_job_id) {
            pollPipelineAfterRegister(res.website_id, res.crawl_job_id);
          }
        }
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await loginUser({ email: loginEmail, password: loginPassword });
      localStorage.setItem('aiseo_token', res.token);
      setToken(res.token);
      setCurrentUser(res.user);
      if (res.website_id) {
        setWebsiteIdState(res.website_id);
        // Load existing data
        const [s, i, t] = await Promise.allSettled([
          getWebsiteSummary(res.website_id),
          getIntelligence(res.website_id),
          getTopics(res.website_id),
        ]);
        if (s.status === 'fulfilled') setSummary(s.value);
        if (i.status === 'fulfilled') setIntelligence(i.value);
        if (t.status === 'fulfilled') setTopics(t.value);
        loadPhase3Data(res.website_id);
        setState('done');
        setActiveTab('intelligence');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('aiseo_token');
    setToken(null);
    setCurrentUser(null);
    setShowLanding(true);
    handleReset();
  };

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

  const handleRunPhase3 = async () => {
    if (!websiteIdState) return;
    setPhase3Loading(true);
    try {
      await runPhase3(websiteIdState);
      // Poll authority scores as the leading indicator that Phase 3 completed
      for (let i = 0; i < 48; i++) {
        await sleep(8000);
        const auth = await getAuthorityScores(websiteIdState);
        if (auth.topics_scored > 0) {
          setAuthority(auth);
          // Load rest in parallel
          await loadPhase3Data(websiteIdState);
          break;
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Phase 3 failed');
    } finally {
      setPhase3Loading(false);
    }
  };

  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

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

  // Polls the pipeline after registration (no full handleSubmit flow needed)
  const pollPipelineAfterRegister = async (wId: string, crawlJobId: string) => {
    try {
      // Step 1: wait for crawl
      await pollCrawlStatus(wId, crawlJobId);
      setState('classifying');
      setProgress(72);
      setStatusText('Processing pages...');

      // Step 2: resume pipeline (classify + extract + analyze)
      const resumeRes = await resumePipeline(wId);
      const summaryData = await getWebsiteSummary(wId);
      setSummary(summaryData);
      setProgress(85);

      // Step 3: wait for analysis
      if (resumeRes.analysis_queued || resumeRes.steps_run.includes('analyze')) {
        setState('analyzing');
        setStatusText('AI analysis in progress...');
        const intel = await pollIntelligence(wId);
        setIntelligence(intel);
      } else {
        const intel = await getIntelligence(wId);
        setIntelligence(intel);
      }
      try { setTopics(await getTopics(wId)); } catch (_) { /* non-fatal */ }

      setState('done');
      setProgress(100);
      setStatusText('Complete!');
      setActiveTab('intelligence');
      loadPhase3Data(wId);
    } catch (err) {
      setState('error');
      setError(err instanceof Error ? err.message : 'Pipeline failed');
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

  const handleReset = () => {
    setUrl(''); setState('idle'); setProgress(0); setStatusText('');
    setWebsiteIdState(null); setSummary(null); setIntelligence(null);
    setTopics(null);
    setError(null); setActiveTab('overview');
    setAuthority(null); setContentGaps(null); setLinkSuggestions(null);
    setStrategy(null); setContentPlan(null);
  };

  const isProcessing = state !== 'idle' && state !== 'done' && state !== 'error';
  const phase3HasData = (authority?.topics_scored ?? 0) > 0;

  // Phase 3 empty state shared across all Phase 3 tabs
  const Phase3Empty = () => (
    <div style={{
      padding: 40, textAlign: 'center', backgroundColor: '#fafafa',
      border: '1px dashed #d1d5db', borderRadius: 10,
    }}>
      <div style={{ fontSize: 36, marginBottom: 12 }}>🚀</div>
      <h3 style={{ margin: '0 0 8px', fontSize: 18, color: '#1e293b' }}>Phase 3 Strategy Analysis</h3>
      <p style={{ color: '#64748b', margin: '0 0 20px', maxWidth: 420, marginLeft: 'auto', marginRight: 'auto' }}>
        Generate topical authority scores, content gaps, internal link opportunities,
        and a prioritised SEO action plan.
      </p>
      <button
        onClick={handleRunPhase3}
        disabled={phase3Loading}
        style={{
          padding: '12px 28px', fontSize: 15, fontWeight: 600,
          backgroundColor: phase3Loading ? '#94a3b8' : '#7c3aed',
          color: 'white', border: 'none', borderRadius: 8,
          cursor: phase3Loading ? 'not-allowed' : 'pointer',
        }}
      >
        {phase3Loading ? '⏳ Analysing… (may take 2–5 min)' : '▶ Run Phase 3 Analysis'}
      </button>
      {websiteIdState && phase3HasData && (
        <button
          onClick={() => loadPhase3Data(websiteIdState)}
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

  // -----------------------------------------------------------------------
  // Tab labels
  // -----------------------------------------------------------------------
  const TABS: Array<{ key: ActiveTab; label: string; badge?: number }> = [
    { key: 'overview',     label: '📊 Overview' },
    { key: 'intelligence', label: '🧠 Intelligence' },
    { key: 'entities',     label: '🏷️ Entities', badge: intelligence?.entity_count },
    { key: 'topics',       label: '🗂️ Topics',   badge: topics?.total_topics },
    { key: 'authority',    label: '📈 Authority', badge: authority?.topics_scored },
    { key: 'gaps',         label: '🕳️ Gaps',     badge: contentGaps?.total_gaps },
    { key: 'links',        label: '🔗 Links',    badge: linkSuggestions?.total_suggestions },
    { key: 'strategy',     label: '🎯 Strategy', badge: strategy?.total_recommendations },
    { key: 'plan',         label: '📅 Plan',     badge: contentPlan?.total_items },
  ];

  // Auth gate — show spinner while checking token
  if (authChecking) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', fontFamily: 'system-ui, sans-serif' }}>
        <div style={{ textAlign: 'center', color: '#64748b' }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>⏳</div>
          <div>Loading...</div>
        </div>
      </div>
    );
  }

  // Auth gate — show login/register if no valid token
  if (!token || !currentUser) {
    if (showLanding) {
      return (
        <LandingPage
          onGetStarted={() => { setShowLanding(false); setAuthView('register'); }}
          onSignIn={() => { setShowLanding(false); setAuthView('login'); }}
        />
      );
    }
    const G = '#00d97e';
    const inp: React.CSSProperties = {
      padding: '11px 14px', fontSize: 14,
      border: '1px solid rgba(255,255,255,.1)', borderRadius: 8, outline: 'none',
      background: 'rgba(255,255,255,.04)', color: '#e2e8f0', fontFamily: 'inherit',
      width: '100%', boxSizing: 'border-box', transition: 'border-color .15s',
    };
    const lbl: React.CSSProperties = {
      display: 'block', fontSize: 11, fontWeight: 600, color: '#444',
      letterSpacing: '1.5px', marginBottom: 6, fontFamily: 'monospace',
    };

    return (
      <>
        <style>{`
          .aif:focus { border-color: #00d97e !important; background: rgba(0,217,126,.04) !important; }
          .aif::placeholder { color: #2a2a2a; }
          .aib { transition: opacity .15s,transform .15s; }
          .aib:hover:not(:disabled) { opacity:.87; transform:translateY(-1px); }
          .aib:disabled { opacity:.3; cursor:not-allowed !important; transform:none !important; }
          .ai-back-btn { transition: background .15s, color .15s, border-color .15s; }
          .ai-back-btn:hover { background: rgba(255,255,255,.06) !important; color: #ccc !important; border-color: rgba(255,255,255,.2) !important; }
          .ai-tab-btn { transition: color .15s; }
          .ai-tab-btn:hover { color: #aaa !important; }
          .ai-sw { transition: opacity .15s; }
          .ai-sw:hover { opacity: .75; }
          .ai-feat-item { display:flex; align-items:flex-start; gap:10px; margin-bottom:16px; }
        `}</style>

        <div style={{ minHeight: '100vh', background: '#080808', color: '#fff', fontFamily: '-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif', display: 'flex', flexDirection: 'column' }}>

          {/* ── NAV — matches home page exactly ── */}
          <nav style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 40px', height: 60, borderBottom: '1px solid rgba(255,255,255,.06)', flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ width: 18, height: 18, borderRadius: '50%', background: G }} />
              <span style={{ fontWeight: 700, fontSize: 15, letterSpacing: '.5px' }}>AI_SEO_OS</span>
            </div>
            {/* Visible back button with border */}
            <button className="ai-back-btn" onClick={() => setShowLanding(true)}
              style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.1)', color: '#888', fontSize: 13, fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit', padding: '7px 16px', borderRadius: 8 }}>
              ← Back to home
            </button>
          </nav>

          {/* ── BODY — true 50/50 split ── */}
          <div style={{ flex: 1, display: 'flex', alignItems: 'stretch', minHeight: 0 }}>

            {/* ── LEFT — brand panel ── */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '64px 72px', borderRight: '1px solid rgba(255,255,255,.05)' }}>
              <div style={{ fontFamily: 'monospace', fontSize: 11, color: G, letterSpacing: '2.5px', marginBottom: 22 }}>
                {authView === 'login' ? 'SIGN_IN' : 'CREATE_ACCOUNT'}
              </div>
              <h2 style={{ fontSize: 'clamp(36px,4vw,56px)', fontWeight: 800, letterSpacing: '-2px', margin: '0 0 18px', lineHeight: 1.05, whiteSpace: 'pre-line' }}>
                {authView === 'login' ? 'Your SEO agent\nis waiting.' : 'Deploy your\nSEO agent.'}
              </h2>
              <p style={{ fontSize: 16, color: '#444', margin: '0 0 48px', lineHeight: 1.8, maxWidth: 400 }}>
                {authView === 'login'
                  ? 'Sign back in to your dashboard. Your analysis data is right where you left it.'
                  : 'One URL. Five automated phases. A complete SEO strategy ready in minutes.'}
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                {(authView === 'login' ? [
                  { label: 'Topical authority scores', desc: 'Coverage × Depth model scores every topic cluster on your site' },
                  { label: '12-week content calendar', desc: 'Keyword-backed publishing plan with TOFU / MOFU / BOFU balance' },
                  { label: 'Gap & link intelligence', desc: 'Missing content gaps and internal link opportunities surfaced automatically' },
                ] : [
                  { label: '500+ pages crawled', desc: 'Full site crawl — page type, funnel stage, and entities auto-detected' },
                  { label: 'Real keyword data', desc: 'DataForSEO Labs volume + difficulty + CPC for every content gap' },
                  { label: '~$0.08 per analysis', desc: 'Cost-optimised 3-phase batch API pipeline, not per-keyword billing' },
                ]).map(f => (
                  <div key={f.label} style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
                    <div style={{ width: 22, height: 22, borderRadius: '50%', background: 'rgba(0,217,126,.1)', border: '1px solid rgba(0,217,126,.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 2 }}>
                      <div style={{ width: 7, height: 7, borderRadius: '50%', background: G }} />
                    </div>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#e2e8f0', marginBottom: 3 }}>{f.label}</div>
                      <div style={{ fontSize: 13, color: '#333', lineHeight: 1.6 }}>{f.desc}</div>
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', gap: 40, marginTop: 52, paddingTop: 32, borderTop: '1px solid rgba(255,255,255,.05)' }}>
                {[{ v: '5', l: 'PHASES' }, { v: '12wk', l: 'CALENDAR' }, { v: '~$0.08', l: 'PER RUN' }].map(s => (
                  <div key={s.l}>
                    <div style={{ fontSize: 24, fontWeight: 800, color: G }}>{s.v}</div>
                    <div style={{ fontSize: 10, color: '#2a2a2a', marginTop: 4, fontFamily: 'monospace', letterSpacing: '1px' }}>{s.l}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* ── RIGHT — form panel (the panel itself is the dark surface) ── */}
            <div style={{ flex: 1, background: '#0a0a0a', borderLeft: '1px solid rgba(255,255,255,.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '48px 72px' }}>
              <div style={{ width: '100%', maxWidth: 420 }}>

                {/* Tabs */}
                <div style={{ display: 'flex', borderBottom: '1px solid rgba(255,255,255,.08)', marginBottom: 32 }}>
                  {(['login', 'register'] as const).map(v => (
                    <button key={v} className="ai-tab-btn" onClick={() => { setAuthView(v); setAuthError(null); }}
                      style={{ flex: 1, padding: '12px 0', fontSize: 14, fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', borderBottom: authView === v ? `2px solid ${G}` : '2px solid transparent', marginBottom: -1, color: authView === v ? G : '#444', fontFamily: 'inherit' }}>
                      {v === 'login' ? 'Sign In' : 'Create Account'}
                    </button>
                  ))}
                </div>

                {/* Error */}
                {authError && (
                  <div style={{ padding: '11px 14px', background: 'rgba(239,68,68,.07)', border: '1px solid rgba(239,68,68,.18)', borderRadius: 8, marginBottom: 22, fontSize: 12, color: '#f87171', fontFamily: 'monospace' }}>
                    ERROR: {authError}
                  </div>
                )}

                {/* Register */}
                {authView === 'register' ? (
                  <form onSubmit={handleRegister} style={{ display: 'flex', flexDirection: 'column' }}>
                    {[
                      { label: 'COMPANY', placeholder: 'Acme Inc.', value: regCompany, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setRegCompany(e.target.value), type: 'text', required: true },
                      { label: 'WORK EMAIL', placeholder: 'you@acme.com', value: regEmail, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setRegEmail(e.target.value), type: 'email', required: true },
                      { label: 'PASSWORD', placeholder: 'Min 8 characters', value: regPassword, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setRegPassword(e.target.value), type: 'password', required: true },
                      { label: 'WEBSITE URL', placeholder: 'https://yoursite.com', value: regUrl, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setRegUrl(e.target.value), type: 'text', required: true },
                    ].map((f, i, arr) => (
                      <div key={f.label} style={{ marginBottom: i < arr.length - 1 ? 18 : 24 }}>
                        <label style={lbl}>{f.label}</label>
                        <input
                          required={f.required} type={f.type} placeholder={f.placeholder}
                          value={f.value} onChange={f.onChange}
                          {...(f.type === 'password' ? { minLength: 8 } : {})}
                          className="aif" style={inp}
                        />
                      </div>
                    ))}
                    <button type="submit" disabled={authLoading} className="aib"
                      style={{ padding: '15px', fontSize: 16, fontWeight: 700, background: G, color: '#000', border: 'none', borderRadius: 10, cursor: 'pointer', fontFamily: 'inherit', width: '100%' }}>
                      {authLoading ? 'Deploying agent...' : 'Deploy SEO Agent'}
                    </button>
                    <p style={{ margin: '12px 0 0', textAlign: 'center', fontSize: 11, color: '#222', fontFamily: 'monospace', letterSpacing: '1px' }}>
                      SITE CRAWLED AND ANALYSED AUTOMATICALLY
                    </p>
                  </form>
                ) : (
                  /* Login */
                  <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column' }}>
                    <div style={{ marginBottom: 18 }}>
                      <label style={lbl}>EMAIL</label>
                      <input required type="email" placeholder="you@acme.com" value={loginEmail} onChange={e => setLoginEmail(e.target.value)} className="aif" style={inp} />
                    </div>
                    <div style={{ marginBottom: 24 }}>
                      <label style={lbl}>PASSWORD</label>
                      <input required type="password" placeholder="Your password" value={loginPassword} onChange={e => setLoginPassword(e.target.value)} className="aif" style={inp} />
                    </div>
                    <button type="submit" disabled={authLoading} className="aib"
                      style={{ padding: '15px', fontSize: 16, fontWeight: 700, background: G, color: '#000', border: 'none', borderRadius: 10, cursor: 'pointer', fontFamily: 'inherit', width: '100%' }}>
                      {authLoading ? 'Signing in...' : 'Sign In'}
                    </button>
                  </form>
                )}

                {/* Switch */}
                <p style={{ marginTop: 22, textAlign: 'center', fontSize: 13, color: '#333' }}>
                  {authView === 'login' ? (
                    <>Don't have an account?{' '}
                      <button className="ai-sw" onClick={() => { setAuthView('register'); setAuthError(null); }}
                        style={{ background: 'none', border: 'none', color: G, cursor: 'pointer', fontSize: 13, fontFamily: 'inherit', fontWeight: 600 }}>
                        Create one →
                      </button>
                    </>
                  ) : (
                    <>Already have an account?{' '}
                      <button className="ai-sw" onClick={() => { setAuthView('login'); setAuthError(null); }}
                        style={{ background: 'none', border: 'none', color: G, cursor: 'pointer', fontSize: 13, fontFamily: 'inherit', fontWeight: 600 }}>
                        Sign In →
                      </button>
                    </>
                  )}
                </p>
              </div>
            </div>
          </div>
        </div>
      </>
    );
  }

  // Step-by-step progress: shown while pipeline is running after registration/login
  const pipelineOrder: AppState[] = ['submitting', 'crawling', 'classifying', 'extracting', 'analyzing'];
  const PIPELINE_STEPS = [
    { id: 'submitted',   label: 'Website Registered',       desc: 'Account created and crawl queued' },
    { id: 'crawling',    label: 'Crawling Pages',            desc: statusText || 'Discovering and downloading pages...' },
    { id: 'processing',  label: 'Processing Content',        desc: 'Classifying, extracting, intent analysis...' },
    { id: 'analysis',    label: 'AI Analysis',               desc: 'Embeddings, entities, topic mapping...' },
    { id: 'strategy',    label: 'SEO Strategy Generation',   desc: 'Authority scoring, gap detection, content plan...' },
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
          <p style={{ margin: 0, color: '#64748b', fontSize: 14 }}>
            {currentUser.company_name} · {currentUser.email}
          </p>
        </div>
        <button onClick={handleLogout}
          style={{ padding: '7px 16px', fontSize: 13, backgroundColor: 'transparent', color: '#64748b', border: '1px solid #e2e8f0', borderRadius: 7, cursor: 'pointer' }}>
          Sign out
        </button>
      </div>

      {/* Step Progress — shown while pipeline is running */}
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
        </div>
      )}

      {/* Results */}
      {state === 'done' && summary && (
        <div>
          {/* Website header */}
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            marginBottom: 20, padding: '16px 20px',
            backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10,
          }}>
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

          {/* ================================================================ */}
          {/* TAB: Overview */}
          {/* ================================================================ */}
          {activeTab === 'overview' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 24 }}>
                <StatCard label="Pages Crawled" value={summary.crawl_job.total_pages_crawled} color="#0369a1" />
                <StatCard label="Total Words" value={summary.summary.total_words.toLocaleString()} color="#7e22ce" />
                <StatCard label="Chunks" value={intelligence?.chunks.total ?? '—'} color="#0f766e" />
                <StatCard label="Entities" value={intelligence?.entity_count ?? '—'} color="#b45309" />
              </div>

              <h3 style={{ marginBottom: 12, fontSize: 16 }}>Page Classifications</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 28 }}>
                {Object.entries(summary.summary.classifications)
                  .sort(([, a], [, b]) => b - a)
                  .map(([cat, count]) => (
                    <div key={cat} style={{ padding: '10px 14px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ textTransform: 'capitalize', fontSize: 14 }}>{cat.replace('_', ' ')}</span>
                      <strong style={{ fontSize: 14 }}>{count}</strong>
                    </div>
                  ))}
              </div>

              {intelligence && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 24 }}>
                  <StatCard label="Semantic Chunks" value={intelligence.chunks.total} color="#0369a1" />
                  <StatCard label="Embeddings" value={intelligence.chunks.with_embeddings} color="#7e22ce" />
                  <StatCard label="Total Tokens" value={(intelligence.chunks.total_tokens || 0).toLocaleString()} color="#0f766e" />
                </div>
              )}

              {intelligence?.intent_distribution && Object.keys(intelligence.intent_distribution).length > 0 && (
                <>
                  <h3 style={{ marginBottom: 12, fontSize: 16 }}>Intent Distribution</h3>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginBottom: 24 }}>
                    {Object.entries(intelligence.intent_distribution).sort(([, a], [, b]) => b - a).map(([intent, count]) => {
                      const c = ({ informational: { bg: '#f0f9ff', border: '#bae6fd', text: '#0369a1' }, commercial: { bg: '#f0fdf4', border: '#bbf7d0', text: '#15803d' }, transactional: { bg: '#fff7ed', border: '#fed7aa', text: '#c2410c' }, navigational: { bg: '#faf5ff', border: '#e9d5ff', text: '#7e22ce' } } as Record<string, { bg: string; border: string; text: string }>)[intent] ?? { bg: '#f8fafc', border: '#e2e8f0', text: '#334155' };
                      return (
                        <div key={intent} style={{ padding: '14px 12px', backgroundColor: c.bg, border: `1px solid ${c.border}`, borderRadius: 8, textAlign: 'center' }}>
                          <div style={{ fontSize: 24, fontWeight: 700, color: c.text }}>{count}</div>
                          <div style={{ fontSize: 11, color: '#64748b', marginTop: 4, textTransform: 'capitalize' }}>{intent}</div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {intelligence?.funnel_distribution && Object.keys(intelligence.funnel_distribution).length > 0 && (
                <>
                  <h3 style={{ marginBottom: 12, fontSize: 16 }}>Funnel Stage Distribution</h3>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 24 }}>
                    {['TOFU', 'MOFU', 'BOFU'].map(stage => {
                      const count = intelligence.funnel_distribution[stage] ?? 0;
                      const c = ({ TOFU: { bg: '#f0f9ff', border: '#bae6fd', text: '#0369a1', label: 'Top of Funnel' }, MOFU: { bg: '#faf5ff', border: '#e9d5ff', text: '#7e22ce', label: 'Middle of Funnel' }, BOFU: { bg: '#f0fdf4', border: '#bbf7d0', text: '#15803d', label: 'Bottom of Funnel' } } as Record<string, { bg: string; border: string; text: string; label: string }>)[stage];
                      return (
                        <div key={stage} style={{ padding: '16px 12px', backgroundColor: c.bg, border: `1px solid ${c.border}`, borderRadius: 8, textAlign: 'center' }}>
                          <div style={{ fontSize: 28, fontWeight: 700, color: c.text }}>{count}</div>
                          <div style={{ fontSize: 13, fontWeight: 600, color: c.text, marginTop: 2 }}>{stage}</div>
                          <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>{c.label}</div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* ================================================================ */}
          {/* TAB: Intelligence */}
          {/* ================================================================ */}
          {activeTab === 'intelligence' && (
            <div>
              {!intelligence?.analysis_ready ? (
                <div style={{ padding: 32, textAlign: 'center', backgroundColor: '#fafafa', border: '1px dashed #d1d5db', borderRadius: 10 }}>
                  <div style={{ fontSize: 32, marginBottom: 12 }}>⏳</div>
                  <p style={{ color: '#64748b', margin: '0 0 16px' }}>AI analysis is still running. It may take 1–3 minutes.</p>
                  {websiteIdState && (
                    <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
                      <button onClick={async () => setIntelligence(await getIntelligence(websiteIdState))}
                        style={{ padding: '10px 20px', backgroundColor: '#2563eb', color: 'white', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 14 }}>
                        Refresh Intelligence
                      </button>
                      <button
                        onClick={async () => { try { setState('analyzing'); setStatusText('Resuming...'); await resumePipeline(websiteIdState); setIntelligence(await pollIntelligence(websiteIdState)); setState('done'); setStatusText('Complete!'); } catch (e) { setState('error'); setError(e instanceof Error ? e.message : 'Resume failed'); } }}
                        style={{ padding: '10px 20px', backgroundColor: '#15803d', color: 'white', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 14 }}>
                        ▶ Resume Pipeline
                      </button>
                    </div>
                  )}
                </div>
              ) : intelligence.business_understanding ? (
                <div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
                    <InfoCard title="Business Model" value={intelligence.business_understanding.business_model} />
                    <InfoCard title="Monetization" value={intelligence.business_understanding.monetization_model} />
                    <InfoCard title="Brand Tone" value={intelligence.business_understanding.brand_tone} />
                    <InfoCard title="Industry Vertical" value={(intelligence.business_understanding.raw_analysis?.industry_vertical as string) ?? null} />
                  </div>
                  <InfoCard title="Target Audience" value={intelligence.business_understanding.target_audience} wide />
                  {(intelligence.business_understanding.raw_analysis?.competitive_positioning as string) && (
                    <InfoCard title="Competitive Positioning" value={intelligence.business_understanding.raw_analysis.competitive_positioning as string} wide />
                  )}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16, marginTop: 20 }}>
                    <ListCard title="Core Offers" items={intelligence.business_understanding.core_offers} color="#0369a1" />
                    <ListCard title="Pain Points Solved" items={intelligence.business_understanding.pain_points} color="#b91c1c" />
                    <ListCard title="Conversion Goals" items={intelligence.business_understanding.conversion_goals} color="#15803d" />
                  </div>
                  {(intelligence.business_understanding.raw_analysis?.value_propositions as string[])?.length > 0 && (
                    <div style={{ marginTop: 16 }}>
                      <ListCard title="Value Propositions" items={(intelligence.business_understanding.raw_analysis.value_propositions as string[]) ?? []} color="#7e22ce" />
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ padding: 20, color: '#64748b', textAlign: 'center' }}>No business intelligence available yet.</div>
              )}
            </div>
          )}

          {/* ================================================================ */}
          {/* TAB: Entities */}
          {/* ================================================================ */}
          {activeTab === 'entities' && (
            <div>
              {!intelligence || intelligence.entity_count === 0 ? (
                <div style={{ padding: 32, textAlign: 'center', color: '#64748b' }}>No entities extracted yet.</div>
              ) : (
                Object.entries(intelligence.entities).sort(([, a], [, b]) => b.length - a.length).map(([type, items]) => {
                  const colors = ENTITY_COLORS[type] ?? { bg: '#f8fafc', border: '#e2e8f0', text: '#334155' };
                  return (
                    <div key={type} style={{ marginBottom: 24 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                        <span style={{ padding: '3px 12px', borderRadius: 99, fontSize: 12, fontWeight: 600, backgroundColor: colors.bg, border: `1px solid ${colors.border}`, color: colors.text, textTransform: 'capitalize' }}>
                          {type.replace('_', ' ')}
                        </span>
                        <span style={{ fontSize: 12, color: '#94a3b8' }}>{items.length} found</span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8 }}>
                        {items.map((item, i) => (
                          <div key={i} style={{ padding: '10px 14px', backgroundColor: colors.bg, border: `1px solid ${colors.border}`, borderRadius: 8 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
                              <strong style={{ fontSize: 14, color: '#1e293b' }}>{item.name}</strong>
                              <div style={{ display: 'flex', gap: 4, flexShrink: 0, marginLeft: 6 }}>
                                {item.page_count > 1 && <span style={{ fontSize: 11, fontWeight: 600, color: '#0369a1', padding: '1px 6px', backgroundColor: '#e0f2fe', border: '1px solid #bae6fd', borderRadius: 99 }}>{item.page_count}p</span>}
                                <span style={{ fontSize: 11, fontWeight: 600, color: colors.text, padding: '1px 6px', backgroundColor: 'white', border: `1px solid ${colors.border}`, borderRadius: 99 }}>{Math.round(item.confidence * 100)}%</span>
                              </div>
                            </div>
                            {item.description && <p style={{ margin: 0, fontSize: 12, color: '#64748b', lineHeight: 1.4 }}>{item.description}</p>}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* ================================================================ */}
          {/* TAB: Topics */}
          {/* ================================================================ */}
          {activeTab === 'topics' && (
            <div>
              {!topics || topics.total_topics === 0 ? (
                <div style={{ padding: 32, textAlign: 'center', backgroundColor: '#fafafa', border: '1px dashed #d1d5db', borderRadius: 10 }}>
                  <div style={{ fontSize: 32, marginBottom: 12 }}>🗂️</div>
                  <p style={{ color: '#64748b', margin: '0 0 16px' }}>Topics are extracted during AI analysis.</p>
                  {websiteIdState && <button onClick={async () => setTopics(await getTopics(websiteIdState))} style={{ padding: '10px 20px', backgroundColor: '#2563eb', color: 'white', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 14 }}>Refresh Topics</button>}
                </div>
              ) : (
                <div>
                  <p style={{ margin: '0 0 20px', fontSize: 13, color: '#64748b' }}>{topics.total_topics} topics extracted.</p>
                  {topics.topics.map(topic => (
                    <div key={topic.id} style={{ marginBottom: 16, padding: '16px 20px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                        <div>
                          <span style={{ fontSize: 16, fontWeight: 700, color: '#1e293b' }}>{topic.name}</span>
                          {topic.description && <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b', lineHeight: 1.4 }}>{topic.description}</p>}
                        </div>
                        <span style={{ padding: '3px 10px', backgroundColor: '#dcfce7', border: '1px solid #86efac', borderRadius: 99, fontSize: 12, fontWeight: 600, color: '#15803d', flexShrink: 0, marginLeft: 12 }}>{topic.page_count} pages</span>
                      </div>
                      {topic.subtopics.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                          {topic.subtopics.map(sub => (
                            <div key={sub.id} style={{ padding: '5px 12px', backgroundColor: 'white', border: '1px solid #d1d5db', borderRadius: 8, fontSize: 13 }}>
                              <span style={{ color: '#374151', fontWeight: 500 }}>{sub.name}</span>
                              {sub.page_count > 0 && <span style={{ marginLeft: 6, fontSize: 11, color: '#94a3b8' }}>{sub.page_count}p</span>}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================================================================ */}
          {/* TAB: Authority */}
          {/* ================================================================ */}
          {activeTab === 'authority' && (
            <div>
              {!phase3HasData ? <Phase3Empty /> : (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                    <p style={{ margin: 0, fontSize: 13, color: '#64748b' }}>{authority!.topics_scored} topics scored — ordered by overall authority (lowest first).</p>
                    {websiteIdState && <button onClick={() => loadPhase3Data(websiteIdState)} style={{ padding: '6px 14px', fontSize: 13, backgroundColor: 'transparent', color: '#2563eb', border: '1px solid #bfdbfe', borderRadius: 8, cursor: 'pointer' }}>Refresh</button>}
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

                      {/* Funnel balance bar */}
                      <div style={{ marginBottom: 12 }}>
                        <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>Funnel Balance</div>
                        <div style={{ display: 'flex', height: 8, borderRadius: 99, overflow: 'hidden', backgroundColor: '#e2e8f0' }}>
                          <div style={{ width: `${(score.funnel_balance.tofu ?? 0) * 100}%`, backgroundColor: '#0369a1' }} />
                          <div style={{ width: `${(score.funnel_balance.mofu ?? 0) * 100}%`, backgroundColor: '#7c3aed' }} />
                          <div style={{ width: `${(score.funnel_balance.bofu ?? 0) * 100}%`, backgroundColor: '#15803d' }} />
                        </div>
                        <div style={{ display: 'flex', gap: 12, marginTop: 4 }}>
                          {[['TOFU', score.funnel_balance.tofu, '#0369a1'], ['MOFU', score.funnel_balance.mofu, '#7c3aed'], ['BOFU', score.funnel_balance.bofu, '#15803d']].map(([label, val, color]) => (
                            <span key={label as string} style={{ fontSize: 11, color: color as string }}>{label as string} {Math.round((val as number) * 100)}%</span>
                          ))}
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                        {score.found_subtopics.length > 0 && (
                          <div style={{ flex: 1, minWidth: 200 }}>
                            <div style={{ fontSize: 11, fontWeight: 600, color: '#15803d', marginBottom: 6 }}>✓ Covered Subtopics ({score.found_subtopics.length})</div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                              {score.found_subtopics.map(s => <span key={s} style={{ padding: '2px 8px', fontSize: 12, backgroundColor: '#dcfce7', border: '1px solid #86efac', color: '#15803d', borderRadius: 99 }}>{s}</span>)}
                            </div>
                          </div>
                        )}
                        {score.missing_subtopics.length > 0 && (
                          <div style={{ flex: 1, minWidth: 200 }}>
                            <div style={{ fontSize: 11, fontWeight: 600, color: '#b91c1c', marginBottom: 6 }}>✗ Missing Subtopics ({score.missing_subtopics.length})</div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                              {score.missing_subtopics.map(s => <span key={s} style={{ padding: '2px 8px', fontSize: 12, backgroundColor: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', borderRadius: 99 }}>{s}</span>)}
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
              )}
            </div>
          )}

          {/* ================================================================ */}
          {/* TAB: Gaps */}
          {/* ================================================================ */}
          {activeTab === 'gaps' && (
            <div>
              {!phase3HasData ? <Phase3Empty /> : !contentGaps || contentGaps.total_gaps === 0 ? (
                <div style={{ padding: 32, textAlign: 'center', color: '#64748b' }}>No content gaps detected. {websiteIdState && <button onClick={async () => setContentGaps(await getContentGaps(websiteIdState))} style={{ marginLeft: 8, padding: '6px 12px', fontSize: 13, backgroundColor: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer' }}>Refresh</button>}</div>
              ) : (
                <div>
                  {/* Filters */}
                  <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span style={{ fontSize: 13, color: '#64748b' }}>{contentGaps.total_gaps} gaps — filter:</span>
                    {(['', 'high', 'medium', 'low'] as const).map(p => (
                      <button key={p} onClick={() => setGapFilter(f => ({ ...f, priority: p }))}
                        style={{ padding: '4px 12px', fontSize: 12, borderRadius: 99, cursor: 'pointer', border: '1px solid', borderColor: gapFilter.priority === p ? '#2563eb' : '#e2e8f0', backgroundColor: gapFilter.priority === p ? '#dbeafe' : 'white', color: gapFilter.priority === p ? '#2563eb' : '#64748b' }}>
                        {p || 'All priorities'}
                      </button>
                    ))}
                    {(['', 'TOFU', 'MOFU', 'BOFU'] as const).map(f => (
                      <button key={f} onClick={() => setGapFilter(ff => ({ ...ff, funnel: f }))}
                        style={{ padding: '4px 12px', fontSize: 12, borderRadius: 99, cursor: 'pointer', border: '1px solid', borderColor: gapFilter.funnel === f ? '#7c3aed' : '#e2e8f0', backgroundColor: gapFilter.funnel === f ? '#ede9fe' : 'white', color: gapFilter.funnel === f ? '#7c3aed' : '#64748b' }}>
                        {f || 'All stages'}
                      </button>
                    ))}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 12 }}>
                    {contentGaps.content_gaps
                      .filter(g => (!gapFilter.priority || g.priority === gapFilter.priority) && (!gapFilter.funnel || g.funnel_stage === gapFilter.funnel))
                      .map(gap => {
                        const pc = PRIORITY_COLORS[gap.priority] ?? PRIORITY_COLORS.low;
                        const fc = FUNNEL_COLORS[gap.funnel_stage] ?? FUNNEL_COLORS.TOFU;
                        return (
                          <div key={gap.id} style={{ padding: '14px 16px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                              <div style={{ flex: 1 }}>
                                <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b' }}>{gap.topic}</div>
                                {gap.subtopic && <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>↳ {gap.subtopic}</div>}
                              </div>
                              <span style={{ padding: '2px 8px', fontSize: 11, fontWeight: 700, backgroundColor: pc.bg, border: `1px solid ${pc.border}`, color: pc.text, borderRadius: 99, flexShrink: 0, marginLeft: 8, textTransform: 'capitalize' }}>{gap.priority}</span>
                            </div>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                              <span style={{ padding: '2px 8px', fontSize: 11, backgroundColor: fc.bg, border: `1px solid ${fc.border}`, color: fc.text, borderRadius: 99 }}>{gap.funnel_stage}</span>
                              <span style={{ padding: '2px 8px', fontSize: 11, backgroundColor: '#f1f5f9', color: '#64748b', borderRadius: 99, textTransform: 'capitalize' }}>{gap.intent}</span>
                              <span style={{ padding: '2px 8px', fontSize: 11, color: 'white', backgroundColor: GAP_TYPE_COLORS[gap.gap_type] ?? '#64748b', borderRadius: 99 }}>{gap.gap_type.replace('_', ' ')}</span>
                            </div>
                            {gap.reason && <p style={{ margin: 0, fontSize: 12, color: '#64748b', lineHeight: 1.4 }}>{gap.reason}</p>}
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================================================================ */}
          {/* TAB: Links */}
          {/* ================================================================ */}
          {activeTab === 'links' && (
            <div>
              {!phase3HasData ? <Phase3Empty /> : !linkSuggestions || linkSuggestions.total_suggestions === 0 ? (
                <div style={{ padding: 32, textAlign: 'center', color: '#64748b' }}>No link suggestions yet. {websiteIdState && <button onClick={async () => setLinkSuggestions(await getLinkSuggestions(websiteIdState))} style={{ marginLeft: 8, padding: '6px 12px', fontSize: 13, backgroundColor: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer' }}>Refresh</button>}</div>
              ) : (
                <div>
                  <p style={{ margin: '0 0 16px', fontSize: 13, color: '#64748b' }}>{linkSuggestions.total_suggestions} link opportunities — ordered by semantic relevance.</p>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                      <thead>
                        <tr style={{ backgroundColor: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                          <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600, color: '#475569' }}>Source Page</th>
                          <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600, color: '#475569' }}>Anchor Text</th>
                          <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600, color: '#475569' }}>Target Page</th>
                          <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 600, color: '#475569' }}>Relevance</th>
                        </tr>
                      </thead>
                      <tbody>
                        {linkSuggestions.link_suggestions.map(s => (
                          <tr key={s.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                            <td style={{ padding: '10px 12px', color: '#2563eb', maxWidth: 220 }}>
                              <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={s.source_page.url}>
                                {s.source_page.title || s.source_page.url}
                              </div>
                              <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.source_page.url}</div>
                            </td>
                            <td style={{ padding: '10px 12px' }}>
                              <span style={{ padding: '3px 10px', backgroundColor: '#f0fdf4', border: '1px solid #bbf7d0', color: '#15803d', borderRadius: 6, fontStyle: 'italic', fontSize: 12 }}>"{s.anchor_text}"</span>
                            </td>
                            <td style={{ padding: '10px 12px', color: '#374151', maxWidth: 220 }}>
                              <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={s.target_page.url ?? ''}>
                                {s.target_page.title || s.target_page.url || '—'}
                              </div>
                            </td>
                            <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                              <span style={{
                                padding: '3px 10px', borderRadius: 99, fontSize: 12, fontWeight: 700,
                                backgroundColor: s.relevance_score >= 0.85 ? '#dcfce7' : s.relevance_score >= 0.75 ? '#dbeafe' : '#fefce8',
                                color: s.relevance_score >= 0.85 ? '#15803d' : s.relevance_score >= 0.75 ? '#1d4ed8' : '#854d0e',
                              }}>
                                {Math.round(s.relevance_score * 100)}%
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================================================================ */}
          {/* TAB: Strategy */}
          {/* ================================================================ */}
          {activeTab === 'strategy' && (
            <div>
              {!phase3HasData ? <Phase3Empty /> : !strategy || (strategy.total_recommendations === 0 && !strategy.business_deep_dive) ? (
                <div style={{ padding: 32, textAlign: 'center', color: '#64748b' }}>Strategy not yet generated. {websiteIdState && <button onClick={async () => setStrategy(await getSeoStrategy(websiteIdState))} style={{ marginLeft: 8, padding: '6px 12px', fontSize: 13, backgroundColor: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer' }}>Refresh</button>}</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>

                  {/* Header */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: '#1e293b' }}>1-Month SEO Strategy</div>
                      <div style={{ fontSize: 13, color: '#64748b', marginTop: 2 }}>{strategy.total_recommendations} blog recommendations — powered by GPT-4o + live web intelligence</div>
                    </div>
                    {websiteIdState && <button onClick={async () => setStrategy(await getSeoStrategy(websiteIdState))} style={{ padding: '7px 16px', fontSize: 13, backgroundColor: 'transparent', color: '#2563eb', border: '1px solid #bfdbfe', borderRadius: 8, cursor: 'pointer' }}>Refresh</button>}
                  </div>

                  {/* Executive Summary Banner */}
                  {strategy.strategic_summary && (
                    <div style={{ padding: '18px 22px', background: 'linear-gradient(135deg, #1e3a5f 0%, #1e40af 100%)', borderRadius: 12, color: 'white' }}>
                      <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 8, opacity: 0.65 }}>Executive Summary</div>
                      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.65, color: '#e0f2fe' }}>{strategy.strategic_summary}</p>
                      {strategy.focus_areas && strategy.focus_areas.length > 0 && (
                        <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                          {strategy.focus_areas.map((area, i) => (
                            <span key={i} style={{ padding: '3px 10px', fontSize: 11, backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 99, color: '#bfdbfe' }}>{area}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Business Deep Dive + Industry Analysis — 2 columns */}
                  {(strategy.business_deep_dive || strategy.industry_analysis) && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                      {strategy.business_deep_dive && (
                        <div style={{ padding: 18, backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                            <span style={{ fontSize: 18 }}>🏢</span>
                            <span style={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>Business Deep Dive</span>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                            <div>
                              <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>Business Model</div>
                              <p style={{ margin: 0, fontSize: 12, color: '#475569', lineHeight: 1.55 }}>{strategy.business_deep_dive.business_model_summary}</p>
                            </div>
                            <div>
                              <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>Core Value Proposition</div>
                              <p style={{ margin: 0, fontSize: 12, color: '#475569', lineHeight: 1.55 }}>{strategy.business_deep_dive.core_value_proposition}</p>
                            </div>
                            <div>
                              <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>Competitive Position</div>
                              <p style={{ margin: 0, fontSize: 12, color: '#475569', lineHeight: 1.55 }}>{strategy.business_deep_dive.competitive_position}</p>
                            </div>
                          </div>
                        </div>
                      )}
                      {strategy.industry_analysis && (
                        <div style={{ padding: 18, backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                            <span style={{ fontSize: 18 }}>📊</span>
                            <span style={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>Industry Analysis</span>
                          </div>
                          <div style={{ marginBottom: 12 }}>
                            <div style={{ fontSize: 13, fontWeight: 700, color: '#1e293b', marginBottom: 6 }}>{strategy.industry_analysis.industry_name}</div>
                            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                              <span style={{ padding: '2px 7px', fontSize: 10, backgroundColor: '#f0f9ff', border: '1px solid #bae6fd', color: '#0369a1', borderRadius: 99 }}>{strategy.industry_analysis.market_maturity}</span>
                              <span style={{ padding: '2px 7px', fontSize: 10, backgroundColor: strategy.industry_analysis.competitive_intensity === 'high' ? '#fef2f2' : strategy.industry_analysis.competitive_intensity === 'medium' ? '#fefce8' : '#f0fdf4', border: `1px solid ${strategy.industry_analysis.competitive_intensity === 'high' ? '#fecaca' : strategy.industry_analysis.competitive_intensity === 'medium' ? '#fef08a' : '#bbf7d0'}`, color: strategy.industry_analysis.competitive_intensity === 'high' ? '#b91c1c' : strategy.industry_analysis.competitive_intensity === 'medium' ? '#854d0e' : '#15803d', borderRadius: 99 }}>{strategy.industry_analysis.competitive_intensity} competition</span>
                            </div>
                          </div>
                          {strategy.industry_analysis.key_trends && strategy.industry_analysis.key_trends.length > 0 && (
                            <div style={{ marginBottom: 12 }}>
                              <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 5 }}>Key Trends</div>
                              {strategy.industry_analysis.key_trends.slice(0, 4).map((trend, i) => (
                                <div key={i} style={{ fontSize: 11, color: '#475569', marginBottom: 3, paddingLeft: 14, position: 'relative' }}>
                                  <span style={{ position: 'absolute', left: 0, color: '#0369a1' }}>→</span>{trend}
                                </div>
                              ))}
                            </div>
                          )}
                          {strategy.industry_analysis.best_content_formats && strategy.industry_analysis.best_content_formats.length > 0 && (
                            <div style={{ marginBottom: 10 }}>
                              <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 5 }}>Best Content Formats</div>
                              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                                {strategy.industry_analysis.best_content_formats.map((fmt, i) => (
                                  <span key={i} style={{ padding: '1px 6px', fontSize: 10, backgroundColor: '#f1f5f9', color: '#475569', borderRadius: 4, border: '1px solid #e2e8f0' }}>{fmt}</span>
                                ))}
                              </div>
                            </div>
                          )}
                          {strategy.industry_analysis.ideal_content_style && (
                            <div>
                              <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>Ideal Style</div>
                              <p style={{ margin: 0, fontSize: 11, color: '#475569', lineHeight: 1.5 }}>{strategy.industry_analysis.ideal_content_style}</p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Audience Segments — full width, one card per segment */}
                  {strategy.audience_personas && strategy.audience_personas.length > 0 && (
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#1e293b', marginBottom: 14 }}>
                        Audience Segments — {strategy.audience_personas.length} distinct profiles
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 16 }}>
                        {strategy.audience_personas.map((persona, pi) => {
                          const sizeColors: Record<string, { bg: string; border: string; text: string }> = {
                            primary:   { bg: '#eff6ff', border: '#bfdbfe', text: '#1d4ed8' },
                            secondary: { bg: '#f0fdf4', border: '#bbf7d0', text: '#15803d' },
                            niche:     { bg: '#faf5ff', border: '#e9d5ff', text: '#7e22ce' },
                          };
                          const sc = sizeColors[persona.segment_size] ?? sizeColors.secondary;
                          const ecColors: Record<string, string> = {
                            elite: '#7c3aed', upper_middle: '#0369a1', middle: '#15803d', mass_market: '#b45309',
                          };
                          const ecColor = ecColors[persona.economic_class] ?? '#64748b';
                          return (
                            <div key={pi} style={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                              {/* Card header */}
                              <div style={{ padding: '14px 18px', background: 'linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)', borderBottom: '1px solid #e2e8f0' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
                                  <div style={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>{persona.persona_name}</div>
                                  <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, backgroundColor: sc.bg, border: `1px solid ${sc.border}`, color: sc.text, borderRadius: 99, flexShrink: 0, marginLeft: 8 }}>{persona.segment_size}</span>
                                </div>
                                <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>{persona.segment_name}</div>
                                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 8 }}>
                                  <span style={{ padding: '2px 7px', fontSize: 10, color: ecColor, backgroundColor: '#f8fafc', border: `1px solid #e2e8f0`, borderRadius: 99 }}>{persona.economic_class?.replace(/_/g, ' ')}</span>
                                  {persona.age_range && <span style={{ padding: '2px 7px', fontSize: 10, color: '#475569', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 99 }}>{persona.age_range}</span>}
                                  {persona.content_preference && <span style={{ padding: '2px 7px', fontSize: 10, color: '#475569', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 99 }}>{persona.content_preference?.replace(/_/g, ' ')}</span>}
                                  {persona.purchase_style && <span style={{ padding: '2px 7px', fontSize: 10, color: '#475569', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 99 }}>{persona.purchase_style?.replace(/_/g, ' ')}</span>}
                                </div>
                              </div>

                              {/* Card body */}
                              <div style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                                {/* Demographics */}
                                {(persona.occupation || persona.location_profile) && (
                                  <div style={{ padding: '8px 10px', backgroundColor: '#f8fafc', borderRadius: 8, borderLeft: '3px solid #94a3b8' }}>
                                    {persona.occupation && <div style={{ fontSize: 11, color: '#475569', marginBottom: 2 }}><strong>Who:</strong> {persona.occupation}</div>}
                                    {persona.location_profile && <div style={{ fontSize: 11, color: '#475569' }}><strong>Where:</strong> {persona.location_profile}</div>}
                                  </div>
                                )}

                                {/* Identity motivations */}
                                {persona.identity_motivations && persona.identity_motivations.length > 0 && (
                                  <div>
                                    <div style={{ fontSize: 10, fontWeight: 700, color: '#2563eb', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 5 }}>Identity Motivations</div>
                                    {persona.identity_motivations.map((m, i) => (
                                      <div key={i} style={{ fontSize: 11, color: '#1e3a5f', marginBottom: 3, paddingLeft: 12, position: 'relative', lineHeight: 1.45 }}>
                                        <span style={{ position: 'absolute', left: 0, color: '#2563eb' }}>•</span>{m}
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {/* Emotional triggers */}
                                {persona.emotional_triggers && persona.emotional_triggers.length > 0 && (
                                  <div>
                                    <div style={{ fontSize: 10, fontWeight: 700, color: '#dc2626', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 5 }}>Emotional Triggers</div>
                                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                                      {persona.emotional_triggers.map((t, i) => (
                                        <span key={i} style={{ padding: '2px 7px', fontSize: 10, backgroundColor: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', borderRadius: 99 }}>{t}</span>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                {/* Status drivers */}
                                {persona.status_drivers && persona.status_drivers.length > 0 && (
                                  <div>
                                    <div style={{ fontSize: 10, fontWeight: 700, color: '#d97706', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 5 }}>Status Drivers</div>
                                    {persona.status_drivers.map((s, i) => (
                                      <div key={i} style={{ fontSize: 11, color: '#475569', marginBottom: 3, paddingLeft: 12, position: 'relative', lineHeight: 1.45 }}>
                                        <span style={{ position: 'absolute', left: 0, color: '#d97706' }}>★</span>{s}
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {/* Real pain points */}
                                {persona.real_pain_points && persona.real_pain_points.length > 0 && (
                                  <div>
                                    <div style={{ fontSize: 10, fontWeight: 700, color: '#7c3aed', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 5 }}>Real Pain Points</div>
                                    {persona.real_pain_points.map((pp, i) => (
                                      <div key={i} style={{ fontSize: 11, color: '#475569', marginBottom: 3, paddingLeft: 12, position: 'relative', lineHeight: 1.45 }}>
                                        <span style={{ position: 'absolute', left: 0, color: '#7c3aed' }}>!</span>{pp}
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {/* Sharing behaviour */}
                                {persona.sharing_behaviour && (
                                  <div style={{ padding: '7px 10px', backgroundColor: '#f0f9ff', borderRadius: 7, borderLeft: '3px solid #0ea5e9' }}>
                                    <div style={{ fontSize: 10, fontWeight: 700, color: '#0369a1', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>Sharing Behaviour</div>
                                    <div style={{ fontSize: 11, color: '#0c4a6e', lineHeight: 1.45 }}>{persona.sharing_behaviour}</div>
                                  </div>
                                )}

                                {/* Platforms */}
                                {persona.platforms && persona.platforms.length > 0 && (
                                  <div>
                                    <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 5 }}>Platforms</div>
                                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                                      {persona.platforms.map((p, i) => (
                                        <span key={i} style={{ padding: '1px 6px', fontSize: 10, backgroundColor: '#f1f5f9', color: '#475569', borderRadius: 4, border: '1px solid #e2e8f0' }}>{p}</span>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                {/* Trust signals */}
                                {persona.trust_signals && persona.trust_signals.length > 0 && (
                                  <div>
                                    <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 5 }}>Trust Signals</div>
                                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                                      {persona.trust_signals.map((ts, i) => (
                                        <span key={i} style={{ padding: '1px 6px', fontSize: 10, backgroundColor: '#f0fdf4', color: '#15803d', borderRadius: 4, border: '1px solid #bbf7d0' }}>{ts}</span>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                {/* Content opportunity */}
                                {persona.content_opportunity && (
                                  <div style={{ padding: '7px 10px', backgroundColor: '#fefce8', borderRadius: 7, borderLeft: '3px solid #eab308' }}>
                                    <div style={{ fontSize: 10, fontWeight: 700, color: '#854d0e', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>Content Opportunity</div>
                                    <div style={{ fontSize: 11, color: '#713f12', lineHeight: 1.45 }}>{persona.content_opportunity}</div>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* News Insights + Calendar Opportunities — 2 columns */}
                  {((strategy.news_insights && strategy.news_insights.length > 0) || (strategy.calendar_opportunities && strategy.calendar_opportunities.length > 0)) && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>

                      {/* News Insights */}
                      {strategy.news_insights && strategy.news_insights.length > 0 && (
                        <div style={{ padding: 18, backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                            <span style={{ fontSize: 18 }}>📰</span>
                            <span style={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>News Insights</span>
                            <span style={{ marginLeft: 'auto', fontSize: 11, color: '#94a3b8' }}>{strategy.news_insights.length} signals</span>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            {strategy.news_insights.map((ni, i) => (
                              <div key={i} style={{ padding: '10px 12px', backgroundColor: '#f0f9ff', borderRadius: 8, borderLeft: '3px solid #0ea5e9' }}>
                                <div style={{ fontSize: 12, fontWeight: 600, color: '#1e293b', marginBottom: 4, lineHeight: 1.4 }}>{ni.headline}</div>
                                <div style={{ fontSize: 11, color: '#64748b', marginBottom: 6, lineHeight: 1.4 }}>{ni.relevance_to_business}</div>
                                <div style={{ padding: '4px 8px', backgroundColor: '#e0f2fe', borderRadius: 6, fontSize: 11, color: '#0369a1', lineHeight: 1.4 }}>
                                  Content idea: {ni.content_opportunity}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Calendar Opportunities */}
                      {strategy.calendar_opportunities && strategy.calendar_opportunities.length > 0 && (
                        <div style={{ padding: 18, backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                            <span style={{ fontSize: 18 }}>📅</span>
                            <span style={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>Calendar Opportunities</span>
                            <span style={{ marginLeft: 'auto', fontSize: 11, color: '#94a3b8' }}>{strategy.calendar_opportunities.length} events</span>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            {strategy.calendar_opportunities.map((co, i) => {
                              const urgColor = co.urgency === 'high' ? '#dc2626' : co.urgency === 'medium' ? '#d97706' : '#64748b';
                              const fColor = FUNNEL_COLORS[co.funnel_stage] ?? FUNNEL_COLORS.TOFU;
                              return (
                                <div key={i} style={{ padding: '10px 12px', backgroundColor: '#faf5ff', borderRadius: 8, borderLeft: '3px solid #8b5cf6' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 3 }}>
                                    <div style={{ fontSize: 12, fontWeight: 600, color: '#1e293b', lineHeight: 1.4 }}>{co.event}</div>
                                    <span style={{ fontSize: 10, color: urgColor, fontWeight: 700, marginLeft: 8, flexShrink: 0, textTransform: 'uppercase' }}>{co.urgency}</span>
                                  </div>
                                  <div style={{ fontSize: 11, color: '#7c3aed', marginBottom: 6 }}>{co.date}</div>
                                  <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                                    <span style={{ padding: '1px 6px', fontSize: 10, backgroundColor: fColor.bg, border: `1px solid ${fColor.border}`, color: fColor.text, borderRadius: 99, flexShrink: 0 }}>{co.funnel_stage}</span>
                                    <span style={{ fontSize: 11, color: '#475569', lineHeight: 1.4 }}>{co.content_angle}</span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Funnel Distribution */}
                  {strategy.funnel_distribution && (
                    <div style={{ padding: 20, backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#1e293b', marginBottom: 16 }}>Content Funnel Distribution — This Month</div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 14 }}>
                        {([
                          { label: 'TOFU', count: strategy.funnel_distribution.tofu, colors: FUNNEL_COLORS.TOFU, desc: 'Top of Funnel — Awareness' },
                          { label: 'MOFU', count: strategy.funnel_distribution.mofu, colors: FUNNEL_COLORS.MOFU, desc: 'Middle of Funnel — Consideration' },
                          { label: 'BOFU', count: strategy.funnel_distribution.bofu, colors: FUNNEL_COLORS.BOFU, desc: 'Bottom of Funnel — Decision' },
                        ] as const).map(({ label, count, colors, desc }) => (
                          <div key={label} style={{ padding: '18px 16px', backgroundColor: colors.bg, border: `1px solid ${colors.border}`, borderRadius: 10, textAlign: 'center' }}>
                            <div style={{ fontSize: 36, fontWeight: 800, color: colors.text, lineHeight: 1 }}>{count}</div>
                            <div style={{ fontSize: 14, fontWeight: 700, color: colors.text, marginTop: 4, marginBottom: 2 }}>{label}</div>
                            <div style={{ fontSize: 10, color: colors.text, opacity: 0.7, marginBottom: 10 }}>{desc}</div>
                            <div style={{ height: 4, backgroundColor: colors.border, borderRadius: 99 }}>
                              <div style={{ height: '100%', width: `${(count / 8) * 100}%`, backgroundColor: colors.text, borderRadius: 99 }} />
                            </div>
                          </div>
                        ))}
                      </div>
                      <div style={{ padding: '10px 14px', backgroundColor: '#f8fafc', borderRadius: 8, fontSize: 12, color: '#475569', lineHeight: 1.6, borderLeft: '3px solid #e2e8f0', fontStyle: 'italic' }}>
                        {strategy.funnel_distribution.reasoning}
                      </div>
                    </div>
                  )}

                  {/* 8 Blog Recommendations */}
                  {strategy.recommendations && strategy.recommendations.length > 0 && (
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#1e293b', marginBottom: 14 }}>
                        {strategy.recommendations.length} Blog Recommendations for This Month
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 14 }}>
                        {strategy.recommendations.map((rec, i) => {
                          const pc = PRIORITY_COLORS[rec.priority] ?? PRIORITY_COLORS.low;
                          const typeColor = REC_TYPE_COLORS[rec.type] ?? '#64748b';
                          const p = rec.payload ?? {};
                          const funnelStage = p['funnel_stage'] as string | undefined;
                          const fColor = funnelStage ? (FUNNEL_COLORS[funnelStage] ?? FUNNEL_COLORS.TOFU) : null;
                          const newsHook = p['news_hook'] as string | null | undefined;
                          const eventHook = p['event_hook'] as string | null | undefined;
                          const audienceFit = p['target_audience_fit'] as string | undefined;
                          const estimatedImpact = p['estimated_impact'] as string | undefined;
                          const blogNumber = p['blog_number'] as number | undefined;
                          const targetSegment = p['target_segment'] as string | undefined;
                          return (
                            <div key={rec.id} style={{ padding: '16px 18px', backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                              {/* Badges row */}
                              <div style={{ display: 'flex', gap: 6, marginBottom: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                                <span style={{ width: 24, height: 24, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#f1f5f9', borderRadius: 6, fontSize: 12, fontWeight: 700, color: '#64748b', flexShrink: 0 }}>{blogNumber ?? i + 1}</span>
                                {fColor && funnelStage && <span style={{ padding: '2px 8px', fontSize: 11, backgroundColor: fColor.bg, border: `1px solid ${fColor.border}`, color: fColor.text, borderRadius: 99 }}>{funnelStage}</span>}
                                <span style={{ padding: '2px 8px', fontSize: 11, color: 'white', backgroundColor: typeColor, borderRadius: 99 }}>{rec.type.replace(/_/g, ' ')}</span>
                                <span style={{ padding: '2px 8px', fontSize: 11, backgroundColor: pc.bg, border: `1px solid ${pc.border}`, color: pc.text, borderRadius: 99, textTransform: 'capitalize' }}>{rec.priority}</span>
                              </div>

                              {/* Blog title */}
                              <div style={{ fontSize: 15, fontWeight: 700, color: '#1e293b', marginBottom: 6, lineHeight: 1.4 }}>{rec.title}</div>
                              {targetSegment && (
                                <div style={{ marginBottom: 8, fontSize: 11, color: '#0369a1', backgroundColor: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 6, padding: '3px 8px', display: 'inline-block' }}>
                                  For: {targetSegment}
                                </div>
                              )}

                              {/* Reason / description */}
                              {rec.description && (
                                <p style={{ margin: '0 0 10px', fontSize: 13, color: '#475569', lineHeight: 1.55 }}>{rec.description}</p>
                              )}

                              {/* News hook */}
                              {newsHook && (
                                <div style={{ marginBottom: 8, padding: '6px 10px', backgroundColor: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 7, display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                                  <span style={{ fontSize: 12, flexShrink: 0 }}>📰</span>
                                  <span style={{ fontSize: 11, color: '#0369a1', lineHeight: 1.4 }}>{newsHook}</span>
                                </div>
                              )}

                              {/* Event hook */}
                              {eventHook && (
                                <div style={{ marginBottom: 8, padding: '6px 10px', backgroundColor: '#faf5ff', border: '1px solid #e9d5ff', borderRadius: 7, display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                                  <span style={{ fontSize: 12, flexShrink: 0 }}>📅</span>
                                  <span style={{ fontSize: 11, color: '#7c3aed', lineHeight: 1.4 }}>{eventHook}</span>
                                </div>
                              )}

                              {/* Audience fit + Estimated impact */}
                              {(audienceFit || estimatedImpact) && (
                                <div style={{ display: 'grid', gridTemplateColumns: audienceFit && estimatedImpact ? '1fr 1fr' : '1fr', gap: 8, marginTop: 4 }}>
                                  {audienceFit && (
                                    <div style={{ padding: '8px 10px', backgroundColor: '#f0f9ff', borderRadius: 7 }}>
                                      <div style={{ fontSize: 9, fontWeight: 700, color: '#0369a1', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 3 }}>Audience Fit</div>
                                      <div style={{ fontSize: 11, color: '#0c4a6e', lineHeight: 1.45 }}>{audienceFit}</div>
                                    </div>
                                  )}
                                  {estimatedImpact && (
                                    <div style={{ padding: '8px 10px', backgroundColor: '#f0fdf4', borderRadius: 7 }}>
                                      <div style={{ fontSize: 9, fontWeight: 700, color: '#15803d', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 3 }}>Estimated Impact</div>
                                      <div style={{ fontSize: 11, color: '#14532d', lineHeight: 1.45 }}>{estimatedImpact}</div>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                </div>
              )}
            </div>
          )}

          {/* ================================================================ */}
          {/* TAB: Plan */}
          {/* ================================================================ */}
          {activeTab === 'plan' && (
            <div>
              {!phase3HasData ? <Phase3Empty /> : !contentPlan || contentPlan.total_items === 0 ? (
                <div style={{ padding: 32, textAlign: 'center', color: '#64748b' }}>Content plan not yet generated. {websiteIdState && <button onClick={async () => setContentPlan(await getContentPlan(websiteIdState))} style={{ marginLeft: 8, padding: '6px 12px', fontSize: 13, backgroundColor: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer' }}>Refresh</button>}</div>
              ) : (
                <div>
                  {/* Summary row */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20, padding: '12px 16px', backgroundColor: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 10 }}>
                    <span style={{ fontSize: 13, color: '#0369a1', fontWeight: 600 }}>{contentPlan.total_items} content briefs</span>
                    <span style={{ fontSize: 13, color: '#64748b' }}>across {contentPlan.weeks.length} weeks</span>
                    <span style={{ fontSize: 12, color: '#64748b', marginLeft: 'auto' }}>
                      {contentPlan.weeks.flatMap(w => w.items).filter(i => i.search_volume).length} / {contentPlan.total_items} items have volume data
                    </span>
                  </div>

                  {contentPlan.weeks.map(week => (
                    <div key={week.week_number} style={{ marginBottom: 24 }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#475569', marginBottom: 10, padding: '6px 0', borderBottom: '2px solid #e2e8f0' }}>
                        Week {week.week_number}
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 12 }}>
                        {week.items.map(item => {
                          const fc = FUNNEL_COLORS[item.target_funnel_stage] ?? FUNNEL_COLORS.TOFU;
                          const typeColors: Record<string, string> = { pillar: '#7c3aed', supporting: '#0369a1', faq: '#0891b2', comparison: '#b45309', case_study: '#15803d' };
                          const diff = item.keyword_difficulty;
                          const diffColor = diff === null ? '#94a3b8' : diff <= 30 ? '#15803d' : diff <= 60 ? '#b45309' : '#dc2626';
                          const diffLabel = diff === null ? '—' : diff <= 30 ? 'Easy' : diff <= 60 ? 'Medium' : 'Hard';
                          const vol = item.search_volume;
                          const volStr = vol === null ? null : vol >= 1000 ? `${(vol / 1000).toFixed(1)}K` : `${vol}`;
                          return (
                            <div key={item.id} style={{ padding: '14px 16px', backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                              {/* Title */}
                              <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 10, lineHeight: 1.4 }}>{item.content_title}</div>

                              {/* Type + Funnel + Intent badges */}
                              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 10 }}>
                                <span style={{ padding: '2px 8px', fontSize: 11, color: 'white', backgroundColor: typeColors[item.content_type] ?? '#64748b', borderRadius: 99 }}>{item.content_type}</span>
                                <span style={{ padding: '2px 8px', fontSize: 11, backgroundColor: fc.bg, border: `1px solid ${fc.border}`, color: fc.text, borderRadius: 99 }}>{item.target_funnel_stage}</span>
                                <span style={{ padding: '2px 8px', fontSize: 11, backgroundColor: '#f1f5f9', color: '#64748b', borderRadius: 99, textTransform: 'capitalize' }}>{item.target_intent}</span>
                              </div>

                              {/* Keyword row */}
                              {item.target_keyword ? (
                                <div style={{ marginBottom: 10, padding: '8px 10px', backgroundColor: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 7 }}>
                                  <div style={{ marginBottom: 6 }}>
                                    <span style={{ fontSize: 10, fontWeight: 600, color: '#15803d', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Target Keyword</span>
                                    <div style={{ fontSize: 13, fontWeight: 700, color: '#166534', marginTop: 2 }}>"{item.target_keyword}"</div>
                                  </div>
                                  {/* Volume + Difficulty + CPC row */}
                                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                    {volStr && (
                                      <div style={{ textAlign: 'center', padding: '4px 10px', backgroundColor: '#dbeafe', borderRadius: 6 }}>
                                        <div style={{ fontSize: 14, fontWeight: 700, color: '#1d4ed8' }}>{volStr}</div>
                                        <div style={{ fontSize: 9, color: '#3b82f6', textTransform: 'uppercase' }}>searches/mo</div>
                                      </div>
                                    )}
                                    {diff !== null && (
                                      <div style={{ textAlign: 'center', padding: '4px 10px', backgroundColor: diff <= 30 ? '#dcfce7' : diff <= 60 ? '#fef3c7' : '#fee2e2', borderRadius: 6 }}>
                                        <div style={{ fontSize: 14, fontWeight: 700, color: diffColor }}>{diff}</div>
                                        <div style={{ fontSize: 9, color: diffColor, textTransform: 'uppercase' }}>{diffLabel}</div>
                                      </div>
                                    )}
                                    {item.cpc !== null && item.cpc !== undefined && item.cpc > 0 && (
                                      <div style={{ textAlign: 'center', padding: '4px 10px', backgroundColor: '#fdf4ff', borderRadius: 6 }}>
                                        <div style={{ fontSize: 14, fontWeight: 700, color: '#7c3aed' }}>${item.cpc.toFixed(2)}</div>
                                        <div style={{ fontSize: 9, color: '#7c3aed', textTransform: 'uppercase' }}>CPC</div>
                                      </div>
                                    )}
                                    {item.keyword_source && (
                                      <div style={{ marginLeft: 'auto', alignSelf: 'center', fontSize: 9, color: '#94a3b8', textTransform: 'uppercase' }}>{item.keyword_source.replace('_', ' ')}</div>
                                    )}
                                  </div>
                                  {/* Difficulty bar */}
                                  {diff !== null && (
                                    <div style={{ marginTop: 6, height: 3, backgroundColor: '#e2e8f0', borderRadius: 99 }}>
                                      <div style={{ height: '100%', width: `${diff}%`, backgroundColor: diffColor, borderRadius: 99, transition: 'width 0.3s' }} />
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <div style={{ marginBottom: 10, padding: '6px 10px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 7, fontSize: 11, color: '#94a3b8' }}>
                                  No keyword data — run Phase 3 again to enrich
                                </div>
                              )}

                              {/* Related keywords (collapsed) */}
                              {item.related_keywords && item.related_keywords.length > 0 && (
                                <div style={{ marginBottom: 8 }}>
                                  <div style={{ fontSize: 10, fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>Related</div>
                                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                                    {item.related_keywords.slice(0, 3).map((kw, i) => (
                                      <span key={i} style={{ padding: '1px 6px', fontSize: 10, backgroundColor: '#f1f5f9', color: '#475569', borderRadius: 4, border: '1px solid #e2e8f0' }}>{kw}</span>
                                    ))}
                                    {item.related_keywords.length > 3 && (
                                      <span style={{ padding: '1px 6px', fontSize: 10, color: '#94a3b8' }}>+{item.related_keywords.length - 3} more</span>
                                    )}
                                  </div>
                                </div>
                              )}

                              {/* Topic + rationale */}
                              <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: item.rationale ? 5 : 0 }}>Topic: {item.target_topic}</div>
                              {item.rationale && <p style={{ margin: 0, fontSize: 11, color: '#64748b', lineHeight: 1.4, fontStyle: 'italic' }}>{item.rationale}</p>}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shared components
// ---------------------------------------------------------------------------

function StatCard({ label, value, color = '#0369a1' }: { label: string; value: string | number; color?: string }) {
  return (
    <div style={{ padding: '16px 20px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, textAlign: 'center' }}>
      <div style={{ fontSize: 26, fontWeight: 700, color }}>{value}</div>
      <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>{label}</div>
    </div>
  );
}

function ScoreBadge({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div style={{ textAlign: 'center' }}>
      <div style={{ fontSize: 18, fontWeight: 700, color }}>{Math.round(value)}</div>
      <div style={{ fontSize: 10, color: '#94a3b8' }}>{label}</div>
    </div>
  );
}

function InfoCard({ title, value, wide = false }: { title: string; value: string | null; wide?: boolean }) {
  if (!value) return null;
  return (
    <div style={{ padding: '14px 18px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, gridColumn: wide ? '1 / -1' : undefined }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>{title}</div>
      <div style={{ fontSize: 14, color: '#1e293b', lineHeight: 1.5 }}>{value}</div>
    </div>
  );
}

function ListCard({ title, items, color = '#0369a1' }: { title: string; items: string[]; color?: string }) {
  if (!items?.length) return null;
  return (
    <div style={{ padding: '14px 18px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10 }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 }}>{title}</div>
      <ul style={{ margin: 0, padding: '0 0 0 16px' }}>
        {items.map((item, i) => <li key={i} style={{ fontSize: 13, color: '#334155', marginBottom: 4, lineHeight: 1.4 }}><span style={{ color }}>{item}</span></li>)}
      </ul>
    </div>
  );
}

export default App;
