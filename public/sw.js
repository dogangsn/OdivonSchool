/* OdivonSchool – uygulama kabuğu service worker'ı (PWA).
 *
 * - Sayfa istekleri: önce ağ; ağ yoksa son başarılı index.html (çevrimdışı açılış).
 * - Hash'li paketler (main-XXXX.js, styles-XXXX.css), ikonlar, fontlar: önbellekten.
 * - Defter JSON'ları: önce önbellek, arka planda yenile.
 * - version.json, Firebase/Google istekleri ve başka sitelere giden her şey: hiç dokunulmaz.
 * Yeni sürümde AppVersionService sayfayı yeniler; burada eski önbellekler temizlenir.
 */
const SHELL = 'odivon-shell-v1';
const ASSETS = 'odivon-assets-v1';
const KEEP = [SHELL, ASSETS];
const MAX_ASSETS = 150;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL).then((c) => c.addAll(['/index.html', '/manifest.webmanifest', '/icon-192.png'])).catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => !KEEP.includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

function isHashedAsset(path) {
  return /-[A-Z0-9]{8,}\.(js|css)$/i.test(path) || /\.(woff2?|ttf|png|svg|jpg|jpeg|webp|ico)$/i.test(path);
}

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/version.json' || url.pathname.startsWith('/__/') || url.pathname.startsWith('/api/') || url.pathname === '/sw.js' || url.pathname.startsWith('/firebase-messaging-sw')) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL).then((c) => c.put('/index.html', copy));
          }
          return res;
        })
        .catch(async () => (await caches.match('/index.html')) || Response.error())
    );
    return;
  }

  if (url.pathname.startsWith('/defter/')) {
    event.respondWith(
      caches.open(ASSETS).then(async (cache) => {
        const cached = await cache.match(req);
        const network = fetch(req)
          .then((res) => {
            if (res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => cached);
        return cached || network;
      })
    );
    return;
  }

  if (isHashedAsset(url.pathname)) {
    event.respondWith(
      caches.open(ASSETS).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const res = await fetch(req);
        if (res.ok) {
          cache.put(req, res.clone());
          trim(ASSETS, MAX_ASSETS);
        }
        return res;
      })
    );
  }
});
