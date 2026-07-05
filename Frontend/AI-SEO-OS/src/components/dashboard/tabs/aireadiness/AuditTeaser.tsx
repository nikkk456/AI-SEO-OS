import type { AiReadinessData } from '../../../../lib/api';
import { PremiumBlur } from '../../PremiumBlur';

/**
 * Free-tier AEO Audit teaser. Shows the headline scores + the 5 worst pages
 * (the `locked` payload from GET /ai-readiness), then a blurred preview of the
 * full report with the upgrade CTA. This is the conversion surface — real
 * problems visible, the fixes + page-level detail behind the paywall.
 */
interface Props {
  aiReadiness: AiReadinessData | null;
  onUpgrade: () => void;
}

const BAND_LABEL: Record<string, string> = {
  highly_citable: 'Highly citable',
  partially_citable: 'Partially citable',
  needs_work: 'Needs work',
  not_ai_ready: 'Not AI-ready',
};

/** Show the host + path (no scheme) so different pages are easy to tell apart. */
function prettyUrl(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname === '/' ? '' : u.pathname.replace(/\/$/, '');
    return `${u.host}${path}${u.search}`;
  } catch {
    return url;
  }
}

function ScoreCard({ label, value, suffix = '/100', hint }: {
  label: string; value: number | string; suffix?: string; hint?: string;
}) {
  return (
    <div style={{
      flex: '1 1 200px', minWidth: 180, padding: 20, borderRadius: 14,
      background: 'var(--surface)', border: '1px solid var(--surface-border)',
    }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 8 }}>
        {label}
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
        <span style={{ fontSize: 38, fontWeight: 800, color: 'var(--text-strong)' }}>{value}</span>
        <span style={{ fontSize: 14, color: 'var(--text-faint)' }}>{suffix}</span>
      </div>
      {hint && <div style={{ fontSize: 11.5, color: 'var(--text-faint)', marginTop: 4 }}>{hint}</div>}
    </div>
  );
}

export function AuditTeaser({ aiReadiness, onUpgrade }: Props) {
  if (!aiReadiness || !aiReadiness.computed) {
    return (
      <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>
        Your audit is being prepared — this page will fill in shortly.
      </div>
    );
  }

  const cit = aiReadiness.citability_summary;
  const aeoScore = aiReadiness.eeat?.score ?? null;
  const topIssues = aiReadiness.top_issues ?? [];
  const notCited = cit.pages_below_30;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Headline */}
      <div>
        <div style={{ fontSize: 20, fontWeight: 750, color: 'var(--text-strong)' }}>
          Your AI-Readiness Audit
        </div>
        <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
          Here's how citable your pages are by AI answer engines. Unlock the full report for
          page-level scores, fixes, the Zone Matrix and your AI Visibility check.
        </div>
      </div>

      {/* Free scores */}
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
        <ScoreCard
          label="AEO Score (E-E-A-T)"
          value={aeoScore ?? '—'}
          hint={aiReadiness.eeat?.band ? `Band: ${aiReadiness.eeat.band}` : undefined}
        />
        <ScoreCard
          label="Citability Score"
          value={cit.avg_score}
          hint={`${cit.pages_scored} pages scored`}
        />
        <ScoreCard
          label="Pages not AI-ready"
          value={notCited}
          suffix={`/ ${cit.pages_scored}`}
          hint="Citability below 30"
        />
      </div>

      {/* Top 5 issues */}
      <div style={{
        padding: 20, borderRadius: 14,
        background: 'var(--surface)', border: '1px solid var(--surface-border)',
      }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-strong)', marginBottom: 12 }}>
          Top pages to fix first
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {topIssues.length === 0 && (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No scored pages yet.</div>
          )}
          {topIssues.map((p, i) => (
            <div key={p.url + i} style={{
              display: 'flex', alignItems: 'center', gap: 12,
              padding: '10px 12px', borderRadius: 10, background: 'var(--surface-2)',
            }}>
              <span style={{
                fontSize: 13, fontWeight: 800, minWidth: 38, textAlign: 'center',
                color: p.citability_score < 30 ? 'var(--accent-danger-text, #ff6b6b)' : 'var(--text-default)',
              }}>
                {p.citability_score}
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                  fontSize: 13, color: 'var(--text-strong)', whiteSpace: 'nowrap',
                  overflow: 'hidden', textOverflow: 'ellipsis',
                }}>
                  {p.title || p.url}
                </div>
                <a
                  href={p.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={p.url}
                  style={{
                    display: 'block', fontSize: 11, color: 'var(--text-muted)',
                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                    textDecoration: 'none',
                  }}
                >
                  {prettyUrl(p.url)}
                </a>
                <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>
                  {BAND_LABEL[p.citability_band] ?? p.citability_band}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Locked full report */}
      <PremiumBlur
        onUpgrade={onUpgrade}
        title="Unlock your full AI-Readiness report"
        subtitle="Every page scored with its exact fixes, the Zone Matrix, citation gaps, and your measured AI Visibility — all for 30 days."
        ctaLabel="Unlock for ₹1499 + GST"
        badge="Locked"
        minHeight={360}
      >
        {/* Representative locked content (blurred underneath) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
          {['Page-level analysis', 'Zone Matrix', 'Citation Gaps', 'AI Visibility', 'Fix Plans', 'PDF report download'].map(t => (
            <div key={t} style={{
              padding: 22, borderRadius: 12, height: 90,
              background: 'var(--surface)', border: '1px solid var(--surface-border)',
            }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-strong)' }}>{t}</div>
              <div style={{ marginTop: 10, height: 8, width: '70%', borderRadius: 4, background: 'var(--surface-2)' }} />
              <div style={{ marginTop: 8, height: 8, width: '45%', borderRadius: 4, background: 'var(--surface-2)' }} />
            </div>
          ))}
        </div>
      </PremiumBlur>
    </div>
  );
}
