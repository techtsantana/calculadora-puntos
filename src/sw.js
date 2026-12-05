// Service worker: la app funciona sin conexión. Sube VERSION en cada cambio para forzar la actualización
// (el workflow de CI la sustituye automáticamente por el hash del commit).
const VERSION = 'dev';
const CACHE = 'puntos-' + VERSION;
// El motor OCR y sus idiomas van en una caché aparte que NO cambia con VERSION: así sobreviven a cada
// despliegue y el escáner sigue funcionando sin conexión tras actualizar la app. Súbela junto con
// TESSERACT_URL y TESSERACT_SRI en js/scanner.js, OCR_URL y la CSP de index.html (la versión de
// tesseract.js fija también la del núcleo WASM).
const CACHE_OCR = 'ocr-tesseract-5.1.1';
const APP = [
  './', 'index.html', 'css/styles.css', 'manifest.webmanifest',
  'js/app.js', 'js/calc.js', 'js/label-parser.js', 'js/scanner.js', 'js/idiomas.js', 'js/preprocesado.js',
  'js/historico.js', 'js/grafica.js', 'js/vista-historial.js', 'js/copia.js', 'js/vista-copia.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'
];
// Solo lo que pide tesseract.js 5.1.1 al CDN: su script, su worker, su núcleo WASM y los modelos de idioma.
const OCR_URL = new RegExp('^https://cdn\\.jsdelivr\\.net/npm/(?:'
  + 'tesseract\\.js@v?5\\.1\\.1/dist/'
  + '|tesseract\\.js-core@v5\\.1\\.1/'
  + '|@tesseract\\.js-data/[a-z_]+/4\\.0\\.0_best_int/[a-z_]+\\.traineddata\\.gz$)');
const esOCR = href => OCR_URL.test(href);

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(APP)).then(() => self.skipWaiting()));
});

/** Copia a CACHE_OCR lo que sea del OCR en una caché vieja de la app (lo que ya esté, no se pisa). */
async function rescatarOCR(nombre, ocr) {
  const vieja = await caches.open(nombre);
  for (const req of await vieja.keys()) {
    if (!esOCR(req.url)) continue;
    try {
      if (await ocr.match(req)) continue;
      const res = await vieja.match(req);
      if (res) await ocr.put(req, res);
    } catch { /* si una entrada no se puede copiar, se volverá a descargar con red */ }
  }
}

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const ocr = await caches.open(CACHE_OCR);
    for (const k of await caches.keys()) {
      if (k.startsWith('puntos-') && k !== CACHE) {
        await rescatarOCR(k, ocr).catch(() => {});
        await caches.delete(k);
      } else if (k.startsWith('ocr-') && k !== CACHE_OCR) {
        await caches.delete(k);
      }
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const ocr = esOCR(url.href);
  if (url.origin !== location.origin && !ocr) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: url.origin === location.origin }).then(cacheado => {
      // Una opaca (guardada por un <script> sin crossorigin) no vale para una petición CORS, como la
      // de tesseract.min.js con SRI: se va a la red y se guarda la respuesta CORS nueva.
      const hit = cacheado && cacheado.type === 'opaque' && req.mode !== 'no-cors' ? undefined : cacheado;
      const red = fetch(req).then(res => {
        if (res.ok || res.type === 'opaque') { const copia = res.clone(); caches.open(ocr ? CACHE_OCR : CACHE).then(c => c.put(req, copia)); }
        return res;
      });
      return hit ? (e.waitUntil(red.catch(() => {})), hit) : red;
    })
  );
});
