/**
 * PromoBanner — the site-wide promotional FOMO card.
 *
 * Reads the currently-live banner from GET /api/v1/active-offer (admin-managed),
 * renders a dismissible floating card pinned to the bottom-right with a live
 * countdown to `ends_at`, and links to signup with the coupon pre-filled
 * (?coupon=CODE). Self-hides on the dashboard and admin routes, when no banner is
 * live, or once dismissed.
 *
 * Dismissal is keyed by the banner id with a re-show cooldown (see COOLDOWN_MS):
 * closing it hides the card for that window, after which it returns. Publishing a
 * new banner (new id) always shows again. A floating card touches no nav layout.
 */
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { getActiveOffer, type ActiveOffer } from '../lib/api';

const DISMISS_KEY = 'aiseo_promo_dismissed';
/** How long a dismissal sticks before the card is allowed to reappear. */
const COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000; // 3 days

/** True if `id` was dismissed within the cooldown window. */
function isDismissed(id: string | undefined): boolean {
  if (!id) return false;
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const { id: storedId, at } = JSON.parse(raw) as { id: string; at: number };
    return storedId === id && Date.now() - at < COOLDOWN_MS;
  } catch {
    return false;
  }
}

/** Remaining time to `target` as a compact d/h/m/s breakdown, or null if past. */
function remaining(target: string): { d: number; h: number; m: number; s: number } | null {
  const ms = new Date(target).getTime() - Date.now();
  if (isNaN(ms) || ms <= 0) return null;
  const s = Math.floor(ms / 1000);
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

function Segment({ value, unit, last }: { value: number; unit: string; last?: boolean }) {
  return (
    <>
      <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', minWidth: 20 }}>
        <span style={{ fontSize: 13, fontWeight: 700, fontFamily: 'ui-monospace, monospace', lineHeight: 1, color: 'var(--text-strong)' }}>
          {String(value).padStart(2, '0')}
        </span>
        <span style={{ fontSize: 7.5, opacity: 0.55, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>{unit}</span>
      </span>
      {!last && <span style={{ fontSize: 12, fontWeight: 700, opacity: 0.35, color: 'var(--text-muted)', marginTop: -5 }}>:</span>}
    </>
  );
}

export function PromoBanner() {
  const location = useLocation();
  const navigate = useNavigate();
  const [offer, setOffer] = useState<ActiveOffer | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [tick, setTick] = useState(0);

  // Hide on app-internal surfaces — the banner is a marketing/funnel element.
  const hiddenRoute = location.pathname.startsWith('/dashboard') || location.pathname.startsWith('/admin');

  useEffect(() => {
    if (hiddenRoute) return;
    getActiveOffer().then(o => {
      if (o.enabled) {
        setOffer(o);
        setDismissed(isDismissed(o.id));
      }
    });
  }, [hiddenRoute]);

  // 1s heartbeat for the countdown (only while a banner with an end date shows).
  useEffect(() => {
    if (!offer?.ends_at) return;
    const t = setInterval(() => setTick(x => x + 1), 1000);
    return () => clearInterval(t);
  }, [offer?.ends_at]);
  void tick;

  if (hiddenRoute || !offer || !offer.enabled || dismissed) return null;

  const countdown = offer.ends_at ? remaining(offer.ends_at) : null;
  // Offer ended while on the page — stop showing it.
  if (offer.ends_at && !countdown) return null;

  const dismiss = () => {
    if (offer.id) localStorage.setItem(DISMISS_KEY, JSON.stringify({ id: offer.id, at: Date.now() }));
    setDismissed(true);
  };

  const goToOffer = () => {
    if (offer.cta_link) {
      if (/^https?:\/\//.test(offer.cta_link)) window.location.href = offer.cta_link;
      else navigate(offer.cta_link);
    } else {
      navigate(`/auth?${offer.coupon_code ? `coupon=${encodeURIComponent(offer.coupon_code)}` : ''}`);
    }
  };

  return (
    <div style={{
      position: 'fixed', right: 18, bottom: 18, zIndex: 1000,
      width: 'min(300px, calc(100vw - 28px))',
      fontFamily: 'system-ui, sans-serif',
      animation: 'promo-rise .45s cubic-bezier(.16,1,.3,1) both',
    }}>
      <style>{`
        @keyframes promo-rise { from { opacity: 0; transform: translateY(16px) scale(.98); } to { opacity: 1; transform: none; } }
      `}</style>

      <div style={{
        position: 'relative', borderRadius: 14, overflow: 'hidden',
        padding: '14px 14px 13px',
        background: 'linear-gradient(160deg, var(--shell-green-soft) 0%, transparent 55%), var(--surface)',
        border: '1px solid var(--surface-border)',
        boxShadow: '0 14px 36px rgba(0,0,0,0.22)',
      }}>
        {/* Green accent hairline along the top edge. */}
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2, background: 'linear-gradient(90deg, #00d97e, #06b6d4, #8b5cf6)' }} />

        <button onClick={dismiss} aria-label="Dismiss" style={{
          position: 'absolute', top: 10, right: 10,
          width: 23, height: 23, borderRadius: 6, display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: 'var(--shell-surface-soft)', border: '1px solid var(--surface-border)',
          color: 'var(--text-muted)', cursor: 'pointer',
        }}>
          <X size={13} strokeWidth={2.5} />
        </button>

        {/* Eyebrow */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 8 }}>
          {offer.image_url
            ? <img src={offer.image_url} alt="" style={{ height: 20, borderRadius: 5, objectFit: 'cover' }} />
            : <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--shell-green)', boxShadow: '0 0 0 3px var(--shell-green-softer)' }} />}
          <span style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--shell-green)' }}>
            Limited offer
          </span>
        </div>

        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-strong)', lineHeight: 1.25, paddingRight: 22 }}>
          {offer.headline}
        </div>
        {offer.subtext && (
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 5, lineHeight: 1.45 }}>
            {offer.subtext}
          </div>
        )}

        {(offer.coupon_code || countdown) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 11 }}>
            {offer.coupon_code && (
              <span style={{
                fontSize: 11, fontWeight: 700, fontFamily: 'ui-monospace, monospace',
                padding: '4px 9px', borderRadius: 7,
                background: 'var(--shell-green-soft)', color: 'var(--shell-green)',
                border: '1px solid var(--shell-green-softer)', letterSpacing: '0.04em',
              }}>
                {offer.coupon_code}
              </span>
            )}
            {countdown && (
              <span style={{
                display: 'inline-flex', alignItems: 'center', gap: 4,
                padding: '4px 9px', borderRadius: 7,
                background: 'var(--surface-mute)', border: '1px solid var(--surface-border)',
              }}>
                {countdown.d > 0 && <Segment value={countdown.d} unit="d" />}
                <Segment value={countdown.h} unit="h" />
                <Segment value={countdown.m} unit="m" />
                <Segment value={countdown.s} unit="s" last />
              </span>
            )}
          </div>
        )}

        <button
          onClick={goToOffer}
          style={{
            width: '100%', marginTop: 12,
            fontSize: 12.5, fontWeight: 700, padding: '9px 14px', borderRadius: 9, cursor: 'pointer',
            background: 'var(--shell-green)', color: 'var(--on-green)', border: 'none',
            boxShadow: '0 5px 14px var(--shell-green-softer)',
          }}
        >
          {offer.cta_text || 'Claim offer →'}
        </button>
      </div>
    </div>
  );
}
