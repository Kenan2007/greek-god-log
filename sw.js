// Service worker: the whole app is cached on first visit, so it opens and logs with no connection.
// Files are served from the cache straight away and refreshed in the background. When a new version
// has been fetched it takes over, and the app reloads itself if it was only just opened.

const CACHE = 'greek-god-log-v2';
const ASSETS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'js/app.js',
  'js/charts.js',
  'js/dates.js',
  'js/db.js',
  'js/logic.js',
  'js/report.js',
  'js/sample.js',
  'js/seed.js',
  'js/state.js',
  'js/timer.js',
  'js/ui.js',
  'js/views/body.js',
  'js/views/checkin.js',
  'js/views/dashboard.js',
  'js/views/report.js',
  'js/views/settings.js',
  'js/views/today.js',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    const fresh = fetch(req)
      .then((res) => {
        if (res.ok) cache.put(req, res.clone());
        return res;
      })
      .catch(() => null);
    if (hit) {
      event.waitUntil(fresh);
      return hit;
    }
    return (await fresh) || (req.mode === 'navigate' ? cache.match('index.html') : Response.error());
  })());
});
