import { useState, type FormEvent } from 'react';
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

export default function AdminLoginPage() {
  const navigate = useNavigate();
  const { handleAdminLogin, adminLoading, adminError, setAdminError } = useAdminAuth();
  const [password, setPassword] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password.trim()) return;
    try {
      await handleAdminLogin(password);
      navigate('/admin/dashboard', { replace: true });
    } catch {
      // error is set in context
    }
  };

  return (
    <div style={S.page}>
      <div style={S.card}>
        <div style={S.logo}>AI SEO OS · Admin</div>
        <h1 style={S.heading}>Admin Access</h1>
        <p style={S.sub}>Enter the admin password to access the control panel.</p>

        {adminError && (
          <div style={S.error}>{adminError}</div>
        )}

        <form onSubmit={handleSubmit}>
          <label style={S.label}>Password</label>
          <input
            type="password"
            value={password}
            onChange={e => { setAdminError(null); setPassword(e.target.value); }}
            placeholder="Enter admin password"
            autoFocus
            style={S.input}
          />
          <button type="submit" disabled={adminLoading} style={S.btn(adminLoading)}>
            {adminLoading ? 'Authenticating…' : 'Sign In as Admin'}
          </button>
        </form>

        <div style={S.back}>
          <button style={S.backLink} onClick={() => navigate('/')}>
            ← Back to home
          </button>
        </div>
      </div>
    </div>
  );
}

import type React from 'react';
