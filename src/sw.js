// Service worker: la app funciona sin conexión. Sube VERSION en cada cambio para forzar la actualización
// (el workflow de CI la sustituye automáticamente por el hash del commit).
const VERSION = 'dev';
const CACHE = 'puntos-' + VERSION;
const APP = [
  './', 'index.html', 'css/styles.css', 'manifest.webmanifest',
  'js/app.js', 'js/calc.js', 'js/label-parser.js', 'js/scanner.js', 'js/idiomas.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(APP)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.startsWith('puntos-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // El motor OCR y su idioma (CDN) también se guardan tras la primera descarga, para escanear sin conexión.
  const esOCR = /cdn\.jsdelivr\.net|tessdata|tesseract/.test(url.href);
  if (url.origin !== location.origin && !esOCR) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: url.origin === location.origin }).then(hit => {
      const red = fetch(req).then(res => {
        if (res.ok || res.type === 'opaque') { const copia = res.clone(); caches.open(CACHE).then(c => c.put(req, copia)); }
        return res;
      });
      return hit ? (e.waitUntil(red.catch(() => {})), hit) : red;
    })
  );
});
