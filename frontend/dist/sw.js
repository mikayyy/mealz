
const CACHE = 'mealz-react-shell-5407a325dcbc';
const ROOT = self.registration.scope;
const INDEX = new URL('index.html', ROOT).href;
const ASSETS = ["assets/index-DCXLTnb1.js","assets/dist-KkiKt_7o.js","assets/index-CfWfcxRo.css"].map(path => new URL(path, ROOT).href);
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll([INDEX, ...ASSETS])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('mealz-react-shell-') && key !== CACHE).slice(0, -1).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate' && (request.url.split('#')[0] === ROOT || request.url.split('#')[0] === INDEX)) {
    event.respondWith(fetch(request).then(response => {
      if (response.ok) { const copy = response.clone(); event.waitUntil(caches.open(CACHE).then(cache => cache.put(INDEX, copy))); }
      return response;
    }).catch(() => caches.match(INDEX)));
  } else if (ASSETS.includes(request.url)) {
    event.respondWith(caches.match(request.url, { ignoreVary: true }).then(cached => cached || fetch(request)));
  }
});
