/**
 * ClientsTab — the agency's client folders.
 *
 * A folder groups the sites belonging to one of the agency's customers, and is
 * what a client-portal login is scoped to.
 *
 * The screen has to make one rule obvious, because getting it wrong loses
 * data: **archiving is not deleting.** A client who leaves keeps their history
 * — which is exactly when an agency most wants it, since they may win them
 * back — and the freed slot goes back to the plan. Restoring brings the sites
 * back, so it can be refused if the plan is now full.
 */
import { useCallback, useEffect, useState } from 'react';
import { Archive, ArchiveRestore, Building2, Pencil, Plus } from 'lucide-react';

import {
  assignWebsiteToClient, createClient, listClients, renameClient,
  setClientArchived,
  type AgencyClient, type ClientsResponse, type OrgWebsite,
} from '../../lib/api';
import { CAP, can } from '../../lib/roles';
import { useAuth } from '../../contexts/AuthContext';
import { shellTheme as T } from '../shell';

interface Props {
  websites: OrgWebsite[];
  onChanged: () => void;
}

export function ClientsTab({ websites, onChanged }: Props) {
  const { org } = useAuth();
  const [data, setData] = useState<ClientsResponse | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');

  const mayManage = can(org?.role, CAP.MANAGE_CLIENTS);

  const load = useCallback(async () => {
    try {
      setData(await listClients(showArchived));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load clients');
    }
  }, [showArchived]);

  useEffect(() => { void load(); }, [load]);

  async function act(fn: () => Promise<unknown>, success: string) {
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(success);
      await load();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    }
  }

  if (!data) {
    return (
      <Card>
        <span style={{ color: error ? T.danger : 'var(--text-muted)' }}>
          {error ?? 'Loading clients…'}
        </span>
      </Card>
    );
  }

  const unassigned = websites.filter(w => !w.client_id && !w.is_pitch);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 940 }}>
      {/* Usage */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: 16, background: 'var(--surface)', border: '1px solid var(--surface-border)',
        borderRadius: 10, padding: '16px 20px',
      }}>
        <div>
          <Label>Client sites in use</Label>
          <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-strong)', marginTop: 4 }}>
            {data.site_usage.used} / {data.site_usage.limit}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
            Archived clients keep their history and don’t use a slot.
          </div>
        </div>
        {mayManage && (
          <button onClick={() => setCreating(true)} style={primaryBtn}>
            <Plus size={14} /> Add client
          </button>
        )}
      </div>

      {error && <Banner tone="danger">{error}</Banner>}
      {notice && <Banner tone="ok">{notice}</Banner>}

      {creating && (
        <Card>
          <Label>New client name</Label>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <input
              autoFocus value={newName}
              onChange={e => setNewName(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && newName.trim()) {
                  void act(() => createClient(newName.trim()),
                           `${newName.trim()} added.`).then(() => {
                    setNewName(''); setCreating(false);
                  });
                }
                if (e.key === 'Escape') { setCreating(false); setNewName(''); }
              }}
              placeholder="e.g. Kapoor Jewellers"
              style={{ ...inputStyle, flex: 1 }}
            />
            <button
              disabled={!newName.trim()}
              onClick={() => act(
                () => createClient(newName.trim()), `${newName.trim()} added.`,
              ).then(() => { setNewName(''); setCreating(false); })}
              style={{ ...primaryBtn, opacity: newName.trim() ? 1 : 0.5 }}
            >
              Add
            </button>
            <button
              onClick={() => { setCreating(false); setNewName(''); }}
              style={ghostBtn}
            >
              Cancel
            </button>
          </div>
        </Card>
      )}

      {/* Folders */}
      <div style={{
        background: 'var(--surface)', border: '1px solid var(--surface-border)',
        borderRadius: 10, overflow: 'hidden',
      }}>
        <div style={{
          padding: '12px 18px', background: 'var(--surface-soft)',
          borderBottom: '1px solid var(--surface-border)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <Label>Clients</Label>
          <label style={{
            display: 'flex', alignItems: 'center', gap: 6,
            fontSize: 11.5, color: 'var(--text-muted)', cursor: 'pointer',
          }}>
            <input
              type="checkbox" checked={showArchived}
              onChange={e => setShowArchived(e.target.checked)}
            />
            Show archived
          </label>
        </div>

        {data.clients.length === 0 && (
          <div style={{ padding: '32px 20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
            No clients yet. Add one, then move a site into it.
          </div>
        )}

        {data.clients.map(c => (
          <ClientRow
            key={c.id} client={c} mayManage={mayManage}
            onRename={(name) => act(() => renameClient(c.id, name), 'Client renamed.')}
            onArchive={() => act(
              () => setClientArchived(c.id, !c.archived),
              c.archived ? `${c.name} restored.` : `${c.name} archived — their history is kept.`,
            )}
          />
        ))}
      </div>

      {/* Sites not yet in a folder */}
      {mayManage && unassigned.length > 0 && data.clients.some(c => !c.archived) && (
        <div style={{
          background: 'var(--surface)', border: '1px solid var(--surface-border)',
          borderRadius: 10, overflow: 'hidden',
        }}>
          <div style={{
            padding: '12px 18px', background: 'var(--surface-soft)',
            borderBottom: '1px solid var(--surface-border)',
          }}>
            <Label>Sites not in a client folder</Label>
          </div>
          {unassigned.map(w => (
            <div key={w.id} style={{
              display: 'flex', alignItems: 'center', gap: 12,
              padding: '12px 18px', borderTop: '1px solid var(--surface-border)',
            }}>
              <span style={{ flex: 1, fontSize: 13, color: 'var(--text-strong)' }}>
                {w.domain}
              </span>
              <select
                defaultValue=""
                onChange={e => e.target.value && act(
                  () => assignWebsiteToClient(w.id, e.target.value),
                  `${w.domain} moved.`,
                )}
                style={{ ...inputStyle, width: 200, marginTop: 0 }}
              >
                <option value="">Move to client…</option>
                {data.clients.filter(c => !c.archived).map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function ClientRow({
  client, mayManage, onRename, onArchive,
}: {
  client: AgencyClient;
  mayManage: boolean;
  onRename: (name: string) => void;
  onArchive: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(client.name);

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 12,
      padding: '13px 18px', borderTop: '1px solid var(--surface-border)',
      opacity: client.archived ? 0.55 : 1,
    }}>
      <Building2 size={14} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        {editing ? (
          <input
            autoFocus value={name}
            onChange={e => setName(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && name.trim()) { onRename(name.trim()); setEditing(false); }
              if (e.key === 'Escape') { setName(client.name); setEditing(false); }
            }}
            onBlur={() => { setName(client.name); setEditing(false); }}
            style={{ ...inputStyle, marginTop: 0, width: 260 }}
          />
        ) : (
          <>
            <div style={{ fontSize: 13, color: 'var(--text-strong)', fontWeight: 500 }}>
              {client.name}
              {client.archived && (
                <span style={{
                  marginLeft: 8, fontSize: 10, fontWeight: 700, letterSpacing: '0.06em',
                  textTransform: 'uppercase', padding: '2px 6px', borderRadius: 4,
                  background: 'var(--surface-2)', color: 'var(--text-muted)',
                }}>
                  Archived
                </span>
              )}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
              {client.site_count} site{client.site_count === 1 ? '' : 's'}
              {client.contact_email && ` · ${client.contact_email}`}
            </div>
          </>
        )}
      </div>

      {mayManage && !client.archived && !editing && (
        <IconBtn title={`Rename ${client.name}`} onClick={() => setEditing(true)}>
          <Pencil size={13} />
        </IconBtn>
      )}
      {mayManage && (
        <IconBtn
          title={client.archived
            ? `Restore ${client.name}`
            : `Archive ${client.name} — history is kept`}
          onClick={onArchive}
        >
          {client.archived ? <ArchiveRestore size={13} /> : <Archive size={13} />}
        </IconBtn>
      )}
    </div>
  );
}

// ── presentational helpers ────────────────────────────────────────────────

const inputStyle: React.CSSProperties = {
  marginTop: 6, padding: '9px 11px', fontSize: 13,
  background: 'var(--surface-2)', color: 'var(--text-default)',
  border: '1px solid var(--surface-border)', borderRadius: 8, outline: 'none',
};
const primaryBtn: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 7, padding: '9px 16px',
  fontSize: 13, fontWeight: 600, background: T.green, color: 'var(--on-green)',
  border: 'none', borderRadius: 8, cursor: 'pointer', whiteSpace: 'nowrap',
};
const ghostBtn: React.CSSProperties = {
  padding: '9px 14px', fontSize: 13, background: 'transparent',
  color: 'var(--text-muted)', border: '1px solid var(--surface-border)',
  borderRadius: 8, cursor: 'pointer',
};

function Label({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      fontSize: 10, fontWeight: 700, letterSpacing: '0.08em',
      textTransform: 'uppercase', color: 'var(--text-muted)',
    }}>
      {children}
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      background: 'var(--surface)', border: '1px solid var(--surface-border)',
      borderRadius: 10, padding: '18px 20px',
    }}>
      {children}
    </div>
  );
}

function IconBtn({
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
      onMouseEnter={e => { e.currentTarget.style.color = T.green; }}
      onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-muted)'; }}
    >
      {children}
    </button>
  );
}

function Banner({
  tone, children,
}: { tone: 'ok' | 'danger'; children: React.ReactNode }) {
  const map = tone === 'ok'
    ? { bg: T.greenSoft, border: T.greenSofter, fg: T.green }
    : { bg: T.dangerBg, border: T.dangerBorder, fg: T.danger };
  return (
    <div style={{
      padding: '11px 15px', borderRadius: 9, fontSize: 12.5, lineHeight: 1.55,
      background: map.bg, border: `1px solid ${map.border}`, color: map.fg,
    }}>
      {children}
    </div>
  );
}
