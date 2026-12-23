const CACHE_NAME = 'edusketch-v1.1.2';
const ASSETS = [
  '/edusketch',
  '/edusketch/css/style.css?v=20261223',
  '/edusketch/js/geometry-engine.js?v=20261223',
  '/edusketch/js/ai-refiner.js?v=20261223',
  '/edusketch/js/app.js?v=20261223',
  '/edusketch/manifest.webmanifest',
  '/edusketch/icons/icon-192.png',
  '/edusketch/icons/icon-512.png',
  '/edusketch/icons/icon-192.svg',
  '/edusketch/icons/icon-512.svg'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      for (const asset of ASSETS) {
        try {
          const resp = await fetch(asset, { cache: 'no-cache' });
          if (resp && resp.status === 200 && !resp.redirected) {
            await cache.put(asset, resp);
          }
        } catch (_) {}
      }
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('edusketch-') && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || !url.pathname.startsWith('/edusketch')) return;

  // Navigation requests: always network-first, never serve a redirected cached response (prevents Chrome ERR_FAILED)
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request).catch(() => caches.match('/edusketch'))
    );
    return;
  }

  // Static assets: cache-first with safe non-redirected background refresh
  e.respondWith(
    caches.match(e.request).then((cached) => {
      const networkFetch = fetch(e.request).then((resp) => {
        if (resp && resp.status === 200 && !resp.redirected) {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(e.request, clone));
        }
        return resp;
      }).catch(() => cached);
      return (cached && !cached.redirected) ? cached : networkFetch;
    })
  );
});
