/**
 * HomepageSchemaCode — copy-paste-ready Organization JSON-LD for the homepage.
 *
 * Dark code surface that stays dark in both light and light themes (code
 * blocks are conventionally dark for syntax-style readability). The card
 * frame around it adapts to the theme.
 */
import { useState } from 'react';
import { Check, AlertTriangle } from 'lucide-react';
import type { HomepageOrgSchema } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';

interface Props {
  schema: HomepageOrgSchema;
}

export function HomepageSchemaCode({ schema }: Props) {
  const ref = useFadeIn(480);
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(schema.html_snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div ref={ref}>
      <Card padding={22}>
        <SectionHeader
          eyebrow="Free · Rule-based"
          title="Homepage Schema (JSON-LD)"
          subtitle={`Drop this into the <head> of your homepage. Generated for ${schema.schema_type}.`}
          right={
            <button
              onClick={handleCopy}
              style={{
                padding: '7px 14px',
                fontSize: 12, fontWeight: 600,
                backgroundColor: copied ? 'var(--accent-success-bg)' : 'var(--surface-mute)',
                color: copied ? 'var(--accent-success-text)' : 'var(--text-default)',
                border: `1px solid ${copied ? 'var(--accent-success-border)' : 'var(--surface-border)'}`,
                borderRadius: 7,
                cursor: 'pointer',
                transition: 'background 0.15s, border-color 0.15s, color 0.15s',
                display: 'inline-flex', alignItems: 'center', gap: 5,
              }}
            >
              {copied ? <><Check size={13} /> Copied</> : 'Copy JSON-LD'}
            </button>
          }
        />

        <div style={{
          backgroundColor: '#0f172a',
          border: '1px solid #1e293b',
          borderRadius: 10,
          overflow: 'hidden',
        }}>
          <div style={{
            padding: '8px 14px',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            backgroundColor: '#1e293b',
            borderBottom: '1px solid #334155',
          }}>
            <span style={{
              fontSize: 11, fontWeight: 700, letterSpacing: '0.05em',
              color: '#a5f3fc', fontFamily: 'ui-monospace, SF Mono, Monaco, Menlo, monospace',
            }}>
              {schema.schema_type}
            </span>
            <span style={{
              padding: '2px 8px', fontSize: 9, fontWeight: 700,
              letterSpacing: '0.06em', textTransform: 'uppercase',
              backgroundColor: '#0c1424', color: '#86efac',
              borderRadius: 4,
            }}>
              Homepage
            </span>
          </div>

          <pre style={{
            margin: 0, padding: 16,
            fontSize: 11, lineHeight: 1.55,
            fontFamily: 'ui-monospace, SF Mono, Monaco, Menlo, monospace',
            color: '#e2e8f0',
            overflow: 'auto', maxHeight: 320,
          }}>
            {schema.html_snippet}
          </pre>
        </div>

        {schema.notes.length > 0 && (
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {schema.notes.map((n, i) => (
              <div
                key={i}
                style={{
                  display: 'flex', gap: 8, alignItems: 'flex-start',
                  padding: '8px 12px',
                  backgroundColor: 'var(--accent-warning-bg)',
                  border: '1px solid var(--accent-warning-border)',
                  borderRadius: 8,
                  fontSize: 11, color: 'var(--accent-warning-text)', lineHeight: 1.55,
                }}
              >
                <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{n}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
