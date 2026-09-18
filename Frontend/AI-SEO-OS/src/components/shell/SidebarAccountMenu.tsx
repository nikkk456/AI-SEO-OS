/**
 * SidebarAccountMenu — a single company-named button that, when clicked,
 * reveals an account popover with the secondary actions (Upgrade plan,
 * contact us, Sign out).
 *
 * Collapses what used to be three separate sidebar controls into one tidy
 * entry point. Manages its own open/closed state and closes on outside
 * click or Escape. Pure presentational otherwise — actions come in as props.
 */
import { useEffect, useRef, useState } from 'react';
import { shellTheme as T } from './theme';
import { BrandLogo } from '../BrandLogo';

interface SidebarAccountMenuProps {
  companyName: string;
  planLabel: string;
  planActive: boolean;
  onUpgrade: () => void;
  contactHref: string;
  onSignOut: () => void;
  /**
   * Client-portal mode: hides the plan line and the upgrade action. The viewer
   * is the AGENCY's customer — showing them the agency's billing tier, or
   * inviting them to upgrade it, leaks how the agency buys the product.
   */
  hideBilling?: boolean;
}

export function SidebarAccountMenu({
  companyName,
  planLabel,
  planActive,
  onUpgrade,
  contactHref,
  onSignOut,
  hideBilling = false,
}: SidebarAccountMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // Close on outside click + Escape.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} style={{ position: 'relative' }}>
      {/* Trigger — company name + plan + chevron */}
      <button
        onClick={() => setOpen(o => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        style={{
          width: '100%',
          display: 'flex', alignItems: 'center', gap: 9,
          padding: '8px 10px',
          backgroundColor: open ? T.surfaceSoft : 'transparent',
          border: `1px solid ${open ? T.borderStrong : T.border}`,
          borderRadius: 9,
          cursor: 'pointer',
          textAlign: 'left',
          transition: 'background 0.15s, border-color 0.15s',
        }}
        onMouseEnter={e => { if (!open) e.currentTarget.style.background = T.surfaceHover; }}
        onMouseLeave={e => { if (!open) e.currentTarget.style.background = 'transparent'; }}
      >
        <BrandLogo size={22} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{
            fontSize: 12.5, fontWeight: 600, color: T.textStrong,
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
          }}>
            {companyName}
          </div>
          {!hideBilling && (
            <div style={{
              display: 'flex', alignItems: 'center', gap: 5, marginTop: 1,
            }}>
              <span style={{
                width: 5, height: 5, borderRadius: '50%', flexShrink: 0,
                backgroundColor: planActive ? T.green : T.textMuted,
              }} />
              <span style={{ fontSize: 10.5, color: T.textMuted, letterSpacing: '0.02em' }}>
                {planLabel} plan
              </span>
            </div>
          )}
        </div>
        <svg
          width="14" height="14" viewBox="0 0 24 24" fill="none"
          style={{
            flexShrink: 0, color: T.textMuted,
            transform: open ? 'rotate(180deg)' : 'none',
            transition: 'transform 0.15s',
          }}
        >
          <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {/* Popover — opens upward since the menu sits at the foot of the sidebar */}
      {open && (
        <div
          role="menu"
          style={{
            position: 'absolute',
            bottom: 'calc(100% + 8px)',
            left: 0, right: 0,
            backgroundColor: 'var(--shell-bg-elevated)',
            border: `1px solid ${T.borderStrong}`,
            borderRadius: 10,
            padding: 6,
            display: 'flex', flexDirection: 'column', gap: 2,
            boxShadow: '0 10px 30px rgba(0,0,0,0.35)',
            zIndex: 50,
          }}
        >
          {!hideBilling && (
            <MenuItem
              label="Upgrade plan"
              accent
              onClick={() => { setOpen(false); onUpgrade(); }}
              icon={
                <path d="M12 19V5M5 12l7-7 7 7" stroke="currentColor" strokeWidth="2"
                  strokeLinecap="round" strokeLinejoin="round" />
              }
            />
          )}
          <MenuItem
            label="Contact us"
            href={contactHref}
            onClick={() => setOpen(false)}
            icon={
              <>
                <rect x="3" y="5" width="18" height="14" rx="2"
                  stroke="currentColor" strokeWidth="2" />
                <path d="M3 7l9 6 9-6" stroke="currentColor" strokeWidth="2"
                  strokeLinecap="round" strokeLinejoin="round" />
              </>
            }
          />
          <div style={{ height: 1, backgroundColor: T.border, margin: '2px 0' }} />
          <MenuItem
            label="Sign out"
            onClick={() => { setOpen(false); onSignOut(); }}
            icon={
              <>
                <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"
                  stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M16 17l5-5-5-5M21 12H9"
                  stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </>
            }
          />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// MenuItem — one row inside the account popover (button or link)
// ---------------------------------------------------------------------------

interface MenuItemProps {
  label: string;
  icon: React.ReactNode;
  onClick?: () => void;
  href?: string;
  accent?: boolean;
}

function MenuItem({ label, icon, onClick, href, accent }: MenuItemProps) {
  const color = accent ? T.green : T.textSecondary;
  const inner = (
    <>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none"
        style={{ flexShrink: 0, color }}>
        {icon}
      </svg>
      <span style={{ fontSize: 12.5, fontWeight: accent ? 600 : 500, color }}>{label}</span>
    </>
  );
  const style: React.CSSProperties = {
    width: '100%',
    display: 'flex', alignItems: 'center', gap: 9,
    padding: '8px 10px',
    backgroundColor: 'transparent',
    border: 'none',
    borderRadius: 7,
    cursor: 'pointer',
    textAlign: 'left',
    textDecoration: 'none',
    transition: 'background 0.12s',
    boxSizing: 'border-box',
  };
  const hover = (e: React.MouseEvent<HTMLElement>) => {
    e.currentTarget.style.background = accent ? T.greenSoft : T.surfaceHover;
  };
  const unhover = (e: React.MouseEvent<HTMLElement>) => {
    e.currentTarget.style.background = 'transparent';
  };

  if (href) {
    return (
      <a href={href} role="menuitem" onClick={onClick} style={style}
        target="_blank" rel="noopener noreferrer"
        onMouseEnter={hover} onMouseLeave={unhover}>
        {inner}
      </a>
    );
  }
  return (
    <button role="menuitem" onClick={onClick} style={style}
      onMouseEnter={hover} onMouseLeave={unhover}>
      {inner}
    </button>
  );
}
