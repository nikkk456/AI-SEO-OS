/**
 * ScreenshotGuard — TEMPORARY site-wide screenshot deterrent.
 *
 * Controlled by the admin toggle (Redis-backed flag, read via
 * GET /api/v1/screenshot-ban). When the flag is ON it applies best-effort
 * anti-screenshot measures; when OFF it renders nothing and adds no listeners.
 *
 * Note: no web app can truly *prevent* OS-level screenshots. These are the
 * standard deterrents content sites use:
 *   1. Black out the page whenever it loses focus / is hidden (kills app-switcher
 *      previews, alt-tab grabs, and most screen-recorder captures).
 *   2. On PrintScreen, flash a blackout and wipe the clipboard.
 *
 * Admin routes are exempt so operators can keep working with the ban enabled.
 */
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { getScreenshotBanEnabled } from '../lib/api';

const POLL_MS = 15000;

export function ScreenshotGuard() {
  const location = useLocation();
  const onAdminRoute = location.pathname.startsWith('/admin');

  const [enabled, setEnabled] = useState(false);
  const [blackout, setBlackout] = useState(false);

  // Poll the flag so toggling in the admin panel takes effect without a reload.
  useEffect(() => {
    if (onAdminRoute) { setEnabled(false); return; }
    let cancelled = false;
    const check = async () => {
      const on = await getScreenshotBanEnabled();
      if (!cancelled) setEnabled(on);
    };
    check();
    const id = window.setInterval(check, POLL_MS);
    const onVis = () => { if (!document.hidden) check(); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [onAdminRoute]);

  // Attach the deterrents only while the ban is active.
  useEffect(() => {
    if (!enabled) { setBlackout(false); return; }

    const hide = () => setBlackout(true);
    const show = () => setBlackout(false);
    const onVisibility = () => (document.hidden ? hide() : show());

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen' || e.code === 'PrintScreen') {
        // Best-effort: wipe whatever the OS just put on the clipboard.
        navigator.clipboard?.writeText('').catch(() => {});
        setBlackout(true);
        window.setTimeout(() => {
          if (!document.hidden) setBlackout(false);
        }, 1200);
      }
    };

    window.addEventListener('blur', hide);
    window.addEventListener('focus', show);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('keyup', onKey);
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('blur', hide);
      window.removeEventListener('focus', show);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('keydown', onKey);
    };
  }, [enabled]);

  if (!enabled || !blackout) return null;

  return (
    <div
      aria-hidden
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2147483647, // max — sits above everything, incl. modals/drawers
        background: '#000',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#94a3b8',
        fontSize: 14,
        fontFamily: 'system-ui, sans-serif',
        userSelect: 'none',
        textAlign: 'center',
        padding: 24,
      }}
    >
      Screenshots are disabled on this site.
    </div>
  );
}
