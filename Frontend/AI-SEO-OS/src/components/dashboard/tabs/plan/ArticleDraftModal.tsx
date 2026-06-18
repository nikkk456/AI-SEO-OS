/**
 * ArticleDraftModal — full-screen overlay showing a generated article draft.
 *
 * Sections rendered:
 *   SEO Meta bar  — title tag · meta description · slug · word count · citability score
 *   Article body  — H1 · introduction · sections (H2 + content) · FAQ · conclusion · author note
 *   Schema block  — collapsible JSON-LD copy-paste
 *   Action bar    — Copy full article · Copy schema · Close
 */
import { useState, useEffect, useCallback } from 'react';
import type { ArticleDraft, ArticleSection, ArticleFaq, PublishScore } from '../../../../lib/api';
import { generateDraft, getDraft } from '../../../../lib/api';
import { sleep } from '../../../../lib/utils';
import { Markdown } from './Markdown';
import { PenLine, AlertTriangle, RotateCcw, Check } from 'lucide-react';

interface Props {
  planId: string;
  planTitle: string;
  onClose: () => void;
  onDraftReady?: () => void;
}

export function ArticleDraftModal({ planId, planTitle, onClose, onDraftReady }: Props) {
  const [draft, setDraft] = useState<ArticleDraft | null>(null);
  const [schemaOpen, setSchemaOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);

  // Poll until ready or failed
  const poll = useCallback(async () => {
    for (let i = 0; i < 40; i++) {
      const d = await getDraft(planId).catch(() => null);
      if (!d) break;
      setDraft(d);
      if (d.status === 'ready') { onDraftReady?.(); return; }
      if (d.status === 'failed') return;
      await sleep(3000);
    }
  }, [planId]);

  useEffect(() => {
    async function start() {
      // Check if draft already exists
      const existing = await getDraft(planId).catch(() => null);
      if (existing && existing.status === 'ready') {
        setDraft(existing);
        onDraftReady?.();
        return;
      }
      if (existing && existing.status === 'generating') {
        setDraft(existing);
        await poll();
        return;
      }
      // Start fresh generation
      const started = await generateDraft(planId).catch(() => null);
      if (started) setDraft(started);
      await poll();
    }
    start();
  }, [planId, poll]);

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopied(label);
    setTimeout(() => setCopied(null), 2000);
  };

  const buildFullArticleText = (): string => {
    if (!draft?.article) return '';
    const a = draft.article;
    const meta = draft.meta;
    let out = '';
    if (meta?.title_tag) out += `TITLE TAG: ${meta.title_tag}\n`;
    if (meta?.meta_description) out += `META DESCRIPTION: ${meta.meta_description}\n`;
    if (meta?.slug) out += `URL SLUG: /${meta.slug}\n\n`;
    if (a.h1) out += `# ${a.h1}\n\n`;
    if (a.introduction) out += `${a.introduction}\n\n`;
    for (const s of (a.sections || [])) {
      out += `## ${s.heading}\n\n${s.content}\n\n`;
    }
    if (a.faq?.length) {
      out += `## Frequently Asked Questions\n\n`;
      for (const f of a.faq) {
        out += `**${f.question}**\n${f.answer}\n\n`;
      }
    }
    if (a.conclusion) out += `${a.conclusion}\n\n`;
    if (a.author_note) out += `---\n*${a.author_note}*\n`;
    return out;
  };

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 9999,
      background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
      padding: '24px 16px', overflowY: 'auto',
    }}>
      <div style={{
        width: '100%', maxWidth: 820,
        background: 'var(--surface)',
        border: '1px solid var(--surface-border)',
        borderRadius: 16, overflow: 'hidden',
        marginBottom: 24,
      }}>

        {/* ── Header ── */}
        <div style={{
          padding: '16px 24px',
          borderBottom: '1px solid var(--surface-border)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          background: 'var(--surface-mute)',
        }}>
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 2, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Article Draft
            </div>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-strong)', maxWidth: 580 }}>
              {planTitle}
            </div>
          </div>
          <button onClick={onClose} style={{
            width: 32, height: 32, borderRadius: '50%',
            background: 'var(--surface-mute)', border: '1px solid var(--surface-border)',
            cursor: 'pointer', color: 'var(--text-muted)', fontSize: 16, flexShrink: 0,
          }}>×</button>
        </div>

        {/* ── Loading ── */}
        {(!draft || draft.status === 'generating') && (
          <div style={{
            padding: '52px 32px', display: 'flex', flexDirection: 'column',
            alignItems: 'center', gap: 0,
          }}>
            <div style={{
              width: 56, height: 56, borderRadius: 14,
              backgroundColor: 'var(--accent-success-bg)',
              border: '1px solid var(--accent-success-border)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              marginBottom: 20,
            }}>
              <PenLine size={24} style={{ color: 'var(--shell-green)' }} />
            </div>

            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-strong)', marginBottom: 8 }}>
              Generating your article
            </div>
            <div style={{
              fontSize: 13, color: 'var(--text-muted)', textAlign: 'center',
              maxWidth: 380, lineHeight: 1.6, marginBottom: 28,
            }}>
              Writing a 1,400-word AEO-optimised article from your validated content brief. This takes 15–30 seconds.
            </div>

            <div style={{
              width: 220, height: 3, borderRadius: 99,
              backgroundColor: 'var(--surface-mute)', overflow: 'hidden',
            }}>
              <div style={{
                height: '100%', borderRadius: 99,
                backgroundColor: 'var(--shell-green)',
                animation: 'loadbar 2s ease-in-out infinite',
              }} />
            </div>
            <style>{`
              @keyframes loadbar {
                0%   { width: 0%;   margin-left: 0%; }
                50%  { width: 60%;  margin-left: 20%; }
                100% { width: 0%;   margin-left: 100%; }
              }
            `}</style>
          </div>
        )}

        {/* ── Error ── */}
        {draft?.status === 'failed' && (
          <div style={{
            padding: '48px 32px', display: 'flex', flexDirection: 'column',
            alignItems: 'center', gap: 0,
          }}>
            <div style={{
              width: 56, height: 56, borderRadius: 14,
              backgroundColor: 'var(--accent-danger-bg)',
              border: '1px solid var(--accent-danger-border)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              marginBottom: 16,
            }}>
              <AlertTriangle size={24} style={{ color: 'var(--accent-danger-text)' }} />
            </div>
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-strong)', marginBottom: 6 }}>
              Generation failed
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 20 }}>
              {draft.error || 'Unknown error'}
            </div>
            <button
              onClick={async () => { const d = await generateDraft(planId); setDraft(d); poll(); }}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '9px 18px', fontSize: 13, fontWeight: 600,
                backgroundColor: 'var(--surface-mute)',
                color: 'var(--text-strong)',
                border: '1px solid var(--surface-border)',
                borderRadius: 8, cursor: 'pointer',
              }}
            >
              <RotateCcw size={13} />
              Retry
            </button>
          </div>
        )}

        {/* ── Ready — full article ── */}
        {draft?.status === 'ready' && draft.meta && draft.article && (
          <>
            {/* Publish gate (Phase 5) — must be acknowledged before using the draft */}
            {draft.publish_score?.recommendation && (
              <PublishGate
                ps={draft.publish_score}
                acknowledged={acknowledged}
                onAcknowledge={() => setAcknowledged(true)}
              />
            )}

            {/* SEO Meta bar */}
            <div style={{
              padding: '14px 24px',
              borderBottom: '1px solid var(--surface-border)',
              background: '#1e293b',
              display: 'flex', flexWrap: 'wrap', gap: 16,
            }}>
              <MetaChip label="Title Tag" value={draft.meta.title_tag} chars={draft.meta.title_tag?.length} max={60} />
              <MetaChip label="Meta Desc" value={draft.meta.meta_description} chars={draft.meta.meta_description?.length} max={160} wrap />
              <MetaChip label="Slug" value={`/${draft.meta.slug}`} />
              <MetaChip label="~Words" value={String(draft.meta.estimated_word_count)} />
              <MetaChip label="Citability" value={`${draft.meta.estimated_citability_score}/100`}
                color={draft.meta.estimated_citability_score >= 70 ? '#4ade80' : '#fb923c'} />
            </div>

            {/* Article body */}
            <div style={{ padding: '28px 32px', maxHeight: '60vh', overflowY: 'auto' }}>

              <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-strong)', marginBottom: 20, lineHeight: 1.3 }}>
                {draft.article.h1}
              </h1>

              <div style={{ marginBottom: 28, borderLeft: '3px solid #2563eb', paddingLeft: 16 }}>
                <Markdown>{draft.article.introduction}</Markdown>
              </div>

              {draft.article.sections?.map((s: ArticleSection, i: number) => (
                <div key={i} style={{ marginBottom: 28 }}>
                  <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-strong)', marginBottom: 12 }}>
                    {s.heading}
                  </h2>
                  <Markdown muted>{s.content}</Markdown>
                </div>
              ))}

              {draft.article.faq?.length > 0 && (
                <div style={{ marginBottom: 28 }}>
                  <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-strong)', marginBottom: 16 }}>
                    Frequently Asked Questions
                  </h2>
                  {draft.article.faq.map((f: ArticleFaq, i: number) => (
                    <div key={i} style={{
                      marginBottom: 16, padding: '12px 16px',
                      background: 'var(--surface-mute)',
                      border: '1px solid var(--surface-border)',
                      borderRadius: 8,
                    }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-strong)', marginBottom: 6 }}>
                        {f.question}
                      </div>
                      <Markdown muted>{f.answer}</Markdown>
                    </div>
                  ))}
                </div>
              )}

              <div style={{
                padding: '16px', background: 'var(--surface-mute)',
                borderRadius: 8, marginBottom: 16,
              }}>
                <Markdown muted>{draft.article.conclusion}</Markdown>
              </div>

              {draft.article.author_note && (
                <div style={{ fontSize: 12, color: 'var(--text-muted)', fontStyle: 'italic', borderTop: '1px solid var(--surface-border)', paddingTop: 12 }}>
                  {draft.article.author_note}
                </div>
              )}
            </div>

            {/* Schema JSON-LD block */}
            <div style={{ borderTop: '1px solid var(--surface-border)' }}>
              <button
                onClick={() => setSchemaOpen(o => !o)}
                style={{
                  width: '100%', padding: '12px 24px', textAlign: 'left',
                  background: 'none', border: 'none', cursor: 'pointer',
                  fontSize: 12, fontWeight: 600, color: 'var(--text-muted)',
                  display: 'flex', justifyContent: 'space-between',
                }}
              >
                <span>JSON-LD Schema (copy-paste into your &lt;head&gt;)</span>
                <span>{schemaOpen ? '▲' : '▼'}</span>
              </button>
              {schemaOpen && (
                <div style={{ padding: '0 24px 16px' }}>
                  <pre style={{
                    fontSize: 11, background: '#0f172a', color: '#94a3b8',
                    padding: 16, borderRadius: 8, overflowX: 'auto',
                    border: '1px solid #1e293b',
                  }}>
                    {`<script type="application/ld+json">\n${JSON.stringify(draft.schema_jsonld, null, 2)}\n</script>`}
                  </pre>
                </div>
              )}
            </div>

            {/* Action bar */}
            <div style={{
              padding: '14px 24px',
              borderTop: '1px solid var(--surface-border)',
              background: 'var(--surface-mute)',
              display: 'flex', gap: 10, flexWrap: 'wrap',
            }}>
              {(() => {
                const gated = !!draft.publish_score?.recommendation
                  && draft.publish_score.recommendation !== 'publish'
                  && !acknowledged;
                return (
                  <>
                    <ActionBtn
                      label={copied === 'article' ? 'Copied!' : 'Copy Full Article'}
                      accent
                      disabled={gated}
                      onClick={() => copyText(buildFullArticleText(), 'article')}
                    />
                    <ActionBtn
                      label={copied === 'schema' ? 'Copied!' : 'Copy Schema JSON-LD'}
                      disabled={gated}
                      onClick={() => copyText(
                        `<script type="application/ld+json">\n${JSON.stringify(draft.schema_jsonld, null, 2)}\n</script>`,
                        'schema',
                      )}
                    />
                    <ActionBtn
                      label={copied === 'meta' ? 'Copied!' : 'Copy Title + Meta'}
                      disabled={gated}
                      onClick={() => copyText(`${draft.meta!.title_tag}\n\n${draft.meta!.meta_description}`, 'meta')}
                    />
                    {gated && (
                      <div style={{ fontSize: 11, color: '#d97706', alignSelf: 'center' }}>
                        Acknowledge the gate above to use this draft
                      </div>
                    )}
                  </>
                );
              })()}
              <div style={{ flex: 1 }} />
              <div style={{ fontSize: 11, color: 'var(--text-muted)', alignSelf: 'center' }}>
                Generated by {draft.model_used}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function MetaChip({ label, value, chars, max, color, wrap }: {
  label: string; value?: string; chars?: number; max?: number; color?: string; wrap?: boolean;
}) {
  const over = max && chars && chars > max;
  return (
    <div style={{ minWidth: 0, maxWidth: wrap ? 420 : 260 }}>
      <div style={{ fontSize: 9, fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 2 }}>
        {label} {chars != null && <span style={{ color: over ? '#f87171' : '#64748b' }}>({chars}/{max})</span>}
      </div>
      <div style={{
        fontSize: 11, color: color || '#cbd5e1',
        ...(wrap
          ? { whiteSpace: 'normal', wordBreak: 'break-word', lineHeight: 1.5 }
          : { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }),
      }}>
        {value || '—'}
      </div>
    </div>
  );
}

function ActionBtn({ label, onClick, accent, disabled }: { label: string; onClick: () => void; accent?: boolean; disabled?: boolean }) {
  return (
    <button
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      style={{
        padding: '8px 16px', fontSize: 12, fontWeight: 600, borderRadius: 8,
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.4 : 1,
        background: accent ? '#2563eb' : 'var(--surface)',
        color: accent ? '#fff' : 'var(--text-strong)',
        border: accent ? 'none' : '1px solid var(--surface-border)',
      }}
    >
      {label}
    </button>
  );
}

// ── Publish gate (Phase 5) ─────────────────────────────────────────────────

const REC_STYLE: Record<string, { color: string; bg: string; label: string; blurb: string }> = {
  publish:    { color: '#16a34a', bg: 'rgba(22,163,74,0.10)',  label: 'READY TO PUBLISH', blurb: 'Meets the quality and business-integration bar.' },
  review:     { color: '#d97706', bg: 'rgba(217,119,6,0.10)',  label: 'NEEDS REVIEW',     blurb: 'Publishable after a human check — see blockers below.' },
  regenerate: { color: '#dc2626', bg: 'rgba(220,38,38,0.10)',  label: 'REGENERATE',       blurb: 'Below the bar — regenerate before using.' },
};

function PublishGate({ ps, acknowledged, onAcknowledge }: { ps: PublishScore; acknowledged: boolean; onAcknowledge: () => void }) {
  const s = REC_STYLE[ps.recommendation] || REC_STYLE.review;
  return (
    <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--surface-border)', background: s.bg }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div style={{
          width: 56, height: 56, borderRadius: 12, flexShrink: 0,
          border: `2px solid ${s.color}`, color: s.color,
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        }}>
          <div style={{ fontSize: 20, fontWeight: 800, lineHeight: 1 }}>{ps.composite}</div>
          <div style={{ fontSize: 8, opacity: 0.8, marginTop: 2 }}>/100</div>
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: s.color, letterSpacing: '0.04em' }}>{s.label}</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{s.blurb}</div>
        </div>
        {ps.recommendation !== 'publish' && !acknowledged && (
          <button onClick={onAcknowledge} style={{
            padding: '8px 16px', fontSize: 12, fontWeight: 700, borderRadius: 8, cursor: 'pointer',
            background: s.color, color: '#fff', border: 'none', flexShrink: 0,
          }}>
            Acknowledge &amp; proceed
          </button>
        )}
        {ps.recommendation !== 'publish' && acknowledged && (
          <div style={{ fontSize: 11, fontWeight: 700, color: s.color, flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 4 }}><Check size={12} /> Acknowledged</div>
        )}
      </div>

      <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', marginTop: 14 }}>
        <AxisBar label="Coverage" value={ps.coverage_score} />
        <AxisBar label="Citability" value={ps.citability_score} />
        <AxisBar label="Structural" value={ps.structural_score} />
        <AxisBar label="Business" value={ps.business_integration_score} hardMin />
      </div>

      {ps.blockers?.length > 0 && (
        <ul style={{ margin: '12px 0 0', paddingLeft: 18, fontSize: 11.5, color: s.color, lineHeight: 1.6 }}>
          {ps.blockers.map((b, i) => <li key={i}>{b}</li>)}
        </ul>
      )}
    </div>
  );
}

function AxisBar({ label, value, hardMin }: { label: string; value: number; hardMin?: boolean }) {
  const color = value >= 80 ? '#16a34a' : value >= 60 ? '#d97706' : '#dc2626';
  return (
    <div style={{ minWidth: 110, flex: 1 }}>
      <div style={{ fontSize: 9, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4, display: 'flex', justifyContent: 'space-between' }}>
        <span>{label}{hardMin && <span style={{ color: '#dc2626' }}> ·hard min</span>}</span>
        <span style={{ color }}>{Math.round(value)}</span>
      </div>
      <div style={{ height: 5, borderRadius: 3, background: 'var(--surface-border)', overflow: 'hidden' }}>
        <div style={{ width: `${Math.max(0, Math.min(100, value))}%`, height: '100%', background: color }} />
      </div>
    </div>
  );
}
