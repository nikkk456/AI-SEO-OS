/**
 * Generic raw-data renderers for the admin website inspector.
 *
 * The inspector shows raw serialized DB rows, so these primitives render any
 * shape: scalar cells inline, nested JSON behind an expander, and a per-row
 * "full record" drawer. Styling uses the shared shell surface tokens so it
 * tracks the dark/light theme automatically.
 */

import { useMemo, useState, type ReactNode } from 'react';
import type { DbRow } from '../../../lib/adminApi';

const card: React.CSSProperties = {
  background: 'var(--surface)',
  border: '1px solid var(--surface-border)',
  borderRadius: 12,
  overflow: 'hidden',
};

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Pretty-printed, collapsible JSON block for nested objects/arrays. */
export function JsonView({ value, collapsed = true }: { value: unknown; collapsed?: boolean }) {
  const [open, setOpen] = useState(!collapsed);
  const text = useMemo(() => JSON.stringify(value, null, 2), [value]);
  const big = text.length > 280;
  return (
    <div>
      {big && (
        <button
          onClick={() => setOpen(o => !o)}
          style={{
            fontSize: 11, color: 'var(--accent-info-text)', background: 'none',
            border: 'none', cursor: 'pointer', padding: '2px 0', marginBottom: 4,
          }}
        >
          {open ? '▾ collapse' : `▸ expand (${text.length.toLocaleString()} chars)`}
        </button>
      )}
      {(open || !big) && (
        <pre style={{
          margin: 0, fontSize: 11, lineHeight: 1.5, whiteSpace: 'pre-wrap',
          wordBreak: 'break-word', color: 'var(--text-default)',
          background: 'var(--surface-3)', borderRadius: 8, padding: 10,
          maxHeight: 420, overflow: 'auto',
        }}>{text}</pre>
      )}
    </div>
  );
}

/** Render one scalar value as a compact cell. */
function ScalarCell({ value }: { value: unknown }) {
  if (value === null || value === undefined || value === '') {
    return <span style={{ color: 'var(--text-faint)' }}>—</span>;
  }
  if (typeof value === 'boolean') {
    return (
      <span style={{
        fontSize: 11, fontWeight: 600, padding: '1px 7px', borderRadius: 6,
        background: value ? 'var(--accent-success-bg)' : 'var(--surface-mute)',
        color: value ? 'var(--accent-success-text)' : 'var(--text-faint)',
        border: `1px solid ${value ? 'var(--accent-success-border)' : 'var(--surface-border)'}`,
      }}>{value ? 'true' : 'false'}</span>
    );
  }
  const str = String(value);
  if (str.length > 120) {
    return <span title={str}>{str.slice(0, 120)}…</span>;
  }
  return <span>{str}</span>;
}

/** Single record as a key→value list. */
export function RecordCard({ row, title }: { row: DbRow; title?: string }) {
  const entries = Object.entries(row);
  return (
    <div style={card}>
      {title && <SectionHeader title={title} />}
      <div style={{ padding: 4 }}>
        {entries.map(([k, v]) => (
          <div key={k} style={{
            display: 'grid', gridTemplateColumns: '200px 1fr', gap: 12,
            padding: '8px 12px', borderBottom: '1px solid var(--surface-border)',
            alignItems: 'start',
          }}>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: 'ui-monospace, monospace', wordBreak: 'break-all' }}>{k}</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-strong)', minWidth: 0 }}>
              {isObj(v) || Array.isArray(v) ? <JsonView value={v} /> : <ScalarCell value={v} />}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SectionHeader({ title, count, right }: { title: string; count?: number; right?: ReactNode }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '12px 16px', borderBottom: '1px solid var(--surface-border)',
      background: 'var(--surface-2)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-strong)' }}>{title}</span>
        {count !== undefined && (
          <span style={{
            fontSize: 11, fontWeight: 600, padding: '1px 8px', borderRadius: 20,
            background: 'var(--surface-mute)', color: 'var(--text-muted)',
          }}>{count.toLocaleString()}</span>
        )}
      </div>
      {right}
    </div>
  );
}

export function Empty({ label = 'No data' }: { label?: string }) {
  return (
    <div style={{
      padding: '32px 16px', textAlign: 'center', fontSize: 13,
      color: 'var(--text-faint)',
    }}>{label}</div>
  );
}

/**
 * Generic table for an array of rows. Scalar columns render inline; object /
 * array columns render a compact badge. Each row expands to a full JSON record.
 */
export function DataTable({
  rows, title, emptyLabel, preferredColumns,
}: {
  rows: DbRow[];
  title?: string;
  emptyLabel?: string;
  preferredColumns?: string[];
}) {
  const [expanded, setExpanded] = useState<number | null>(null);

  const columns = useMemo(() => {
    const seen = new Set<string>();
    const order: string[] = [];
    if (preferredColumns) preferredColumns.forEach(c => { seen.add(c); order.push(c); });
    for (const r of rows) {
      for (const k of Object.keys(r)) {
        if (!seen.has(k)) { seen.add(k); order.push(k); }
      }
    }
    return order;
  }, [rows, preferredColumns]);

  if (!rows.length) {
    return (
      <div style={card}>
        {title && <SectionHeader title={title} count={0} />}
        <Empty label={emptyLabel} />
      </div>
    );
  }

  return (
    <div style={card}>
      {title && <SectionHeader title={title} count={rows.length} />}
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 12.5 }}>
          <thead>
            <tr>
              <th style={thStyle}></th>
              {columns.map(c => <th key={c} style={thStyle}>{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <FragmentRow
                key={i}
                row={r}
                columns={columns}
                index={i}
                expanded={expanded === i}
                onToggle={() => setExpanded(e => (e === i ? null : i))}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const thStyle: React.CSSProperties = {
  textAlign: 'left', padding: '8px 12px', fontSize: 11, fontWeight: 600,
  color: 'var(--text-muted)', borderBottom: '1px solid var(--surface-border)',
  whiteSpace: 'nowrap', position: 'sticky', top: 0, background: 'var(--surface-2)',
  fontFamily: 'ui-monospace, monospace',
};

const tdStyle: React.CSSProperties = {
  padding: '8px 12px', borderBottom: '1px solid var(--surface-border)',
  color: 'var(--text-strong)', verticalAlign: 'top', maxWidth: 360,
};

function FragmentRow({
  row, columns, index, expanded, onToggle,
}: {
  row: DbRow; columns: string[]; index: number; expanded: boolean; onToggle: () => void;
}) {
  return (
    <>
      <tr style={{ background: index % 2 ? 'var(--surface)' : 'var(--surface-soft)' }}>
        <td style={{ ...tdStyle, width: 28, cursor: 'pointer', color: 'var(--accent-info-text)' }} onClick={onToggle}>
          {expanded ? '▾' : '▸'}
        </td>
        {columns.map(c => {
          const v = row[c];
          return (
            <td key={c} style={tdStyle}>
              {isObj(v) ? (
                <Badge label={`{${Object.keys(v).length}}`} onClick={onToggle} />
              ) : Array.isArray(v) ? (
                <Badge label={`[${v.length}]`} onClick={onToggle} />
              ) : (
                <ScalarCell value={v} />
              )}
            </td>
          );
        })}
      </tr>
      {expanded && (
        <tr>
          <td colSpan={columns.length + 1} style={{ padding: 12, background: 'var(--surface-soft)', borderBottom: '1px solid var(--surface-border)' }}>
            <JsonView value={row} collapsed={false} />
          </td>
        </tr>
      )}
    </>
  );
}

function Badge({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{
      fontSize: 11, fontFamily: 'ui-monospace, monospace', cursor: 'pointer',
      padding: '1px 7px', borderRadius: 6, background: 'var(--accent-info-bg)',
      color: 'var(--accent-info-text)', border: '1px solid var(--accent-info-border)',
    }}>{label}</button>
  );
}

/** A small KPI/count grid for the overview. */
export function CountGrid({ counts }: { counts: Record<string, number> }) {
  const entries = Object.entries(counts);
  return (
    <div style={{
      display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 10,
    }}>
      {entries.map(([k, v]) => (
        <div key={k} style={{ ...card, padding: '12px 14px' }}>
          <div style={{ fontSize: 22, fontWeight: 700, color: v > 0 ? 'var(--text-strong)' : 'var(--text-faint)' }}>
            {v.toLocaleString()}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
            {k.replace(/_/g, ' ')}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Vertical stack with consistent spacing. */
export function Stack({ children }: { children: ReactNode }) {
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>{children}</div>;
}
