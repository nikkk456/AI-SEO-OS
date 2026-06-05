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
import type { ArticleDraft, ArticleSection, ArticleFaq } from '../../../../lib/api';
import { generateDraft, getDraft } from '../../../../lib/api';
import { sleep } from '../../../../lib/utils';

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

        {/* ── Loading / Error ── */}
        {(!draft || draft.status === 'generating') && (
          <div style={{ padding: '56px 24px', textAlign: 'center' }}>
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: 16, opacity: 0.6 }}>
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
            </svg>
            <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-strong)', marginBottom: 8 }}>
              Generating your article…
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', maxWidth: 360, margin: '0 auto' }}>
              Writing a 1,400-word AEO-optimised article from your validated content brief. This takes 15–30 seconds.
            </div>
            <div style={{ marginTop: 24, display: 'flex', justifyContent: 'center', gap: 6 }}>
              {[0,1,2].map(i => (
                <div key={i} style={{
                  width: 8, height: 8, borderRadius: '50%', background: '#2563eb',
                  animation: `pulse 1.2s ${i * 0.2}s ease-in-out infinite`,
                  opacity: 0.7,
                }} />
              ))}
            </div>
            <style>{`@keyframes pulse { 0%,100%{transform:scale(0.6);opacity:0.3} 50%{transform:scale(1);opacity:1} }`}</style>
          </div>
        )}

        {draft?.status === 'failed' && (
          <div style={{ padding: '40px 24px', textAlign: 'center' }}>
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#f87171" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: 12 }}>
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
            </svg>
            <div style={{ fontSize: 14, color: '#f87171' }}>
              Generation failed: {draft.error || 'Unknown error'}
            </div>
            <button
              onClick={async () => { const d = await generateDraft(planId); setDraft(d); poll(); }}
              style={{
                marginTop: 16, padding: '8px 20px', fontSize: 13, fontWeight: 600,
                background: '#2563eb', color: '#fff', border: 'none',
                borderRadius: 8, cursor: 'pointer',
              }}
            >
              Retry
            </button>
          </div>
        )}

        {/* ── Ready — full article ── */}
        {draft?.status === 'ready' && draft.meta && draft.article && (
          <>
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

              <p style={{ fontSize: 14, lineHeight: 1.75, color: 'var(--text-strong)', marginBottom: 28, borderLeft: '3px solid #2563eb', paddingLeft: 16 }}>
                {draft.article.introduction}
              </p>

              {draft.article.sections?.map((s: ArticleSection, i: number) => (
                <div key={i} style={{ marginBottom: 28 }}>
                  <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-strong)', marginBottom: 12 }}>
                    {s.heading}
                  </h2>
                  <div style={{ fontSize: 13, lineHeight: 1.75, color: 'var(--text-muted)', whiteSpace: 'pre-wrap' }}>
                    {s.content}
                  </div>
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
                      <div style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.6 }}>
                        {f.answer}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div style={{
                fontSize: 13, lineHeight: 1.75, color: 'var(--text-muted)',
                padding: '16px', background: 'var(--surface-mute)',
                borderRadius: 8, marginBottom: 16,
              }}>
                {draft.article.conclusion}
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
              <ActionBtn
                label={copied === 'article' ? 'Copied!' : 'Copy Full Article'}
                accent
                onClick={() => copyText(buildFullArticleText(), 'article')}
              />
              <ActionBtn
                label={copied === 'schema' ? 'Copied!' : 'Copy Schema JSON-LD'}
                onClick={() => copyText(
                  `<script type="application/ld+json">\n${JSON.stringify(draft.schema_jsonld, null, 2)}\n</script>`,
                  'schema',
                )}
              />
              <ActionBtn
                label={copied === 'meta' ? 'Copied!' : 'Copy Title + Meta'}
                onClick={() => copyText(`${draft.meta!.title_tag}\n\n${draft.meta!.meta_description}`, 'meta')}
              />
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

function ActionBtn({ label, onClick, accent }: { label: string; onClick: () => void; accent?: boolean }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: '8px 16px', fontSize: 12, fontWeight: 600, borderRadius: 8, cursor: 'pointer',
        background: accent ? '#2563eb' : 'var(--surface)',
        color: accent ? '#fff' : 'var(--text-strong)',
        border: accent ? 'none' : '1px solid var(--surface-border)',
      }}
    >
      {label}
    </button>
  );
}
