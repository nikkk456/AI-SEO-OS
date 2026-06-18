import { useState, type FormEvent } from 'react';
import type React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAdminAuth } from '../../contexts/AdminAuthContext';

const S = {
  page: {
    minHeight: '100vh',
    backgroundColor: '#080808',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontFamily: 'system-ui, sans-serif',
    padding: 24,
  } as React.CSSProperties,
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#111',
    border: '1px solid rgba(255,255,255,0.07)',
    borderRadius: 16,
    padding: '40px 36px',
  } as React.CSSProperties,
  logo: {
    fontSize: 13,
    fontWeight: 700,
    letterSpacing: '0.1em',
    textTransform: 'uppercase' as const,
    color: '#00d97e',
    marginBottom: 28,
  },
  heading: {
    margin: '0 0 6px',
    fontSize: 22,
    fontWeight: 700,
    color: '#fff',
  },
  sub: {
    margin: '0 0 28px',
    fontSize: 14,
    color: 'rgba(255,255,255,0.45)',
  },
  label: {
    display: 'block' as const,
    fontSize: 12,
    fontWeight: 600,
    color: 'rgba(255,255,255,0.5)',
    letterSpacing: '0.05em',
    textTransform: 'uppercase' as const,
    marginBottom: 8,
  },
  input: {
    width: '100%',
    padding: '12px 14px',
    fontSize: 15,
    backgroundColor: 'rgba(255,255,255,0.05)',
    border: '1px solid rgba(255,255,255,0.1)',
    borderRadius: 8,
    color: '#fff',
    outline: 'none',
    boxSizing: 'border-box' as const,
    marginBottom: 20,
  },
  codeInput: {
    width: '100%',
    padding: '14px',
    fontSize: 24,
    letterSpacing: '0.4em',
    textAlign: 'center' as const,
    fontFamily: 'ui-monospace, monospace',
    backgroundColor: 'rgba(255,255,255,0.05)',
    border: '1px solid rgba(255,255,255,0.1)',
    borderRadius: 8,
    color: '#fff',
    outline: 'none',
    boxSizing: 'border-box' as const,
    marginBottom: 20,
  },
  btn: (loading: boolean) => ({
    width: '100%',
    padding: '13px 0',
    fontSize: 15,
    fontWeight: 700,
    backgroundColor: loading ? 'rgba(0,217,126,0.4)' : '#00d97e',
    color: loading ? 'rgba(255,255,255,0.5)' : '#080808',
    border: 'none',
    borderRadius: 8,
    cursor: loading ? 'not-allowed' : 'pointer',
    transition: 'background 0.2s',
  }),
  error: {
    padding: '10px 14px',
    backgroundColor: 'rgba(220,38,38,0.12)',
    border: '1px solid rgba(220,38,38,0.3)',
    borderRadius: 8,
    fontSize: 13,
    color: '#f87171',
    marginBottom: 16,
  },
  badge: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '9px 12px',
    backgroundColor: 'rgba(0,217,126,0.07)',
    border: '1px solid rgba(0,217,126,0.18)',
    borderRadius: 8,
    fontSize: 12,
    fontWeight: 600,
    color: 'rgba(0,217,126,0.85)',
    marginBottom: 24,
  },
  back: {
    marginTop: 20,
    textAlign: 'center' as const,
    fontSize: 13,
    color: 'rgba(255,255,255,0.3)',
  },
  backLink: {
    color: 'rgba(255,255,255,0.45)',
    cursor: 'pointer',
    textDecoration: 'underline',
    background: 'none',
    border: 'none',
    fontSize: 13,
    marginLeft: 4,
  },
};

// Inline lock glyph — kept as an icon (no emoji).
function LockIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="4" y="10" width="16" height="11" rx="2" stroke="currentColor" strokeWidth="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

export default function AdminLoginPage() {
  const navigate = useNavigate();
  const {
    loginPassword, loginTotp, resetLogin, mfaPending,
    adminLoading, adminError, setAdminError,
  } = useAdminAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');

  const submitPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    try {
      await loginPassword(email.trim(), password);
    } catch {
      // error surfaced via context
    }
  };

  const submitTotp = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    try {
      await loginTotp(code.trim());
      navigate('/admin/dashboard', { replace: true });
    } catch {
      // error surfaced via context
    }
  };

  const goBack = () => {
    setCode('');
    setPassword('');
    resetLogin();
  };

  return (
    <div style={S.page}>
      <div style={S.card}>
        <div style={S.logo}>OPSYRA · Admin</div>

        <div style={S.badge}>
          <LockIcon />
          Protected Access · 2FA Required
        </div>

        {!mfaPending ? (
          <>
            <h1 style={S.heading}>Sign in</h1>
            <p style={S.sub}>Enter your admin email and password to continue.</p>

            {adminError && <div style={S.error}>{adminError}</div>}

            <form onSubmit={submitPassword}>
              <label style={S.label}>Email Address</label>
              <input
                type="email"
                value={email}
                autoComplete="username"
                onChange={e => { setAdminError(null); setEmail(e.target.value); }}
                placeholder="you@opsyra.com"
                autoFocus
                style={S.input}
              />
              <label style={S.label}>Password</label>
              <input
                type="password"
                value={password}
                autoComplete="current-password"
                onChange={e => { setAdminError(null); setPassword(e.target.value); }}
                placeholder="Enter your password"
                style={S.input}
              />
              <button type="submit" disabled={adminLoading} style={S.btn(adminLoading)}>
                {adminLoading ? 'Verifying…' : 'Continue'}
              </button>
            </form>
          </>
        ) : (
          <>
            <h1 style={S.heading}>Two-factor code</h1>
            <p style={S.sub}>
              Enter the 6-digit code from your authenticator app, or a one-time backup code.
            </p>

            {adminError && <div style={S.error}>{adminError}</div>}

            <form onSubmit={submitTotp}>
              <label style={S.label}>Authentication Code</label>
              <input
                type="text"
                value={code}
                inputMode="numeric"
                autoComplete="one-time-code"
                onChange={e => { setAdminError(null); setCode(e.target.value); }}
                placeholder="123456"
                autoFocus
                style={S.codeInput}
              />
              <button type="submit" disabled={adminLoading} style={S.btn(adminLoading)}>
                {adminLoading ? 'Verifying…' : 'Verify & Sign In'}
              </button>
            </form>

            <div style={S.back}>
              <button style={S.backLink} onClick={goBack}>← Use a different account</button>
            </div>
          </>
        )}

        <div style={S.back}>
          <button style={S.backLink} onClick={() => navigate('/')}>← Back to home</button>
        </div>
      </div>
    </div>
  );
}
