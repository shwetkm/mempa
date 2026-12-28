// Shows "your page is ready" when Mempa rings someone's phone, and opens that page. It stores nothing.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  const { title = 'Mempa', body = '', bookId = '' } = event.data ? event.data.json() : {};
  event.waitUntil(
    (async () => {
      // A Mempa tab that is already open brings up the page itself, without waiting for its next check.
      for (const tab of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) tab.postMessage({ type: 'mempa-phone-ringing' });
      await self.registration.showNotification(title, { body, tag: 'mempa-page', renotify: true, requireInteraction: true, icon: 'brand/mempa-192.png', data: { bookId } });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { bookId } = event.notification.data || {};
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (open) {
        open.postMessage({ type: 'mempa-read-now', bookId });
        return open.focus();
      }
      return self.clients.openWindow(`${self.registration.scope}#/now/${encodeURIComponent(bookId)}`);
    })(),
  );
});
