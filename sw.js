const CACHE_NAME = 'stardust-store-static-v45-member-notifications-v42';
const CORE_FILES = [
  './',
  './index.html',
  './admin.html',
  './admin.css?v=member-notifications-v42',
  './styles.css?v=member-notifications-v42',
  './app.js?v=member-notifications-v42',
  './assets/favicon.ico',
  './assets/favicon-32.png',
  './assets/icon-180.png',
  './assets/icon-192.png',
  './assets/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(CORE_FILES)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('stardust-store-static-') && key !== CACHE_NAME)
      .map(key => caches.delete(key))
  )));
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Firebase、Firestore 與其他跨來源 API 一律走網路，不放進快取。
  if (url.origin !== self.location.origin || url.pathname.includes('/__/')) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    } catch (error) {
      const versionedCodeAsset = /\.(css|js)$/i.test(url.pathname) && url.searchParams.has('v');
      const cached = await cache.match(request) || (versionedCodeAsset ? null : await cache.match(request, { ignoreSearch: true }));
      if (cached) return cached;
      if (request.mode === 'navigate') {
        const home = await cache.match(new URL('./index.html', self.registration.scope));
        if (home) return home;
      }
      throw error;
    }
  })());
});
