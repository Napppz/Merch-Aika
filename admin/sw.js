// Minimal network-only Service Worker for Admin Nobar Scanner PWA installability.
// Never caches /api/* or dynamic admin HTML so check-in data is always 100% live.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', () => {
  // Intentionally pass through to network without intercepting live API or auth requests.
});
