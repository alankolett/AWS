// AWS SBG Attendance Scanner Service Worker (Network-First with Offline Cache Fallback)
const CACHE_NAME = 'aws-sbg-scanner-v5';
const ASSETS_TO_CACHE = [
  '/ops/scanner',
  '/manifest.json',
  '/aws.svg',
  'https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS_TO_CACHE).catch((err) => {
        console.warn('SW asset pre-cache partial warning:', err);
      });
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            console.log('Purging legacy service worker cache:', key);
            return caches.delete(key);
          }
        })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  // Only handle GET requests
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // CRITICAL: NEVER intercept Next.js internal static assets, chunks, HMR, or API routes
  if (url.pathname.startsWith('/_next/') || url.pathname.startsWith('/api/')) {
    return;
  }

  // Only handle requests strictly relevant to the offline scanner PWA
  const isScannerRoute = url.pathname.startsWith('/ops/scanner');
  const isScannerAsset =
    url.pathname === '/manifest.json' ||
    url.pathname === '/aws.svg' ||
    url.hostname.includes('unpkg.com');

  if (!isScannerRoute && !isScannerAsset) {
    return;
  }

  const isNavigation = event.request.mode === 'navigate' || isScannerRoute;

  // Strategy 1: Network-First for HTML and Pages (Always fresh online; offline fallback)
  if (isNavigation) {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, clone);
            });
          }
          return networkResponse;
        })
        .catch(async () => {
          // Network failed: Serve cached scanner page for offline venue operation
          const cached = await caches.match('/ops/scanner');
          if (cached) return cached;
          return caches.match(event.request);
        })
    );
    return;
  }

  // Strategy 2: Stale-While-Revalidate for JS/CSS/CDN assets
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchPromise = fetch(event.request)
        .then((networkResponse) => {
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            (url.pathname.endsWith('.js') ||
              url.pathname.endsWith('.css') ||
              url.pathname.endsWith('.svg') ||
              url.hostname.includes('unpkg.com'))
          ) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, clone);
            });
          }
          return networkResponse;
        })
        .catch(() => cachedResponse);

      return cachedResponse || fetchPromise;
    })
  );
});
