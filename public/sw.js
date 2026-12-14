const CACHE_NAME = 'ossmanager-v4';
const PRECACHE_ASSETS = [
  '/manifest.json',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/icon.svg',
  '/favicon.ico'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        PRECACHE_ASSETS.map((asset) =>
          cache.add(asset).catch((err) => console.warn('[PWA SW] Precache skipped for:', asset, err))
        )
      );
    })
  );
});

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
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  let reqUrl;
  try {
    reqUrl = new URL(event.request.url);
  } catch {
    return;
  }

  // Never intercept cross-origin requests (Firestore, Firebase Auth, Google APIs, Fonts)
  if (reqUrl.origin !== self.location.origin) return;

  // Never intercept API routes or Vite dev server internals
  if (
    reqUrl.pathname.startsWith('/api/') ||
    reqUrl.pathname.startsWith('/@') ||
    reqUrl.pathname.startsWith('/src/') ||
    reqUrl.pathname.startsWith('/node_modules/') ||
    reqUrl.pathname.startsWith('/dev-dist/')
  ) {
    return;
  }

  // For HTML navigation requests, try network first then fallback to cached root
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(async () => {
        const cached = await caches.match('/index.html');
        return cached || Response.error();
      })
    );
    return;
  }

  // Cache-first only for static images and bundled assets
  const isStaticAsset =
    reqUrl.pathname.endsWith('.png') ||
    reqUrl.pathname.endsWith('.svg') ||
    reqUrl.pathname.endsWith('.jpg') ||
    reqUrl.pathname.endsWith('.jpeg') ||
    reqUrl.pathname.endsWith('.webp') ||
    reqUrl.pathname.startsWith('/assets/');

  if (!isStaticAsset) return;

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }
      return fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const responseToCache = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache);
            });
          }
          return response;
        })
        .catch(async () => {
          if (event.request.destination === 'image') {
            const fallbackImg = await caches.match('/pwa-192x192.png');
            if (fallbackImg) return fallbackImg;
          }
          return Response.error();
        });
    })
  );
});
