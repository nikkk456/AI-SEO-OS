/**
 * SettingsTab — admin runtime toggles + the signed-in admin's account card.
 *
 * Hosts the (temporary) site-wide screenshot-ban and inspect/devtools-ban
 * switches, plus a read-only account panel. Re-themed from the old
 * AdminOverviewPage toggles against the shared surface/accent tokens.
 */
import { useEffect, useState } from 'react';
import { Camera, ShieldAlert, UserCog } from 'lucide-react';
import {
  getScreenshotBan, setScreenshotBan,
  getDevtoolsBan, setDevtoolsBan,
  type AdminSession,
} from '../../../lib/adminApi';

// ---------------------------------------------------------------------------
// Toggle switch row
// ---------------------------------------------------------------------------

function ToggleRow({
  icon, title, temporary, descOn, descOff,
  read, write,
}: {
  icon: React.ReactNode;
  title: string;
  temporary?: boolean;
  descOn: string;
  descOff: string;
  read: () => Promise<boolean>;
  write: (v: boolean) => Promise<boolean>;
}) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    read().then(setEnabled).catch(() => setError('Could not load state'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = async () => {
    if (enabled == null || saving) return;
    setSaving(true);
    setError(null);
    try { setEnabled(await write(!enabled)); }
    catch { setError('Failed to update'); }
    finally { setSaving(false); }
  };

  const on = enabled === true;

  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16,
      padding: '16px 18px',
      backgroundColor: 'var(--surface)', border: '1px solid var(--surface-border)', borderRadius: 12,
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, minWidth: 0 }}>
        <span style={{
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          width: 34, height: 34, borderRadius: 9, flexShrink: 0,
          backgroundColor: 'var(--surface-mute)', color: 'var(--text-muted)',
        }}>
          {icon}
        </span>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-strong)', marginBottom: 3 }}>
            {title}
            {temporary && (
              <span style={{
                marginLeft: 8, padding: '2px 7px', fontSize: 10, fontWeight: 700,
                backgroundColor: 'var(--accent-warning-bg)', color: 'var(--accent-warning-text)',
                border: '1px solid var(--accent-warning-border)', borderRadius: 99, textTransform: 'uppercase',
              }}>
                Temporary
              </span>
            )}
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            {enabled == null ? 'Loading…' : on ? descOn : descOff}
            {error && <span style={{ color: 'var(--accent-danger-text)', marginLeft: 8 }}>{error}</span>}
          </div>
        </div>
      </div>

      <button
        onClick={toggle}
        disabled={enabled == null || saving}
        role="switch"
        aria-checked={on}
        title={on ? `Disable ${title}` : `Enable ${title}`}
        style={{
          position: 'relative', width: 52, height: 28, flexShrink: 0,
          borderRadius: 99, border: 'none',
          cursor: enabled == null || saving ? 'default' : 'pointer',
          backgroundColor: on ? 'var(--shell-green)' : 'var(--shell-separator)',
          opacity: enabled == null || saving ? 0.6 : 1,
          transition: 'background-color 0.2s',
        }}
      >
        <span style={{
          position: 'absolute', top: 3, left: on ? 27 : 3,
          width: 22, height: 22, borderRadius: '50%', backgroundColor: '#fff',
          transition: 'left 0.2s',
        }} />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Account card
// ---------------------------------------------------------------------------

function AccountRow({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, padding: '9px 0', borderBottom: '1px solid var(--surface-border)' }}>
      <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{label}</span>
      <span style={{ fontSize: 12.5, color: 'var(--text-default)', fontWeight: 600, textAlign: 'right', wordBreak: 'break-word' }}>{value}</span>
    </div>
  );
}

function AccountCard({ session }: { session: AdminSession | null }) {
  return (
    <div style={{
      backgroundColor: 'var(--surface)', border: '1px solid var(--surface-border)',
      borderRadius: 12, padding: '4px 18px 8px',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 0 8px' }}>
        <span style={{
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          width: 34, height: 34, borderRadius: 9,
          backgroundColor: 'var(--shell-green-soft)', color: 'var(--shell-green)',
        }}>
          <UserCog size={17} />
        </span>
        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-strong)' }}>Signed-in admin</div>
      </div>
      <AccountRow label="Email" value={session?.email ?? '—'} />
      <AccountRow label="Last login" value={session?.last_login_at ? new Date(session.last_login_at).toLocaleString() : '—'} />
      <AccountRow label="Last login IP" value={session?.last_login_ip ?? '—'} />
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, padding: '9px 0' }}>
        <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Last device</span>
        <span style={{ fontSize: 12, color: 'var(--text-faint)', textAlign: 'right', wordBreak: 'break-word', maxWidth: '70%' }}>
          {session?.last_login_ua ?? '—'}
        </span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tab
// ---------------------------------------------------------------------------

export function SettingsTab({ session }: { session: AdminSession | null }) {
  return (
    <div style={{ maxWidth: 760 }}>
      <div style={{ marginBottom: 18 }}>
        <h1 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 800, color: 'var(--text-strong)' }}>
          Settings
        </h1>
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-muted)' }}>
          Site-wide protection switches and your admin account details.
        </p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 28 }}>
        <ToggleRow
          icon={<Camera size={17} />}
          title="Screenshot ban"
          temporary
          descOn="ON — users are blocked from taking screenshots site-wide."
          descOff="OFF — users can take screenshots normally."
          read={getScreenshotBan}
          write={setScreenshotBan}
        />
        <ToggleRow
          icon={<ShieldAlert size={17} />}
          title="Inspect / DevTools ban"
          temporary
          descOn="ON — the page blacks out when the inspect / devtools panel is detected."
          descOff="OFF — users can open developer tools normally."
          read={getDevtoolsBan}
          write={setDevtoolsBan}
        />
      </div>

      <AccountCard session={session} />
    </div>
  );
}
