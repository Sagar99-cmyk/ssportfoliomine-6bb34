// Service Worker for Sagar Singh Portfolio & Real-Time Admin PWA
const CACHE_NAME = 'sagar-portfolio-v2';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/profile2.png',
  '/red-welcome-bg.jpg',
];

// Install: pre-cache core assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('[SW] Pre-cache warning:', err);
      });
    })
  );
  self.skipWaiting();
});

// Activate: clean up older cache versions
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// Fetch: network-first for API requests, cache-first for fonts/images
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Never cache API or SSE streaming requests
  if (url.pathname.startsWith('/api') || url.pathname.includes('/notifications/stream')) {
    return;
  }

  // Cache static assets (images, fonts, stylesheets)
  if (
    url.pathname.match(/\.(png|jpg|jpeg|svg|webp|gif|woff2|woff|ttf|css)$/i) ||
    url.hostname.includes('fonts.googleapis.com') ||
    url.hostname.includes('fonts.gstatic.com')
  ) {
    event.respondWith(
      caches.match(event.request).then((cachedResponse) => {
        if (cachedResponse) return cachedResponse;
        return fetch(event.request).then((networkResponse) => {
          const ct = networkResponse?.headers?.get('content-type') || '';
          if (networkResponse && networkResponse.status === 200 && !ct.includes('text/html')) {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache);
            });
          }
          return networkResponse;
        });
      })
    );
    return;
  }
});

// Mobile Push / Notification Click Handler
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow('/');
      }
    })
  );
});

