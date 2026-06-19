/*
 * OPSYRA service worker — Web Push for "your analysis is ready" notifications.
 *
 * Deliberately minimal: it does NOT cache or intercept fetches (no offline/PWA
 * behaviour), so it can't break the app shell. It only listens for push events
 * and notification clicks. Served from the site root as /sw.js so its scope
 * covers the whole app.
 */

self.addEventListener('install', () => {
  // Activate immediately so a freshly registered worker can receive pushes
  // without waiting for all tabs to close.
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (_e) {
    payload = {};
  }

  const title = payload.title || 'OPSYRA';
  const options = {
    body: payload.body || 'Your analysis is ready.',
    icon: '/Logo.png',
    badge: '/favicon.svg',
    tag: payload.tag || 'opsyra-analysis-complete',
    renotify: true,
    data: { url: payload.url || '/dashboard' },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/dashboard';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        // Focus an existing tab if one is open, else open a new one.
        for (const client of clientList) {
          if ('focus' in client) {
            client.focus();
            if ('navigate' in client) {
              try { client.navigate(targetUrl); } catch (_e) { /* cross-origin guard */ }
            }
            return undefined;
          }
        }
        if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
        return undefined;
      })
  );
});
