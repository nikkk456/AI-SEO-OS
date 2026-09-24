/**
 * QueryEvidenceSection — the raw proof, query by query.
 *
 * Each row is one panel question; expanding it shows every engine's answer
 * snippet and its ordered citation list, with our citation (if any)
 * highlighted. This is what makes the headline numbers trustworthy: a client
 * can click any query and see exactly what the engine said.
 */
import { useState } from 'react';
import type { AiVisibilityQueryRow } from '../../../../lib/api';
import { Card, SectionHeader } from '../_primitives';
import { Markdown } from '../plan/Markdown';

const CATEGORY_META: Record<string, { label: string; fg: string; bg: string }> = {
  brand:         { label: 'Brand',        fg: 'var(--accent-purple-text, #c084fc)', bg: 'rgba(192,132,252,0.12)' },
  category:      { label: 'Buying intent', fg: 'var(--accent-warning-text)', bg: 'var(--accent-warning-bg)' },
  informational: { label: 'Informational', fg: 'var(--text-muted)', bg: 'var(--surface-mute)' },
  comparison:    { label: 'Comparison',   fg: 'var(--accent-orange-text, #fb923c)', bg: 'rgba(251,146,60,0.12)' },
};

type Filter = 'all' | 'cited' | 'not_cited';

export function QueryEvidenceSection({ queries }: { queries: AiVisibilityQueryRow[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');

  if (!queries.length) return null;

  const filtered = queries.filter(q =>
    filter === 'all' ? true : filter === 'cited' ? q.cited_by_any : !q.cited_by_any
  );

  const filterBtn = (key: Filter, label: string, count: number) => (
    <button
      key={key}
      onClick={() => setFilter(key)}
      style={{
        padding: '5px 12px', fontSize: 12, fontWeight: 600, borderRadius: 8,
        cursor: 'pointer',
        border: `1px solid ${filter === key ? 'var(--shell-green)' : 'var(--surface-border)'}`,
        backgroundColor: filter === key ? 'rgba(0,217,126,0.08)' : 'transparent',
        color: filter === key ? 'var(--shell-green)' : 'var(--text-muted)',
      }}
    >
      {label} ({count})
    </button>
  );

  return (
    <Card padding={24}>
      <SectionHeader
        eyebrow="Query Evidence"
        title="What each engine answered"
        subtitle="Every question in your panel, with each engine's actual answer and citation list. Click a row to see the evidence."
        right={
          <div style={{ display: 'flex', gap: 6 }}>
            {filterBtn('all', 'All', queries.length)}
            {filterBtn('cited', 'Cited', queries.filter(q => q.cited_by_any).length)}
            {filterBtn('not_cited', 'Not cited', queries.filter(q => !q.cited_by_any).length)}
          </div>
        }
      />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {filtered.map(q => {
          const open = openId === q.query_id;
          const cat = CATEGORY_META[q.category] ?? CATEGORY_META.informational;
          return (
            <div key={q.query_id} style={{
              border: '1px solid var(--surface-border)', borderRadius: 10,
              overflow: 'hidden',
            }}>
              {/* Row header */}
              <button
                onClick={() => setOpenId(open ? null : q.query_id)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 12, width: '100%',
                  padding: '11px 14px', cursor: 'pointer', textAlign: 'left',
                  backgroundColor: open ? 'var(--surface-mute)' : 'transparent',
                  border: 'none', color: 'inherit',
                }}
              >
                <span style={{
                  flexShrink: 0, width: 9, height: 9, borderRadius: '50%',
                  backgroundColor: q.cited_by_any ? 'var(--accent-success-text)' : 'var(--accent-danger-text)',
                }} />
                <span style={{ flex: 1, fontSize: 13, fontWeight: 600, color: 'var(--text-strong)' }}>
                  “{q.query}”
                </span>
                <span style={{
                  flexShrink: 0, fontSize: 10, fontWeight: 700, padding: '2px 9px',
                  borderRadius: 99, color: cat.fg, backgroundColor: cat.bg,
                }}>
                  {cat.label}
                </span>
                <span style={{
                  flexShrink: 0, fontSize: 11, fontWeight: 600,
                  color: q.cited_by_any ? 'var(--accent-success-text)' : 'var(--text-muted)',
                }}>
                  {q.cited_by_any
                    ? `Cited by ${q.results.filter(r => r.cited).length}/${q.results.length}`
                    : 'Not cited'}
                </span>
                <span style={{ flexShrink: 0, fontSize: 11, color: 'var(--text-muted)' }}>
                  {open ? '▴' : '▾'}
                </span>
              </button>

              {/* Expanded evidence */}
              {open && (
                <div style={{
                  padding: '4px 14px 14px',
                  borderTop: '1px solid var(--surface-border)',
                  display: 'flex', flexDirection: 'column', gap: 10,
                }}>
                  {q.results.map(r => (
                    <div key={r.engine} style={{
                      padding: '10px 12px', borderRadius: 8, marginTop: 8,
                      backgroundColor: 'var(--surface-mute)',
                      border: '1px solid var(--surface-border)',
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-strong)' }}>
                          {r.engine_label}
                        </span>
                        {r.error === 'budget_exhausted' ? (
                          // NOT a failure: the engine was never called. The daily
                          // cap on paid answer-engine calls was already spent, so
                          // saying "failed" sent people hunting for a broken API key.
                          <span
                            title="The daily limit on answer-engine checks was reached before this query ran. It resets at 00:00 UTC."
                            style={{
                              fontSize: 10, fontWeight: 700, padding: '1px 8px', borderRadius: 99,
                              color: 'var(--text-muted)', backgroundColor: 'var(--surface-2)',
                            }}
                          >
                            NOT CHECKED · daily limit reached
                          </span>
                        ) : r.error ? (
                          <span
                            title={r.error}
                            style={{ fontSize: 11, color: 'var(--accent-danger-text)' }}
                          >
                            failed
                          </span>
                        ) : r.cited ? (
                          <span style={{
                            fontSize: 10, fontWeight: 700, padding: '1px 8px', borderRadius: 99,
                            color: 'var(--accent-success-text)', backgroundColor: 'var(--accent-success-bg)',
                          }}>
                            CITED YOU{r.cite_position ? ` · source #${r.cite_position}` : ''}
                          </span>
                        ) : r.brand_mentioned ? (
                          <span style={{
                            fontSize: 10, fontWeight: 700, padding: '1px 8px', borderRadius: 99,
                            color: 'var(--accent-warning-text)', backgroundColor: 'var(--accent-warning-bg)',
                          }}>
                            MENTIONED · no citation
                          </span>
                        ) : (
                          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>didn't cite you</span>
                        )}
                      </div>

                      {r.answer_text && <EngineAnswer text={r.answer_text} />}

                      {r.citations.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                          {r.citations.map((c, i) => {
                            const ours = r.cite_position != null && i + 1 === r.cite_position;
                            return (
                              <a
                                key={`${c.url}-${i}`}
                                href={c.url}
                                target="_blank"
                                rel="noreferrer"
                                style={{
                                  fontSize: 10, fontWeight: 600, padding: '2px 8px',
                                  borderRadius: 99, textDecoration: 'none',
                                  color: ours ? '#000' : 'var(--text-muted)',
                                  backgroundColor: ours ? 'var(--shell-green)' : 'var(--surface)',
                                  border: `1px solid ${ours ? 'var(--shell-green)' : 'var(--surface-border)'}`,
                                }}
                                title={c.url}
                              >
                                {i + 1}. {c.domain}
                              </a>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/**
 * EngineAnswer — renders an engine's answer as markdown (so `**bold**`, lists,
 * and links display properly instead of raw syntax). Long answers collapse to a
 * fixed height with a "Show full answer" toggle.
 */
const COLLAPSED_MAX_HEIGHT = 132;

function EngineAnswer({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const long = text.length > 320;

  return (
    <div style={{ marginTop: 2 }}>
      <div style={{
        position: 'relative',
        maxHeight: !expanded && long ? COLLAPSED_MAX_HEIGHT : undefined,
        overflow: !expanded && long ? 'hidden' : undefined,
      }}>
        <Markdown muted>{text}</Markdown>
        {!expanded && long && (
          <div style={{
            position: 'absolute', bottom: 0, left: 0, right: 0, height: 48,
            background: 'linear-gradient(to bottom, transparent, var(--surface-mute))',
            pointerEvents: 'none',
          }} />
        )}
      </div>
      {long && (
        <button
          onClick={() => setExpanded(v => !v)}
          style={{
            marginTop: 4, padding: 0, border: 'none', background: 'none', cursor: 'pointer',
            fontSize: 11, fontWeight: 600, color: 'var(--shell-green)',
          }}
        >
          {expanded ? 'Show less' : 'Show full answer'}
        </button>
      )}
    </div>
  );
}
