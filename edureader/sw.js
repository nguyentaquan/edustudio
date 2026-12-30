const CACHE_NAME = 'edureader-v1.2.0';
const ASSETS = [
  '/edureader',
  '/edureader/css/style.css?v=20261231d',
  '/edureader/js/storage.js?v=20261231d',
  '/edureader/js/readers.js?v=20261231d',
  '/edureader/js/app.js?v=20261231d',
  '/edureader/vendor/pdf.min.js',
  '/edureader/vendor/pdf.worker.min.js',
  '/edureader/vendor/jszip.min.js',
  '/edureader/vendor/docx-preview.min.js',
  '/edureader/vendor/xlsx.full.min.js',
  '/edureader/manifest.webmanifest',
  '/edureader/icons/icon-192.png',
  '/edureader/icons/icon-512.png'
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
          .filter((k) => k.startsWith('edureader-') && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || !url.pathname.startsWith('/edureader')) return;

  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request).catch(() => caches.match('/edureader'))
    );
    return;
  }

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
