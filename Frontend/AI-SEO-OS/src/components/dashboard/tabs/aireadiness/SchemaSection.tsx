/**
 * SchemaSection — Schema audit summary + priority pages with copy-paste JSON-LD.
 *
 * 4-tile stat row (coverage %, pages with schema, needing FAQ, needing Article)
 * then expandable cards per priority page with dark-mode code blocks.
 */
import { useState } from 'react';
import type { SchemaAuditReport } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';

interface Props {
  schemaAudit: SchemaAuditReport;
}

export function SchemaSection({ schemaAudit }: Props) {
  const ref = useFadeIn(160);
  const s = schemaAudit.summary;
  const hasPriority = schemaAudit.priority_pages_to_fix.length > 0;

  return (
    <div ref={ref}>
      <Card padding={24}>
        <SectionHeader
          eyebrow="Schema Coverage"
          title="Structured data audit"
          subtitle="Schema markup directly improves AI citability — FAQ, Article, HowTo, and Organisation schemas."
          right={
            <span style={{
              padding: '3px 9px', fontSize: 10, fontWeight: 700,
              backgroundColor: 'var(--accent-success-bg)', color: 'var(--accent-success-text)',
              border: '1px solid var(--accent-success-border)',
              borderRadius: 99,
            }}>
              JSON-LD Ready
            </span>
          }
        />

        {/* 4-tile stat row */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 10, marginBottom: hasPriority ? 24 : 0,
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

        {/* Priority pages */}
        {hasPriority ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{
              fontSize: 11, fontWeight: 700, color: 'var(--text-faint)',
              textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 2,
            }}>
              Priority Pages ({schemaAudit.priority_pages_to_fix.length})
            </div>
            {schemaAudit.priority_pages_to_fix.map(page => (
              <SchemaPageCard key={page.url} page={page} />
            ))}
          </div>
        ) : (
          <div style={{
            padding: '16px 18px',
            backgroundColor: 'var(--surface-mute)',
            border: '1px dashed var(--surface-border)',
            borderRadius: 8,
            fontSize: 12, color: 'var(--text-faint)',
          }}>
            No schema priority pages found. Pages either already have schema markup, or have fewer than 500 words.
          </div>
        )}
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------

function SchemaPageCard({ page }: { page: SchemaAuditReport['priority_pages_to_fix'][number] }) {
  const [open, setOpen] = useState(false);
  const hasCode = page.generated_schema && page.generated_schema.length > 0;

  return (
    <div style={{
      backgroundColor: 'var(--surface)',
      border: '1px solid var(--surface-border)',
      borderRadius: 10, overflow: 'hidden',
    }}>
      {/* Header row */}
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

      {/* Code blocks */}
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
