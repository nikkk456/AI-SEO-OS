import type { SeoAuditData, PageAuditSummary } from '../../../lib/api';
import { PRIORITY_COLORS } from '../../../lib/constants';
import { useState } from 'react';

interface Props {
  seoAudit: SeoAuditData | null;
  auditRunning: boolean;
  websiteId: string | null;
  error: string | null;
  onRunAudit: () => void;
  onRefreshAudit: () => void;
}

export function AuditTab({ seoAudit, auditRunning, error: _error, onRunAudit, onRefreshAudit }: Props) {
  const [expandedPage, setExpandedPage] = useState<string | null>(null);

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
        <button
          onClick={onRunAudit}
          disabled={auditRunning}
          style={{
            padding: '10px 22px', fontSize: 14, fontWeight: 600,
            backgroundColor: auditRunning ? '#94a3b8' : '#0f172a',
            color: 'white', border: 'none', borderRadius: 8,
            cursor: auditRunning ? 'not-allowed' : 'pointer',
          }}
        >
          {auditRunning ? '⏳ Running audit…' : seoAudit ? '🔄 Re-run Audit' : '▶ Run SEO Audit'}
        </button>
        {seoAudit && (
          <button onClick={onRefreshAudit}
            style={{ padding: '10px 16px', fontSize: 13, backgroundColor: 'transparent', color: '#2563eb', border: '1px solid #bfdbfe', borderRadius: 8, cursor: 'pointer' }}>
            Refresh
          </button>
        )}
        {seoAudit?.computed_at && (
          <span style={{ fontSize: 12, color: '#94a3b8', marginLeft: 'auto' }}>
            Last audited: {new Date(seoAudit.computed_at).toLocaleString()}
          </span>
        )}
      </div>

      {!seoAudit && !auditRunning && (
        <div style={{ padding: 48, textAlign: 'center', backgroundColor: '#fafafa', border: '1px dashed #d1d5db', borderRadius: 10 }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}>🔍</div>
          <h3 style={{ margin: '0 0 8px', fontSize: 18, color: '#1e293b' }}>SEO Technical Audit</h3>
          <p style={{ color: '#64748b', maxWidth: 440, margin: '0 auto 8px' }}>
            Check all crawled pages for critical SEO issues — missing meta tags, H1 problems, canonical errors, thin content, and more. AI generates exact HTML fixes you can copy-paste.
          </p>
        </div>
      )}

      {auditRunning && (
        <div style={{ padding: 40, textAlign: 'center', color: '#64748b' }}>
          <div style={{ fontSize: 32, marginBottom: 10 }}>⏳</div>
          <div style={{ fontSize: 15 }}>Running HTML checks on all pages and generating AI fixes…</div>
          <div style={{ fontSize: 12, marginTop: 6, color: '#94a3b8' }}>This usually takes 1–3 minutes.</div>
        </div>
      )}

      {seoAudit && (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 14, marginBottom: 20 }}>
            {(() => {
              const score = Math.round(seoAudit.avg_seo_score);
              const color = score >= 80 ? '#15803d' : score >= 50 ? '#b45309' : '#dc2626';
              const bg = score >= 80 ? '#f0fdf4' : score >= 50 ? '#fff7ed' : '#fef2f2';
              const border = score >= 80 ? '#bbf7d0' : score >= 50 ? '#fed7aa' : '#fecaca';
              return (
                <div style={{ padding: '20px 16px', backgroundColor: bg, border: `2px solid ${border}`, borderRadius: 12, textAlign: 'center' }}>
                  <div style={{ fontSize: 36, fontWeight: 800, color }}>{score}</div>
                  <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>Avg SEO Score</div>
                </div>
              );
            })()}
            <div style={{ padding: '20px 16px', backgroundColor: '#fef2f2', border: '2px solid #fecaca', borderRadius: 12, textAlign: 'center' }}>
              <div style={{ fontSize: 36, fontWeight: 800, color: '#dc2626' }}>{seoAudit.critical_issues_count}</div>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>Critical Issues</div>
            </div>
            <div style={{ padding: '20px 16px', backgroundColor: '#fff7ed', border: '2px solid #fed7aa', borderRadius: 12, textAlign: 'center' }}>
              <div style={{ fontSize: 36, fontWeight: 800, color: '#c2410c' }}>{seoAudit.high_issues_count}</div>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>High Issues</div>
            </div>
            <div style={{ padding: '20px 16px', backgroundColor: '#f8fafc', border: '2px solid #e2e8f0', borderRadius: 12, textAlign: 'center' }}>
              <div style={{ fontSize: 36, fontWeight: 800, color: '#475569' }}>{seoAudit.pages_audited}</div>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>Pages Audited</div>
            </div>
            <div style={{ padding: '20px 16px', backgroundColor: '#f8fafc', border: '2px solid #e2e8f0', borderRadius: 12, textAlign: 'center' }}>
              <div style={{ fontSize: 36, fontWeight: 800, color: '#475569' }}>{seoAudit.pages_with_issues}</div>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>Pages with Issues</div>
            </div>
          </div>

          {seoAudit.ai_site_summary && (
            <div style={{ marginBottom: 20, padding: '16px 18px', backgroundColor: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#0369a1', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>AI Site Diagnosis</div>
              <p style={{ margin: 0, fontSize: 14, color: '#1e293b', lineHeight: 1.6 }}>{seoAudit.ai_site_summary}</p>
            </div>
          )}

          {seoAudit.top_issues.length > 0 && (
            <div style={{ marginBottom: 24 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#475569', marginBottom: 10 }}>Top Site-wide Issues</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {seoAudit.top_issues.map((issue) => {
                  const sevColors = PRIORITY_COLORS[issue.severity] ?? PRIORITY_COLORS.low;
                  return (
                    <div key={issue.check_id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 8 }}>
                      <span style={{ padding: '2px 8px', fontSize: 11, fontWeight: 600, backgroundColor: sevColors.bg, border: `1px solid ${sevColors.border}`, color: sevColors.text, borderRadius: 99, flexShrink: 0 }}>{issue.severity}</span>
                      <span style={{ fontSize: 14, color: '#1e293b', flex: 1 }}>{issue.title}</span>
                      <span style={{ fontSize: 12, color: '#94a3b8', flexShrink: 0 }}>{issue.affected_pages} page{issue.affected_pages !== 1 ? 's' : ''}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#475569', marginBottom: 10 }}>Pages — sorted by SEO score (worst first)</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {seoAudit.pages.map((page: PageAuditSummary) => {
                const score = page.seo_score;
                const scoreColor = score >= 80 ? '#15803d' : score >= 50 ? '#b45309' : '#dc2626';
                const scoreBg = score >= 80 ? '#f0fdf4' : score >= 50 ? '#fff7ed' : '#fef2f2';
                const isExpanded = expandedPage === page.id;
                return (
                  <div key={page.id} style={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
                    <div
                      onClick={() => setExpandedPage(isExpanded ? null : page.id)}
                      style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', cursor: 'pointer', userSelect: 'none' }}
                    >
                      <div style={{ width: 48, height: 48, borderRadius: '50%', backgroundColor: scoreBg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, border: `2px solid ${scoreColor}` }}>
                        <span style={{ fontSize: 14, fontWeight: 800, color: scoreColor }}>{score}</span>
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: '#1e293b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {page.title || page.url}
                        </div>
                        <div style={{ fontSize: 11, color: '#94a3b8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{page.url}</div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                        {page.critical_count > 0 && <span style={{ padding: '2px 7px', fontSize: 11, fontWeight: 700, backgroundColor: '#fef2f2', color: '#dc2626', borderRadius: 99 }}>C:{page.critical_count}</span>}
                        {page.high_count > 0 && <span style={{ padding: '2px 7px', fontSize: 11, fontWeight: 700, backgroundColor: '#fff7ed', color: '#c2410c', borderRadius: 99 }}>H:{page.high_count}</span>}
                        {page.medium_count > 0 && <span style={{ padding: '2px 7px', fontSize: 11, fontWeight: 700, backgroundColor: '#fefce8', color: '#854d0e', borderRadius: 99 }}>M:{page.medium_count}</span>}
                        {page.low_count > 0 && <span style={{ padding: '2px 7px', fontSize: 11, fontWeight: 700, backgroundColor: '#f1f5f9', color: '#64748b', borderRadius: 99 }}>L:{page.low_count}</span>}
                      </div>
                      {page.ai_fixes.length > 0 && (
                        <span style={{ padding: '3px 8px', fontSize: 11, backgroundColor: '#f0fdf4', color: '#15803d', border: '1px solid #bbf7d0', borderRadius: 99, flexShrink: 0 }}>
                          {page.ai_fixes.length} AI fix{page.ai_fixes.length !== 1 ? 'es' : ''}
                        </span>
                      )}
                      <span style={{ color: '#94a3b8', fontSize: 12, flexShrink: 0 }}>{isExpanded ? '▲' : '▼'}</span>
                    </div>

                    {isExpanded && (
                      <div style={{ borderTop: '1px solid #f1f5f9', padding: '16px' }}>
                        {page.failed_checks.length > 0 ? (
                          <div>
                            <div style={{ fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 8 }}>Issues Found</div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                              {page.failed_checks.map((check, ci) => {
                                const sevColors = PRIORITY_COLORS[check.severity] ?? PRIORITY_COLORS.low;
                                return (
                                  <div key={ci} style={{ padding: '10px 12px', backgroundColor: '#fafafa', border: `1px solid ${sevColors.border}`, borderLeft: `3px solid ${sevColors.text}`, borderRadius: 6 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                                      <span style={{ padding: '1px 6px', fontSize: 10, fontWeight: 700, backgroundColor: sevColors.bg, color: sevColors.text, borderRadius: 99, textTransform: 'uppercase' }}>{check.severity}</span>
                                      <span style={{ fontSize: 13, fontWeight: 600, color: '#1e293b' }}>{check.title}</span>
                                    </div>
                                    <div style={{ fontSize: 12, color: '#64748b' }}>{check.details}</div>
                                    {check.current_value && <div style={{ marginTop: 4, fontSize: 11, color: '#94a3b8' }}>Current: {check.current_value}</div>}
                                    {check.fix_html && (
                                      <div style={{ marginTop: 10, padding: '10px 12px', backgroundColor: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 6 }}>
                                        <div style={{ fontSize: 11, fontWeight: 700, color: '#15803d', marginBottom: 6 }}>✓ AI Fix</div>
                                        {check.fix_explanation && <div style={{ fontSize: 12, color: '#166534', marginBottom: 6 }}>{check.fix_explanation}</div>}
                                        <div style={{ position: 'relative' }}>
                                          <pre style={{ margin: 0, padding: '8px 10px', backgroundColor: '#dcfce7', borderRadius: 4, fontSize: 11, color: '#14532d', overflowX: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                                            {check.fix_html}
                                          </pre>
                                          <button
                                            onClick={(e) => { e.stopPropagation(); navigator.clipboard.writeText(check.fix_html!); }}
                                            style={{ position: 'absolute', top: 6, right: 6, padding: '2px 8px', fontSize: 10, backgroundColor: '#15803d', color: 'white', border: 'none', borderRadius: 4, cursor: 'pointer' }}
                                          >
                                            Copy
                                          </button>
                                        </div>
                                        {check.fix_impact && <div style={{ marginTop: 6, fontSize: 11, color: '#0369a1', fontStyle: 'italic' }}>Impact: {check.fix_impact}</div>}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ) : (
                          <div style={{ padding: 16, textAlign: 'center', color: '#15803d', fontSize: 14 }}>✓ No issues found on this page</div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
