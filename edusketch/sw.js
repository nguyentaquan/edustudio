const CACHE_NAME = 'edusketch-v1.1.1';
const ASSETS = [
  '/edusketch/',
  '/edusketch/index.html',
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
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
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
  e.respondWith(
    caches.match(e.request).then((cached) => {
      const networkFetch = fetch(e.request).then((resp) => {
        if (resp && resp.status === 200) {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(e.request, clone));
        }
        return resp;
      }).catch(() => cached);
      return cached || networkFetch;
    })
  );
});
