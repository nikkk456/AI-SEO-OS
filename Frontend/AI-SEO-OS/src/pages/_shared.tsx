/**
 * Shared nav, footer, CSS tokens and helpers used by every public page.
 */
import { Link } from 'react-router-dom';
import { ThemeToggle, shellTheme as T } from '../components/shell';
import { BrandLogo } from '../components/BrandLogo';
import { BrandWordmark } from '../components/BrandWordmark';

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
  /* These three classes are used on both <button> and <a> (nav/footer links are
     real anchors so crawlers can follow them), so they must reset anchor
     defaults, underline, inline layout and the visited colour. */
  .pg-nav-btn {
    background: none; border: none; color: var(--shell-text-muted); font-size: 14px;
    cursor: pointer; padding: 6px 14px; font-family: inherit; transition: color .15s;
    text-decoration: none; display: inline-block; line-height: 1.5; white-space: nowrap;
  }
  .pg-nav-btn:hover { color: var(--shell-text-primary); }
  .pg-nav-active { color: var(--shell-green) !important; }
  :root[data-theme="light"] .pg-nav-btn { color: #64748b; }
  :root[data-theme="light"] .pg-nav-btn:hover { color: #0f172a; }
  :root[data-theme="light"] .pg-nav-active { color: var(--shell-green) !important; }

  .pg-cta {
    background: var(--shell-green); color: #000; font-weight: 700; border: none;
    cursor: pointer; font-family: inherit; transition: opacity .15s, transform .15s;
    text-decoration: none; display: inline-block; line-height: 1.5; white-space: nowrap;
  }
  .pg-cta:hover { opacity:.85; transform:translateY(-1px); }
  :root[data-theme="light"] .pg-cta { color: #ffffff; }

  .pg-ghost {
    background: transparent; color: var(--shell-text-muted); font-weight: 500;
    border: 1px solid var(--shell-border); cursor: pointer; font-family: inherit;
    transition: color .15s, border-color .15s;
    text-decoration: none; display: inline-block; line-height: 1.5; white-space: nowrap;
  }

  /* In-copy links inside articles and the footer. */
  .pg-link { color: var(--shell-green); text-decoration: none; }
  .pg-link:hover { text-decoration: underline; }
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

export type ActiveNav = 'platform' | 'pricing' | 'contact' | 'blog' | 'about' | null;

/** Support email — shown on the contact page and linked from the footer. */
export const SUPPORT_EMAIL = 'support@opsyra.in';

/**
 * Official profiles. These are the same URLs listed in the Organization
 * `sameAs` array, and they have to match exactly: entity resolution works by
 * corroboration, so a profile claimed in schema but absent from the page (or
 * spelled differently) weakens the claim instead of supporting it.
 */
export const SOCIAL_LINKS = [
  { label: 'LinkedIn',  href: 'https://www.linkedin.com/company/opsyra/' },
  { label: 'X',         href: 'https://x.com/opsyraai' },
  { label: 'Instagram', href: 'https://www.instagram.com/opsyra.in' },
  { label: 'Facebook',  href: 'https://www.facebook.com/profile.php?id=61591154635569' },
] as const;

/** Mono-spaced section label */
export function SectionTag({ children }: { children: string }) {
  return (
    <div style={{ fontFamily: 'monospace', fontSize: 11, color: T.green, letterSpacing: '2px', marginBottom: 16 }}>
      {children}
    </div>
  );
}

/**
 * Shared sticky navigation.
 *
 * Every destination is a real <a href> (react-router's <Link>), not a button
 * with an onClick. It used to be buttons, which meant a crawler fetching the
 * page found zero outbound links: /pricing, /aeo-geo and /blog were reachable
 * only through the sitemap, and no internal link equity flowed anywhere.
 * <Link> still does client-side navigation, so nothing changes for users.
 */
export function PageNav({ active }: { active?: ActiveNav }) {
  return (
    <nav style={{ position: 'sticky', top: 0, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 40px', height: 60, background: 'var(--lp-nav-bg)', backdropFilter: 'blur(12px)', borderBottom: `1px solid ${T.border}` }}>
      <Link to="/" aria-label="OPSYRA home" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none' }}>
        <BrandLogo size={28} />
        <BrandWordmark size={16} />
      </Link>

      <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
        <Link to="/answer-engine-optimization-tool" className={`pg-nav-btn${active === 'platform' ? ' pg-nav-active' : ''}`}>Platform</Link>
        <Link to="/blog"    className={`pg-nav-btn${active === 'blog' ? ' pg-nav-active' : ''}`}>Blog</Link>
        <Link to="/pricing" className={`pg-nav-btn${active === 'pricing' ? ' pg-nav-active' : ''}`}>Pricing</Link>
        <Link to="/about"   className={`pg-nav-btn${active === 'about' ? ' pg-nav-active' : ''}`}>About</Link>
        <Link to="/contact" className={`pg-nav-btn${active === 'contact' ? ' pg-nav-active' : ''}`}>Contact</Link>
        <div style={{ width: 1, height: 20, background: T.border, margin: '0 10px' }} />
        <ThemeToggle />
        <Link to="/auth" className="pg-ghost" style={{ padding: '7px 16px', fontSize: 13, borderRadius: 8, marginLeft: 6 }}>Sign In</Link>
        <Link to="/auth" className="pg-cta"   style={{ padding: '8px 20px', fontSize: 13, borderRadius: 8, marginLeft: 6 }}>Get Started</Link>
      </div>
    </nav>
  );
}

/**
 * Shared footer — no STACK column.
 *
 * Like the nav, every entry is a real anchor. The footer is the main internal
 * link surface on deep pages, so these links are what spread crawl discovery
 * and link equity to /blog, /about and the legal pages.
 */
export function PageFooter() {
  const linkStyle = { fontSize: 13, color: T.textMuted, marginBottom: 11, display: 'block', textDecoration: 'none' } as const;
  return (
    <footer style={{ borderTop: `1px solid ${T.border}`, padding: '44px 40px 32px', background: T.bg }}>
      <div style={{ maxWidth: 1160, margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 40, marginBottom: 40 }}>

          <div style={{ maxWidth: 260 }}>
            <Link to="/" aria-label="OPSYRA home" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, textDecoration: 'none' }}>
              <BrandLogo size={24} />
              <BrandWordmark size={14} />
            </Link>
            <p style={{ fontSize: 12, color: T.textMuted, margin: '0 0 16px', lineHeight: 1.75 }}>
              AI-driven SEO intelligence for the answer engine era. Built for founders, agencies, and content teams.
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {SOCIAL_LINKS.map(s => (
                <a
                  key={s.label}
                  href={s.href}
                  target="_blank"
                  rel="noopener"
                  aria-label={`OPSYRA on ${s.label}`}
                  style={{
                    fontSize: 11.5, padding: '6px 12px', borderRadius: 7,
                    border: `1px solid ${T.border}`, color: T.textMuted, textDecoration: 'none',
                  }}
                >
                  {s.label}
                </a>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 56, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, color: T.textMuted, letterSpacing: '.1em', marginBottom: 16 }}>PRODUCT</div>
              {[
                { label: 'AEO Platform',       path: '/answer-engine-optimization-tool' },
                { label: 'AI Visibility Tracker', path: '/ai-visibility-tracker' },
                { label: 'Pricing',            path: '/pricing' },
              ].map(l => (
                <Link key={l.label} to={l.path} style={linkStyle}>{l.label}</Link>
              ))}
            </div>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, color: T.textMuted, letterSpacing: '.1em', marginBottom: 16 }}>RESOURCES</div>
              {[
                { label: 'Blog',                path: '/blog' },
                { label: 'Best AEO Tools',      path: '/blog/best-aeo-tools' },
                { label: 'Profound Alternatives', path: '/profound-alternatives' },
                { label: 'OPSYRA vs Profound',  path: '/opsyra-vs-profound' },
                { label: 'AEO Tools in India',   path: '/blog/aeo-tools-india' },
                { label: 'What is AEO?',        path: '/blog/what-is-answer-engine-optimization' },
              ].map(l => (
                <Link key={l.label} to={l.path} style={linkStyle}>{l.label}</Link>
              ))}
            </div>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, color: T.textMuted, letterSpacing: '.1em', marginBottom: 16 }}>COMPANY</div>
              <Link to="/about" style={linkStyle}>About</Link>
              <Link to="/contact" style={linkStyle}>Contact</Link>
              <a href={`mailto:${SUPPORT_EMAIL}`} style={linkStyle}>{SUPPORT_EMAIL}</a>
            </div>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, color: T.textMuted, letterSpacing: '.1em', marginBottom: 16 }}>LEGAL</div>
              {[
                { label: 'Terms & Conditions',    path: '/terms' },
                { label: 'Privacy Policy',        path: '/privacy' },
                { label: 'Cancellation & Refund', path: '/refund-policy' },
              ].map(l => (
                <Link key={l.label} to={l.path} style={linkStyle}>{l.label}</Link>
              ))}
            </div>
          </div>
        </div>

        <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <p style={{ fontSize: 11, color: T.textFaint, margin: 0 }}>© 2026 OPSYRA. All rights reserved.</p>
          <p style={{ fontSize: 11, color: T.textFaint, margin: 0 }}>Built for the AI search era.</p>
        </div>
      </div>
    </footer>
  );
}
