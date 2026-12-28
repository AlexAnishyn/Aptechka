self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Handle notification click even when Aptechka was completely closed:
// focus existing window or open straight into full-screen alarm screen
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const courseId = data.courseId || '';
  const time = data.time || '';
  const targetUrl = courseId
    ? `/?autostart=1&alarm=${encodeURIComponent(courseId)}&time=${encodeURIComponent(time)}`
    : '/?autostart=1';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.postMessage({
            type: 'APTECHKA_OPEN_ALARM',
            courseId,
            time,
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});
