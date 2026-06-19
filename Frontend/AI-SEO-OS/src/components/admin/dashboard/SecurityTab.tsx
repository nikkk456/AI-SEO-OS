/**
 * SecurityTab — admin login-activity audit trail.
 *
 * Migrated from the old AdminOverviewPage's collapsible AuditLogPanel; here it
 * renders always-open and re-themed against the shared surface/accent tokens.
 */
import { useEffect, useState } from 'react';
import { listLoginLogs, type AdminLoginLog } from '../../../lib/adminApi';
import { LogoLoader } from '../../LogoLoader';

const OUTCOME_STYLE: Record<string, { label: string; bg: string; border: string; text: string }> = {
  success:      { label: 'Success',       bg: 'var(--accent-success-bg)', border: 'var(--accent-success-border)', text: 'var(--accent-success-text)' },
  bad_password: { label: 'Bad password',  bg: 'var(--accent-danger-bg)',  border: 'var(--accent-danger-border)',  text: 'var(--accent-danger-text)' },
  bad_totp:     { label: 'Bad 2FA code',  bg: 'var(--accent-danger-bg)',  border: 'var(--accent-danger-border)',  text: 'var(--accent-danger-text)' },
  bad_email:    { label: 'Unknown email', bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)', text: 'var(--accent-warning-text)' },
  locked:       { label: 'Locked out',    bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)', text: 'var(--accent-warning-text)' },
  disabled:     { label: 'Disabled',      bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)', text: 'var(--accent-warning-text)' },
  no_totp:      { label: 'No 2FA set up', bg: 'var(--accent-warning-bg)', border: 'var(--accent-warning-border)', text: 'var(--accent-warning-text)' },
};

export function SecurityTab({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [logs, setLogs] = useState<AdminLoginLog[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listLoginLogs()
      .then(setLogs)
      .catch(err => {
        if (err instanceof Error && err.message === 'UNAUTHORIZED') onUnauthorized();
        else setError('Could not load login activity.');
      });
  }, [onUnauthorized]);

  return (
    <div>
      <div style={{ marginBottom: 18 }}>
        <h1 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 800, color: 'var(--text-strong)' }}>
          Security · login activity
        </h1>
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-muted)' }}>
          The latest 100 admin sign-in attempts, including failed password and 2FA checks.
        </p>
      </div>

      <div style={{
        backgroundColor: 'var(--surface)', border: '1px solid var(--surface-border)',
        borderRadius: 14, padding: 16,
      }}>
        {error && <div style={{ fontSize: 13, color: 'var(--accent-danger-text)' }}>{error}</div>}
        {!logs && !error && (
          <div style={{ padding: 30, display: 'flex', justifyContent: 'center' }}>
            <LogoLoader size={36} label="Loading…" />
          </div>
        )}
        {logs && logs.length === 0 && (
          <div style={{ fontSize: 13, color: 'var(--text-faint)', padding: 8 }}>No attempts recorded.</div>
        )}
        {logs && logs.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {logs.map((l, i) => {
              const o = OUTCOME_STYLE[l.outcome] ?? {
                label: l.outcome, bg: 'var(--surface-mute)', border: 'var(--surface-border)', text: 'var(--text-muted)',
              };
              return (
                <div key={i} style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '9px 11px', fontSize: 12.5,
                  backgroundColor: 'var(--surface-2)', borderRadius: 8,
                }}>
                  <span style={{
                    padding: '2px 8px', borderRadius: 99, fontWeight: 700, fontSize: 11,
                    color: o.text, backgroundColor: o.bg, border: `1px solid ${o.border}`, whiteSpace: 'nowrap',
                  }}>{o.label}</span>
                  <span style={{ color: 'var(--text-default)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {l.email}
                  </span>
                  <span style={{ color: 'var(--text-faint)', whiteSpace: 'nowrap' }}>{l.ip ?? '—'}</span>
                  <span style={{ color: 'var(--text-faint)', whiteSpace: 'nowrap' }}>
                    {l.created_at ? new Date(l.created_at).toLocaleString() : '—'}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
