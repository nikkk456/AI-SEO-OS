import { useState } from 'react';
import type { WebsiteSummary, IntelligenceData, TopicsData, SearchResponse } from './api';
import {
  submitWebsite,
  getCrawlJobs,
  getWebsiteSummary,
  getIntelligence,
  getTopics,
  searchContent,
  resumePipeline,
} from './api';
import './App.css';

type AppState = 'idle' | 'submitting' | 'crawling' | 'classifying' | 'extracting' | 'analyzing' | 'done' | 'error';

const ENTITY_COLORS: Record<string, { bg: string; border: string; text: string }> = {
  product:     { bg: '#eff6ff', border: '#bfdbfe', text: '#1d4ed8' },
  service:     { bg: '#f0fdf4', border: '#bbf7d0', text: '#15803d' },
  technology:  { bg: '#faf5ff', border: '#e9d5ff', text: '#7e22ce' },
  brand:       { bg: '#fff7ed', border: '#fed7aa', text: '#c2410c' },
  pain_point:  { bg: '#fef2f2', border: '#fecaca', text: '#b91c1c' },
  industry:    { bg: '#f0f9ff', border: '#bae6fd', text: '#0369a1' },
  feature:     { bg: '#fefce8', border: '#fef08a', text: '#854d0e' },
  competitor:  { bg: '#fff1f2', border: '#fecdd3', text: '#be123c' },
  audience:    { bg: '#f0fdfa', border: '#99f6e4', text: '#0f766e' },
};

function App() {
  const [url, setUrl] = useState('');
  const [state, setState] = useState<AppState>('idle');
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [websiteIdState, setWebsiteIdState] = useState<string | null>(null);
  const [summary, setSummary] = useState<WebsiteSummary | null>(null);
  const [intelligence, setIntelligence] = useState<IntelligenceData | null>(null);
  const [topics, setTopics] = useState<TopicsData | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResponse | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'intelligence' | 'entities' | 'topics' | 'search'>('overview');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;

    setError(null);
    setSummary(null);
    setIntelligence(null);
    setTopics(null);
    setSearchResults(null);
    setSearchQuery('');
    setState('submitting');
    setProgress(5);
    setStatusText('Submitting website for crawling...');

    try {
      let targetUrl = url.trim();
      if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
        targetUrl = 'https://' + targetUrl;
      }
      const submitRes = await submitWebsite(targetUrl);
      const wId = submitRes.website.id;
      const crawlJobId = submitRes.crawl_job.id;
      setWebsiteIdState(wId);
      setState('crawling');
      setProgress(10);
      setStatusText('Crawling in progress... This may take a few minutes.');

      // If crawl already done (re-submit of existing site), skip crawl polling
      if ((submitRes.crawl_job.status || '').toLowerCase() !== 'completed') {
        await pollCrawlStatus(wId, crawlJobId);
      }

      // Use resume endpoint to run only missing steps (classify + extract + analyze)
      setState('classifying');
      setProgress(72);
      setStatusText('Running pipeline steps...');
      const resumeRes = await resumePipeline(wId);

      setProgress(85);
      setStatusText('Loading crawl summary...');
      const summaryData = await getWebsiteSummary(wId);
      setSummary(summaryData);

      if (resumeRes.analysis_queued || resumeRes.steps_run.includes('analyze')) {
        setState('analyzing');
        setProgress(88);
        setStatusText('AI analysis in progress — chunking, embeddings, entity extraction...');
        const intel = await pollIntelligence(wId);
        setIntelligence(intel);
      } else {
        // Analysis was already complete
        const intel = await getIntelligence(wId);
        setIntelligence(intel);
      }

      try {
        const topicsData = await getTopics(wId);
        setTopics(topicsData);
      } catch (_) {
        // topics may not be ready yet — non-fatal
      }

      setState('done');
      setProgress(100);
      setStatusText('Complete!');
      setActiveTab('intelligence');
    } catch (err) {
      setState('error');
      setError(err instanceof Error ? err.message : 'Unknown error');
      setStatusText('');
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
        const crawlProgress = found > 0
          ? Math.min(10 + (crawled / Math.max(found, 1)) * 60, 70)
          : 15;
        setProgress(crawlProgress);
        setStatusText(`Crawling... ${crawled} pages crawled${found > 0 ? ` / ${found} found` : ''}`);
        const status = (targetJob.status || '').toLowerCase();
        if (status === 'completed') return;
        if (status === 'failed') throw new Error('Crawl job failed');
      }
      await sleep(4000);
    }
  };

  const pollIntelligence = async (wId: string): Promise<IntelligenceData> => {
    // Analysis runs async in Celery — poll until business_understanding is ready
    for (let attempt = 0; attempt < 60; attempt++) {
      await sleep(5000);
      const intel = await getIntelligence(wId);
      if (intel.analysis_ready) return intel;
      const dots = '.'.repeat((attempt % 3) + 1);
      setStatusText(`AI analysis running${dots} (chunks: ${intel.chunks.total}, entities: ${intel.entity_count})`);
    }
    // Return whatever we have after 5 minutes
    return await getIntelligence(wId);
  };

  const handleReset = () => {
    setUrl('');
    setState('idle');
    setProgress(0);
    setStatusText('');
    setWebsiteIdState(null);
    setSummary(null);
    setIntelligence(null);
    setTopics(null);
    setSearchResults(null);
    setSearchQuery('');
    setError(null);
    setActiveTab('overview');
  };

  const isProcessing = state !== 'idle' && state !== 'done' && state !== 'error';

  return (
    <div style={{ maxWidth: 1000, margin: '0 auto', padding: '32px 24px', fontFamily: 'system-ui, sans-serif' }}>
      {/* Header */}
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ margin: '0 0 6px', fontSize: 28, fontWeight: 700 }}>AI SEO Operating System</h1>
        <p style={{ margin: 0, color: '#64748b', fontSize: 15 }}>
          Crawl any website to extract semantic intelligence, entities, and business insights.
        </p>
      </div>

      {/* URL Form */}
      <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 8, marginBottom: 24 }}>
        <input
          type="text"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="Enter website URL (e.g., https://example.com)"
          disabled={state !== 'idle'}
          style={{
            flex: 1, padding: '12px 16px', fontSize: 15,
            border: '1px solid #d1d5db', borderRadius: 8, outline: 'none',
          }}
        />
        <button
          type="submit"
          disabled={state !== 'idle' || !url.trim()}
          style={{
            padding: '12px 24px', fontSize: 15, fontWeight: 600,
            backgroundColor: state === 'idle' ? '#2563eb' : '#94a3b8',
            color: 'white', border: 'none', borderRadius: 8,
            cursor: state === 'idle' ? 'pointer' : 'not-allowed',
          }}
        >
          {state === 'idle' ? 'Analyze' : 'Processing...'}
        </button>
        {state !== 'idle' && (
          <button type="button" onClick={handleReset}
            style={{
              padding: '12px 16px', fontSize: 15, backgroundColor: '#ef4444',
              color: 'white', border: 'none', borderRadius: 8, cursor: 'pointer',
            }}
          >
            Reset
          </button>
        )}
      </form>

      {/* Progress Bar */}
      {isProcessing && (
        <div style={{ marginBottom: 28 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <span style={{ fontSize: 13, color: '#475569' }}>{statusText}</span>
            <span style={{ fontSize: 13, color: '#475569', fontWeight: 600 }}>{Math.round(progress)}%</span>
          </div>
          <div style={{ width: '100%', height: 8, backgroundColor: '#e2e8f0', borderRadius: 99 }}>
            <div style={{
              width: `${progress}%`, height: '100%',
              backgroundColor: state === 'analyzing' ? '#7c3aed' : '#2563eb',
              borderRadius: 99, transition: 'width 0.5s ease',
            }} />
          </div>
          <div style={{ display: 'flex', gap: 20, marginTop: 10 }}>
            {(['crawling', 'classifying', 'extracting', 'analyzing'] as const).map((s) => {
              const stateOrder = ['submitting', 'crawling', 'classifying', 'extracting', 'analyzing'];
              const currentIdx = stateOrder.indexOf(state);
              const stepIdx = stateOrder.indexOf(s);
              const isDone = currentIdx > stepIdx;
              const isActive = s === state;
              return (
                <div key={s} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                  <div style={{
                    width: 8, height: 8, borderRadius: '50%',
                    backgroundColor: isDone ? '#22c55e' : isActive ? '#2563eb' : '#cbd5e1',
                  }} />
                  <span style={{ color: isDone ? '#15803d' : isActive ? '#1d4ed8' : '#94a3b8', textTransform: 'capitalize' }}>
                    {s === 'classifying' ? 'Classify' : s === 'extracting' ? 'Extract' : s === 'analyzing' ? 'AI Analysis' : 'Crawl'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Error */}
      {state === 'error' && (
        <div style={{
          padding: 16, backgroundColor: '#fef2f2', border: '1px solid #fecaca',
          borderRadius: 8, marginBottom: 24,
        }}>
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
              <a href={summary.website.root_url} target="_blank" rel="noreferrer"
                style={{ fontSize: 13, color: '#2563eb' }}>{summary.website.root_url}</a>
            </div>
            {intelligence?.analysis_ready && (
              <div style={{
                padding: '6px 14px', backgroundColor: '#dcfce7',
                border: '1px solid #86efac', borderRadius: 99,
                fontSize: 13, fontWeight: 600, color: '#15803d',
              }}>
                ✓ AI Analysis Complete
              </div>
            )}
          </div>

          {/* Tab Navigation */}
          <div style={{ display: 'flex', gap: 0, marginBottom: 24, borderBottom: '2px solid #e2e8f0' }}>
            {(['overview', 'intelligence', 'entities', 'topics', 'search'] as const).map((tab) => (
              <button key={tab} onClick={() => setActiveTab(tab)}
                style={{
                  padding: '10px 22px', fontSize: 14, fontWeight: 500,
                  background: 'none', border: 'none', cursor: 'pointer',
                  borderBottom: activeTab === tab ? '2px solid #2563eb' : '2px solid transparent',
                  color: activeTab === tab ? '#2563eb' : '#64748b',
                  marginBottom: -2, textTransform: 'capitalize',
                }}
              >
                {tab === 'intelligence' ? '🧠 Intelligence'
                 : tab === 'entities' ? '🏷️ Entities'
                 : tab === 'topics' ? '🗂️ Topics'
                 : tab === 'search' ? '🔍 Search'
                 : '📊 Overview'}
                {tab === 'entities' && intelligence && (
                  <span style={{
                    marginLeft: 6, padding: '1px 7px', backgroundColor: '#e0e7ff',
                    color: '#4f46e5', borderRadius: 99, fontSize: 11,
                  }}>{intelligence.entity_count}</span>
                )}
                {tab === 'topics' && topics && topics.total_topics > 0 && (
                  <span style={{
                    marginLeft: 6, padding: '1px 7px', backgroundColor: '#dcfce7',
                    color: '#15803d', borderRadius: 99, fontSize: 11,
                  }}>{topics.total_topics}</span>
                )}
              </button>
            ))}
          </div>

          {/* TAB: Overview */}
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
                  .map(([category, count]) => (
                    <div key={category} style={{
                      padding: '10px 14px', backgroundColor: '#f8fafc',
                      border: '1px solid #e2e8f0', borderRadius: 8,
                      display: 'flex', justifyContent: 'space-between',
                    }}>
                      <span style={{ textTransform: 'capitalize', fontSize: 14 }}>
                        {category.replace('_', ' ')}
                      </span>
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
                    {Object.entries(intelligence.intent_distribution)
                      .sort(([, a], [, b]) => b - a)
                      .map(([intent, count]) => {
                        const intentColors: Record<string, { bg: string; border: string; text: string }> = {
                          informational: { bg: '#f0f9ff', border: '#bae6fd', text: '#0369a1' },
                          commercial:    { bg: '#f0fdf4', border: '#bbf7d0', text: '#15803d' },
                          transactional: { bg: '#fff7ed', border: '#fed7aa', text: '#c2410c' },
                          navigational:  { bg: '#faf5ff', border: '#e9d5ff', text: '#7e22ce' },
                        };
                        const c = intentColors[intent] ?? { bg: '#f8fafc', border: '#e2e8f0', text: '#334155' };
                        return (
                          <div key={intent} style={{
                            padding: '14px 12px', backgroundColor: c.bg,
                            border: `1px solid ${c.border}`, borderRadius: 8, textAlign: 'center',
                          }}>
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
                    {['TOFU', 'MOFU', 'BOFU'].map((stage) => {
                      const count = intelligence.funnel_distribution[stage] ?? 0;
                      const stageColors: Record<string, { bg: string; border: string; text: string; label: string }> = {
                        TOFU: { bg: '#f0f9ff', border: '#bae6fd', text: '#0369a1', label: 'Top of Funnel' },
                        MOFU: { bg: '#faf5ff', border: '#e9d5ff', text: '#7e22ce', label: 'Middle of Funnel' },
                        BOFU: { bg: '#f0fdf4', border: '#bbf7d0', text: '#15803d', label: 'Bottom of Funnel' },
                      };
                      const c = stageColors[stage];
                      return (
                        <div key={stage} style={{
                          padding: '16px 12px', backgroundColor: c.bg,
                          border: `1px solid ${c.border}`, borderRadius: 8, textAlign: 'center',
                        }}>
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

          {/* TAB: Intelligence */}
          {activeTab === 'intelligence' && (
            <div>
              {!intelligence?.analysis_ready ? (
                <div style={{
                  padding: 32, textAlign: 'center', backgroundColor: '#fafafa',
                  border: '1px dashed #d1d5db', borderRadius: 10,
                }}>
                  <div style={{ fontSize: 32, marginBottom: 12 }}>⏳</div>
                  <p style={{ color: '#64748b', margin: 0 }}>
                    AI analysis is still running in the background. It may take 1–3 minutes.
                    Refresh this tab shortly.
                  </p>
                  {websiteIdState && (
                    <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 16 }}>
                      <button
                        onClick={async () => {
                          const intel = await getIntelligence(websiteIdState);
                          setIntelligence(intel);
                        }}
                        style={{
                          padding: '10px 20px', backgroundColor: '#2563eb',
                          color: 'white', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 14,
                        }}
                      >
                        Refresh Intelligence
                      </button>
                      <button
                        onClick={async () => {
                          try {
                            setState('analyzing');
                            setStatusText('Resuming pipeline...');
                            await resumePipeline(websiteIdState);
                            const intel = await pollIntelligence(websiteIdState);
                            setIntelligence(intel);
                            setState('done');
                            setStatusText('Complete!');
                          } catch (e) {
                            setState('error');
                            setError(e instanceof Error ? e.message : 'Resume failed');
                          }
                        }}
                        style={{
                          padding: '10px 20px', backgroundColor: '#15803d',
                          color: 'white', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 14,
                        }}
                      >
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
                      <ListCard
                        title="Value Propositions"
                        items={(intelligence.business_understanding.raw_analysis.value_propositions as string[]) ?? []}
                        color="#7e22ce"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ padding: 20, color: '#64748b', textAlign: 'center' }}>No business intelligence available yet.</div>
              )}
            </div>
          )}

          {/* TAB: Entities */}
          {activeTab === 'entities' && (
            <div>
              {!intelligence || intelligence.entity_count === 0 ? (
                <div style={{ padding: 32, textAlign: 'center', color: '#64748b' }}>
                  No entities extracted yet. Analysis may still be running.
                </div>
              ) : (
                Object.entries(intelligence.entities)
                  .sort(([, a], [, b]) => b.length - a.length)
                  .map(([type, items]) => {
                    const colors = ENTITY_COLORS[type] ?? { bg: '#f8fafc', border: '#e2e8f0', text: '#334155' };
                    return (
                      <div key={type} style={{ marginBottom: 24 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                          <span style={{
                            padding: '3px 12px', borderRadius: 99, fontSize: 12, fontWeight: 600,
                            backgroundColor: colors.bg, border: `1px solid ${colors.border}`, color: colors.text,
                            textTransform: 'capitalize',
                          }}>
                            {type.replace('_', ' ')}
                          </span>
                          <span style={{ fontSize: 12, color: '#94a3b8' }}>{items.length} found</span>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8 }}>
                          {items.map((item, i) => (
                            <div key={i} style={{
                              padding: '10px 14px',
                              backgroundColor: colors.bg,
                              border: `1px solid ${colors.border}`,
                              borderRadius: 8,
                            }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
                                <strong style={{ fontSize: 14, color: '#1e293b' }}>{item.name}</strong>
                                <div style={{ display: 'flex', gap: 4, flexShrink: 0, marginLeft: 6 }}>
                                  {item.page_count > 1 && (
                                    <span style={{
                                      fontSize: 11, fontWeight: 600, color: '#0369a1',
                                      padding: '1px 6px', backgroundColor: '#e0f2fe',
                                      border: '1px solid #bae6fd', borderRadius: 99,
                                    }}>
                                      {item.page_count}p
                                    </span>
                                  )}
                                  <span style={{
                                    fontSize: 11, fontWeight: 600, color: colors.text,
                                    padding: '1px 6px', backgroundColor: 'white',
                                    border: `1px solid ${colors.border}`, borderRadius: 99,
                                  }}>
                                    {Math.round(item.confidence * 100)}%
                                  </span>
                                </div>
                              </div>
                              {item.description && (
                                <p style={{ margin: 0, fontSize: 12, color: '#64748b', lineHeight: 1.4 }}>
                                  {item.description}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })
              )}
            </div>
          )}

          {/* TAB: Topics */}
          {activeTab === 'topics' && (
            <div>
              {!topics || topics.total_topics === 0 ? (
                <div style={{
                  padding: 32, textAlign: 'center', backgroundColor: '#fafafa',
                  border: '1px dashed #d1d5db', borderRadius: 10,
                }}>
                  <div style={{ fontSize: 32, marginBottom: 12 }}>🗂️</div>
                  <p style={{ color: '#64748b', margin: 0 }}>
                    Topics are extracted during AI analysis. They may still be processing.
                  </p>
                  {websiteIdState && (
                    <button
                      onClick={async () => {
                        const t = await getTopics(websiteIdState);
                        setTopics(t);
                      }}
                      style={{
                        marginTop: 16, padding: '10px 20px', backgroundColor: '#2563eb',
                        color: 'white', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 14,
                      }}
                    >
                      Refresh Topics
                    </button>
                  )}
                </div>
              ) : (
                <div>
                  <p style={{ margin: '0 0 20px', fontSize: 13, color: '#64748b' }}>
                    {topics.total_topics} topics extracted — showing parent topics and their subtopics.
                  </p>
                  {topics.topics.map((topic) => (
                    <div key={topic.id} style={{
                      marginBottom: 16, padding: '16px 20px',
                      backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10,
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                        <div>
                          <span style={{ fontSize: 16, fontWeight: 700, color: '#1e293b' }}>{topic.name}</span>
                          {topic.description && (
                            <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b', lineHeight: 1.4 }}>{topic.description}</p>
                          )}
                        </div>
                        <span style={{
                          padding: '3px 10px', backgroundColor: '#dcfce7',
                          border: '1px solid #86efac', borderRadius: 99,
                          fontSize: 12, fontWeight: 600, color: '#15803d',
                          flexShrink: 0, marginLeft: 12,
                        }}>
                          {topic.page_count} pages
                        </span>
                      </div>
                      {topic.subtopics.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                          {topic.subtopics.map((sub) => (
                            <div key={sub.id} style={{
                              padding: '5px 12px',
                              backgroundColor: 'white', border: '1px solid #d1d5db',
                              borderRadius: 8, fontSize: 13,
                            }}>
                              <span style={{ color: '#374151', fontWeight: 500 }}>{sub.name}</span>
                              {sub.page_count > 0 && (
                                <span style={{ marginLeft: 6, fontSize: 11, color: '#94a3b8' }}>{sub.page_count}p</span>
                              )}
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

          {/* TAB: Search */}
          {activeTab === 'search' && (
            <div>
              <div style={{ display: 'flex', gap: 10, marginBottom: 20 }}>
                <input
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  onKeyDown={async e => {
                    if (e.key === 'Enter' && searchQuery.trim() && websiteIdState) {
                      setSearchLoading(true);
                      try {
                        const res = await searchContent(websiteIdState, searchQuery.trim());
                        setSearchResults(res);
                      } finally {
                        setSearchLoading(false);
                      }
                    }
                  }}
                  placeholder="Search page content semantically... (press Enter)"
                  style={{
                    flex: 1, padding: '10px 14px', fontSize: 14,
                    border: '1px solid #d1d5db', borderRadius: 8, outline: 'none',
                  }}
                />
                <button
                  disabled={searchLoading || !searchQuery.trim()}
                  onClick={async () => {
                    if (!websiteIdState || !searchQuery.trim()) return;
                    setSearchLoading(true);
                    try {
                      const res = await searchContent(websiteIdState, searchQuery.trim());
                      setSearchResults(res);
                    } finally {
                      setSearchLoading(false);
                    }
                  }}
                  style={{
                    padding: '10px 20px', backgroundColor: '#2563eb', color: 'white',
                    border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 14,
                    opacity: searchLoading || !searchQuery.trim() ? 0.5 : 1,
                  }}
                >
                  {searchLoading ? 'Searching...' : 'Search'}
                </button>
              </div>
              <p style={{ margin: '0 0 20px', fontSize: 13, color: '#94a3b8' }}>
                Semantic vector search — finds pages by meaning, not just keywords.
              </p>

              {searchResults && (
                <div>
                  <p style={{ margin: '0 0 16px', fontSize: 13, color: '#64748b' }}>
                    {searchResults.results.length} results for "<strong>{searchResults.query}</strong>"
                  </p>
                  {searchResults.results.map((r, i) => {
                    const funnelColors: Record<string, { bg: string; text: string }> = {
                      TOFU: { bg: '#f0f9ff', text: '#0369a1' },
                      MOFU: { bg: '#faf5ff', text: '#7e22ce' },
                      BOFU: { bg: '#f0fdf4', text: '#15803d' },
                    };
                    const fc = r.funnel_stage ? (funnelColors[r.funnel_stage] ?? { bg: '#f8fafc', text: '#334155' }) : null;
                    return (
                      <div key={i} style={{
                        marginBottom: 14, padding: '14px 18px',
                        backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10,
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                          <div style={{ flex: 1 }}>
                            <a href={r.url} target="_blank" rel="noreferrer"
                              style={{ fontSize: 14, fontWeight: 600, color: '#2563eb', textDecoration: 'none' }}>
                              {r.title || r.url}
                            </a>
                            <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>{r.url}</div>
                          </div>
                          <div style={{ display: 'flex', gap: 6, flexShrink: 0, marginLeft: 10, alignItems: 'center' }}>
                            {r.funnel_stage && fc && (
                              <span style={{
                                padding: '2px 8px', fontSize: 11, fontWeight: 600,
                                backgroundColor: fc.bg, color: fc.text, borderRadius: 99,
                              }}>{r.funnel_stage}</span>
                            )}
                            {r.intent && (
                              <span style={{
                                padding: '2px 8px', fontSize: 11,
                                backgroundColor: '#f1f5f9', color: '#64748b', borderRadius: 99,
                                textTransform: 'capitalize',
                              }}>{r.intent}</span>
                            )}
                            <span style={{
                              padding: '2px 8px', fontSize: 11, fontWeight: 600,
                              backgroundColor: '#ecfdf5', color: '#059669', borderRadius: 99,
                            }}>
                              {Math.round(r.similarity * 100)}% match
                            </span>
                          </div>
                        </div>
                        {r.heading && (
                          <div style={{ fontSize: 12, color: '#7e22ce', marginBottom: 6, fontWeight: 500 }}>
                            § {r.heading}
                          </div>
                        )}
                        <p style={{ margin: 0, fontSize: 13, color: '#374151', lineHeight: 1.5 }}>
                          {r.content.length > 300 ? r.content.slice(0, 300) + '…' : r.content}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, color = '#0369a1' }: { label: string; value: string | number; color?: string }) {
  return (
    <div style={{
      padding: '16px 20px', backgroundColor: '#f8fafc',
      border: '1px solid #e2e8f0', borderRadius: 10, textAlign: 'center',
    }}>
      <div style={{ fontSize: 26, fontWeight: 700, color }}>{value}</div>
      <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>{label}</div>
    </div>
  );
}

function InfoCard({ title, value, wide = false }: { title: string; value: string | null; wide?: boolean }) {
  if (!value) return null;
  return (
    <div style={{
      padding: '14px 18px', backgroundColor: '#f8fafc',
      border: '1px solid #e2e8f0', borderRadius: 10,
      gridColumn: wide ? '1 / -1' : undefined,
    }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>
        {title}
      </div>
      <div style={{ fontSize: 14, color: '#1e293b', lineHeight: 1.5 }}>{value}</div>
    </div>
  );
}

function ListCard({ title, items, color = '#0369a1' }: { title: string; items: string[]; color?: string }) {
  if (!items?.length) return null;
  return (
    <div style={{
      padding: '14px 18px', backgroundColor: '#f8fafc',
      border: '1px solid #e2e8f0', borderRadius: 10,
    }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 }}>
        {title}
      </div>
      <ul style={{ margin: 0, padding: '0 0 0 16px' }}>
        {items.map((item, i) => (
          <li key={i} style={{ fontSize: 13, color: '#334155', marginBottom: 4, lineHeight: 1.4 }}>
            <span style={{ color }}>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default App;
