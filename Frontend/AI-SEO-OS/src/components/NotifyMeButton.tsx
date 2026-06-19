/**
 * "Notify me when it's ready" opt-in, shown in the onboarding loader.
 *
 * Analysis takes several minutes, so we offer to push a browser notification the
 * moment it finishes — the user can close the tab and walk away. Declining (or
 * an unsupported browser) is fine: the backend always emails on completion too,
 * so this is purely an upgrade. The permission prompt fires on click (a user
 * gesture) for the best acceptance rate and to satisfy browser gesture rules.
 */

import { useState } from 'react';
import { enablePushNotifications, isPushSupported } from '../lib/push';

type State = 'idle' | 'working' | 'enabled' | 'denied' | 'error' | 'hidden';

const GREEN = '#00d97e';

export function NotifyMeButton() {
  const [state, setState] = useState<State>(() => (isPushSupported() ? 'idle' : 'hidden'));

  if (state === 'hidden') return null;

  const onClick = async () => {
    setState('working');
    const result = await enablePushNotifications();
    if (result === 'enabled') setState('enabled');
    else if (result === 'denied') setState('denied');
    else if (result === 'unsupported' || result === 'disabled') setState('hidden');
    else setState('error');
  };

  if (state === 'enabled') {
    return (
      <span style={{
        display: 'inline-flex', alignItems: 'center', gap: 7,
        fontSize: 12.5, fontWeight: 600, color: GREEN,
      }}>
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
          <path d="M2.5 7.5L6 11l5.5-7" stroke={GREEN} strokeWidth="1.6"
                strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        We'll notify you the moment it's ready — you can close this tab.
      </span>
    );
  }

  if (state === 'denied') {
    return (
      <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.55)' }}>
        Notifications are blocked in your browser — no problem, we'll email you when it's done.
      </span>
    );
  }

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <button
        onClick={onClick}
        disabled={state === 'working'}
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 7,
          padding: '7px 14px', fontSize: 12.5, fontWeight: 700,
          color: GREEN, backgroundColor: 'rgba(0,217,126,0.1)',
          border: '1px solid rgba(0,217,126,0.35)', borderRadius: 8,
          cursor: state === 'working' ? 'default' : 'pointer',
          opacity: state === 'working' ? 0.7 : 1,
          transition: 'background-color 0.15s, border-color 0.15s',
        }}
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
          <path d="M7 1.5a3 3 0 0 0-3 3v2.2c0 .4-.16.78-.44 1.06L2.5 10.8h9l-1.06-1.04A1.5 1.5 0 0 1 10 8.7V4.5a3 3 0 0 0-3-3Z"
                stroke={GREEN} strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M5.6 11.2a1.5 1.5 0 0 0 2.8 0" stroke={GREEN} strokeWidth="1.2" strokeLinecap="round" />
        </svg>
        {state === 'working' ? 'Enabling…' : "Notify me when it's ready"}
      </button>
      {state === 'error' && (
        <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.5)' }}>
          Couldn't enable notifications — we'll email you instead.
        </span>
      )}
    </span>
  );
}
