import { useState, type FormEvent, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { BRAND_GREEN } from '../lib/constants';

const G = BRAND_GREEN;

const inp: React.CSSProperties = {
  padding: '11px 14px', fontSize: 14,
  border: '1px solid var(--shell-border-strong)', borderRadius: 8, outline: 'none',
  background: 'var(--shell-surface-hover)', color: 'var(--shell-text-primary)', fontFamily: 'inherit',
  width: '100%', boxSizing: 'border-box', transition: 'border-color .15s',
};
const lbl: React.CSSProperties = {
  display: 'block', fontSize: 11, fontWeight: 600, color: 'var(--shell-text-muted)',
  letterSpacing: '1.5px', marginBottom: 6, fontFamily: 'monospace',
};

export default function AuthPage() {
  const navigate = useNavigate();
  const { authView, setAuthView, authLoading, authError, setAuthError, handleRegister, handleLogin } = useAuth();

  const [regCompany, setRegCompany] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regUrl, setRegUrl] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  const onRegister = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await handleRegister({ company_name: regCompany, email: regEmail, password: regPassword, website_url: regUrl });
      navigate('/dashboard');
    } catch { /* error shown via authError */ }
  };

  const onLogin = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await handleLogin(loginEmail, loginPassword);
      navigate('/dashboard');
    } catch { /* error shown via authError */ }
  };

  return (
    <>
      <style>{`
        .aif:focus { border-color: ${G} !important; background: var(--shell-green-soft) !important; }
        .aif::placeholder { color: var(--shell-text-faint); }
        .aib { transition: opacity .15s,transform .15s; }
        .aib:hover:not(:disabled) { opacity:.87; transform:translateY(-1px); }
        .aib:disabled { opacity:.3; cursor:not-allowed !important; transform:none !important; }
        .ai-back-btn { transition: background .15s, color .15s, border-color .15s; }
        .ai-back-btn:hover { background: var(--shell-surface-soft) !important; color: var(--shell-text-secondary) !important; border-color: var(--shell-border-strong) !important; }
        .ai-tab-btn { transition: color .15s; }
        .ai-tab-btn:hover { color: var(--shell-text-secondary) !important; }
        .ai-sw { transition: opacity .15s; }
        .ai-sw:hover { opacity: .75; }
      `}</style>

      <div style={{ minHeight: '100vh', background: 'var(--shell-bg)', color: 'var(--shell-text-primary)', fontFamily: '-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif', display: 'flex', flexDirection: 'column' }}>

        {/* NAV */}
        <nav style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 40px', height: 60, borderBottom: '1px solid var(--shell-border)', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ width: 18, height: 18, borderRadius: '50%', background: G }} />
            <span style={{ fontWeight: 700, fontSize: 15, letterSpacing: '.5px' }}>AI_SEO_OS</span>
          </div>
          <button className="ai-back-btn" onClick={() => navigate('/')}
            style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'var(--shell-surface-hover)', border: '1px solid var(--shell-border-strong)', color: 'var(--shell-text-secondary)', fontSize: 13, fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit', padding: '7px 16px', borderRadius: 8 }}>
            ← Back to home
          </button>
        </nav>

        {/* BODY — 50/50 split */}
        <div style={{ flex: 1, display: 'flex', alignItems: 'stretch', minHeight: 0 }}>

          {/* LEFT — brand panel */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '64px 72px', borderRight: '1px solid var(--shell-border)' }}>
            <div style={{ fontFamily: 'monospace', fontSize: 11, color: G, letterSpacing: '2.5px', marginBottom: 22 }}>
              {authView === 'login' ? 'SIGN_IN' : 'CREATE_ACCOUNT'}
            </div>
            <h2 style={{ fontSize: 'clamp(36px,4vw,56px)', fontWeight: 800, letterSpacing: '-2px', margin: '0 0 18px', lineHeight: 1.05, whiteSpace: 'pre-line' }}>
              {authView === 'login' ? 'Your SEO agent\nis waiting.' : 'Deploy your\nSEO agent.'}
            </h2>
            <p style={{ fontSize: 16, color: 'var(--shell-text-muted)', margin: '0 0 48px', lineHeight: 1.8, maxWidth: 400 }}>
              {authView === 'login'
                ? 'Sign back in to your dashboard. Your analysis data is right where you left it.'
                : 'One URL. Five automated phases. A complete SEO strategy ready in minutes.'}
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {(authView === 'login' ? [
                { label: 'Topical authority scores', desc: 'Coverage × Depth model scores every topic cluster on your site' },
                { label: '12-week content calendar', desc: 'Keyword-backed publishing plan with TOFU / MOFU / BOFU balance' },
                { label: 'Gap & link intelligence', desc: 'Missing content gaps and internal link opportunities surfaced automatically' },
              ] : [
                { label: '500+ pages crawled', desc: 'Full site crawl — page type, funnel stage, and entities auto-detected' },
                { label: 'Real keyword data', desc: 'DataForSEO Labs volume + difficulty + CPC for every content gap' },
                { label: '~$0.08 per analysis', desc: 'Cost-optimised 3-phase batch API pipeline, not per-keyword billing' },
              ]).map(f => (
                <div key={f.label} style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
                  <div style={{ width: 22, height: 22, borderRadius: '50%', background: 'rgba(0,217,126,.1)', border: '1px solid rgba(0,217,126,.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 2 }}>
                    <div style={{ width: 7, height: 7, borderRadius: '50%', background: G }} />
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--shell-text-primary)', marginBottom: 3 }}>{f.label}</div>
                    <div style={{ fontSize: 13, color: 'var(--shell-text-muted)', lineHeight: 1.6 }}>{f.desc}</div>
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 40, marginTop: 52, paddingTop: 32, borderTop: '1px solid var(--shell-border)' }}>
              {[{ v: '5', l: 'PHASES' }, { v: '12wk', l: 'CALENDAR' }, { v: '~$0.08', l: 'PER RUN' }].map(s => (
                <div key={s.l}>
                  <div style={{ fontSize: 24, fontWeight: 800, color: G }}>{s.v}</div>
                  <div style={{ fontSize: 10, color: 'var(--shell-text-faint)', marginTop: 4, fontFamily: 'monospace', letterSpacing: '1px' }}>{s.l}</div>
                </div>
              ))}
            </div>
          </div>

          {/* RIGHT — form panel */}
          <div style={{ flex: 1, background: 'var(--shell-sidebar)', borderLeft: '1px solid var(--shell-border)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '48px 72px' }}>
            <div style={{ width: '100%', maxWidth: 420 }}>

              {/* View tabs */}
              <div style={{ display: 'flex', borderBottom: '1px solid var(--shell-border)', marginBottom: 32 }}>
                {(['login', 'register'] as const).map(v => (
                  <button key={v} className="ai-tab-btn" onClick={() => { setAuthView(v); setAuthError(null); }}
                    style={{ flex: 1, padding: '12px 0', fontSize: 14, fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', borderBottom: authView === v ? `2px solid ${G}` : '2px solid transparent', marginBottom: -1, color: authView === v ? G : 'var(--shell-text-muted)', fontFamily: 'inherit' }}>
                    {v === 'login' ? 'Sign In' : 'Create Account'}
                  </button>
                ))}
              </div>

              {authError && (
                <div style={{ padding: '11px 14px', background: 'rgba(239,68,68,.07)', border: '1px solid rgba(239,68,68,.18)', borderRadius: 8, marginBottom: 22, fontSize: 12, color: '#f87171', fontFamily: 'monospace' }}>
                  ERROR: {authError}
                </div>
              )}

              {authView === 'register' ? (
                <form onSubmit={onRegister} style={{ display: 'flex', flexDirection: 'column' }}>
                  {([
                    { label: 'COMPANY', placeholder: 'Acme Inc.', value: regCompany, onChange: (e: ChangeEvent<HTMLInputElement>) => setRegCompany(e.target.value), type: 'text' },
                    { label: 'WORK EMAIL', placeholder: 'you@acme.com', value: regEmail, onChange: (e: ChangeEvent<HTMLInputElement>) => setRegEmail(e.target.value), type: 'email' },
                    { label: 'PASSWORD', placeholder: 'Min 8 characters', value: regPassword, onChange: (e: ChangeEvent<HTMLInputElement>) => setRegPassword(e.target.value), type: 'password' },
                    { label: 'WEBSITE URL', placeholder: 'https://yoursite.com', value: regUrl, onChange: (e: ChangeEvent<HTMLInputElement>) => setRegUrl(e.target.value), type: 'text' },
                  ] as const).map((f, i, arr) => (
                    <div key={f.label} style={{ marginBottom: i < arr.length - 1 ? 18 : 24 }}>
                      <label style={lbl}>{f.label}</label>
                      <input required type={f.type} placeholder={f.placeholder} value={f.value} onChange={f.onChange}
                        {...(f.type === 'password' ? { minLength: 8 } : {})}
                        className="aif" style={inp}
                      />
                    </div>
                  ))}
                  <button type="submit" disabled={authLoading} className="aib"
                    style={{ padding: '15px', fontSize: 16, fontWeight: 700, background: G, color: '#000', border: 'none', borderRadius: 10, cursor: 'pointer', fontFamily: 'inherit', width: '100%' }}>
                    {authLoading ? 'Deploying agent...' : 'Deploy SEO Agent'}
                  </button>
                  <p style={{ margin: '12px 0 0', textAlign: 'center', fontSize: 11, color: 'var(--shell-text-faint)', fontFamily: 'monospace', letterSpacing: '1px' }}>
                    SITE CRAWLED AND ANALYSED AUTOMATICALLY
                  </p>
                </form>
              ) : (
                <form onSubmit={onLogin} style={{ display: 'flex', flexDirection: 'column' }}>
                  <div style={{ marginBottom: 18 }}>
                    <label style={lbl}>EMAIL</label>
                    <input required type="email" placeholder="you@acme.com" value={loginEmail} onChange={e => setLoginEmail(e.target.value)} className="aif" style={inp} />
                  </div>
                  <div style={{ marginBottom: 24 }}>
                    <label style={lbl}>PASSWORD</label>
                    <input required type="password" placeholder="Your password" value={loginPassword} onChange={e => setLoginPassword(e.target.value)} className="aif" style={inp} />
                  </div>
                  <button type="submit" disabled={authLoading} className="aib"
                    style={{ padding: '15px', fontSize: 16, fontWeight: 700, background: G, color: '#000', border: 'none', borderRadius: 10, cursor: 'pointer', fontFamily: 'inherit', width: '100%' }}>
                    {authLoading ? 'Signing in...' : 'Sign In'}
                  </button>
                </form>
              )}

              <p style={{ marginTop: 22, textAlign: 'center', fontSize: 13, color: 'var(--shell-text-muted)' }}>
                {authView === 'login' ? (
                  <>Don't have an account?{' '}
                    <button className="ai-sw" onClick={() => { setAuthView('register'); setAuthError(null); }}
                      style={{ background: 'none', border: 'none', color: G, cursor: 'pointer', fontSize: 13, fontFamily: 'inherit', fontWeight: 600 }}>
                      Create one →
                    </button>
                  </>
                ) : (
                  <>Already have an account?{' '}
                    <button className="ai-sw" onClick={() => { setAuthView('login'); setAuthError(null); }}
                      style={{ background: 'none', border: 'none', color: G, cursor: 'pointer', fontSize: 13, fontFamily: 'inherit', fontWeight: 600 }}>
                      Sign In →
                    </button>
                  </>
                )}
              </p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
