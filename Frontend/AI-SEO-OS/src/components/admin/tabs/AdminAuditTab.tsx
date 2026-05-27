import { useState } from 'react';
import type { SeoAuditData, PageAuditSummary } from '../../../lib/api';

const C = { card: '#111', border: 'rgba(255,255,255,0.08)', text: '#fff', sub: 'rgba(255,255,255,0.55)', muted: 'rgba(255,255,255,0.3)', label: 'rgba(255,255,255,0.22)', green: '#00d97e', blue: '#38bdf8', amber: '#fbbf24', red: '#f87171' };

const SEV_STYLE: Record<string, { color: string; bg: string }> = {
  critical: { color: '#f87171', bg: 'rgba(248,113,113,0.12)' },
  high:     { color: '#fbbf24', bg: 'rgba(251,191,36,0.10)' },
  medium:   { color: '#a78bfa', bg: 'rgba(167,139,250,0.10)' },
  low:      { color: 'rgba(255,255,255,0.35)', bg: 'rgba(255,255,255,0.05)' },
};

function ScoreColor(score: number) {
  return score >= 80 ? C.green : score >= 50 ? C.amber : C.red;
}

interface Props { seoAudit: SeoAuditData | null; auditRunning: boolean; websiteId: string | null; error: string | null; onRunAudit: () => void; onRefreshAudit: () => void; }

export function AdminAuditTab({ seoAudit, auditRunning, websiteId: _w, error: _e, onRunAudit, onRefreshAudit }: Props) {
  const [expandedPage, setExpandedPage] = useState<string | null>(null);

  return (
    <div>
      {/* Actions */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
        <button onClick={onRunAudit} disabled={auditRunning} style={{ padding: '9px 20px', fontSize: 13, fontWeight: 700, backgroundColor: auditRunning ? 'rgba(255,255,255,0.1)' : C.green, color: auditRunning ? C.muted : '#080808', border: 'none', borderRadius: 8, cursor: auditRunning ? 'not-allowed' : 'pointer', transition: 'background 0.2s' }}>
          {auditRunning ? 'Running audit…' : seoAudit ? 'Re-run Audit' : 'Run SEO Audit'}
        </button>
        {seoAudit && (
          <button onClick={onRefreshAudit} style={{ padding: '9px 16px', fontSize: 12, backgroundColor: 'transparent', color: C.blue, border: `1px solid rgba(56,189,248,0.25)`, borderRadius: 8, cursor: 'pointer' }}>
            Refresh
          </button>
        )}
        {seoAudit?.computed_at && (
          <span style={{ fontSize: 11, color: C.muted, marginLeft: 'auto' }}>
            Last audited: {new Date(seoAudit.computed_at).toLocaleString()}
          </span>
        )}
      </div>

      {/* Empty state */}
      {!seoAudit && !auditRunning && (
        <div style={{ padding: 48, textAlign: 'center', border: '1px dashed rgba(255,255,255,0.1)', borderRadius: 12 }}>
          <div style={{ fontSize: 14, color: C.muted, marginBottom: 4 }}>SEO Technical Audit</div>
          <p style={{ color: 'rgba(255,255,255,0.25)', fontSize: 12, margin: 0 }}>Run the audit to check all pages for missing meta tags, H1 problems, thin content, and more.</p>
        </div>
      )}

      {auditRunning && (
        <div style={{ padding: 48, textAlign: 'center' }}>
          <div style={{ fontSize: 14, color: C.sub }}>Running HTML checks on all pages…</div>
          <div style={{ fontSize: 12, color: C.muted, marginTop: 6 }}>This usually takes 1–3 minutes.</div>
        </div>
      )}

      {seoAudit && (
        <div>
          {/* Summary stats */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10, marginBottom: 24 }}>
            {(() => {
              const score = Math.round(seoAudit.avg_seo_score);
              return (
                <div style={{ padding: '16px 14px', backgroundColor: C.card, border: `1px solid ${C.border}`, borderTop: `2px solid ${ScoreColor(score)}`, borderRadius: 10, textAlign: 'center' }}>
                  <div style={{ fontSize: 28, fontWeight: 800, color: ScoreColor(score) }}>{score}</div>
                  <div style={{ fontSize: 10, color: C.muted, marginTop: 3, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Avg SEO Score</div>
                </div>
              );
            })()}
            {[
              { label: 'Critical', value: seoAudit.critical_issues_count, color: C.red },
              { label: 'High', value: seoAudit.high_issues_count, color: C.amber },
              { label: 'Pages Audited', value: seoAudit.pages_audited, color: C.sub },
              { label: 'With Issues', value: seoAudit.pages_with_issues, color: C.sub },
            ].map(({ label, value, color }) => (
              <div key={label} style={{ padding: '16px 14px', backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 10, textAlign: 'center' }}>
                <div style={{ fontSize: 28, fontWeight: 800, color }}>{value}</div>
                <div style={{ fontSize: 10, color: C.muted, marginTop: 3, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{label}</div>
              </div>
            ))}
          </div>

          {/* AI site summary */}
          {seoAudit.ai_site_summary && (
            <div style={{ marginBottom: 20, padding: '14px 18px', backgroundColor: 'rgba(56,189,248,0.06)', border: '1px solid rgba(56,189,248,0.12)', borderRadius: 10 }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: C.blue, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 6 }}>AI Site Diagnosis</div>
              <p style={{ margin: 0, fontSize: 13, color: C.sub, lineHeight: 1.6 }}>{seoAudit.ai_site_summary}</p>
            </div>
          )}

          {/* Top issues */}
          {seoAudit.top_issues.length > 0 && (
            <div style={{ marginBottom: 24 }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: C.label, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 10 }}>Top Site-wide Issues</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {seoAudit.top_issues.map(issue => {
                  const s = SEV_STYLE[issue.severity] ?? SEV_STYLE.low;
                  return (
                    <div key={issue.check_id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 8 }}>
                      <span style={{ padding: '2px 8px', fontSize: 10, fontWeight: 700, backgroundColor: s.bg, color: s.color, borderRadius: 99, flexShrink: 0, textTransform: 'capitalize' }}>{issue.severity}</span>
                      <span style={{ fontSize: 13, color: C.sub, flex: 1 }}>{issue.title}</span>
                      <span style={{ fontSize: 11, color: C.muted, flexShrink: 0 }}>{issue.affected_pages}p</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Per-page list */}
          <div style={{ fontSize: 10, fontWeight: 700, color: C.label, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 10 }}>Pages — worst SEO score first</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {seoAudit.pages.map((page: PageAuditSummary) => {
              const score = page.seo_score;
              const scoreColor = ScoreColor(score);
              const isExpanded = expandedPage === page.id;
              return (
                <div key={page.id} style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 10, overflow: 'hidden' }}>
                  <div onClick={() => setExpandedPage(isExpanded ? null : page.id)} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', cursor: 'pointer', userSelect: 'none' }}>
                    {/* Score circle */}
                    <div style={{ width: 44, height: 44, borderRadius: '50%', backgroundColor: 'rgba(255,255,255,0.04)', border: `2px solid ${scoreColor}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <span style={{ fontSize: 13, fontWeight: 800, color: scoreColor }}>{score}</span>
                    </div>
                    {/* Title + URL */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{page.title || page.url}</div>
                      <div style={{ fontSize: 11, color: C.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{page.url}</div>
                    </div>
                    {/* Severity counts */}
                    <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
                      {page.critical_count > 0 && <span style={{ padding: '2px 7px', fontSize: 10, fontWeight: 700, backgroundColor: 'rgba(248,113,113,0.12)', color: C.red, borderRadius: 99 }}>C:{page.critical_count}</span>}
                      {page.high_count > 0 && <span style={{ padding: '2px 7px', fontSize: 10, fontWeight: 700, backgroundColor: 'rgba(251,191,36,0.1)', color: C.amber, borderRadius: 99 }}>H:{page.high_count}</span>}
                      {page.medium_count > 0 && <span style={{ padding: '2px 7px', fontSize: 10, fontWeight: 700, backgroundColor: 'rgba(167,139,250,0.1)', color: '#a78bfa', borderRadius: 99 }}>M:{page.medium_count}</span>}
                      {page.low_count > 0 && <span style={{ padding: '2px 7px', fontSize: 10, fontWeight: 700, backgroundColor: 'rgba(255,255,255,0.06)', color: C.muted, borderRadius: 99 }}>L:{page.low_count}</span>}
                    </div>
                    {page.ai_fixes.length > 0 && (
                      <span style={{ padding: '3px 8px', fontSize: 10, backgroundColor: 'rgba(0,217,126,0.08)', color: C.green, border: '1px solid rgba(0,217,126,0.15)', borderRadius: 99, flexShrink: 0 }}>
                        {page.ai_fixes.length} fix{page.ai_fixes.length !== 1 ? 'es' : ''}
                      </span>
                    )}
                    <span style={{ color: C.muted, fontSize: 11, flexShrink: 0 }}>{isExpanded ? '▲' : '▼'}</span>
                  </div>

                  {isExpanded && (
                    <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', padding: 16 }}>
                      {page.failed_checks.length > 0 ? (
                        <div>
                          <div style={{ fontSize: 10, fontWeight: 700, color: C.label, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10 }}>Issues Found</div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            {page.failed_checks.map((check, ci) => {
                              const s = SEV_STYLE[check.severity] ?? SEV_STYLE.low;
                              return (
                                <div key={ci} style={{ padding: '10px 12px', backgroundColor: 'rgba(255,255,255,0.03)', border: `1px solid rgba(255,255,255,0.06)`, borderLeft: `2px solid ${s.color}`, borderRadius: 6 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                                    <span style={{ padding: '1px 6px', fontSize: 10, fontWeight: 700, backgroundColor: s.bg, color: s.color, borderRadius: 99, textTransform: 'uppercase' }}>{check.severity}</span>
                                    <span style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{check.title}</span>
                                  </div>
                                  <div style={{ fontSize: 12, color: C.sub }}>{check.details}</div>
                                  {check.current_value && <div style={{ marginTop: 3, fontSize: 11, color: C.muted }}>Current: {check.current_value}</div>}
                                  {check.fix_html && (
                                    <div style={{ marginTop: 10, padding: '10px 12px', backgroundColor: 'rgba(0,217,126,0.06)', border: '1px solid rgba(0,217,126,0.12)', borderRadius: 6 }}>
                                      <div style={{ fontSize: 10, fontWeight: 700, color: C.green, marginBottom: 5 }}>AI Fix</div>
                                      {check.fix_explanation && <div style={{ fontSize: 11, color: 'rgba(0,217,126,0.7)', marginBottom: 6 }}>{check.fix_explanation}</div>}
                                      <div style={{ position: 'relative' }}>
                                        <pre style={{ margin: 0, padding: '8px 10px', backgroundColor: 'rgba(0,217,126,0.04)', borderRadius: 4, fontSize: 11, color: 'rgba(0,217,126,0.8)', overflowX: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                                          {check.fix_html}
                                        </pre>
                                        <button onClick={e => { e.stopPropagation(); navigator.clipboard.writeText(check.fix_html!); }} style={{ position: 'absolute', top: 6, right: 6, padding: '2px 8px', fontSize: 10, backgroundColor: C.green, color: '#080808', border: 'none', borderRadius: 4, cursor: 'pointer', fontWeight: 700 }}>
                                          Copy
                                        </button>
                                      </div>
                                      {check.fix_impact && <div style={{ marginTop: 6, fontSize: 11, color: C.blue, fontStyle: 'italic' }}>Impact: {check.fix_impact}</div>}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <div style={{ padding: 16, textAlign: 'center', color: C.green, fontSize: 13 }}>No issues found on this page</div>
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
  );
}
