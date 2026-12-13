// Service worker: app werkt offline. Eigen bestanden: eerst netwerk (max 3 s), anders cache.
// Verhoog CACHE bij elke nieuwe versie, zodat telefoons de nieuwe bestanden ophalen.
const CACHE = 'fitdagboek-v33';
const ASSETS = [
  './', './index.html', './css/app.css', './manifest.webmanifest',
  './js/app.js', './js/store.js', './js/db.js', './js/analysis.js', './js/constants.js',
  './js/off.js', './js/macros.js', './js/score.js', './js/icons.js', './js/plan.js', './js/onboarding.js', './js/recipes.js', './js/supplements.js', './js/storagecheck.js', './js/scanner.js', './js/vault.js', './js/camera.js', './js/vendor/html5-qrcode.min.js',
  './img/dagboek.jpg', './img/macros.jpg', './img/inzicht.jpg', './img/fotos.jpg', './img/kluis.jpg',
  './img/leeg-dagboek.jpg', './img/leeg-inzicht.jpg', './img/motivatie-1.jpg', './img/motivatie-2.jpg', './img/motivatie-3.jpg',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

function timeout(ms) {
  return new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms));
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === location.origin) {
    e.respondWith(
      Promise.race([fetch(req), timeout(3000)])
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('./index.html')))
    );
    return;
  }

  // Lettertypen: uit cache, op de achtergrond verversen.
  if (url.host === 'fonts.googleapis.com' || url.host === 'fonts.gstatic.com') {
    e.respondWith(
      caches.open(CACHE).then(async (c) => {
        const hit = await c.match(req);
        const net = fetch(req).then((res) => { if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; }).catch(() => hit);
        return hit || net;
      })
    );
  }
  // Al het andere (bijv. straks Open Food Facts) gaat direct naar het netwerk.
});
