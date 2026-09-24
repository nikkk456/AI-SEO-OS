/**
 * BrandThemeProvider — applies an agency's white-label to the app shell.
 *
 * AGENCY_MODE_BUILD_PLAN.md §9: white-labelling is logo + ONE accent colour +
 * name, and re-theming overrides exactly five CSS variables. This component is
 * the only place that happens. It injects one <style> block and sets
 * `data-org-brand` on <html>; every existing component already resolves its
 * accent through `var(--shell-green…)`, so nothing else changes.
 *
 * Where the brand comes from, in priority order:
 *   1. a live PREVIEW accent (the Branding settings screen, while editing)
 *   2. an EXTERNAL brand (the invite page, before anyone is signed in)
 *   3. the signed-in org's branding, when the server says it is `active`
 *   4. for a client viewer with no active branding: the agency's NAME only
 *
 * Scoped to app routes: the public marketing site, pricing and legal pages are
 * always ours, even for a signed-in agency browsing them.
 */
import {
  createContext, useContext, useEffect, useMemo, useState, type ReactNode,
} from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import type { OrgBranding } from '../lib/api';
import { accentCss, derivePalette, isValidAccent } from '../lib/branding';

const STYLE_ID = 'org-brand-accent';
const BRANDED_ROUTES = ['/dashboard', '/agency', '/invite'];

export interface ActiveBrand {
  name: string;
  logoUrl: string | null;
}

interface BrandCtx {
  /** The brand to render in place of OPSYRA, or null for our own look. */
  brand: ActiveBrand | null;
  setPreviewAccent: (hex: string | null) => void;
  setExternalBrand: (b: OrgBranding | null) => void;
}

const BrandContext = createContext<BrandCtx>({
  brand: null,
  setPreviewAccent: () => {},
  setExternalBrand: () => {},
});

export function useBrand(): BrandCtx {
  return useContext(BrandContext);
}

export function BrandThemeProvider({ children }: { children: ReactNode }) {
  const { org } = useAuth();
  const { pathname } = useLocation();
  const [previewAccent, setPreviewAccent] = useState<string | null>(null);
  const [externalBrand, setExternalBrand] = useState<OrgBranding | null>(null);

  const onBrandedRoute = BRANDED_ROUTES.some(r => pathname === r || pathname.startsWith(`${r}/`));
  const source: OrgBranding | null = !onBrandedRoute
    ? null
    : externalBrand?.active
      ? externalBrand
      : org?.branding?.active ? org.branding : null;

  // A client viewer NEVER sees OPSYRA marks (build plan §8), even if their
  // agency has not set up branding yet — the portal is the agency's product.
  // They get the agency's name with no logo and our stock accent.
  const portalFallback = onBrandedRoute && !source && org?.role === 'client_viewer';

  const accent = onBrandedRoute
    ? (previewAccent ?? source?.accent_hex ?? null)
    : null;

  // Apply / remove the accent override.
  useEffect(() => {
    const root = document.documentElement;
    const existing = document.getElementById(STYLE_ID);
    if (!accent || !isValidAccent(accent)) {
      existing?.remove();
      root.removeAttribute('data-org-brand');
      return;
    }
    const el = existing ?? Object.assign(document.createElement('style'), { id: STYLE_ID });
    el.textContent = accentCss(derivePalette(accent));
    if (!existing) document.head.appendChild(el);
    root.setAttribute('data-org-brand', '');
  }, [accent]);

  // The browser tab says the agency's name, not ours.
  const brandName = source?.name ?? (portalFallback ? org?.name ?? null : null);
  useEffect(() => {
    if (!brandName) return;
    const previous = document.title;
    document.title = brandName;
    return () => { document.title = previous; };
  }, [brandName]);

  const brand = useMemo<ActiveBrand | null>(() => {
    if (source) return { name: source.name || org?.name || '', logoUrl: source.logo_url };
    if (portalFallback) return { name: org?.name || '', logoUrl: null };
    return null;
  }, [source?.name, source?.logo_url, org?.name, portalFallback]);  // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo(
    () => ({ brand, setPreviewAccent, setExternalBrand }),
    [brand],
  );

  return <BrandContext.Provider value={value}>{children}</BrandContext.Provider>;
}
