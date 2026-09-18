/**
 * OrgSwitcher — move between the organizations you belong to.
 *
 * Most people belong to exactly one (their own account) and never see this.
 * It appears when someone is in more than one — typically a customer who was
 * later invited into an agency. Without it they were silently dropped into
 * whichever organization was oldest, with no way to reach the other.
 *
 * Renders nothing for a single org, so it can be mounted unconditionally.
 */
import { useEffect, useRef, useState } from 'react';
import { Building2, Check, ChevronsUpDown, User } from 'lucide-react';

import { useAuth } from '../../contexts/AuthContext';
import { shellTheme as T } from '../shell';

export function OrgSwitcher() {
  const { org, orgs, switchOrg } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  if (!orgs || orgs.length < 2) return null;

  async function choose(orgId: string) {
    if (orgId === org?.id) { setOpen(false); return; }
    setBusy(true);
    try {
      await switchOrg(orgId);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={ref} style={{ position: 'relative', padding: '0 16px 12px' }}>
      <button
        onClick={() => setOpen(o => !o)}
        disabled={busy}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 8,
          padding: '9px 11px', background: T.surfaceSoft,
          border: `1px solid ${T.border}`, borderRadius: 8,
          cursor: busy ? 'default' : 'pointer', textAlign: 'left',
        }}
      >
        {org?.kind === 'agency'
          ? <Building2 size={13} style={{ color: T.green, flexShrink: 0 }} />
          : <User size={13} style={{ color: T.textMuted, flexShrink: 0 }} />}
        <span style={{
          flex: 1, minWidth: 0, fontSize: 12, fontWeight: 600, color: T.textPrimary,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>
          {busy ? 'Switching…' : org?.name}
        </span>
        <ChevronsUpDown size={12} style={{ color: T.textMuted, flexShrink: 0 }} />
      </button>

      {open && (
        <div style={{
          position: 'absolute', left: 16, right: 16, bottom: 'calc(100% - 4px)',
          background: 'var(--shell-bg-elevated)', zIndex: 60,
          border: `1px solid ${T.borderStrong}`, borderRadius: 9,
          boxShadow: '0 12px 32px rgba(0,0,0,0.45)', overflow: 'hidden',
        }}>
          <div style={{
            padding: '8px 12px', fontSize: 9.5, fontWeight: 700,
            letterSpacing: '0.08em', textTransform: 'uppercase',
            color: T.textFaint, borderBottom: `1px solid ${T.border}`,
          }}>
            Switch workspace
          </div>
          {orgs.map(o => {
            const active = o.id === org?.id;
            return (
              <div
                key={o.id}
                onClick={() => choose(o.id)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8,
                  padding: '10px 12px', cursor: 'pointer', fontSize: 12,
                  color: active ? T.green : T.textPrimary,
                  fontWeight: active ? 600 : 400,
                }}
                onMouseEnter={e => (e.currentTarget.style.background = T.surfaceHover)}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              >
                {o.kind === 'agency'
                  ? <Building2 size={12} style={{ flexShrink: 0 }} />
                  : <User size={12} style={{ flexShrink: 0 }} />}
                <span style={{
                  flex: 1, minWidth: 0, overflow: 'hidden',
                  textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                  {o.name}
                  <span style={{ marginLeft: 6, fontSize: 10, color: T.textFaint }}>
                    {o.role.replace('_', ' ')}
                  </span>
                </span>
                {active && <Check size={12} style={{ flexShrink: 0 }} />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
