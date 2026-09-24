/**
 * <Seo /> — keeps <head> correct after a client-side route change.
 *
 * The prerendered HTML already carries the right tags on first load, so this
 * exists for in-app navigation: without it, clicking from / to /pricing would
 * leave the homepage's title and canonical in place, and anyone sharing the URL
 * from that state would share the wrong card.
 *
 * Pages pass nothing — the path is read from the router and matched against
 * seoRoutes, so metadata lives in one registry rather than in each component.
 */
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { seoFor } from '../lib/seoRoutes';
import { applyHead } from '../lib/seoHead';
import type { SeoMeta } from '../lib/seo';

interface SeoProps {
  /** Override the looked-up entry (used by pages built from dynamic data). */
  meta?: SeoMeta;
}

export function Seo({ meta }: SeoProps) {
  const { pathname } = useLocation();

  useEffect(() => {
    const resolved = meta ?? seoFor(pathname);
    if (resolved) applyHead(resolved);
  }, [meta, pathname]);

  return null;
}
