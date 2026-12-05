# ADR-0003 — CSP por rutas y SRI para tesseract.js servido desde jsDelivr

- **Estado:** Aceptada
- **Fecha:** 2026-12-05
- **Tarea:** #8 (parte A)
- **Decide:** Tomás

## Contexto
La página cargaba `tesseract.min.js` desde jsDelivr sin `integrity` ni CSP (`scanner.js`). Ese script corre en el hilo principal, con acceso al DOM, a `localStorage` y a `window.Capacitor` (Filesystem y Share, ADR-0002). Tesseract además pide por su cuenta, dentro de un worker `blob:`, `worker.min.js` y el núcleo WASM (`tesseract.js-core`, ≈4 MB, `importScripts`, que no admite `integrity`), y los idiomas (`@tesseract.js-data`). El worker hereda la CSP del documento. El service worker guarda todo en `ocr-tesseract-5.1.1`.

## Decisión
- `<meta http-equiv="Content-Security-Policy">` en `src/index.html` con **fuentes por ruta exacta**: solo las tres rutas de tesseract en `script-src` y `…/@tesseract.js-data/` en `connect-src`; nunca el host `cdn.jsdelivr.net` entero (serviría cualquier paquete npm). Lleva `'wasm-unsafe-eval'` para compilar el núcleo, y `data:` en `connect-src` porque el núcleo hace `fetch` de su WASM embebido.
- SRI sha384 de `tesseract.min.js` (`TESSERACT_SRI`, `src/js/scanner.js`) y `crossOrigin = 'anonymous'`.
- Salvaguarda en `src/sw.js`: un acierto de caché `opaque` no se sirve a una petición que no sea `no-cors`; se va a la red, que guarda la respuesta CORS. Sin esto, un perfil que ya había cacheado el script como opaco (sin `crossorigin`) fallaba sin conexión tras actualizar.
- `tests/csp.test.js` fija la CSP exacta, prohíbe `'unsafe-inline'`, `'unsafe-eval'`, `https:`, `*` y hosts sin ruta, y exige que la versión de tesseract coincida en `scanner.js`, la CSP y `CACHE_OCR`.

## Opciones consideradas
| Opción | A favor | En contra |
|---|---|---|
| **SRI del script principal + CSP por rutas** | Un `<meta>` y dos líneas de JS; sin binarios en el repo ni en el APK | Worker y núcleo sin integridad; exige `'wasm-unsafe-eval'` |
| Autoalojar tesseract en `src/vendor/` | Integridad de todo el código vía git; OCR sin conexión también en el APK | ≈8 MB vendorizados en el repo y en cada APK; hay que pasar `workerPath`/`corePath`; actualizar es manual |
| SRI propio para worker y núcleo (`fetch` con `integrity` y pasar `blob:`) | Integridad total | `corePath` debe acabar en `js`; obliga a `blob:` en `script-src`, que debilita la CSP; frágil entre versiones |
| CSP con `https://cdn.jsdelivr.net` a secas | Más simple | Admite cualquier paquete de jsDelivr: casi no protege |
| `'unsafe-eval'` en vez de `'wasm-unsafe-eval'` | Funciona en WebView < 97 | Reabre `eval()` en la página |

## Consecuencias
- **La CSP por rutas es defensa en profundidad, no una frontera.** CSP ignora la ruta tras una redirección y compara rutas ya decodificadas; solo vale mientras jsDelivr no redirija desde esos prefijos ni resuelva `..`/`%2F` fuera del paquete. Medido el 2026-12-05: esas formas devuelven 403 y las URL usadas, 200 sin redirección. Importa solo si ya hay una inyección de script.
- **Worker y núcleo siguen sin integridad**, y se guardan como `opaque` (peticiones `no-cors` de `importScripts`). Corren en un worker sin DOM, `localStorage` ni `Capacitor`, con la red limitada por la CSP heredada. Riesgo preexistente: una respuesta opaca con error del CDN se cachea (`sw.js`) hasta la siguiente revalidación con red.
- **Requisito: Chrome/WebView ≥ 97** (`'wasm-unsafe-eval'`). En uno anterior el OCR se cuelga sin aviso visible; el resto de la app funciona.
- El SRI protege también la ruta cacheada: con una entrada alterada en `ocr-tesseract-5.1.1` y sin red, Chrome rechaza el script. Al ser el SW *stale-while-revalidate*, el primer escaneo tras una caché alterada falla **una vez** («Necesitas internet…») mientras la revalidación en línea la sustituye por la buena; el siguiente funciona.
- Si el hash no coincide, el script se bloquea y el SW no guarda la respuesta: falla cerrado.
- **Subir tesseract.js** exige cambiar a la vez: `TESSERACT_URL` y `TESSERACT_SRI` (`scanner.js`), las tres rutas de la CSP (`index.html`), y `CACHE_OCR` y `OCR_URL` (`sw.js`). Hash: `curl -s <TESSERACT_URL> | openssl dgst -sha384 -binary | openssl base64 -A`, con prefijo `sha384-`. `tests/csp.test.js` avisa de las discrepancias de versión y de CSP.
- No verificado: la CSP dentro del WebView de Capacitor (`https://localhost` = `'self'`), el puente inyectado por Capacitor y el requisito de versión en un móvil real. El SW no se registra en el APK.
- Revisar si jsDelivr cambia su comportamiento de redirección, o si se decide autoalojar para tener integridad total.
