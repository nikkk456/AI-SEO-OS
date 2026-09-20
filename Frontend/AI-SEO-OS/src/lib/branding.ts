/**
 * White-label colour maths — a mirror of modules/agency/branding.py.
 *
 * The backend is the source of truth: it validates and stores the accent, and
 * `/me` tells us whether branding is `active`. This copy exists only so the
 * Branding settings screen can PREVIEW a colour as the agency drags the picker,
 * without a round trip per pixel. If the two ever disagree, what the agency
 * sees after saving is the backend's answer.
 *
 * An agency picks ONE hex. Per theme we nudge it toward white (dark theme) or
 * black (light theme) just far enough to reach 4.5:1 against that theme's
 * surface — the WCAG AA text threshold, because the accent is used for text as
 * well as fills — then pick whichever ink reads best ON it.
 */
import type { AccentVars } from './api';

type RGB = [number, number, number];

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const DARK_SURFACE: RGB = [0x0a, 0x0a, 0x0a];   // --shell-bg, dark
const LIGHT_SURFACE: RGB = [0xff, 0xff, 0xff];  // --shell-bg, light
const MIN_TEXT_CONTRAST = 4.5;
const ON_DARK_INK = '#03130b';
const ON_LIGHT_INK = '#ffffff';

export function isValidAccent(value: string): boolean {
  return HEX_RE.test(value.trim());
}

function parse(hex: string): RGB {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function toHex([r, g, b]: RGB): string {
  return '#' + [r, g, b].map(c => c.toString(16).padStart(2, '0')).join('');
}

function luminance([r, g, b]: RGB): number {
  const ch = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

function contrast(a: RGB, b: RGB): number {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function mix(rgb: RGB, toward: RGB, t: number): RGB {
  // Python's round() is banker's rounding; Math.round differs only on exact
  // .5 ties, which can shift a channel by 1 in the preview. Harmless.
  return rgb.map((c, i) => Math.round(c + (toward[i] - c) * t)) as RGB;
}

function readableOn(accent: RGB, surface: RGB): RGB {
  if (contrast(accent, surface) >= MIN_TEXT_CONTRAST) return accent;
  const target: RGB = luminance(surface) < 0.5 ? [255, 255, 255] : [0, 0, 0];
  for (let step = 1; step <= 20; step++) {
    const c = mix(accent, target, step * 0.05);
    if (contrast(c, surface) >= MIN_TEXT_CONTRAST) return c;
  }
  return target;
}

function vars(rgb: RGB, fadedAlpha: number): AccentVars {
  const [r, g, b] = rgb;
  const onDark = parse(ON_DARK_INK), onLight = parse(ON_LIGHT_INK);
  return {
    '--shell-green': toHex(rgb),
    '--shell-green-soft': `rgba(${r},${g},${b},0.08)`,
    '--shell-green-softer': `rgba(${r},${g},${b},0.15)`,
    '--shell-green-faded': `rgba(${r},${g},${b},${fadedAlpha})`,
    '--on-green': contrast(rgb, onDark) >= contrast(rgb, onLight) ? ON_DARK_INK : ON_LIGHT_INK,
  };
}

export function derivePalette(accentHex: string): { dark: AccentVars; light: AccentVars } {
  const base = parse(accentHex);
  return {
    dark: vars(readableOn(base, DARK_SURFACE), 0.7),
    light: vars(readableOn(base, LIGHT_SURFACE), 0.85),
  };
}

/**
 * The CSS block that re-themes the whole app. Overrides EXACTLY the five
 * accent variables (build plan rule 4) — never the surface family, so light
 * and dark mode keep working untouched.
 *
 * Selectors are one step more specific than the stock theme's
 * (`:root[data-theme=…]`), so the override wins regardless of stylesheet order.
 * Only computed colour strings reach this block; a raw user string never does.
 */
export function accentCss(palette: { dark: AccentVars; light: AccentVars }): string {
  const block = (v: AccentVars) =>
    Object.entries(v).map(([k, val]) => `  ${k}: ${val};`).join('\n');
  return [
    `:root[data-org-brand]:not([data-theme="light"]),`,
    `:root[data-org-brand][data-theme="dark"] {`,
    block(palette.dark),
    `}`,
    `:root[data-org-brand][data-theme="light"] {`,
    block(palette.light),
    `}`,
  ].join('\n');
}
