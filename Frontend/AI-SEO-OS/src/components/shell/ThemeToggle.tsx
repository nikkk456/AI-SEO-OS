/**
 * ThemeToggle — small icon button that flips the global theme.
 *
 * Two variants:
 *   - "chip"  (default): pill style suited for topbars and headers
 *   - "sidebar": full-width row suited for sidebar footers
 *
 * The icon (sun / moon) reflects the *target* of the click — i.e. when the
 * app is in dark mode the button shows a sun to indicate "switch to light".
 */
import { Sun, Moon } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { shellTheme as T } from './theme';

interface ThemeToggleProps {
  variant?: 'chip' | 'sidebar';
}

export function ThemeToggle({ variant = 'chip' }: ThemeToggleProps) {
  const { mode, toggle } = useTheme();
  const isDark = mode === 'dark';
  const targetLabel = isDark ? 'Switch to light mode' : 'Switch to dark mode';
  const Icon = isDark ? Sun : Moon;

  if (variant === 'sidebar') {
    return (
      <button
        onClick={toggle}
        title={targetLabel}
        aria-label={targetLabel}
        style={{
          padding: '8px 12px',
          fontSize: 12,
          fontWeight: 500,
          backgroundColor: 'transparent',
          color: T.textMuted,
          border: `1px solid ${T.border}`,
          borderRadius: 7,
          cursor: 'pointer',
          textAlign: 'left',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <Icon size={14} />
        <span>{isDark ? 'Light mode' : 'Dark mode'}</span>
      </button>
    );
  }

  return (
    <button
      onClick={toggle}
      title={targetLabel}
      aria-label={targetLabel}
      style={{
        width: 30,
        height: 30,
        padding: 0,
        backgroundColor: 'transparent',
        color: T.textStrong,
        border: `1px solid ${T.border}`,
        borderRadius: 8,
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 14,
        lineHeight: 1,
        transition: 'background 0.15s, border-color 0.15s',
      }}
      onMouseEnter={e => {
        e.currentTarget.style.background = 'var(--shell-surface-hover)';
        e.currentTarget.style.borderColor = 'var(--shell-border-strong)';
      }}
      onMouseLeave={e => {
        e.currentTarget.style.background = 'transparent';
        e.currentTarget.style.borderColor = 'var(--shell-border)';
      }}
    >
      <Icon size={15} />
    </button>
  );
}
