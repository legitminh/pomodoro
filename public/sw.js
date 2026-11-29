// Shows the timer's notifications and brings the tab back when one is clicked.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
    const page = windows.find((w) => new URL(w.url).pathname.startsWith(new URL(self.registration.scope).pathname));
    return page ? page.focus() : self.clients.openWindow(self.registration.scope);
  }));
});
