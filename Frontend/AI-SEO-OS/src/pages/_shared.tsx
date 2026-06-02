/**
 * Shared nav, footer, CSS tokens and helpers used by every public page.
 */
import { useNavigate } from 'react-router-dom';
import { ThemeToggle, shellTheme as T } from '../components/shell';

export const G = '#00d97e'; // SVG presentation attribute only

export const SHARED_CSS = `
  /* ── Global page tokens ──────────────────────────────────────── */
  :root {
    --lp-nav-bg:          rgba(8,8,8,.94);
    --lp-alt-bg:          #0a0a0a;
    --lp-green-tint:      rgba(0,217,126,.08);
    --lp-green-tint-md:   rgba(0,217,126,.13);
    --lp-green-border:    rgba(0,217,126,.22);
    --lp-green-border-md: rgba(0,217,126,.32);
    --lp-green-glow:      rgba(0,217,126,.055);
    --lp-green-line:      rgba(0,217,126,.3);
  }
  :root[data-theme="light"] {
    --lp-nav-bg:          rgba(248,250,252,.96);
    --lp-alt-bg:          #eef2f7;
    --lp-green-tint:      rgba(21,128,61,.07);
    --lp-green-tint-md:   rgba(21,128,61,.12);
    --lp-green-border:    rgba(21,128,61,.28);
    --lp-green-border-md: rgba(21,128,61,.42);
    --lp-green-glow:      rgba(21,128,61,.06);
    --lp-green-line:      rgba(21,128,61,.35);
  }

  /* ── Shared UI classes ───────────────────────────────────────── */
  .pg-nav-btn {
    background: none; border: none; color: var(--shell-text-muted); font-size: 14px;
    cursor: pointer; padding: 6px 14px; font-family: inherit; transition: color .15s;
  }
  .pg-nav-btn:hover { color: var(--shell-text-primary); }
  .pg-nav-active { color: var(--shell-green) !important; }
  :root[data-theme="light"] .pg-nav-btn { color: #64748b; }
  :root[data-theme="light"] .pg-nav-btn:hover { color: #0f172a; }
  :root[data-theme="light"] .pg-nav-active { color: var(--shell-green) !important; }

  .pg-cta {
    background: var(--shell-green); color: #000; font-weight: 700; border: none;
    cursor: pointer; font-family: inherit; transition: opacity .15s, transform .15s;
  }
  .pg-cta:hover { opacity:.85; transform:translateY(-1px); }
  :root[data-theme="light"] .pg-cta { color: #ffffff; }

  .pg-ghost {
    background: transparent; color: var(--shell-text-muted); font-weight: 500;
    border: 1px solid var(--shell-border); cursor: pointer; font-family: inherit;
    transition: color .15s, border-color .15s;
  }
  .pg-ghost:hover { color: var(--shell-text-primary); border-color: var(--shell-border-strong); }
  :root[data-theme="light"] .pg-ghost { border-color: #94a3b8; color: #475569; }
  :root[data-theme="light"] .pg-ghost:hover { border-color: #475569; color: #0f172a; }

  .pg-card {
    background: var(--shell-bg-elevated); border: 1px solid var(--shell-border);
    border-radius: 14px; padding: 26px; transition: border-color .2s, transform .2s;
  }
  .pg-card:hover { border-color: var(--lp-green-border); transform: translateY(-2px); }
  :root[data-theme="light"] .pg-card {
    border-color: #dde3ec; box-shadow: 0 1px 4px rgba(0,0,0,.06);
  }
  :root[data-theme="light"] .pg-card:hover {
    border-color: rgba(21,128,61,.35); box-shadow: 0 4px 16px rgba(0,0,0,.08);
  }

  .pg-alt-card {
    background: var(--lp-alt-bg); border: 1px solid var(--shell-border);
    border-radius: 14px; padding: 26px; transition: border-color .2s;
  }
  .pg-alt-card:hover { border-color: var(--lp-green-border); }
  :root[data-theme="light"] .pg-alt-card {
    background: #ffffff; border-color: #dde3ec; box-shadow: 0 2px 8px rgba(0,0,0,.06);
  }
  :root[data-theme="light"] .pg-alt-card:hover {
    border-color: rgba(21,128,61,.35);
  }

  .pg-faq { border-bottom: 1px solid var(--shell-border); padding: 24px 0; }
  .pg-faq:last-child { border-bottom: none; }
`;

export type ActiveNav = 'features' | 'aeo' | null;

/** Mono-spaced section label */
export function SectionTag({ children }: { children: string }) {
  return (
    <div style={{ fontFamily: 'monospace', fontSize: 11, color: T.green, letterSpacing: '2px', marginBottom: 16 }}>
      {children}
    </div>
  );
}

/** Shared sticky navigation */
export function PageNav({ active }: { active?: ActiveNav }) {
  const navigate = useNavigate();
  return (
    <nav style={{ position: 'sticky', top: 0, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 40px', height: 60, background: 'var(--lp-nav-bg)', backdropFilter: 'blur(12px)', borderBottom: `1px solid ${T.border}` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }} onClick={() => navigate('/')}>
        <div style={{ width: 28, height: 28, borderRadius: 7, background: 'var(--lp-green-tint-md)', border: '1px solid var(--lp-green-border)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M7 1L13 4v6l-6 3L1 10V4L7 1z" stroke={G} strokeWidth="1.2" fill="rgba(0,217,126,.15)"/>
            <path d="M7 1v12M1 4l6 3 6-3" stroke={G} strokeWidth="0.8" strokeOpacity=".55"/>
          </svg>
        </div>
        <span style={{ fontWeight: 800, fontSize: 14, letterSpacing: '.5px' }}>AI_SEO_OS</span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
        <button onClick={() => navigate('/features')} className={`pg-nav-btn${active === 'features' ? ' pg-nav-active' : ''}`}>Features</button>
        <button onClick={() => navigate('/aeo-geo')}   className={`pg-nav-btn${active === 'aeo' ? ' pg-nav-active' : ''}`}>AEO / GEO</button>
        <button onClick={() => navigate('/#roadmap')}  className="pg-nav-btn">Roadmap</button>
        <div style={{ width: 1, height: 20, background: T.border, margin: '0 10px' }} />
        <ThemeToggle />
        <button onClick={() => navigate('/auth')} className="pg-ghost" style={{ padding: '7px 16px', fontSize: 13, borderRadius: 8, marginLeft: 6 }}>Sign In</button>
        <button onClick={() => navigate('/auth')} className="pg-cta"   style={{ padding: '8px 20px', fontSize: 13, borderRadius: 8, marginLeft: 6 }}>Start Free Audit</button>
      </div>
    </nav>
  );
}

/** Shared footer — no STACK column */
export function PageFooter() {
  const navigate = useNavigate();
  return (
    <footer style={{ borderTop: `1px solid ${T.border}`, padding: '44px 40px 32px', background: T.bg }}>
      <div style={{ maxWidth: 1160, margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 40, marginBottom: 40 }}>

          <div style={{ maxWidth: 260 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, cursor: 'pointer' }} onClick={() => navigate('/')}>
              <div style={{ width: 24, height: 24, borderRadius: 6, background: 'var(--lp-green-tint-md)', border: '1px solid var(--lp-green-border)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg width="12" height="12" viewBox="0 0 14 14" fill="none">
                  <path d="M7 1L13 4v6l-6 3L1 10V4L7 1z" stroke={G} strokeWidth="1.3" fill="rgba(0,217,126,.15)"/>
                </svg>
              </div>
              <span style={{ fontWeight: 800, fontSize: 13 }}>AI_SEO_OS</span>
            </div>
            <p style={{ fontSize: 12, color: T.textMuted, margin: 0, lineHeight: 1.75 }}>
              AI-driven SEO intelligence for the answer engine era. Built for founders, agencies, and content teams.
            </p>
          </div>

          <div style={{ display: 'flex', gap: 56, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, color: T.textMuted, letterSpacing: '.1em', marginBottom: 16 }}>PRODUCT</div>
              {[
                { label: 'Features',        path: '/features' },
                { label: 'AEO / GEO',       path: '/aeo-geo' },
                { label: 'Content Roadmap', path: '/features' },
                { label: 'Zone Matrix',     path: '/aeo-geo' },
              ].map(l => (
                <div key={l.label} onClick={() => navigate(l.path)} style={{ fontSize: 13, color: T.textMuted, marginBottom: 11, cursor: 'pointer' }}>{l.label}</div>
              ))}
            </div>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, color: T.textMuted, letterSpacing: '.1em', marginBottom: 16 }}>ACCOUNT</div>
              {[
                { label: 'Sign In',         path: '/auth' },
                { label: 'Start Free Audit', path: '/auth' },
              ].map(l => (
                <div key={l.label} onClick={() => navigate(l.path)} style={{ fontSize: 13, color: T.textMuted, marginBottom: 11, cursor: 'pointer' }}>{l.label}</div>
              ))}
            </div>
          </div>
        </div>

        <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <p style={{ fontSize: 11, color: T.textFaint, margin: 0 }}>© 2026 AI SEO OS. All rights reserved.</p>
          <p style={{ fontSize: 11, color: T.textFaint, margin: 0 }}>Built for the AI search era.</p>
        </div>
      </div>
    </footer>
  );
}
