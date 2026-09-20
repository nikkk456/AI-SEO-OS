/**
 * InvitePage — where an emailed invitation link lands.
 *
 * Public: the recipient usually has no account yet. The page shows only the
 * organization's NAME and the role, never its data, because anyone holding the
 * link can open it.
 *
 * On success the user is signed in and sent straight to the portfolio (or the
 * dashboard for a client viewer) — asking someone to log in immediately after
 * setting a password is friction with no security benefit.
 */
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { acceptInvite, peekInvite, type InvitePreview } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { ROLE_BLURBS, ROLE_LABELS } from '../lib/roles';
import { BrandLogo } from '../components/BrandLogo';
import { BrandWordmark } from '../components/BrandWordmark';
import { LogoLoader } from '../components/LogoLoader';
import { useBrand } from '../components/BrandThemeProvider';
import { shellTheme as T, ThemeStyles } from '../components/shell';

export default function InvitePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { applySession } = useAuth();
  const { setExternalBrand } = useBrand();
  const token = params.get('token') || '';

  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) { setLoadError('This link is missing its invitation code.'); return; }
    peekInvite(token)
      .then(p => {
        setPreview(p);
        // The join page is the agency's first impression on their client, so
        // it wears their brand (logo, name, accent) before anyone signs in.
        setExternalBrand(p.branding ?? null);
      })
      .catch(e => setLoadError(e instanceof Error ? e.message : 'This invitation is not valid.'));
  }, [token, setExternalBrand]);
  useEffect(() => () => setExternalBrand(null), [setExternalBrand]);

  // A client is not told about seats or other roles — that is the agency's
  // business. Staff get the full role description.
  const isClient = preview?.role === 'client_viewer';
  const roleBlurb = isClient
    ? `Read-only access to your website's reports from ${(preview?.branding?.active && preview.branding.name) || preview?.organization}.`
    : preview ? ROLE_BLURBS[preview.role] : '';
  const branded = !!preview?.branding?.active || isClient;
  // Match the logo lockup above: the agency's brand name when it has one.
  const orgLabel = (preview?.branding?.active && preview.branding.name) || preview?.organization || '';

  async function accept() {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const res = await acceptInvite(token, preview.needs_account ? password : undefined);
      // Must go through the context: writing localStorage directly leaves
      // `token` state null, so the route guard would bounce us to /auth.
      await applySession(res.token, res.user);
      // A client viewer gets the read-only dashboard, never the agency shell.
      navigate(res.org.role === 'client_viewer' ? '/dashboard' : '/agency', { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not accept the invitation');
      setBusy(false);
    }
  }

  const tooShort = preview?.needs_account && password.length < 8;

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center',
      justifyContent: 'center', padding: 24,
      background: T.bg, fontFamily: 'system-ui, sans-serif',
    }}>
      <ThemeStyles />
      <div style={{
        width: 'min(460px, 100%)', background: 'var(--shell-bg-elevated)',
        border: `1px solid ${T.border}`, borderRadius: 16, padding: '32px 30px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 26 }}>
          <BrandLogo size={26} />
          <BrandWordmark size={15} />
        </div>

        {loadError && (
          <>
            <h1 style={{ margin: '0 0 10px', fontSize: 19, color: T.textStrong }}>
              This invitation isn’t valid
            </h1>
            <p style={{ margin: '0 0 22px', fontSize: 13.5, color: T.textSecondary, lineHeight: 1.6 }}>
              {loadError} Invitations expire after 7 days — ask whoever invited
              you to send a new one.
            </p>
            <button onClick={() => navigate('/auth')} style={secondaryButton}>
              Go to sign in
            </button>
          </>
        )}

        {!loadError && !preview && (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '24px 0' }}>
            <LogoLoader size={48} label="Checking your invitation…" />
          </div>
        )}

        {preview && (
          <>
            <h1 style={{ margin: '0 0 8px', fontSize: 20, color: T.textStrong, lineHeight: 1.3 }}>
              Join {orgLabel}
            </h1>
            <p style={{ margin: '0 0 6px', fontSize: 13.5, color: T.textSecondary, lineHeight: 1.6 }}>
              You’ve been invited as <strong style={{ color: T.green }}>
                {ROLE_LABELS[preview.role]}
              </strong>.
            </p>
            <p style={{ margin: '0 0 22px', fontSize: 12.5, color: T.textMuted, lineHeight: 1.55 }}>
              {roleBlurb}
            </p>

            <div style={{
              padding: '10px 13px', borderRadius: 8, marginBottom: 18,
              background: T.surfaceSoft, border: `1px solid ${T.border}`,
              fontSize: 12.5, color: T.textSecondary,
            }}>
              {preview.email}
            </div>

            {preview.needs_account ? (
              <>
                <div style={{
                  fontSize: 10, fontWeight: 700, letterSpacing: '0.08em',
                  textTransform: 'uppercase', color: T.textMuted, marginBottom: 6,
                }}>
                  Choose a password
                </div>
                <input
                  type="password" autoFocus value={password}
                  onChange={e => setPassword(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !tooShort) void accept(); }}
                  placeholder="At least 8 characters"
                  style={{
                    width: '100%', padding: '11px 13px', fontSize: 14,
                    background: T.surfaceSoft, color: T.textPrimary,
                    border: `1px solid ${T.border}`, borderRadius: 9, outline: 'none',
                  }}
                />
              </>
            ) : (
              <p style={{ margin: '0 0 4px', fontSize: 12.5, color: T.textMuted, lineHeight: 1.55 }}>
                You already have {branded ? 'an' : 'an OPSYRA'} account with this
                address — accepting adds {orgLabel} to it.
              </p>
            )}

            {error && (
              <div style={{
                marginTop: 14, padding: '10px 12px', borderRadius: 8, fontSize: 12.5,
                background: T.dangerBg, border: `1px solid ${T.dangerBorder}`, color: T.danger,
              }}>
                {error}
              </div>
            )}

            <button
              onClick={accept}
              disabled={busy || !!tooShort}
              style={{
                width: '100%', marginTop: 20, padding: '13px 20px',
                fontSize: 14.5, fontWeight: 700,
                background: T.green, color: 'var(--on-green)',
                border: 'none', borderRadius: 10,
                cursor: busy || tooShort ? 'default' : 'pointer',
                opacity: busy || tooShort ? 0.55 : 1,
              }}
            >
              {busy ? 'Joining…' : `Join ${orgLabel}`}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

const secondaryButton: React.CSSProperties = {
  width: '100%', padding: '12px 20px', fontSize: 14, fontWeight: 600,
  background: 'transparent', color: T.textSecondary,
  border: `1px solid ${T.borderStrong}`, borderRadius: 10, cursor: 'pointer',
};
