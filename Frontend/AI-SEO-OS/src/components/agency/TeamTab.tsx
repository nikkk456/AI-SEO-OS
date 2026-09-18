/**
 * TeamTab — members, roles, invitations and seat usage.
 *
 * Two things this screen has to communicate well, because getting them wrong
 * generates support tickets:
 *
 *   - **Seats are for staff only.** Client-portal logins are free and
 *     unlimited, and an agency at its seat cap should be told that rather than
 *     assuming it must upgrade to give a client access.
 *   - **Why an action is unavailable.** A strategist sees the team but no
 *     controls; the reason is stated once at the top instead of leaving dead
 *     buttons around.
 *
 * Every colour comes from the existing shell tokens, so Phase 6 white-labelling
 * re-themes this for free.
 */
import { useCallback, useEffect, useState } from 'react';
import { Mail, Shield, Trash2, UserPlus, X } from 'lucide-react';

import {
  cancelInvitation, changeMemberRole, getTeam, inviteMember, removeMember,
  type AgencyClient, type OrgRole, type TeamResponse,
} from '../../lib/api';
import { CAP, ROLE_BLURBS, ROLE_LABELS, can } from '../../lib/roles';
import { shellTheme as T } from '../shell';

interface Props {
  /** Client folders, needed when inviting a client viewer. */
  clients: AgencyClient[];
  currentUserId: string | undefined;
}

export function TeamTab({ clients, currentUserId }: Props) {
  const [data, setData] = useState<TeamResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await getTeam());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load the team');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const mayManage = can(data?.your_role, CAP.MANAGE_MEMBERS);

  async function act(fn: () => Promise<unknown>, success: string) {
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(success);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    }
  }

  if (loading) return <Panel><span style={{ color: 'var(--text-muted)' }}>Loading team…</span></Panel>;
  if (!data) return <Panel><span style={{ color: T.danger }}>{error}</span></Panel>;

  const { seats } = data;
  const atCap = seats.limit !== null && seats.remaining === 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 940 }}>
      {/* Seats */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: 16, background: 'var(--surface)', border: '1px solid var(--surface-border)',
        borderRadius: 10, padding: '16px 20px',
      }}>
        <div>
          <div style={{
            fontSize: 10, fontWeight: 700, letterSpacing: '0.08em',
            textTransform: 'uppercase', color: 'var(--text-muted)',
          }}>
            Team seats
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-strong)', marginTop: 4 }}>
            {seats.used} / {seats.limit ?? '∞'}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
            Client-portal logins are free and never use a seat.
          </div>
        </div>
        {mayManage && (
          <button
            onClick={() => setInviteOpen(true)}
            style={{
              display: 'flex', alignItems: 'center', gap: 7,
              padding: '9px 16px', fontSize: 13, fontWeight: 600,
              background: T.green, color: 'var(--on-green)',
              border: 'none', borderRadius: 8, cursor: 'pointer',
            }}
          >
            <UserPlus size={14} /> Invite
          </button>
        )}
      </div>

      {!mayManage && (
        <Banner tone="muted">
          You can see who is on the team. Only an owner or admin can invite
          people or change roles.
        </Banner>
      )}
      {atCap && mayManage && (
        <Banner tone="warn">
          All {seats.limit} seats are in use. Upgrade to add staff — or invite
          someone as a <strong>client viewer</strong>, which is always free.
        </Banner>
      )}
      {error && <Banner tone="danger">{error}</Banner>}
      {notice && <Banner tone="ok">{notice}</Banner>}

      {/* Members */}
      <Panel title="Members">
        {data.members.map(m => (
          <Row key={m.user_id}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 13, color: 'var(--text-strong)', fontWeight: 500 }}>
                {m.email}
                {m.user_id === currentUserId && (
                  <span style={{ marginLeft: 8, fontSize: 11, color: 'var(--text-faint)' }}>you</span>
                )}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                {ROLE_BLURBS[m.role]}
              </div>
            </div>

            {mayManage && data.assignable_roles.length > 0 ? (
              <select
                aria-label={`Role for ${m.email}`}
                value={m.role}
                onChange={e => act(
                  () => changeMemberRole(m.user_id, e.target.value as OrgRole),
                  `${m.email} is now ${ROLE_LABELS[e.target.value as OrgRole].toLowerCase()}.`,
                )}
                style={{
                  background: 'var(--surface-2)', color: 'var(--text-default)',
                  border: '1px solid var(--surface-border)', borderRadius: 7,
                  padding: '6px 9px', fontSize: 12, cursor: 'pointer',
                }}
              >
                {/* The member's CURRENT role must stay listed even when the
                    actor cannot assign it, or an admin viewing an owner would
                    see the dropdown silently jump to another value. */}
                {Array.from(new Set([m.role, ...data.assignable_roles])).map(r => (
                  <option key={r} value={r} disabled={!data.assignable_roles.includes(r)}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            ) : (
              <RoleChip role={m.role} />
            )}

            {mayManage && m.user_id !== currentUserId && (
              <IconButton
                title="Remove from team"
                onClick={() => act(
                  () => removeMember(m.user_id),
                  `${m.email} was removed.`,
                )}
              >
                <Trash2 size={14} />
              </IconButton>
            )}
          </Row>
        ))}
      </Panel>

      {/* Pending invitations */}
      {data.invitations.length > 0 && (
        <Panel title="Pending invitations">
          {data.invitations.map(inv => (
            <Row key={inv.id}>
              <Mail size={14} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 13, color: 'var(--text-strong)' }}>{inv.email}</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                  {ROLE_LABELS[inv.role]} · expires{' '}
                  {new Date(inv.expires_at).toLocaleDateString()}
                  {inv.consumes_seat && ' · holds a seat'}
                </div>
              </div>
              {mayManage && (
                <IconButton
                  title="Cancel invitation"
                  onClick={() => act(
                    () => cancelInvitation(inv.id),
                    `Invitation to ${inv.email} cancelled.`,
                  )}
                >
                  <X size={14} />
                </IconButton>
              )}
            </Row>
          ))}
        </Panel>
      )}

      {inviteOpen && (
        <InviteDialog
          clients={clients}
          assignable={data.assignable_roles}
          onClose={() => setInviteOpen(false)}
          onDone={async (message) => {
            setInviteOpen(false);
            setNotice(message);
            await load();
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function InviteDialog({
  clients, assignable, onClose, onDone,
}: {
  clients: AgencyClient[];
  assignable: OrgRole[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<OrgRole>(
    assignable.includes('strategist') ? 'strategist' : assignable[0],
  );
  const [clientId, setClientId] = useState(clients[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsClient = role === 'client_viewer';

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const res = await inviteMember(email.trim(), role, needsClient ? clientId : undefined);
      onDone(
        res.email_sent
          ? `Invitation sent to ${res.email}.`
          // Never pretend it was delivered — the link still works, so offer it.
          : `Invitation created, but the email could not be sent. Copy this link: ${res.accept_url}`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the invitation');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100,
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: 'min(480px, 92vw)', background: 'var(--shell-bg-elevated)',
          border: `1px solid ${T.borderStrong}`, borderRadius: 14, padding: 24,
        }}
      >
        <div style={{ fontSize: 16, fontWeight: 700, color: T.textStrong }}>
          Invite someone
        </div>

        <Label>Email</Label>
        <input
          autoFocus value={email} onChange={e => setEmail(e.target.value)}
          placeholder="colleague@agency.com" style={inputStyle}
        />

        <Label>Role</Label>
        <select
          aria-label="Invite role"
          value={role}
          onChange={e => setRole(e.target.value as OrgRole)}
          style={inputStyle}
        >
          {assignable.map(r => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
        </select>
        <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 6 }}>
          {ROLE_BLURBS[role]}
        </div>

        {needsClient && (
          <>
            <Label>Client</Label>
            {clients.length === 0 ? (
              <div style={{ fontSize: 12.5, color: T.danger }}>
                Create a client folder first — a client viewer is always scoped to one.
              </div>
            ) : (
              <select
                aria-label="Invite client"
                value={clientId}
                onChange={e => setClientId(e.target.value)}
                style={inputStyle}
              >
                {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            )}
          </>
        )}

        {error && (
          <div style={{
            marginTop: 14, padding: '10px 12px', borderRadius: 8, fontSize: 12.5,
            background: T.dangerBg, border: `1px solid ${T.dangerBorder}`, color: T.danger,
          }}>
            {error}
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, marginTop: 20, justifyContent: 'flex-end' }}>
          <button onClick={onClose} style={{
            padding: '9px 16px', fontSize: 13, background: 'transparent',
            color: T.textMuted, border: `1px solid ${T.border}`,
            borderRadius: 8, cursor: 'pointer',
          }}>
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={busy || !email.trim() || (needsClient && !clientId)}
            style={{
              padding: '9px 18px', fontSize: 13, fontWeight: 600,
              background: T.green, color: 'var(--on-green)', border: 'none',
              borderRadius: 8, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1,
            }}
          >
            {busy ? 'Sending…' : 'Send invitation'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── small presentational helpers ───────────────────────────────────────────

const inputStyle: React.CSSProperties = {
  width: '100%', marginTop: 6, padding: '10px 12px', fontSize: 13,
  background: T.surfaceSoft, color: T.textPrimary,
  border: `1px solid ${T.border}`, borderRadius: 8, outline: 'none',
};

function Label({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      marginTop: 16, fontSize: 10, fontWeight: 700, letterSpacing: '0.08em',
      textTransform: 'uppercase', color: T.textMuted,
    }}>
      {children}
    </div>
  );
}

function Panel({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div style={{
      background: 'var(--surface)', border: '1px solid var(--surface-border)',
      borderRadius: 10, overflow: 'hidden',
    }}>
      {title && (
        <div style={{
          padding: '12px 18px', background: 'var(--surface-soft)',
          borderBottom: '1px solid var(--surface-border)',
          fontSize: 11, fontWeight: 700, letterSpacing: '0.08em',
          textTransform: 'uppercase', color: 'var(--text-muted)',
        }}>
          {title}
        </div>
      )}
      <div style={{ padding: title ? 0 : '18px 20px' }}>{children}</div>
    </div>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 12,
      padding: '13px 18px', borderTop: '1px solid var(--surface-border)',
    }}>
      {children}
    </div>
  );
}

function RoleChip({ role }: { role: OrgRole }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      fontSize: 11, fontWeight: 600, padding: '4px 9px', borderRadius: 6,
      background: 'var(--surface-2)', color: 'var(--text-muted)',
    }}>
      <Shield size={11} /> {ROLE_LABELS[role]}
    </span>
  );
}

function IconButton({
  children, onClick, title,
}: { children: React.ReactNode; onClick: () => void; title: string }) {
  return (
    <button
      onClick={onClick} title={title}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        width: 30, height: 30, background: 'transparent',
        color: 'var(--text-muted)', border: '1px solid var(--surface-border)',
        borderRadius: 7, cursor: 'pointer', flexShrink: 0,
      }}
      onMouseEnter={e => { e.currentTarget.style.color = T.danger; }}
      onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-muted)'; }}
    >
      {children}
    </button>
  );
}

function Banner({
  tone, children,
}: { tone: 'ok' | 'warn' | 'danger' | 'muted'; children: React.ReactNode }) {
  const map = {
    ok: { bg: T.greenSoft, border: T.greenSofter, fg: T.green },
    warn: { bg: 'var(--accent-warn-bg, rgba(251,191,36,.10))',
            border: 'var(--accent-warn-border, rgba(251,191,36,.30))',
            fg: 'var(--accent-warn-text, #fbbf24)' },
    danger: { bg: T.dangerBg, border: T.dangerBorder, fg: T.danger },
    muted: { bg: 'var(--surface)', border: 'var(--surface-border)', fg: 'var(--text-muted)' },
  }[tone];
  return (
    <div style={{
      padding: '11px 15px', borderRadius: 9, fontSize: 12.5, lineHeight: 1.55,
      background: map.bg, border: `1px solid ${map.border}`, color: map.fg,
    }}>
      {children}
    </div>
  );
}
