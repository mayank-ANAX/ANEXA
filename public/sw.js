// ANEXA Safe Service Worker
// Caches ONLY public static shell assets and offline fallback page.
// Strictly NEVER caches /api/*, /socket.io/*, mutations, or authenticated responses.

const CACHE_NAME = 'anexa-static-v2';
const STATIC_ASSETS = [
  '/offline.html',
  '/manifest.webmanifest',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never cache API calls, sockets, or requests carrying Authorization headers
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/socket.io/') ||
    req.headers.get('Authorization')
  ) {
    return;
  }

  // Navigation requests: network-first, offline fallback only when unreachable
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => caches.match('/offline.html'))
    );
    return;
  }

  // Public static images/icons/manifest/fonts only
  const isSameOriginStatic =
    url.origin === self.location.origin &&
    (STATIC_ASSETS.includes(url.pathname) ||
      url.pathname.startsWith('/src/assets/images/') ||
      /\.(png|jpg|jpeg|svg|webp|woff2?)$/i.test(url.pathname));

  if (!isSameOriginStatic) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached || Response.error());
    })
  );
});
