/**
 * SchemaSection — "Technical setup" (developer-facing, demoted to the bottom).
 *
 * 4-tile coverage summary, then collapsed-by-default disclosures:
 *   - "Schema code" : priority pages with copy-paste JSON-LD.
 *   - "Trust signal details" : the raw E-E-A-T ✓/✕ signal breakdown.
 *
 * The plain-English, client-facing version of these fixes already lives in the
 * Action Plan and Page Health sections — this is the raw reference for whoever
 * manages the site.
 */
import { useState } from 'react';
import type { SchemaAuditReport, EEATReport } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';
import { signalLabel } from './readinessScore';

interface Props {
  schemaAudit: SchemaAuditReport;
  eeat?: EEATReport | null;
}

export function SchemaSection({ schemaAudit, eeat }: Props) {
  const ref = useFadeIn(240);
  const s = schemaAudit.summary;
  const hasPriority = schemaAudit.priority_pages_to_fix.length > 0;
  const [codeOpen, setCodeOpen] = useState(false);
  const [trustOpen, setTrustOpen] = useState(false);
  const trustSignals = eeat ? Object.entries(eeat.breakdown) : [];

  return (
    <div ref={ref}>
      <Card padding={24}>
        <SectionHeader
          eyebrow="Technical Setup"
          title="For your developer"
          subtitle="Hand these to whoever manages your site. Structured data and trust signals help AI understand and cite your pages."
        />

        {/* 4-tile stat row */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 10,
        }}>
          <StatTile value={`${s.schema_coverage_percent}%`} label="Schema Coverage"
            fg="var(--accent-teal-text)" bg="var(--accent-teal-bg)" />
          <StatTile value={s.pages_with_valid_schema} label="Pages with Schema"
            fg="var(--accent-success-text)" bg="var(--accent-success-bg)" />
          <StatTile value={s.pages_needing_faq_schema} label="Need FAQ Schema"
            fg="var(--accent-warning-text)" bg="var(--accent-warning-bg)" />
          <StatTile value={s.pages_needing_article_schema} label="Need Article Schema"
            fg="var(--accent-info-text)" bg="var(--accent-info-bg)" />
        </div>

        {/* Schema code disclosure */}
        {hasPriority && (
          <div style={{ marginTop: 16 }}>
            <Disclosure
              open={codeOpen}
              onToggle={() => setCodeOpen(o => !o)}
              label={`Schema code for ${schemaAudit.priority_pages_to_fix.length} ${schemaAudit.priority_pages_to_fix.length === 1 ? 'page' : 'pages'}`}
              hint="Copy-paste JSON-LD"
            />
            {codeOpen && (
              <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
                {schemaAudit.priority_pages_to_fix.map(page => (
                  <SchemaPageCard key={page.url} page={page} />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Trust signal details disclosure */}
        {trustSignals.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <Disclosure
              open={trustOpen}
              onToggle={() => setTrustOpen(o => !o)}
              label="Trust signal details"
              hint={`${trustSignals.filter(([, p]) => p > 0).length}/${trustSignals.length} present`}
            />
            {trustOpen && (
              <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {trustSignals.map(([key, pts]) => (
                  <span key={key} style={{
                    padding: '5px 11px', fontSize: 11, fontWeight: 600, borderRadius: 99,
                    backgroundColor: pts > 0 ? 'var(--accent-success-bg)' : 'var(--accent-danger-bg)',
                    border: `1px solid ${pts > 0 ? 'var(--accent-success-border)' : 'var(--accent-danger-border)'}`,
                    color: pts > 0 ? 'var(--accent-success-text)' : 'var(--accent-danger-text)',
                  }}>
                    {pts > 0 ? '✓' : '✕'} {signalLabel(key)}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {!hasPriority && trustSignals.length === 0 && (
          <div style={{
            marginTop: 16, padding: '16px 18px',
            backgroundColor: 'var(--surface-mute)',
            border: '1px dashed var(--surface-border)',
            borderRadius: 8, fontSize: 12, color: 'var(--text-faint)',
          }}>
            No technical fixes outstanding — schema coverage looks healthy.
          </div>
        )}
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Disclosure({ open, onToggle, label, hint }: {
  open: boolean; onToggle: () => void; label: string; hint?: string;
}) {
  return (
    <button
      onClick={onToggle}
      style={{
        display: 'flex', alignItems: 'center', gap: 10, width: '100%',
        padding: '11px 14px',
        backgroundColor: 'var(--surface-mute)',
        border: '1px solid var(--surface-border)',
        borderRadius: 10, cursor: 'pointer', textAlign: 'left',
      }}
    >
      <span style={{ fontSize: 12, color: 'var(--text-faint)', flexShrink: 0 }}>
        {open ? '▲' : '▼'}
      </span>
      <span style={{ flex: 1, fontSize: 13, fontWeight: 600, color: 'var(--text-strong)' }}>
        {label}
      </span>
      {hint && (
        <span style={{ fontSize: 11, color: 'var(--text-faint)', flexShrink: 0 }}>
          {hint}
        </span>
      )}
    </button>
  );
}

function SchemaPageCard({ page }: { page: SchemaAuditReport['priority_pages_to_fix'][number] }) {
  const [open, setOpen] = useState(false);
  const hasCode = page.generated_schema && page.generated_schema.length > 0;

  return (
    <div style={{
      backgroundColor: 'var(--surface)',
      border: '1px solid var(--surface-border)',
      borderRadius: 10, overflow: 'hidden',
    }}>
      <div
        onClick={() => hasCode && setOpen(o => !o)}
        style={{
          display: 'flex', alignItems: 'center', gap: 10,
          padding: '10px 14px',
          backgroundColor: 'var(--surface-mute)',
          borderBottom: open ? '1px solid var(--surface-border)' : undefined,
          cursor: hasCode ? 'pointer' : 'default',
          userSelect: 'none',
        }}
      >
        <span style={{
          flex: 1, fontSize: 12, color: 'var(--text-strong)',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          fontFamily: 'ui-monospace, SF Mono, Monaco, Menlo, monospace',
        }}>
          {page.url}
        </span>
        <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
          {page.recommended_schema.map(s => (
            <span key={s} style={{
              padding: '2px 8px', fontSize: 10, fontWeight: 600,
              backgroundColor: 'var(--accent-info-bg)', color: 'var(--accent-info-text)',
              border: '1px solid var(--accent-info-border)',
              borderRadius: 99,
            }}>
              {s}
            </span>
          ))}
        </div>
        {hasCode && (
          <span style={{ fontSize: 12, color: 'var(--text-faint)', flexShrink: 0 }}>
            {open ? '▲' : '▼'}
          </span>
        )}
      </div>

      {open && hasCode && (
        <div style={{ padding: 12 }}>
          {page.generated_schema!.map((block, i) => (
            <CodeBlock key={i} block={block} />
          ))}
        </div>
      )}
    </div>
  );
}

function CodeBlock({ block }: { block: NonNullable<SchemaAuditReport['priority_pages_to_fix'][number]['generated_schema']>[number] }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard.writeText(block.html_snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div style={{ marginBottom: 8, backgroundColor: '#0f172a', borderRadius: 8, overflow: 'hidden' }}>
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '8px 14px',
        backgroundColor: '#1e293b',
        borderBottom: '1px solid #334155',
      }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: '#a5f3fc' }}>
          {block.schema_type}
        </span>
        <button
          onClick={handleCopy}
          style={{
            padding: '4px 10px', fontSize: 11,
            backgroundColor: copied ? '#16a34a' : '#334155',
            color: '#fff', border: 'none', borderRadius: 5,
            cursor: 'pointer', fontWeight: 600,
            transition: 'background-color 0.2s',
          }}
        >
          {copied ? '✓ Copied' : 'Copy'}
        </button>
      </div>
      <pre style={{
        margin: 0, padding: 14,
        color: '#e2e8f0', fontSize: 11,
        fontFamily: 'ui-monospace, SF Mono, Monaco, Menlo, monospace',
        overflow: 'auto', maxHeight: 240, lineHeight: 1.5,
      }}>
        {block.html_snippet}
      </pre>
      {block.notes.length > 0 && (
        <div style={{ padding: '8px 14px', backgroundColor: '#0c1424', borderTop: '1px solid #334155' }}>
          {block.notes.map((n, i) => (
            <div key={i} style={{ fontSize: 11, color: '#fbbf24', marginBottom: 2 }}>
              ⚠ {n}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function StatTile({ value, label, fg, bg }: { value: number | string; label: string; fg: string; bg: string }) {
  return (
    <div style={{
      padding: '14px 12px', backgroundColor: bg,
      borderRadius: 10, textAlign: 'center',
    }}>
      <div style={{
        fontSize: 26, fontWeight: 700, color: fg,
        letterSpacing: '-0.02em', lineHeight: 1,
        fontVariantNumeric: 'tabular-nums',
      }}>
        {value}
      </div>
      <div style={{
        marginTop: 6, fontSize: 10, fontWeight: 600,
        color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em',
      }}>
        {label}
      </div>
    </div>
  );
}
