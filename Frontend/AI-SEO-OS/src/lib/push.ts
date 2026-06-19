/**
 * Web Push enablement — register the service worker, ask permission, subscribe,
 * and hand the subscription to the backend.
 *
 * The backend later sends the "your analysis is ready" push from the worker when
 * the pipeline finishes. If the user declines (or the browser doesn't support
 * push), they still get the completion email — so this is purely additive.
 */

import { getVapidPublicKey, savePushSubscription } from './api';

export type PushStatus =
  | 'enabled'        // subscribed successfully
  | 'denied'         // user blocked notifications
  | 'unsupported'    // browser can't do Web Push
  | 'disabled'       // server has no VAPID key configured
  | 'error';         // something failed mid-flow

/** Whether this browser can do Web Push at all. */
export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/** Current notification permission ('default' | 'granted' | 'denied'). */
export function notificationPermission(): NotificationPermission | 'unsupported' {
  if (!isPushSupported()) return 'unsupported';
  return Notification.permission;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  // Back the view with an explicit ArrayBuffer (not the generic ArrayBufferLike,
  // which includes SharedArrayBuffer) so it satisfies BufferSource for
  // PushManager.subscribe's `applicationServerKey` under TS 6's generic typed arrays.
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

/**
 * Full opt-in flow: register SW → request permission → subscribe → save to API.
 * Must be called from a user gesture (e.g. a button click) so the browser
 * permission prompt is allowed to appear.
 */
export async function enablePushNotifications(): Promise<PushStatus> {
  if (!isPushSupported()) return 'unsupported';

  // Need the server key before we can subscribe.
  let vapid;
  try {
    vapid = await getVapidPublicKey();
  } catch {
    return 'error';
  }
  if (!vapid.enabled || !vapid.public_key) return 'disabled';

  // Ask the user (no-op if already granted).
  let permission: NotificationPermission;
  try {
    permission = await Notification.requestPermission();
  } catch {
    return 'error';
  }
  if (permission !== 'granted') {
    return permission === 'denied' ? 'denied' : 'error';
  }

  try {
    const registration = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;

    // Reuse an existing subscription if present, else create one.
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapid.public_key),
      });
    }

    const json = subscription.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return 'error';

    await savePushSubscription({
      endpoint: json.endpoint,
      keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      user_agent: navigator.userAgent.slice(0, 255),
    });
    return 'enabled';
  } catch {
    return 'error';
  }
}
