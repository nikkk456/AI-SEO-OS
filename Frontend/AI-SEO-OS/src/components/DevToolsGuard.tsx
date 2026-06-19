/**
 * DevToolsGuard — TEMPORARY site-wide developer-tools / inspect deterrent.
 *
 * Controlled by the admin toggle (Redis-backed flag, read via
 * GET /api/v1/devtools-ban). When the flag is ON it watches for the browser
 * devtools / inspect panel being opened and blacks out the page while it's
 * detected; when OFF it renders nothing and adds no listeners.
 *
 * Note: no web app can truly *prevent* devtools from opening (the user can
 * always open it from the browser menu). These are best-effort *detections*:
 *   1. Viewport-chrome delta — docked devtools shrinks innerWidth/innerHeight
 *      relative to outerWidth/outerHeight by a large margin.
 *   2. Console-inspection getter — logging an object whose property getter only
 *      fires when devtools renders it (catches undocked / separate windows too).
 * On detection we black out the page, mirroring the screenshot guard.
 *
 * Admin routes are exempt so operators can keep working with the ban enabled.
 */
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { getDevtoolsBanEnabled } from '../lib/api';

const POLL_MS = 15000;   // how often we re-read the admin flag
const DETECT_MS = 800;   // how often we probe for an open devtools panel
const SIZE_THRESHOLD = 160; // px of missing viewport that implies docked devtools

export function DevToolsGuard() {
  const location = useLocation();
  const onAdminRoute = location.pathname.startsWith('/admin');

  const [enabled, setEnabled] = useState(false);
  const [blackout, setBlackout] = useState(false);

  // Poll the flag so toggling in the admin panel takes effect without a reload.
  useEffect(() => {
    if (onAdminRoute) { setEnabled(false); return; }
    let cancelled = false;
    const check = async () => {
      const on = await getDevtoolsBanEnabled();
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

  // Attach the detectors only while the ban is active.
  useEffect(() => {
    if (!enabled) { setBlackout(false); return; }

    // Detection 1: docked devtools enlarges the browser chrome around the page.
    const sizeOpen = () => {
      const w = window.outerWidth - window.innerWidth;
      const h = window.outerHeight - window.innerHeight;
      return w > SIZE_THRESHOLD || h > SIZE_THRESHOLD;
    };

    // Detection 2: a getter that only fires when devtools renders the logged
    // object. Works for undocked / separate-window devtools where size fails.
    let getterFired = false;
    const bait: { id?: unknown } = {};
    Object.defineProperty(bait, 'id', {
      get() { getterFired = true; return ''; },
    });

    const detect = () => {
      getterFired = false;
      // eslint-disable-next-line no-console
      console.log(bait);
      // eslint-disable-next-line no-console
      console.clear();
      setBlackout(sizeOpen() || getterFired);
    };

    // Best-effort: swallow the common open-devtools / view-source shortcuts.
    // (The browser menu still works — by design — and detection handles that.)
    const onKey = (e: KeyboardEvent) => {
      const k = e.key;
      if (
        k === 'F12' ||
        (e.ctrlKey && e.shiftKey && (k === 'I' || k === 'i' || k === 'J' || k === 'j' || k === 'C' || k === 'c')) ||
        (e.ctrlKey && (k === 'U' || k === 'u'))
      ) {
        e.preventDefault();
      }
    };

    detect();
    const id = window.setInterval(detect, DETECT_MS);
    window.addEventListener('keydown', onKey);

    return () => {
      window.clearInterval(id);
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
      Developer tools are disabled on this site. Close the inspect panel to continue.
    </div>
  );
}
