/**
 * Admin website inspector tabs — one per data domain. Each tab lazily fetches
 * its own slice from the hardened /api/v1/admin/websites/{id}/... endpoints and
 * renders the raw rows with the generic primitives. Read-only.
 */

import { useEffect, useState } from 'react';
import { LogoLoader } from '../../LogoLoader';
import {
  getAdminWebsitePages, getAdminWebsitePageDetail, getAdminWebsiteEntities,
  getAdminWebsiteTopics, getAdminWebsiteAuthority, getAdminWebsiteGaps,
  getAdminWebsiteStrategy, getAdminWebsiteLinks, getAdminWebsiteAiReadiness,
  getAdminWebsiteAiVisibility, getAdminWebsiteArticles, getAdminWebsiteCalendar,
  getAdminWebsiteRestructures, getAdminWebsiteGsc,
  type AdminWebsiteOverview, type DbRow,
} from '../../../lib/adminApi';
import {
  DataTable, JsonView, RecordCard, SectionHeader, CountGrid, Stack, Empty,
} from './primitives';

// ---------------------------------------------------------------------------
// Async section loader
// ---------------------------------------------------------------------------

function useSection<T>(loader: () => Promise<T>, websiteId: string) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError(null);
    loader()
      .then(d => { if (!cancelled) setData(d); })
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [websiteId]);
  return { data, loading, error };
}

function SectionState({ loading, error }: { loading: boolean; error: string | null }) {
  if (loading) return <LogoLoader inline size={22} label="Loading…" />;
  if (error) return <div style={{ color: 'var(--shell-danger)', fontSize: 13, padding: 16 }}>{error}</div>;
  return null;
}

// ---------------------------------------------------------------------------
// Overview (data passed in — already loaded by the page for the badges)
// ---------------------------------------------------------------------------

export function InspectorOverview({ data }: { data: AdminWebsiteOverview }) {
  return (
    <Stack>
      <CountGrid counts={data.counts} />
      <RecordCard title="Website" row={data.website} />
      {data.owner && <RecordCard title="Owner" row={data.owner} />}
      {data.business_understanding && (
        <div>
          <SectionHeader title="Business Understanding" />
          <div style={{ marginTop: 8 }}><JsonView value={data.business_understanding} collapsed={false} /></div>
        </div>
      )}
      <DataTable title="Crawl Jobs" rows={data.crawl_jobs} emptyLabel="No crawl jobs" />
      <DataTable title="Pipeline Runs" rows={data.pipeline_runs} emptyLabel="No pipeline runs" />
      <DataTable title="Analysis Snapshots" rows={data.analysis_snapshots} emptyLabel="No snapshots" />
      <DataTable title="Crawl Errors" rows={data.crawl_errors} emptyLabel="No crawl errors" />
    </Stack>
  );
}

// ---------------------------------------------------------------------------
// Raw pages (list + per-page detail drawer)
// ---------------------------------------------------------------------------

export function InspectorPages({ websiteId }: { websiteId: string }) {
  const { data, loading, error } = useSection(() => getAdminWebsitePages(websiteId, 1000, 0), websiteId);
  const [detail, setDetail] = useState<DbRow | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const openPage = async (pageId: string) => {
    setDetailLoading(true);
    try {
      const res = await getAdminWebsitePageDetail(websiteId, pageId);
      setDetail({ ...res.page, _restructure: res.restructure });
    } finally {
      setDetailLoading(false);
    }
  };

  if (loading || error) return <SectionState loading={loading} error={error} />;
  if (!data) return null;

  return (
    <Stack>
      <SectionHeader title="Crawled Pages" count={data.total}
        right={<span style={{ fontSize: 11, color: 'var(--text-faint)' }}>showing {data.pages.length} of {data.total} · click a row to open the full page (HTML + extracted text)</span>} />
      <div style={{
        background: 'var(--surface)', border: '1px solid var(--surface-border)',
        borderRadius: 12, overflow: 'hidden',
      }}>
        <div style={{ overflowX: 'auto', maxHeight: 520 }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 12.5 }}>
            <thead>
              <tr>
                {['url', 'page_classification', 'citability_score', 'word_count', 'status_code', 'depth'].map(c => (
                  <th key={c} style={{
                    textAlign: 'left', padding: '8px 12px', fontSize: 11, fontWeight: 600,
                    color: 'var(--text-muted)', borderBottom: '1px solid var(--surface-border)',
                    position: 'sticky', top: 0, background: 'var(--surface-2)', whiteSpace: 'nowrap',
                  }}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.pages.map((p, i) => (
                <tr key={String(p.id)} onClick={() => openPage(String(p.id))}
                  style={{ cursor: 'pointer', background: i % 2 ? 'var(--surface)' : 'var(--surface-soft)' }}>
                  <td style={pageTd}><span style={{ color: 'var(--accent-info-text)' }}>{String(p.url ?? '')}</span></td>
                  <td style={pageTd}>{String(p.page_classification ?? '—')}</td>
                  <td style={pageTd}>{p.citability_score == null ? '—' : String(p.citability_score)}</td>
                  <td style={pageTd}>{p.word_count == null ? '—' : String(p.word_count)}</td>
                  <td style={pageTd}>{p.status_code == null ? '—' : String(p.status_code)}</td>
                  <td style={pageTd}>{String(p.depth ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {detailLoading && <LogoLoader inline size={20} label="Loading page…" />}
      {detail && !detailLoading && (
        <div>
          <SectionHeader title="Page Detail" right={
            <button onClick={() => setDetail(null)} style={closeBtn}>close ✕</button>
          } />
          <div style={{ marginTop: 8 }}><RecordCard row={detail} /></div>
        </div>
      )}
    </Stack>
  );
}

const pageTd: React.CSSProperties = {
  padding: '8px 12px', borderBottom: '1px solid var(--surface-border)',
  color: 'var(--text-strong)', maxWidth: 460, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
};
const closeBtn: React.CSSProperties = {
  fontSize: 11, color: 'var(--text-muted)', background: 'var(--surface-mute)',
  border: '1px solid var(--surface-border)', borderRadius: 6, padding: '3px 9px', cursor: 'pointer',
};

// ---------------------------------------------------------------------------
// Simple single/multi-table sections
// ---------------------------------------------------------------------------

export function InspectorEntities({ websiteId }: { websiteId: string }) {
  const { data, loading, error } = useSection(() => getAdminWebsiteEntities(websiteId), websiteId);
  if (loading || error) return <SectionState loading={loading} error={error} />;
  return <DataTable title="Entities" rows={data?.entities ?? []} emptyLabel="No entities" />;
}

export function InspectorTopics({ websiteId }: { websiteId: string }) {
  const { data, loading, error } = useSection(() => getAdminWebsiteTopics(websiteId), websiteId);
  if (loading || error) return <SectionState loading={loading} error={error} />;
  return (
    <Stack>
      <DataTable title="Topics" rows={data?.topics ?? []} emptyLabel="No topics" />
      <DataTable title="Page ↔ Topic links" rows={data?.page_topics ?? []} emptyLabel="No page-topic links" />
    </Stack>
  );
}

export function InspectorAuthority({ websiteId }: { websiteId: string }) {
  const { data, loading, error } = useSection(() => getAdminWebsiteAuthority(websiteId), websiteId);
  if (loading || error) return <SectionState loading={loading} error={error} />;
  return <DataTable title="Topical Authority Scores" rows={data?.authority_scores ?? []} emptyLabel="No authority scores" />;
}

export function InspectorGaps({ websiteId }: { websiteId: string }) {
  const { data, loading, error } = useSection(() => getAdminWebsiteGaps(websiteId), websiteId);
  if (loading || error) return <SectionState loading={loading} error={error} />;
  return (
    <Stack>
      <DataTable title="Content Gaps" rows={data?.content_gaps ?? []} emptyLabel="No content gaps" />
      <DataTable title="Strategic Content Gaps" rows={data?.strategic_content_gaps ?? []} emptyLabel="No strategic gaps" />
      <DataTable title="Competitor Gap Analyses" rows={data?.competitor_gap_analyses ?? []} emptyLabel="No competitor analyses" />
    </Stack>
  );
}

export function InspectorStrategy({ websiteId }: { websiteId: string }) {
  const { data, loading, error } = useSection(() => getAdminWebsiteStrategy(websiteId), websiteId);
  if (loading || error) return <SectionState loading={loading} error={error} />;
  return (
    <Stack>
      <DataTable title="SEO / AEO Recommendations" rows={data?.seo_recommendations ?? []} emptyLabel="No recommendations" />
      <DataTable title="Content Refresh Recommendations" rows={data?.content_refresh_recommendations ?? []} emptyLabel="No refresh recommendations" />
      <DataTable title="Funnel Risk Reports" rows={data?.funnel_risk_reports ?? []} emptyLabel="No funnel risk reports" />
    </Stack>
  );
}

export function InspectorLinks({ websiteId }: { websiteId: string }) {
  const { data, loading, error } = useSection(() => getAdminWebsiteLinks(websiteId), websiteId);
  if (loading || error) return <SectionState loading={loading} error={error} />;
  return <DataTable title="Internal Link Suggestions" rows={data?.internal_link_suggestions ?? []} emptyLabel="No link suggestions" />;
}

export function InspectorAiReadiness({ websiteId }: { websiteId: string }) {
  const { data, loading, error } = useSection(() => getAdminWebsiteAiReadiness(websiteId), websiteId);
  if (loading || error) return <SectionState loading={loading} error={error} />;
  return (
    <Stack>
      <DataTable title="Per-Page AEO Audit (citability / schema / zero-click)"
        rows={data?.page_audit ?? []} emptyLabel="No page audit data"
        preferredColumns={['url', 'citability_score', 'citability_band', 'citability_profile', 'zero_click_risk']} />
      <DataTable title="E-E-A-T Scores" rows={data?.eeat_scores ?? []} emptyLabel="No E-E-A-T scores" />
      <DataTable title="Entity Optimization Plans" rows={data?.entity_optimization_plans ?? []} emptyLabel="No entity optimization plans" />
      <DataTable title="Analysis Snapshots" rows={data?.analysis_snapshots ?? []} emptyLabel="No snapshots" />
    </Stack>
  );
}

export function InspectorAiVisibility({ websiteId }: { websiteId: string }) {
  const { data, loading, error } = useSection(() => getAdminWebsiteAiVisibility(websiteId), websiteId);
  if (loading || error) return <SectionState loading={loading} error={error} />;
  return (
    <Stack>
      <DataTable title="Visibility Runs" rows={data?.runs ?? []} emptyLabel="No visibility runs"
        preferredColumns={['started_at', 'status', 'queries_total', 'queries_cited', 'share_of_voice', 'brand_recognized']} />
      <DataTable title="Query Panel" rows={data?.queries ?? []} emptyLabel="No queries"
        preferredColumns={['query_text', 'category', 'source', 'is_active']} />
      <DataTable title="Per-(query × engine) Results" rows={data?.results ?? []} emptyLabel="No results"
        preferredColumns={['engine', 'our_domain_cited', 'cite_position', 'brand_mentioned']} />
    </Stack>
  );
}

export function InspectorCalendar({ websiteId }: { websiteId: string }) {
  const { data, loading, error } = useSection(() => getAdminWebsiteCalendar(websiteId), websiteId);
  if (loading || error) return <SectionState loading={loading} error={error} />;
  return <DataTable title="Content Calendar / Schedule" rows={data?.calendar_items ?? []} emptyLabel="No calendar items"
    preferredColumns={['week_number', 'title', 'content_type', 'funnel_stage', 'status', 'source']} />;
}

export function InspectorRestructures({ websiteId }: { websiteId: string }) {
  const { data, loading, error } = useSection(() => getAdminWebsiteRestructures(websiteId), websiteId);
  if (loading || error) return <SectionState loading={loading} error={error} />;
  return <DataTable title="Page Restructures" rows={data?.restructures ?? []} emptyLabel="No restructures"
    preferredColumns={['page_url', 'status', 'estimated_citability_score', 'estimated_word_count']} />;
}

export function InspectorGsc({ websiteId }: { websiteId: string }) {
  const { data, loading, error } = useSection(() => getAdminWebsiteGsc(websiteId), websiteId);
  if (loading || error) return <SectionState loading={loading} error={error} />;
  return <DataTable title="GSC Keyword Snapshots" rows={data?.gsc_snapshots ?? []} emptyLabel="No GSC data (Search Console not connected)" />;
}

// ---------------------------------------------------------------------------
// Generated articles — readable article body + full draft pipeline data
// ---------------------------------------------------------------------------

export function InspectorArticles({ websiteId }: { websiteId: string }) {
  const { data, loading, error } = useSection(() => getAdminWebsiteArticles(websiteId), websiteId);
  if (loading || error) return <SectionState loading={loading} error={error} />;
  const drafts = data?.article_drafts ?? [];
  return (
    <Stack>
      <SectionHeader title="Generated Article Drafts" count={drafts.length} />
      {drafts.length === 0 && <Empty label="No articles generated by the owner yet" />}
      {drafts.map(d => <ArticleCard key={String(d.id)} draft={d} />)}
      <DataTable title="Content Plans (briefs)" rows={data?.content_plans ?? []} emptyLabel="No content plans"
        preferredColumns={['content_title', 'content_type', 'target_keyword', 'status', 'priority']} />
      <DataTable title="Article Performance" rows={data?.article_performance ?? []} emptyLabel="No performance data" />
    </Stack>
  );
}

function ArticleCard({ draft }: { draft: DbRow }) {
  const [open, setOpen] = useState(false);
  const content = draft.article_content as ArticleContent | null;
  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)', borderRadius: 12, overflow: 'hidden' }}>
      <div style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottom: open ? '1px solid var(--surface-border)' : 'none' }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-strong)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {String(draft.title_tag ?? content?.h1 ?? 'Untitled article')}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
            status: {String(draft.status ?? '—')} · words: {String(draft.estimated_word_count ?? '—')} ·
            est. citability: {String(draft.estimated_citability_score ?? '—')} ·
            recommendation: {String(draft.publish_recommendation ?? '—')}
          </div>
        </div>
        <button onClick={() => setOpen(o => !o)} style={closeBtn}>{open ? 'hide' : 'view full'}</button>
      </div>
      {open && (
        <div style={{ padding: 16 }}>
          <Stack>
            {content && <ArticleBody content={content} />}
            <Detail label="SEO meta" value={{ title_tag: draft.title_tag, meta_description: draft.meta_description, slug: draft.slug }} />
            {draft.schema_jsonld ? <Detail label="JSON-LD schema" value={draft.schema_jsonld} /> : null}
            {draft.outline ? <Detail label="Outline (Phase 3)" value={draft.outline} /> : null}
            {draft.research_context ? <Detail label="Research context (Phase 2)" value={draft.research_context} /> : null}
            {draft.audit_report ? <Detail label="Audit report (Phase 4)" value={draft.audit_report} /> : null}
            {draft.publish_score ? <Detail label="Publish score (Phase 5)" value={draft.publish_score} /> : null}
            <Detail label="Full raw draft row" value={draft} />
          </Stack>
        </div>
      )}
    </div>
  );
}

interface ArticleContent {
  h1?: string;
  introduction?: string;
  sections?: { heading?: string; content?: string }[];
  faq?: { question?: string; answer?: string }[];
  conclusion?: string;
  author_note?: string;
}

function ArticleBody({ content }: { content: ArticleContent }) {
  return (
    <div style={{ background: 'var(--surface-soft)', border: '1px solid var(--surface-border)', borderRadius: 10, padding: 18, lineHeight: 1.6, color: 'var(--text-default)', fontSize: 14 }}>
      {content.h1 && <h1 style={{ fontSize: 22, color: 'var(--text-strong)', margin: '0 0 12px' }}>{content.h1}</h1>}
      {content.introduction && <p style={{ marginTop: 0 }}>{content.introduction}</p>}
      {(content.sections ?? []).map((s, i) => (
        <div key={i} style={{ marginTop: 16 }}>
          {s.heading && <h2 style={{ fontSize: 17, color: 'var(--text-strong)', margin: '0 0 6px' }}>{s.heading}</h2>}
          {s.content && <div style={{ whiteSpace: 'pre-wrap' }}>{s.content}</div>}
        </div>
      ))}
      {content.faq && content.faq.length > 0 && (
        <div style={{ marginTop: 18 }}>
          <h2 style={{ fontSize: 17, color: 'var(--text-strong)', margin: '0 0 8px' }}>FAQ</h2>
          {content.faq.map((f, i) => (
            <div key={i} style={{ marginBottom: 10 }}>
              <div style={{ fontWeight: 600, color: 'var(--text-strong)' }}>{f.question}</div>
              <div>{f.answer}</div>
            </div>
          ))}
        </div>
      )}
      {content.conclusion && (
        <div style={{ marginTop: 16 }}>
          <h2 style={{ fontSize: 17, color: 'var(--text-strong)', margin: '0 0 6px' }}>Conclusion</h2>
          <div style={{ whiteSpace: 'pre-wrap' }}>{content.conclusion}</div>
        </div>
      )}
      {content.author_note && <p style={{ marginTop: 16, fontStyle: 'italic', color: 'var(--text-muted)' }}>{content.author_note}</p>}
    </div>
  );
}

function Detail({ label, value }: { label: string; value: unknown }) {
  return (
    <div>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>{label}</div>
      <JsonView value={value} />
    </div>
  );
}
