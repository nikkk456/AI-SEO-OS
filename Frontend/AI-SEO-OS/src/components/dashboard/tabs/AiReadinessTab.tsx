import { useState } from 'react';
import type { AiReadinessData, CitabilityPage } from '../../../lib/api';

interface Props {
  aiReadiness: AiReadinessData | null;
  websiteId: string | null;
  onRefresh: () => void;
}

const RISK_COLORS: Record<string, { bg: string; border: string; text: string }> = {
  high:   { bg: 'var(--accent-danger-bg)', border: 'var(--accent-danger-border)', text: 'var(--accent-danger-text)' },
  medium: { bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)', text: 'var(--accent-warning-text)' },
  low:    { bg: 'var(--accent-success-bg)', border: 'var(--accent-success-border)', text: 'var(--accent-success-text)' },
};

const EFFORT_COLORS: Record<string, { bg: string; text: string }> = {
  low:    { bg: 'var(--accent-success-bg)', text: 'var(--accent-success-text)' },
  medium: { bg: 'var(--accent-warning-bg)', text: 'var(--accent-warning-text)' },
  high:   { bg: 'var(--accent-danger-bg)', text: 'var(--accent-danger-text)' },
};

const FIX_AREA_LABELS: Record<string, string> = {
  answer_first: 'Answer-First',
  schema: 'Schema',
  headings: 'Headings',
  author: 'Author',
  freshness: 'Freshness',
  authority_links: 'Authority Links',
  meta_desc: 'Meta Description',
  original_data: 'Original Data',
  structure: 'Structure',
};

const BAND_LABELS: Record<string, string> = {
  highly_citable: 'Highly Citable',
  partially_citable: 'Partially Citable',
  needs_work: 'Needs Work',
  not_ai_ready: 'Not AI-Ready',
};

const BAND_COLORS: Record<string, { bg: string; border: string; text: string }> = {
  highly_citable: { bg: 'var(--accent-success-bg)', border: 'var(--accent-success-border)', text: 'var(--accent-success-text)' },
  partially_citable: { bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)', text: 'var(--accent-warning-text)' },
  needs_work: { bg: 'var(--accent-orange-bg)', border: 'var(--accent-orange-border)', text: 'var(--accent-orange-text)' },
  not_ai_ready: { bg: 'var(--accent-danger-bg)', border: 'var(--accent-danger-border)', text: 'var(--accent-danger-text)' },
};

function scoreColor(score: number): string {
  return score >= 80 ? 'var(--accent-success-text)' : score >= 55 ? 'var(--accent-warning-text)' : score >= 30 ? 'var(--accent-orange-text)' : 'var(--accent-danger-text)';
}

function scoreBg(score: number): string {
  return score >= 80 ? 'var(--accent-success-bg)' : score >= 55 ? 'var(--accent-warning-bg)' : score >= 30 ? 'var(--accent-orange-bg)' : 'var(--accent-danger-bg)';
}

// Human labels for the citability breakdown keys (max points in parens)
const BREAKDOWN_LABELS: Record<string, string> = {
  answer_first: 'Answer-first opening (15)',
  faq_schema: 'FAQ schema (15)',
  content_schema: 'Article/HowTo schema (10)',
  question_headings: 'Question headings (10)',
  citable_blocks: 'Citable block size (10)',
  word_count: 'Word count 600–2500 (5)',
  author: 'Author byline (10)',
  authority_links: 'Authority links (5)',
  freshness: 'Freshness <12mo (5)',
  original_data: 'Original data/stats (10)',
  meta_desc: 'Meta description (5)',
};

function PlanItemCard({ item }: { item: import('../../../lib/api').EEATPlanItem }) {
  const effort = EFFORT_COLORS[item.effort] || EFFORT_COLORS.medium;
  return (
    <div style={{ padding: '12px 14px', backgroundColor: 'var(--surface)', border: '1px solid #e2e8f0', borderRadius: 8 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 6 }}>
        <div style={{ flex: 1, fontSize: 13, fontWeight: 700, color: 'var(--text-strong)' }}>{item.title}</div>
        <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', borderRadius: 99, backgroundColor: effort.bg, color: effort.text, flexShrink: 0 }}>
          {item.effort}
        </span>
        {item.impact_points > 0 && (
          <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, borderRadius: 99, backgroundColor: 'var(--accent-info-bg)', color: 'var(--accent-info-text)', flexShrink: 0 }}>
            +{item.impact_points} pts
          </span>
        )}
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-default)', lineHeight: 1.5 }}>{item.description}</div>
      {item.target_signal && (
        <div style={{ marginTop: 6, fontSize: 10, color: 'var(--text-faint)', fontFamily: 'monospace' }}>
          → {item.target_signal}
        </div>
      )}
    </div>
  );
}

function SchemaCodeBlock({ block }: { block: import('../../../lib/api').GeneratedSchemaBlock }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard.writeText(block.html_snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div style={{ marginBottom: 10, backgroundColor: '#0f172a', borderRadius: 8, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 14px', backgroundColor: '#1e293b', borderBottom: '1px solid #334155' }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: '#a5f3fc' }}>{block.schema_type}</span>
        <button onClick={handleCopy} style={{ padding: '4px 10px', fontSize: 11, backgroundColor: copied ? 'var(--accent-success-text)' : '#334155', color: '#fff', border: 'none', borderRadius: 5, cursor: 'pointer', fontWeight: 600 }}>
          {copied ? '✓ Copied' : 'Copy'}
        </button>
      </div>
      <pre style={{ margin: 0, padding: 14, color: '#e2e8f0', fontSize: 11, fontFamily: 'ui-monospace, SF Mono, Monaco, Menlo, monospace', overflow: 'auto', maxHeight: 240, lineHeight: 1.4 }}>
        {block.html_snippet}
      </pre>
      {block.notes.length > 0 && (
        <div style={{ padding: '8px 14px', backgroundColor: '#0c1424', borderTop: '1px solid #334155' }}>
          {block.notes.map((n, i) => (
            <div key={i} style={{ fontSize: 11, color: '#fbbf24', marginBottom: 2 }}>⚠ {n}</div>
          ))}
        </div>
      )}
    </div>
  );
}

function CitabilityFixCard({ fix }: { fix: import('../../../lib/api').CitabilityFix }) {
  return (
    <div style={{ padding: 10, backgroundColor: 'var(--surface-soft)', border: '1px solid #e2e8f0', borderRadius: 7, marginBottom: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <span style={{ padding: '2px 7px', fontSize: 10, fontWeight: 700, backgroundColor: 'var(--accent-indigo-bg)', color: 'var(--accent-indigo-text)', borderRadius: 4 }}>
          {FIX_AREA_LABELS[fix.area] || fix.area}
        </span>
        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-strong)' }}>{fix.title}</span>
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-default)', lineHeight: 1.5, marginBottom: 6 }}>{fix.instruction}</div>
      {fix.example && (
        <div style={{ padding: 8, backgroundColor: 'var(--surface)', border: '1px dashed #cbd5e1', borderRadius: 5, fontSize: 11, fontFamily: 'ui-monospace, monospace', color: 'var(--text-strong)' }}>
          {fix.example}
        </div>
      )}
    </div>
  );
}

export function AiReadinessTab({ aiReadiness, onRefresh }: Props) {
  const [expanded, setExpanded] = useState<string | null>(null);

  if (!aiReadiness || !aiReadiness.computed) {
    return (
      <div style={{ padding: 48, textAlign: 'center', backgroundColor: '#fafafa', border: '1px dashed #d1d5db', borderRadius: 10 }}>
        <div style={{ fontSize: 40, marginBottom: 12 }}>🤖</div>
        <h3 style={{ margin: '0 0 8px', fontSize: 18, color: 'var(--text-strong)' }}>AI Readiness</h3>
        <p style={{ color: 'var(--text-muted)', maxWidth: 460, margin: '0 auto 8px' }}>
          Per-page AI Citability scores, site-wide E-E-A-T trust signals, and schema coverage —
          everything needed to get cited in Google AI Overviews, ChatGPT and Perplexity.
          This runs automatically as part of analysis (zero extra cost).
        </p>
        <button onClick={onRefresh}
          style={{ marginTop: 10, padding: '8px 18px', fontSize: 13, backgroundColor: '#2563eb', color: 'white', border: 'none', borderRadius: 8, cursor: 'pointer' }}>
          Refresh
        </button>
      </div>
    );
  }

  const cs = aiReadiness.citability_summary;
  const eeat = aiReadiness.eeat;
  const schema = aiReadiness.schema_audit;
  const progress = aiReadiness.progress;
  const zc = aiReadiness.zero_click_summary;
  const eeatPlan = eeat?.improvement_plan ?? null;
  const avg = Math.round(cs.avg_score);

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 20 }}>
        <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>
          Rule-based AI-readiness analysis · {cs.pages_scored} pages scored
        </span>
        <button onClick={onRefresh}
          style={{ marginLeft: 'auto', padding: '8px 16px', fontSize: 13, backgroundColor: 'transparent', color: '#2563eb', border: '1px solid #bfdbfe', borderRadius: 8, cursor: 'pointer' }}>
          Refresh
        </button>
      </div>

      {/* Headline metric cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 14, marginBottom: 24 }}>
        <div style={{ padding: '20px 16px', backgroundColor: scoreBg(avg), border: `2px solid ${scoreColor(avg)}33`, borderRadius: 12, textAlign: 'center' }}>
          <div style={{ fontSize: 36, fontWeight: 800, color: scoreColor(avg) }}>{avg}</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>Avg Citability</div>
        </div>
        <div style={{ padding: '20px 16px', backgroundColor: 'var(--accent-success-bg)', border: '2px solid #bbf7d0', borderRadius: 12, textAlign: 'center' }}>
          <div style={{ fontSize: 36, fontWeight: 800, color: 'var(--accent-success-text)' }}>{cs.pages_above_80}</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>Pages ≥ 80</div>
        </div>
        <div style={{ padding: '20px 16px', backgroundColor: 'var(--accent-danger-bg)', border: '2px solid #fecaca', borderRadius: 12, textAlign: 'center' }}>
          <div style={{ fontSize: 36, fontWeight: 800, color: 'var(--accent-danger-text)' }}>{cs.pages_below_30}</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>Pages &lt; 30</div>
        </div>
        {eeat && (
          <div style={{ padding: '20px 16px', backgroundColor: scoreBg(eeat.score), border: `2px solid ${scoreColor(eeat.score)}33`, borderRadius: 12, textAlign: 'center' }}>
            <div style={{ fontSize: 36, fontWeight: 800, color: scoreColor(eeat.score) }}>{eeat.score}</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>E-E-A-T · {eeat.band}</div>
          </div>
        )}
        <div style={{ padding: '20px 16px', backgroundColor: 'var(--surface-soft)', border: '2px solid #e2e8f0', borderRadius: 12, textAlign: 'center' }}>
          <div style={{ fontSize: 36, fontWeight: 800, color: 'var(--text-default)' }}>{schema.summary.schema_coverage_percent}%</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>Schema Coverage</div>
        </div>
      </div>

      {/* Band distribution */}
      <div style={{ marginBottom: 24 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-default)', marginBottom: 10 }}>Citability Distribution</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {Object.entries(cs.band_counts).map(([band, count]) => {
            const c = BAND_COLORS[band] ?? BAND_COLORS.needs_work;
            return (
              <div key={band} style={{ padding: '8px 14px', backgroundColor: c.bg, border: `1px solid ${c.border}`, borderRadius: 8 }}>
                <span style={{ fontSize: 18, fontWeight: 800, color: c.text }}>{count}</span>
                <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 6 }}>{BAND_LABELS[band] ?? band}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Before/After progress */}
      {progress && (
        <div style={{ marginBottom: 24, padding: '16px 18px', backgroundColor: 'var(--accent-cyan-bg)', border: '1px solid #bae6fd', borderRadius: 10 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-cyan-text)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 }}>
            Progress vs Baseline
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
            {Object.entries(progress.improvements).map(([key, v]) => (
              <div key={key} style={{ fontSize: 12 }}>
                <div style={{ color: 'var(--text-muted)' }}>{key.replace(/_/g, ' ')}</div>
                <div style={{ color: 'var(--text-strong)', fontWeight: 600 }}>
                  {String(v.before)} → {String(v.after)}{' '}
                  <span style={{ color: v.change.startsWith('-') ? 'var(--accent-danger-text)' : 'var(--accent-success-text)' }}>({v.change})</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* E-E-A-T breakdown */}
      {eeat && (
        <div style={{ marginBottom: 24 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-default)', marginBottom: 10 }}>E-E-A-T Trust Signals</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {Object.entries(eeat.breakdown).map(([key, pts]) => (
              <span key={key} style={{
                padding: '4px 10px', fontSize: 11, borderRadius: 99,
                backgroundColor: pts > 0 ? 'var(--accent-success-bg)' : 'var(--accent-danger-bg)',
                border: `1px solid ${pts > 0 ? 'var(--accent-success-border)' : 'var(--accent-danger-border)'}`,
                color: pts > 0 ? 'var(--accent-success-text)' : 'var(--accent-danger-text)',
              }}>
                {pts > 0 ? '✓' : '✕'} {key.replace(/_/g, ' ')}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* === Phase 2: Zero-Click Risk Map === */}
      {zc && zc.computed && (
        <div style={{ marginBottom: 24, padding: '16px 18px', backgroundColor: 'var(--surface)', border: '1px solid #e2e8f0', borderRadius: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-default)' }}>Zero-Click Risk Map</span>
            <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, backgroundColor: 'var(--accent-ai-pill-bg)', color: 'var(--accent-ai-text)', borderRadius: 99 }}>AI</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: zc.high_risk_pages.length > 0 ? 14 : 0 }}>
            {(['high', 'medium', 'low'] as const).map(level => {
              const c = RISK_COLORS[level];
              return (
                <div key={level} style={{ padding: '12px 14px', backgroundColor: c.bg, border: `1px solid ${c.border}`, borderRadius: 8, textAlign: 'center' }}>
                  <div style={{ fontSize: 24, fontWeight: 800, color: c.text }}>{zc.counts[level]}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2, textTransform: 'capitalize' }}>{level} risk</div>
                </div>
              );
            })}
          </div>
          {zc.high_risk_pages.length > 0 && (
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>
                High-risk pages
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {zc.high_risk_pages.map(p => (
                  <div key={p.page_id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', backgroundColor: 'var(--accent-danger-bg)', border: '1px solid #fecaca', borderRadius: 7 }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-strong)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                      {p.title || p.url}
                    </span>
                    {p.query_type && (
                      <span style={{ padding: '2px 7px', fontSize: 10, fontWeight: 600, backgroundColor: 'var(--surface)', color: 'var(--text-default)', border: '1px solid #e2e8f0', borderRadius: 4, flexShrink: 0 }}>
                        {p.query_type}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* === Phase 2: E-E-A-T Improvement Plan === */}
      {eeatPlan && (eeatPlan.critical_fixes.length > 0 || eeatPlan.quick_wins.length > 0 || eeatPlan.long_term.length > 0) && (
        <div style={{ marginBottom: 24, padding: '18px 20px', backgroundColor: 'var(--accent-ai-bg)', border: '1px solid #e0e7ff', borderRadius: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-strong)' }}>E-E-A-T Improvement Plan</span>
            <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, backgroundColor: 'var(--accent-ai-pill-bg)', color: 'var(--accent-ai-text)', borderRadius: 99 }}>AI</span>
            {eeatPlan.estimated_score_lift > 0 && (
              <span style={{ marginLeft: 'auto', padding: '4px 12px', fontSize: 12, fontWeight: 700, backgroundColor: 'var(--accent-success-pill-bg)', color: 'var(--accent-success-text)', borderRadius: 99 }}>
                +{eeatPlan.estimated_score_lift} pts achievable
              </span>
            )}
          </div>
          {eeatPlan.summary && (
            <div style={{ marginBottom: 14, padding: '10px 14px', backgroundColor: 'var(--surface)', border: '1px solid #e0e7ff', borderRadius: 7, fontSize: 13, color: 'var(--text-default)', lineHeight: 1.55 }}>
              {eeatPlan.summary}
            </div>
          )}
          {(['critical_fixes', 'quick_wins', 'long_term'] as const).map(bucket => {
            const items = eeatPlan[bucket];
            if (items.length === 0) return null;
            const titles: Record<typeof bucket, { label: string; color: string }> = {
              critical_fixes: { label: '🚨 Critical Fixes', color: 'var(--accent-danger-text)' },
              quick_wins:     { label: '⚡ Quick Wins',     color: 'var(--accent-warning-text)' },
              long_term:      { label: '🎯 Long Term',      color: 'var(--accent-ai-text)' },
            };
            const t = titles[bucket];
            return (
              <div key={bucket} style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: t.color, marginBottom: 8 }}>
                  {t.label} <span style={{ color: 'var(--text-faint)', fontWeight: 500 }}>({items.length})</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 8 }}>
                  {items.map((item, i) => <PlanItemCard key={i} item={item} />)}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* === Phase 2: AI Citability Fix Plans === */}
      {aiReadiness.pages.some(p => p.citability_fix_plan && p.citability_fix_plan.fixes && p.citability_fix_plan.fixes.length > 0) ? (
        <div style={{ marginBottom: 24, padding: '18px 20px', backgroundColor: 'var(--accent-ai-bg)', border: '1px solid #e0e7ff', borderRadius: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-strong)' }}>AI Citability Fix Plans</span>
            <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, backgroundColor: 'var(--accent-ai-pill-bg)', color: 'var(--accent-ai-text)', borderRadius: 99 }}>AI</span>
            <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--text-muted)' }}>
              {aiReadiness.pages.filter(p => p.citability_fix_plan?.fixes?.length).length} pages with fix plans
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {aiReadiness.pages
              .filter((p): p is typeof p & { citability_fix_plan: NonNullable<typeof p.citability_fix_plan> } =>
                !!(p.citability_fix_plan && p.citability_fix_plan.fixes && p.citability_fix_plan.fixes.length > 0)
              )
              .map(page => (
                <div key={page.page_id} style={{ backgroundColor: 'var(--surface)', border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', backgroundColor: 'var(--surface-soft)', borderBottom: '1px solid #e2e8f0' }}>
                    <div style={{ width: 36, height: 36, borderRadius: '50%', backgroundColor: scoreBg(page.citability_score), display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, border: `2px solid ${scoreColor(page.citability_score)}` }}>
                      <span style={{ fontSize: 12, fontWeight: 800, color: scoreColor(page.citability_score) }}>{page.citability_score}</span>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-strong)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{page.title || page.url}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-faint)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{page.url}</div>
                    </div>
                    {(page.citability_fix_plan.estimated_lift ?? 0) > 0 && (
                      <span style={{ padding: '3px 9px', fontSize: 11, fontWeight: 700, backgroundColor: 'var(--accent-success-pill-bg)', color: 'var(--accent-success-text)', borderRadius: 99, flexShrink: 0 }}>
                        +{page.citability_fix_plan.estimated_lift} pts possible
                      </span>
                    )}
                  </div>
                  <div style={{ padding: '12px 14px' }}>
                    {page.citability_fix_plan.fixes.map((fix, i) => <CitabilityFixCard key={i} fix={fix} />)}
                  </div>
                </div>
              ))}
          </div>
        </div>
      ) : (
        <div style={{ marginBottom: 24, padding: '16px 18px', backgroundColor: 'var(--surface-soft)', border: '1px dashed #e2e8f0', borderRadius: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-faint)' }}>AI Citability Fix Plans</span>
            <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, backgroundColor: 'var(--accent-ai-pill-bg)', color: 'var(--accent-ai-text)', borderRadius: 99 }}>AI</span>
          </div>
          <div style={{ marginTop: 8, fontSize: 12, color: 'var(--text-faint)' }}>
            Fix plans are generated for pages scoring below 70. Run a fresh analysis to generate them, or all pages may already be scoring above threshold.
          </div>
        </div>
      )}

      {/* Schema priority fixes — Phase 2: now with generated JSON-LD code */}
      {schema.priority_pages_to_fix.length > 0 ? (
        <div style={{ marginBottom: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-default)' }}>
              Schema Priorities — copy-paste JSON-LD ready
            </span>
            <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, backgroundColor: 'var(--accent-success-bg)', color: 'var(--accent-success-text)', borderRadius: 99 }}>Free</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {schema.priority_pages_to_fix.map((p) => (
              <div key={p.url} style={{ backgroundColor: 'var(--surface)', border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', backgroundColor: 'var(--surface-soft)', borderBottom: '1px solid #e2e8f0' }}>
                  <span style={{ fontSize: 13, color: 'var(--text-strong)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.url}</span>
                  {p.recommended_schema.map((s) => (
                    <span key={s} style={{ padding: '2px 8px', fontSize: 11, fontWeight: 600, backgroundColor: 'var(--accent-info-bg)', color: 'var(--accent-info-text)', border: '1px solid #bfdbfe', borderRadius: 99, flexShrink: 0 }}>{s}</span>
                  ))}
                </div>
                {p.generated_schema && p.generated_schema.length > 0 && (
                  <div style={{ padding: 12 }}>
                    {p.generated_schema.map((block, i) => <SchemaCodeBlock key={i} block={block} />)}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div style={{ marginBottom: 24, padding: '16px 18px', backgroundColor: 'var(--surface-soft)', border: '1px dashed #e2e8f0', borderRadius: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-faint)' }}>Schema Priorities — copy-paste JSON-LD ready</span>
            <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, backgroundColor: 'var(--accent-success-bg)', color: 'var(--accent-success-text)', borderRadius: 99 }}>Free</span>
          </div>
          <div style={{ marginTop: 8, fontSize: 12, color: 'var(--text-faint)' }}>
            No schema priority pages found. Pages either already have schema markup, or have fewer than 500 words. Schema code is generated automatically for pages that need it.
          </div>
        </div>
      )}

      {/* Per-page citability (worst first) */}
      <div>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-default)', marginBottom: 10 }}>Pages — by citability score (worst first)</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {aiReadiness.pages.map((page: CitabilityPage) => {
            const isExpanded = expanded === page.page_id;
            const c = BAND_COLORS[page.citability_band] ?? BAND_COLORS.needs_work;
            return (
              <div key={page.page_id} style={{ backgroundColor: 'var(--surface)', border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
                <div onClick={() => setExpanded(isExpanded ? null : page.page_id)}
                  style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', cursor: 'pointer', userSelect: 'none' }}>
                  <div style={{ width: 48, height: 48, borderRadius: '50%', backgroundColor: scoreBg(page.citability_score), display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, border: `2px solid ${scoreColor(page.citability_score)}` }}>
                    <span style={{ fontSize: 14, fontWeight: 800, color: scoreColor(page.citability_score) }}>{page.citability_score}</span>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-strong)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{page.title || page.url}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-faint)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{page.url}</div>
                  </div>
                  <span style={{ padding: '3px 9px', fontSize: 11, fontWeight: 600, backgroundColor: c.bg, border: `1px solid ${c.border}`, color: c.text, borderRadius: 99, flexShrink: 0 }}>
                    {BAND_LABELS[page.citability_band] ?? page.citability_band}
                  </span>
                  {page.zero_click_risk && (() => {
                    const rc = RISK_COLORS[page.zero_click_risk];
                    return (
                      <span title={page.zero_click_reasoning || ''} style={{ padding: '3px 9px', fontSize: 10, fontWeight: 700, backgroundColor: rc.bg, border: `1px solid ${rc.border}`, color: rc.text, borderRadius: 99, flexShrink: 0, textTransform: 'uppercase' }}>
                        {page.zero_click_risk} zero-click
                      </span>
                    );
                  })()}
                  <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
                    {page.has_faq_schema && <span title="FAQ schema" style={{ fontSize: 14 }}>❓</span>}
                    {page.has_article_schema && <span title="Article schema" style={{ fontSize: 14 }}>📄</span>}
                    {page.has_answer_first_format && <span title="Answer-first" style={{ fontSize: 14 }}>⚡</span>}
                    {page.has_author_byline && <span title="Author byline" style={{ fontSize: 14 }}>✍️</span>}
                    {page.citability_fix_plan && <span title="Has fix plan" style={{ fontSize: 14 }}>🛠️</span>}
                  </div>
                  <span style={{ color: 'var(--text-faint)', fontSize: 12, flexShrink: 0 }}>{isExpanded ? '▲' : '▼'}</span>
                </div>

                {isExpanded && (
                  <div style={{ borderTop: '1px solid #f1f5f9', padding: '16px' }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-default)', marginBottom: 8 }}>Score Breakdown</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {Object.entries(page.citability_breakdown).map(([key, pts]) => (
                        <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                          <span style={{ width: 16, color: pts > 0 ? 'var(--accent-success-text)' : 'var(--surface-border)' }}>{pts > 0 ? '✓' : '○'}</span>
                          <span style={{ flex: 1, color: pts > 0 ? 'var(--text-strong)' : 'var(--text-faint)' }}>{BREAKDOWN_LABELS[key] ?? key}</span>
                          <span style={{ fontWeight: 600, color: pts > 0 ? 'var(--accent-success-text)' : 'var(--surface-border)' }}>+{pts}</span>
                        </div>
                      ))}
                    </div>
                    {page.schema_types_found.length > 0 && (
                      <div style={{ marginTop: 12, fontSize: 12, color: 'var(--text-muted)' }}>
                        Schema found: {page.schema_types_found.join(', ')}
                      </div>
                    )}

                    {/* Zero-click reasoning */}
                    {page.zero_click_reasoning && (
                      <div style={{ marginTop: 14, padding: '10px 12px', backgroundColor: '#fafafa', border: '1px solid #e2e8f0', borderRadius: 7 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-default)', marginBottom: 4 }}>
                          Zero-Click Analysis {page.zero_click_query_type && `· ${page.zero_click_query_type}`}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-default)', lineHeight: 1.5 }}>{page.zero_click_reasoning}</div>
                      </div>
                    )}

                    {/* AI-generated citability fix plan (Phase 2) */}
                    {page.citability_fix_plan && page.citability_fix_plan.fixes.length > 0 && (
                      <div style={{ marginTop: 14 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-default)' }}>AI Fix Plan</span>
                          <span style={{ padding: '2px 7px', fontSize: 10, fontWeight: 700, backgroundColor: 'var(--accent-ai-pill-bg)', color: 'var(--accent-ai-text)', borderRadius: 99 }}>AI</span>
                          {page.citability_fix_plan.estimated_lift > 0 && (
                            <span style={{ marginLeft: 'auto', padding: '3px 9px', fontSize: 11, fontWeight: 700, backgroundColor: 'var(--accent-success-pill-bg)', color: 'var(--accent-success-text)', borderRadius: 99 }}>
                              +{page.citability_fix_plan.estimated_lift} pts possible
                            </span>
                          )}
                        </div>
                        {page.citability_fix_plan.fixes.map((fix, i) => <CitabilityFixCard key={i} fix={fix} />)}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
