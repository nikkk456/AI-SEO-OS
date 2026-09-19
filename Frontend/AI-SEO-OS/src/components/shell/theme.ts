/**
 * Shell theme tokens — backed by CSS custom properties so they switch
 * automatically when the `data-theme` attribute on <html> flips between
 * "dark" and "light" (driven by ThemeContext).
 *
 * Every value is a CSS string (either a CSS-variable reference or a
 * literal). Inline-style consumers (e.g. `backgroundColor: T.bg`) keep
 * working exactly as before — the value just resolves through the
 * cascade now, which means a theme switch repaints with zero JS.
 */

export const shellTheme = {
  // Surfaces
  bg:           'var(--shell-bg)',
  sidebar:      'var(--shell-sidebar)',
  topbar:       'var(--shell-topbar)',
  contentBg:    'var(--shell-content-bg)',

  // Borders
  border:       'var(--shell-border)',
  borderStrong: 'var(--shell-border-strong)',

  // Text on dark surfaces
  textPrimary:  'var(--shell-text-primary)',
  textSecondary:'var(--shell-text-secondary)',
  textMuted:    'var(--shell-text-muted)',
  textFaint:    'var(--shell-text-faint)',

  // Brand
  green:        'var(--shell-green)',
  greenSoft:    'var(--shell-green-soft)',
  greenSofter:  'var(--shell-green-softer)',
  greenFaded:   'var(--shell-green-faded)',

  // Status
  danger:       'var(--shell-danger)',
  dangerBg:     'var(--shell-danger-bg)',
  dangerBorder: 'var(--shell-danger-border)',

  // On-chrome overlays — hover / soft surfaces drawn on top of sidebar/topbar
  surfaceHover: 'var(--shell-surface-hover)',
  surfaceSoft:  'var(--shell-surface-soft)',
  separator:    'var(--shell-separator)',
  textStrong:   'var(--shell-text-strong)',

  // Layout — pure numbers, not theme-dependent
  sidebarWidth: 248,
  topbarHeight: 56,
} as const;

/**
 * Full stylesheet containing:
 *   1. CSS variables for both modes (drives the shell + any consumer
 *      that opts in via `var(--shell-*)`).
 *   2. Dark-mode overrides for the legacy tab-content cards that still
 *      use hex literals in their inline styles. The overrides match
 *      against the inline `style` attribute substring and are scoped
 *      to descendants of `.app-content` so we never touch the sidebar
 *      or chrome.
 *
 * Mounted once globally via <ThemeStyles />.
 */
export const SHELL_CSS = `
@keyframes opsyra-spin { to { transform: rotate(360deg); } }

/* ============================================================
   Native form controls
   ------------------------------------------------------------
   A select's dropdown list is drawn by the OS, not the page, so an inline
   background on the select does NOT reach its option elements. On Windows/Chrome
   that left white-on-white text in dark mode — the options inherited the
   light system menu background while the page supplied a light text colour.
   Styling the options explicitly is the only thing that fixes it, and it has
   to be global CSS because inline styles cannot target a child element.
   ============================================================ */
select option,
select optgroup {
  background-color: var(--shell-bg-elevated, #111111);
  color: var(--shell-text-primary, #ffffff);
}
/* Some Chrome builds ignore the rule above for the highlighted row unless the
   checked state is set too.
   These colours are deliberately OPAQUE. A translucent tint composites against
   whatever the OS draws behind the menu — which is white — so a low-alpha green
   would land near-white and reproduce the very white-on-white bug this block
   exists to fix. */
select option:checked,
select option:hover {
  background-color: #123d2b;
  color: #ffffff;
}
:root[data-theme="light"] select option,
:root[data-theme="light"] select optgroup {
  background-color: #ffffff;
  color: #0b1220;
}
:root[data-theme="light"] select option:checked,
:root[data-theme="light"] select option:hover {
  background-color: #d8f5e6;
  color: #0b1220;
}

/* ============================================================
   Theme tokens
   ============================================================ */

:root,
:root[data-theme="dark"] {
  --shell-bg:              #080808;
  --shell-sidebar:         #0a0a0a;
  --shell-topbar:          #0a0a0a;
  --shell-content-bg:      #0a0a0a;
  --shell-border:          rgba(255,255,255,0.06);
  --shell-border-strong:   rgba(255,255,255,0.10);
  --shell-text-primary:    #ffffff;
  --shell-text-strong:     #ffffff;
  --shell-text-secondary:  rgba(255,255,255,0.55);
  --shell-text-muted:      rgba(255,255,255,0.30);
  --shell-text-faint:      rgba(255,255,255,0.20);
  --shell-green:           #00d97e;
  --shell-green-soft:      rgba(0,217,126,0.08);
  --shell-green-softer:    rgba(0,217,126,0.15);
  --shell-green-faded:     rgba(0,217,126,0.70);
  /* Readable text/icon color to place ON a --shell-green fill. The dark-theme
     green is bright, so near-black reads; the light-theme green is deep, so
     white reads. Use this instead of hard-coding #03130b on green buttons. */
  --on-green:              #03130b;
  --shell-danger:          #f87171;
  --shell-danger-bg:       rgba(220,38,38,0.10);
  --shell-danger-border:   rgba(220,38,38,0.25);
  --shell-surface-hover:   rgba(255,255,255,0.04);
  --shell-surface-soft:    rgba(255,255,255,0.07);
  --shell-separator:       rgba(255,255,255,0.15);
  --shell-bg-elevated:     #111111;

  /* Tab-content surface tokens — consumed by every dashboard card. */
  --surface:         #111111;  /* primary card background           */
  --surface-2:       #181818;  /* nested / highlighted surface      */
  --surface-3:       #1f1f1f;  /* deepest nested surface            */
  --surface-soft:    #0e0e0e;  /* outer/section bg                  */
  --surface-mute:    #161616;  /* inactive chips & tags             */
  --surface-border:  rgba(255,255,255,0.10);  /* visible card borders */
  --text-strong:     #f8fafc;
  --text-default:    rgba(255,255,255,0.85);
  --text-muted:      rgba(255,255,255,0.6);
  --text-faint:      rgba(255,255,255,0.4);

  /* Semantic accent surfaces — colored cards used for status/AI/section bg.
     Each pair is { bg, border, text } where bg is a low-alpha tint, border
     is a clearly visible outline, and text is the lighter Tailwind-300/400
     sibling of the original dark accent so it stays readable on dark. */
  --accent-ai-bg:           rgba(124, 58, 237, 0.10);
  --accent-ai-border:       rgba(124, 58, 237, 0.35);
  --accent-ai-text:         #c4b5fd;
  --accent-ai-pill-bg:      rgba(124, 58, 237, 0.25);

  --accent-danger-bg:       rgba(248, 113, 113, 0.10);
  --accent-danger-border:   rgba(248, 113, 113, 0.30);
  --accent-danger-text:     #fca5a5;
  --accent-danger-pill-bg:  rgba(248, 113, 113, 0.20);

  --accent-warning-bg:      rgba(251, 191, 36, 0.10);
  --accent-warning-border:  rgba(251, 191, 36, 0.30);
  --accent-warning-text:    #fcd34d;
  --accent-warning-pill-bg: rgba(251, 191, 36, 0.22);

  --accent-orange-bg:       rgba(251, 146, 60, 0.10);
  --accent-orange-border:   rgba(251, 146, 60, 0.30);
  --accent-orange-text:     #fdba74;

  --accent-success-bg:      rgba(74, 222, 128, 0.10);
  --accent-success-border:  rgba(74, 222, 128, 0.30);
  --accent-success-text:    #86efac;
  --accent-success-pill-bg: rgba(74, 222, 128, 0.22);

  --accent-info-bg:         rgba(59, 130, 246, 0.10);
  --accent-info-border:     rgba(59, 130, 246, 0.30);
  --accent-info-text:       #93c5fd;
  --accent-info-pill-bg:    rgba(59, 130, 246, 0.22);

  --accent-cyan-bg:         rgba(56, 189, 248, 0.10);
  --accent-cyan-text:       #7dd3fc;

  --accent-teal-bg:         rgba(20, 184, 166, 0.10);
  --accent-teal-text:       #5eead4;
  --accent-teal-border:     rgba(20, 184, 166, 0.30);

  --accent-indigo-bg:       rgba(99, 102, 241, 0.15);
  --accent-indigo-text:     #a5b4fc;

  --accent-fuchsia-bg:      rgba(217, 70, 239, 0.10);
  --accent-fuchsia-text:    #f0abfc;

  /* Brand wordmark — on dark surfaces the deep-green letters would vanish, so
     the main glyphs go near-white while the "Y" stays a vivid brand green. */
  --brand-wordmark-main:    #f4faf6;
  --brand-wordmark-accent:  #2fd968;

  /* PremiumBlur overlay — always needs high contrast regardless of theme. */
  --premium-overlay-bg:     radial-gradient(120% 120% at 50% 40%, rgba(5,8,12,0.62) 0%, rgba(5,8,12,0.88) 100%);
  --premium-subtitle-color: rgba(255,255,255,0.70);
  --premium-badge-bg:       rgba(255,255,255,0.07);
}

:root[data-theme="light"] {
  --shell-bg:              #f8fafc;
  --shell-sidebar:         #ffffff;
  --shell-topbar:          #ffffff;
  --shell-content-bg:      #f8fafc;
  --shell-border:          #e2e8f0;
  --shell-border-strong:   #cbd5e1;
  --shell-text-primary:    #0f172a;
  --shell-text-strong:     #020617;
  --shell-text-secondary:  #334155;
  --shell-text-muted:      #64748b;
  --shell-text-faint:      #94a3b8;
  --shell-green:           #15803d;
  --shell-green-soft:      rgba(21,128,61,0.08);
  --shell-green-softer:    rgba(21,128,61,0.15);
  --shell-green-faded:     rgba(21,128,61,0.85);
  --on-green:              #ffffff;
  --shell-danger:          #dc2626;
  --shell-danger-bg:       #fef2f2;
  --shell-danger-border:   #fecaca;
  --shell-surface-hover:   rgba(0,0,0,0.04);
  --shell-surface-soft:    rgba(0,0,0,0.05);
  --shell-separator:       #cbd5e1;
  --shell-bg-elevated:     #ffffff;

  /* Tab-content surface tokens — consumed by every dashboard card. */
  --surface:         #ffffff;
  --surface-2:       #f8fafc;
  --surface-3:       #f1f5f9;
  --surface-soft:    #f8fafc;
  --surface-mute:    #f1f5f9;
  --surface-border:  #e2e8f0;
  --text-strong:     #0f172a;
  --text-default:    #334155;
  --text-muted:      #64748b;
  --text-faint:      #94a3b8;

  /* Semantic accent surfaces — original light pastels for the bright theme. */
  --accent-ai-bg:           #fafaff;
  --accent-ai-border:       #e0e7ff;
  --accent-ai-text:         #7c3aed;
  --accent-ai-pill-bg:      #ede9fe;

  --accent-danger-bg:       #fef2f2;
  --accent-danger-border:   #fecaca;
  --accent-danger-text:     #dc2626;
  --accent-danger-pill-bg:  #fee2e2;

  --accent-warning-bg:      #fefce8;
  --accent-warning-border:  #fde68a;
  --accent-warning-text:    #a16207;
  --accent-warning-pill-bg: #fef3c7;

  --accent-orange-bg:       #fff7ed;
  --accent-orange-border:   #fed7aa;
  --accent-orange-text:     #c2410c;

  --accent-success-bg:      #f0fdf4;
  --accent-success-border:  #bbf7d0;
  --accent-success-text:    #15803d;
  --accent-success-pill-bg: #dcfce7;

  --accent-info-bg:         #eff6ff;
  --accent-info-border:     #bfdbfe;
  --accent-info-text:       #1d4ed8;
  --accent-info-pill-bg:    #dbeafe;

  --accent-cyan-bg:         #f0f9ff;
  --accent-cyan-text:       #0369a1;

  --accent-teal-bg:         #f0fdfa;
  --accent-teal-text:       #0f766e;
  --accent-teal-border:     #99f6e4;

  --accent-indigo-bg:       #e0e7ff;
  --accent-indigo-text:     #4338ca;

  --accent-fuchsia-bg:      #fdf4ff;
  --accent-fuchsia-text:    #a21caf;

  /* Brand wordmark — deep green letters with a vivid green "Y", as in the
     logo artwork (reads on the light theme's white surfaces). */
  --brand-wordmark-main:    #103a28;
  --brand-wordmark-accent:  #22c55e;

  /* PremiumBlur overlay — light frosted glass so it lifts above light content. */
  --premium-overlay-bg:     radial-gradient(120% 120% at 50% 40%, rgba(248,250,252,0.82) 0%, rgba(248,250,252,0.96) 100%);
  --premium-subtitle-color: #475569;
  --premium-badge-bg:       rgba(0,0,0,0.05);
}

html, body {
  background-color: var(--shell-bg);
  color: var(--shell-text-primary);
  margin: 0;
}

/* ============================================================
   Brand logo (public/Logo.png) — theme-adaptive.
   The artwork is a dark-green mark, ideal on light surfaces. On dark
   surfaces we invert lightness while preserving the green hue
   (invert + hue-rotate is the canonical dark-mode image trick) so the
   mark stays visible and on-brand instead of vanishing into the bg.
   ============================================================ */
.brand-logo {
  /* Light theme: show the artwork as-authored. */
  transition: filter 0.2s ease;
}
:root[data-theme="dark"] .brand-logo {
  filter: invert(1) hue-rotate(180deg) brightness(1.12) saturate(1.15);
}

/* Brand wordmark — geometric Poppins logotype, matching the logo artwork. */
.brand-wordmark {
  font-family: 'Poppins', system-ui, -apple-system, sans-serif;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  white-space: nowrap;
  display: inline-block;
}

/* ============================================================
   Tab-content baseline styles.
   ============================================================ */

.app-content input,
.app-content textarea,
.app-content select {
  background-color: var(--surface);
  color: var(--text-strong);
  border-color: var(--surface-border);
}
.app-content input::placeholder,
.app-content textarea::placeholder {
  color: var(--text-faint);
}

/* ============================================================
   Card border separator — in dark mode, cards inside .app-content
   that share their background color with the shell would otherwise
   merge into the bg. A subtle outline keeps them clearly distinct.
   ============================================================ */

:root[data-theme="dark"] .app-content > div {
  /* No-op selector to anchor the rules below; specific borders are
     applied via the surface-border CSS variable per-component. */
}
`;
