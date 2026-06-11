/**
 * PageRestructureModal — strategist report, not a rewrite diff.
 *
 * Layout (top to bottom):
 *   1. Page analysis card    — type, intent, topic, target query, quality
 *   2. Estimated impact      — qualitative: extractability, SEO risk, citation, effort
 *   3. Recommended changes   — fixes to apply/optional, with reasons
 *   4. Changes skipped       — fixes deliberately not applied, with reasons
 *   5. Restructured content  — full page, each section tagged preserved/modified/new/reordered
 *   6. Schema JSON-LD        — collapsible
 */
import { useState, useEffect, useCallback } from 'react';
import type { ReactNode } from 'react';
import { Check, AlertTriangle } from 'lucide-react';
import type {
  PageRestructure, RestructureSection, RecommendedChange, SkippedChange,
  RestructureValidation,
} from '../../../../lib/api';
import { triggerRestructure, getRestructure } from '../../../../lib/api';
import { Markdown } from '../plan/Markdown';
import { sleep } from '../../../../lib/utils';

interface Props {
  pageId: string;
  pageTitle: string;
  onClose: () => void;
}

const FIX_NAMES: Record<string, string> = {
  answer_first:       'Answer-First Opening',
  faq:                'FAQ Block',
  question_headings:  'Question Headings',
  citable_blocks:     'Citable Blocks',
  entity_enrichment:  'Entity Enrichment',
  author_signal:      'Author Signal',
  schema:             'Schema Markup',
  comparison_section: 'Comparison Section',
  summary_block:      'Summary Block',
  authority_links:    'Authority Links',
  original_data:      'Original Data / Stats',
  meta_desc:          'Meta Description',
  freshness:          'Freshness Date',
};

const CHANGE_META: Record<string, { label: string; color: string }> = {
  preserved: { label: 'Preserved', color: 'var(--text-faint)' },
  modified:  { label: 'Refined',   color: '#fbbf24' },
  new:       { label: 'Added',     color: '#4ade80' },
  reordered: { label: 'Reordered', color: '#60a5fa' },
};

export function PageRestructureModal({ pageId, pageTitle, onClose }: Props) {
  const [data, setData] = useState<PageRestructure | null>(null);
  const [copied, setCopied] = useState(false);
  const [schemaOpen, setSchemaOpen] = useState(false);

  const poll = useCallback(async () => {
    // v2 5-stage pipeline runs longer (worker time_limit 480s); poll up to ~6 min.
    for (let i = 0; i < 120; i++) {
      const r = await getRestructure(pageId).catch(() => null);
      if (!r) break;
      setData(r);
      if (r.status === 'ready' || r.status === 'failed') return;
      await sleep(3000);
    }
  }, [pageId]);

  useEffect(() => {
    async function start() {
      const existing = await getRestructure(pageId).catch(() => null);
      if (existing?.status === 'ready') { setData(existing); return; }
      if (existing?.status === 'generating') { setData(existing); await poll(); return; }
      const triggered = await triggerRestructure(pageId).catch(() => null);
      if (triggered) setData({
        page_id: pageId, status: 'generating', error: null, page_title: pageTitle, page_url: null,
        original_text: '', current_citability_score: 0, page_analysis: {}, recommended_changes: [],
        changes_to_skip: [], estimated_impact: {}, fix_decisions: [], competitor_gaps: [],
        competitor_context: null, validation: {}, restructured_sections: [], schema_jsonld: null,
        estimated_word_count: null, fixes_applied: [], model_used: null, generated_at: null,
      });
      await poll();
    }
    start();
  }, [pageId, pageTitle, poll]);

  const copyRestructured = () => {
    if (!data?.restructured_sections) return;
    navigator.clipboard.writeText(buildPlainText(data.restructured_sections));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const analysis = (data?.page_analysis && 'page_type' in data.page_analysis)
    ? data.page_analysis : null;
  const impact = (data?.estimated_impact && 'ai_extractability' in data.estimated_impact)
    ? data.estimated_impact : null;

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 9999,
      background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px',
    }}>
      <div style={{
        width: '92vw', height: '92vh', maxWidth: 1400,
        background: 'var(--surface)', border: '1px solid var(--surface-border)',
        borderRadius: 16, overflow: 'hidden', display: 'flex', flexDirection: 'column',
      }}>

        {/* ── Header ── */}
        <div style={{
          padding: '14px 24px', flexShrink: 0,
          borderBottom: '1px solid var(--surface-border)', background: 'var(--surface-mute)',
          display: 'flex', alignItems: 'center', gap: 16,
        }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--shell-green)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 3 }}>
              AEO Structural Analysis
            </div>
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-strong)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {pageTitle}
            </div>
          </div>
          <button onClick={onClose} style={{
            width: 30, height: 30, borderRadius: '50%', flexShrink: 0,
            background: 'transparent', border: '1px solid var(--surface-border)',
            cursor: 'pointer', color: 'var(--text-muted)', fontSize: 16,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>×</button>
        </div>

        {/* ── Loading ── */}
        {(!data || data.status === 'generating') && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-strong)' }}>Analyzing page structure…</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 380, textAlign: 'center' }}>
              Understanding page type and intent, fetching what AI engines currently cite for this query, then evaluating and verifying which structural changes improve AI citation without harming SEO. Takes 1–3 minutes.
            </div>
            <div style={{ display: 'flex', gap: 5 }}>
              {[0, 1, 2].map(i => (
                <div key={i} style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--shell-green)', animation: `pulse 1.2s ${i * 0.2}s ease-in-out infinite` }} />
              ))}
            </div>
            <style>{`@keyframes pulse{0%,100%{transform:scale(0.6);opacity:0.3}50%{transform:scale(1);opacity:1}}`}</style>
          </div>
        )}

        {/* ── Failed ── */}
        {data?.status === 'failed' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
            <div style={{ fontSize: 13, color: '#f87171' }}>Analysis failed: {data.error || 'Unknown error'}</div>
            <button onClick={async () => { await triggerRestructure(pageId); poll(); }}
              style={{ padding: '8px 20px', fontSize: 12, fontWeight: 600, background: 'var(--shell-green)', color: '#000', border: 'none', borderRadius: 8, cursor: 'pointer' }}>
              Retry
            </button>
          </div>
        )}

        {/* ── Ready ── */}
        {data?.status === 'ready' && (
          <div style={{ flex: 1, overflowY: 'auto', padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 20 }}>

            {/* 1. Page analysis */}
            {analysis && (
              <Card>
                <CardTitle>Page Understanding</CardTitle>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 14 }}>
                  <Field label="Page Type" value={analysis.page_type?.replace(/_/g, ' ')} />
                  <Field label="Primary Intent" value={analysis.primary_intent?.replace(/_/g, ' ')} />
                  <Field label="Primary Topic" value={analysis.primary_topic} />
                  <Field label="Target Query" value={analysis.target_query} />
                  <Field label="Content Quality" value={analysis.content_quality} quality />
                  <Field label="Structure Quality" value={analysis.existing_structure_quality} quality />
                </div>
              </Card>
            )}

            {/* 2. Estimated impact */}
            {impact && (
              <Card>
                <CardTitle>Estimated Impact</CardTitle>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: impact.summary ? 12 : 0 }}>
                  {typeof impact.score_before === 'number' && typeof impact.score_after === 'number' && (
                    <ImpactPill
                      label="Citability Score"
                      value={`${impact.score_before} → ${impact.score_after}`}
                      good={impact.score_after > impact.score_before}
                    />
                  )}
                  <ImpactPill label="AI Extractability" value={impact.ai_extractability} good={impact.ai_extractability === 'improved'} />
                  <ImpactPill label="SEO Risk" value={impact.seo_risk} good={impact.seo_risk === 'none'} bad={impact.seo_risk === 'high' || impact.seo_risk === 'medium'} />
                  <ImpactPill label="Citation Potential" value={impact.citation_potential} good={impact.citation_potential === 'higher'} />
                  <ImpactPill label="Effort" value={impact.effort} />
                </div>
                {impact.summary && (
                  <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.6 }}>{impact.summary}</p>
                )}
              </Card>
            )}

            {/* 2b. Verification — evidence-based, re-audited after generation */}
            {data.validation && 'fix_verified' in data.validation && (
              ((data.validation as RestructureValidation).fix_verified.length > 0 ||
               (data.validation as RestructureValidation).fix_failed.length > 0 ||
               data.competitor_gaps.length > 0) && (
                <Card>
                  <CardTitle>Verification & Competitive Grounding</CardTitle>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: data.competitor_gaps.length ? 12 : 0 }}>
                    {(data.validation as RestructureValidation).fix_verified.map((f) => (
                      <span key={`v-${f}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 10px', fontSize: 11, fontWeight: 600, borderRadius: 6, background: 'rgba(74,222,128,0.12)', color: '#4ade80', border: '1px solid rgba(74,222,128,0.3)' }}>
                        <Check size={11} /> {(FIX_NAMES[f] || f)} verified
                      </span>
                    ))}
                    {(data.validation as RestructureValidation).fix_failed.map((f) => (
                      <span key={`f-${f}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 10px', fontSize: 11, fontWeight: 600, borderRadius: 6, background: 'rgba(248,113,113,0.1)', color: '#f87171', border: '1px solid rgba(248,113,113,0.3)' }}>
                        <AlertTriangle size={11} /> {(FIX_NAMES[f] || f)} unconfirmed
                      </span>
                    ))}
                  </div>
                  {data.competitor_gaps.length > 0 && (
                    <div>
                      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
                        What cited competitors have
                      </div>
                      <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.6 }}>
                        {data.competitor_gaps.map((g, i) => <li key={i}>{g}</li>)}
                      </ul>
                    </div>
                  )}
                </Card>
              )
            )}

            {/* 3 + 4. Recommended + skipped, side by side */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <Card>
                <CardTitle>Recommended Changes ({data.recommended_changes.length})</CardTitle>
                {data.recommended_changes.length === 0 ? (
                  <EmptyNote text="No structural changes recommended — this page is already well-structured for AI citation." />
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {data.recommended_changes.map((c, i) => <RecommendedRow key={i} change={c} />)}
                  </div>
                )}
              </Card>
              <Card>
                <CardTitle>Skipped Fixes ({data.changes_to_skip.length})</CardTitle>
                {data.changes_to_skip.length === 0 ? (
                  <EmptyNote text="No fixes skipped." />
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {data.changes_to_skip.map((c, i) => <SkippedRow key={i} change={c} />)}
                  </div>
                )}
              </Card>
            </div>

            {/* 5. Restructured content */}
            <Card>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                <CardTitle noMargin>Restructured Page</CardTitle>
                <button onClick={copyRestructured} style={{
                  padding: '6px 14px', fontSize: 11, fontWeight: 600,
                  background: 'var(--shell-green)', color: '#000', border: 'none', borderRadius: 7, cursor: 'pointer',
                }}>
                  {copied ? 'Copied!' : 'Copy Content'}
                </button>
              </div>
              {data.meta_description && (
                <div style={{
                  marginBottom: 16, padding: '10px 14px', borderRadius: 8,
                  background: 'var(--surface)', border: '1px dashed var(--surface-border)',
                }}>
                  <div style={{ fontSize: 9, fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>
                    New Meta Description ({data.meta_description.length} chars)
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-default)', lineHeight: 1.5 }}>{data.meta_description}</div>
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                {data.restructured_sections.map((s, i) => <ContentSection key={i} section={s} />)}
              </div>
            </Card>

            {/* 6. Schema */}
            {data.schema_jsonld && (
              <Card>
                <button onClick={() => setSchemaOpen(o => !o)} style={{
                  display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none',
                  cursor: 'pointer', padding: 0, fontSize: 12, fontWeight: 600, color: 'var(--text-strong)',
                }}>
                  <span>JSON-LD Schema</span>
                  <span style={{ fontSize: 10, color: 'var(--text-faint)' }}>{schemaOpen ? '▲' : '▼'}</span>
                </button>
                {schemaOpen && (
                  <pre style={{
                    marginTop: 12, marginBottom: 0, fontSize: 10, background: 'var(--surface-mute)',
                    color: 'var(--text-default)', padding: 14, borderRadius: 8,
                    border: '1px solid var(--surface-border)', overflowX: 'auto',
                  }}>
                    {`<script type="application/ld+json">\n${JSON.stringify(data.schema_jsonld, null, 2)}\n</script>`}
                  </pre>
                )}
              </Card>
            )}

            {data.model_used && (
              <div style={{ fontSize: 10, color: 'var(--text-faint)', textAlign: 'right' }}>Generated by {data.model_used}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Building blocks ───────────────────────────────────────────────────────────

function Card({ children }: { children: ReactNode }) {
  return (
    <div style={{
      background: 'var(--surface-mute)', border: '1px solid var(--surface-border)',
      borderRadius: 12, padding: '16px 18px',
    }}>
      {children}
    </div>
  );
}

function CardTitle({ children, noMargin }: { children: ReactNode; noMargin?: boolean }) {
  return (
    <div style={{
      fontSize: 10, fontWeight: 700, color: 'var(--text-faint)',
      textTransform: 'uppercase', letterSpacing: '0.08em',
      marginBottom: noMargin ? 0 : 12,
    }}>
      {children}
    </div>
  );
}

function Field({ label, value, quality }: { label: string; value?: string | null; quality?: boolean }) {
  const qualityColor = quality && value
    ? ({ poor: '#f87171', fair: '#fb923c', good: '#4ade80', excellent: '#4ade80' }[value] ?? 'var(--text-strong)')
    : 'var(--text-strong)';
  return (
    <div>
      <div style={{ fontSize: 9, fontWeight: 600, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 3 }}>{label}</div>
      <div style={{ fontSize: 13, fontWeight: 600, color: qualityColor, textTransform: quality ? 'capitalize' : 'none' }}>
        {value || '—'}
      </div>
    </div>
  );
}

function ImpactPill({ label, value, good, bad }: { label: string; value: string; good?: boolean; bad?: boolean }) {
  const color = good ? '#4ade80' : bad ? '#f87171' : 'var(--text-muted)';
  return (
    <div style={{
      padding: '7px 12px', borderRadius: 8,
      background: 'var(--surface)', border: '1px solid var(--surface-border)',
    }}>
      <div style={{ fontSize: 9, fontWeight: 600, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }}>{label}</div>
      <div style={{ fontSize: 13, fontWeight: 700, color, textTransform: 'capitalize' }}>{value}</div>
    </div>
  );
}

function PointsBadge({ points, forfeit }: { points?: number; forfeit?: boolean }) {
  if (!points) return null;
  const color = forfeit ? '#fb923c' : 'var(--shell-green)';
  return (
    <span style={{
      fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 4, flexShrink: 0,
      color, border: `1px solid ${color}`, letterSpacing: '0.04em',
    }}>
      {forfeit ? `forfeits ${points} pts` : `+${points} pts`}
    </span>
  );
}

function RecommendedRow({ change }: { change: RecommendedChange }) {
  const isApply = change.status === 'apply';
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
      <span style={{
        fontSize: 9, fontWeight: 700, padding: '3px 8px', borderRadius: 5, flexShrink: 0, marginTop: 1,
        background: isApply ? 'rgba(0,255,136,0.08)' : 'var(--surface)',
        color: isApply ? 'var(--shell-green)' : 'var(--text-muted)',
        border: `1px solid ${isApply ? 'rgba(0,255,136,0.25)' : 'var(--surface-border)'}`,
        textTransform: 'uppercase', letterSpacing: '0.04em',
      }}>
        {change.status}
      </span>
      <div style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-strong)' }}>
            {FIX_NAMES[change.fix] || change.fix}
          </span>
          <PointsBadge points={change.points_at_stake} />
          {change.escalated && (
            <span title="The deterministic audit scores this signal 0 — applied in minimal form so the points are recoverable."
              style={{ fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 4, color: '#60a5fa', border: '1px solid #60a5fa', letterSpacing: '0.04em' }}>
              audit-enforced
            </span>
          )}
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>{change.reason}</div>
      </div>
    </div>
  );
}

function SkippedRow({ change }: { change: SkippedChange }) {
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
      <span style={{ color: 'var(--text-faint)', fontSize: 13, flexShrink: 0, marginTop: 1 }}>—</span>
      <div style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-muted)' }}>
            {FIX_NAMES[change.fix] || change.fix}
          </span>
          <PointsBadge points={change.points_at_stake} forfeit />
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-faint)', lineHeight: 1.5 }}>{change.reason}</div>
      </div>
    </div>
  );
}

function EmptyNote({ text }: { text: string }) {
  return <div style={{ fontSize: 12, color: 'var(--text-faint)', lineHeight: 1.6 }}>{text}</div>;
}

function ContentSection({ section }: { section: RestructureSection }) {
  const meta = CHANGE_META[section.change_type] ?? CHANGE_META.preserved;
  const showTag = section.change_type !== 'preserved';

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
        {section.heading && (
          <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: 'var(--text-strong)' }}>{section.heading}</h3>
        )}
        {showTag && (
          <span style={{
            fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 4, flexShrink: 0,
            color: meta.color, border: `1px solid ${meta.color}`, background: 'transparent',
            textTransform: 'uppercase', letterSpacing: '0.06em',
          }}>
            {meta.label}
          </span>
        )}
      </div>

      {section.change_note && showTag && (
        <div style={{ fontSize: 11, color: 'var(--text-faint)', marginBottom: 8, fontStyle: 'italic' }}>
          {section.change_note}
        </div>
      )}

      {section.type !== 'faq' && section.content && (
        <Markdown>{section.content}</Markdown>
      )}

      {section.type === 'faq' && section.items?.length ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {section.items.map((item, i) => (
            <div key={i} style={{ padding: '11px 14px', background: 'var(--surface)', border: '1px solid var(--surface-border)', borderRadius: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-strong)', marginBottom: 5 }}>{item.question}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6 }}>
                <Markdown muted>{item.answer}</Markdown>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function buildPlainText(sections: RestructureSection[]): string {
  return sections.map(s => {
    let out = '';
    if (s.heading) out += `## ${s.heading}\n\n`;
    if (s.content) out += `${s.content}\n\n`;
    if (s.items) for (const item of s.items) out += `**${item.question}**\n${item.answer}\n\n`;
    return out;
  }).join('');
}
