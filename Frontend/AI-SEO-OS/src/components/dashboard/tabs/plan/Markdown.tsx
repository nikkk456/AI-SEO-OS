/**
 * Markdown — renders article body text (section content, intro, FAQ answers,
 * conclusion) as proper GitHub-flavoured markdown instead of showing raw `**`,
 * `|` tables, and `-` lists. Styled to match the dark draft modal.
 */
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { CSSProperties } from 'react';

export function Markdown({ children, muted }: { children: string; muted?: boolean }) {
  const textColor = muted ? 'var(--text-muted)' : 'var(--text-strong)';
  return (
    <div style={{ fontSize: 13, lineHeight: 1.75, color: textColor }}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ children }) => <p style={{ margin: '0 0 12px' }}>{children}</p>,
          strong: ({ children }) => <strong style={{ fontWeight: 700, color: 'var(--text-strong)' }}>{children}</strong>,
          em: ({ children }) => <em>{children}</em>,
          a: ({ children, href }) => (
            <a href={href} target="_blank" rel="noopener noreferrer" style={{ color: '#60a5fa', textDecoration: 'underline' }}>
              {children}
            </a>
          ),
          ul: ({ children }) => <ul style={{ margin: '0 0 12px', paddingLeft: 22 }}>{children}</ul>,
          ol: ({ children }) => <ol style={{ margin: '0 0 12px', paddingLeft: 22 }}>{children}</ol>,
          li: ({ children }) => <li style={{ marginBottom: 6 }}>{children}</li>,
          h1: ({ children }) => <h3 style={hStyle(17)}>{children}</h3>,
          h2: ({ children }) => <h3 style={hStyle(16)}>{children}</h3>,
          h3: ({ children }) => <h4 style={hStyle(14)}>{children}</h4>,
          blockquote: ({ children }) => (
            <blockquote style={{ borderLeft: '3px solid var(--surface-border)', paddingLeft: 12, margin: '0 0 12px', color: 'var(--text-muted)' }}>
              {children}
            </blockquote>
          ),
          code: ({ children }) => (
            <code style={{ background: 'var(--surface-mute)', padding: '1px 5px', borderRadius: 4, fontSize: 12 }}>{children}</code>
          ),
          table: ({ children }) => (
            <div style={{ overflowX: 'auto', margin: '0 0 14px' }}>
              <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 12.5 }}>{children}</table>
            </div>
          ),
          thead: ({ children }) => <thead>{children}</thead>,
          th: ({ children }) => (
            <th style={{ border: '1px solid var(--surface-border)', padding: '8px 10px', textAlign: 'left', background: 'var(--surface-mute)', color: 'var(--text-strong)', fontWeight: 700 }}>
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td style={{ border: '1px solid var(--surface-border)', padding: '8px 10px', verticalAlign: 'top', color: 'var(--text-muted)' }}>
              {children}
            </td>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

function hStyle(size: number): CSSProperties {
  return { fontSize: size, fontWeight: 700, color: 'var(--text-strong)', margin: '4px 0 10px' };
}
