/**
 * Sidebar building blocks — section labels, dividers, status rows, tab items.
 * Shared by the admin and client dashboard sidebars so we maintain ONE look.
 */
import type { ReactNode } from 'react';
import { shellTheme as T } from './theme';

// ---------------------------------------------------------------------------
// SidebarDivider — thin horizontal line
// ---------------------------------------------------------------------------

export function SidebarDivider() {
  return <div style={{ height: 1, backgroundColor: T.border, margin: '12px 0' }} />;
}

// ---------------------------------------------------------------------------
// SidebarLabel — section header in uppercase muted text
// ---------------------------------------------------------------------------

export function SidebarLabel({ children }: { children: string }) {
  return (
    <div style={{
      fontSize: 10, fontWeight: 700, letterSpacing: '0.1em',
      textTransform: 'uppercase', color: T.textMuted,
      padding: '0 16px', marginBottom: 4,
    }}>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// SidebarStatusRow — pipeline step indicator with optional value
// ---------------------------------------------------------------------------

interface SidebarStatusRowProps {
  label: string;
  done: boolean;
  value?: string | number | null;
}

export function SidebarStatusRow({ label, done, value }: SidebarStatusRowProps) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '7px 16px',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{
          width: 7, height: 7, borderRadius: '50%', flexShrink: 0,
          backgroundColor: done ? T.green : T.separator,
        }} />
        <span style={{ fontSize: 12, color: done ? T.textSecondary : T.textMuted }}>
          {label}
        </span>
      </div>
      {value != null && (
        <span style={{
          fontSize: 11, fontWeight: 600,
          color: done ? T.green : T.textFaint,
        }}>
          {value}
        </span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// SidebarTabItem — clickable tab row with active state + optional badge
// ---------------------------------------------------------------------------

interface SidebarTabItemProps {
  label: string;
  badge?: number;
  locked?: boolean;
  active: boolean;
  onClick: () => void;
  icon?: ReactNode;
}

export function SidebarTabItem({ label, badge, locked, active, onClick, icon }: SidebarTabItemProps) {
  return (
    <button
      onClick={onClick}
      style={{
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '9px 16px',
        background: active ? T.greenSoft : 'transparent',
        border: 'none',
        borderLeft: `3px solid ${active ? T.green : 'transparent'}`,
        cursor: 'pointer',
        textAlign: 'left',
        transition: 'background 0.15s',
        opacity: locked ? 0.7 : 1,
      }}
      onMouseEnter={e => { if (!active) e.currentTarget.style.background = 'var(--shell-surface-hover)'; }}
      onMouseLeave={e => { if (!active) e.currentTarget.style.background = 'transparent'; }}
    >
      <span style={{
        display: 'flex', alignItems: 'center', gap: 10, minWidth: 0,
        fontSize: 13,
        fontWeight: active ? 600 : 400,
        color: active ? T.green : T.textSecondary,
      }}>
        {icon && (
          <span style={{ display: 'inline-flex', flexShrink: 0, color: active ? T.green : T.textMuted }}>
            {icon}
          </span>
        )}
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
      </span>
      {locked ? (
        <svg
          width="12" height="12" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
          style={{ color: T.textFaint, flexShrink: 0 }}
        >
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>
      ) : badge != null && badge > 0 ? (
        <span style={{
          fontSize: 10, fontWeight: 700,
          padding: '1px 6px',
          backgroundColor: active ? T.greenSofter : T.surfaceSoft,
          color: active ? T.green : T.textMuted,
          borderRadius: 99,
          flexShrink: 0,
        }}>
          {badge}
        </span>
      ) : null}
    </button>
  );
}

// ---------------------------------------------------------------------------
// SidebarButton — small outlined action button (e.g. Sign out, Back)
// ---------------------------------------------------------------------------

interface SidebarButtonProps {
  children: string;
  onClick: () => void;
  emphasis?: 'normal' | 'subtle';
}

export function SidebarButton({ children, onClick, emphasis = 'normal' }: SidebarButtonProps) {
  const subtle = emphasis === 'subtle';
  return (
    <button
      onClick={onClick}
      style={{
        padding: '8px 12px',
        fontSize: 12,
        fontWeight: 500,
        backgroundColor: 'transparent',
        color: subtle ? T.textMuted : T.textSecondary,
        border: `1px solid ${subtle ? T.surfaceSoft : T.borderStrong}`,
        borderRadius: 7,
        cursor: 'pointer',
        textAlign: 'left',
      }}
    >
      {children}
    </button>
  );
}
