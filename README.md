# Calculadora de Puntos

Calcula los puntos de un alimento a partir de 4 valores de la etiqueta (kcal, grasas saturadas, azúcares y proteínas), lleva la cuenta del día y **escanea la etiqueta con la cámara**. El OCR (Tesseract) funciona en el propio móvil: la foto no se envía a ningún servidor.

Fórmula (orientativa): `(kcal × 0,0305) + (saturadas × 0,275) + (azúcares × 0,12) − (proteínas × 0,098)`, nunca por debajo de 0.

## Dos formas de tenerla en Android

| | Cómo se instala | Actualizaciones |
|---|---|---|
| **PWA** (recomendada) | Abre la web de GitHub Pages en Chrome → menú ⋮ → *Instalar aplicación* | Automáticas al abrirla |
| **APK** | Descarga `calculadora-puntos.apk` desde *Releases* (o *Actions → Artifacts*) e instálalo permitiendo "orígenes desconocidos" | Instalando el APK nuevo |

Las dos funcionan sin conexión. El escáner necesita internet **la primera vez**, para descargar el motor OCR (tamaño no medido) y el idioma español (~2,1 MB), y otra vez la primera que actives un idioma nuevo. Después queda guardado (ver «Cómo lee el escáner»).

## Historial y Productos

Tres vistas, elegidas por el hash de la URL (`#` Hoy, `#historial`, `#productos`) con la barra «Secciones» de arriba.

- **Historial** (`src/js/vista-historial.js`): calendario mensual (lunes primero) navegable por los últimos 92 días. Cada día con registro muestra sus puntos; si superan el objetivo de ese día lleva «↑», franja roja y se anuncia en su `aria-label`. Al tocar un día se ve su detalle (alimentos, nutrientes y totales, solo lectura: borrar sigue siendo de «Hoy»). Debajo, una gráfica de puntos por día **del mes mostrado** con línea de objetivo y tooltip, y un resumen del mes: media diaria, días dentro del objetivo, media de kcal y de azúcares. Las medias de puntos cuentan solo días con registro; las de kcal y azúcares excluyen los días con alimentos sin nutrientes.
- **Productos**: cada producto de los últimos 92 días con su puntuación de referencia (por 100 g o por ración), nº de veces y última vez, más sus valores de referencia. Se calcula en el momento a partir de los alimentos guardados (`productos` en `src/js/historico.js`), no se guarda aparte, así que se poda a la vez. Dos alimentos son el mismo producto si coinciden nombre (sin distinguir mayúsculas ni espacios de los extremos), modo y los 4 valores. Solo consulta: no recarga productos (eso es #4).
- **Alimentos anteriores a esta versión**: los guardados antes del histórico solo tienen nombre, puntos, cantidad y hora. No tienen nutrientes ni valores de referencia: salen en el calendario y el detalle («Sin detalle nutricional»), no cuentan en las medias de kcal y azúcares y no aparecen en Productos. No se pueden reconstruir.

### Cómo se guarda (`src/js/historico.js`)

Todo vive en `localStorage` del dispositivo; no sale a ninguna red.

| Clave | Contenido |
|---|---|
| `puntos-v2` | El histórico: objetivo actual y, por día (`AAAA-MM-DD`), su objetivo y sus alimentos con kcal, saturadas, azúcares y proteínas ya escaladas a lo consumido, más los valores de referencia, modo y cantidad |
| `puntos-v1` | **Espejo** del día de hoy en el formato antiguo (`{dia, items:[{n,p,d,h}], meta}`). Se escribe en cada guardado para poder volver atrás |
| `puntos-v1-respaldo` | Copia literal de `puntos-v1` tal como estaba antes de la primera migración. Se escribe una vez |
| `puntos-v2-danado` | Copia literal de `puntos-v2` si no se pudo interpretar (JSON roto o versión desconocida); entonces se reconstruye desde `puntos-v1`. Se escribe una vez |

- **Poda**: se conservan 92 días (hoy incluido, `DIAS_HISTORICO`); al cambiar de día se borran los anteriores y los días vacíos.
- **Migración**: al primer arranque se lee `puntos-v1` y su día (de hoy o anterior, si cae en los 92 días) pasa al histórico sin perder nada.
- **Datos leídos como no fiables**: solo se aceptan fechas válidas, números y textos con la forma esperada; lo inválido se descarta sin corregir.
- **Las copias `puntos-v1-respaldo` y `puntos-v2-danado` NO se podan y no caducan.** `puntos-v2-danado` puede contener hasta 92 días de consumo alimentario (dato que puede considerarse de salud). Se quedan solo en este dispositivo, sin enviarse a ningún sitio; para borrarlas hay que quitarlas a mano (Ajustes del navegador → datos del sitio, o DevTools). Es un pendiente conocido: no hay caducidad automática.

### Marcha atrás

No hay runbook previo en el repo; el procedimiento previsto es:

1. PR con `git revert -m 1 <merge de #3>` a `main`. CI publica Pages con otra `VERSION` y la PWA se actualiza al abrirla. En el APK, instalar el APK anterior (Releases o Actions → Artifacts).
2. **Datos**: la versión anterior lee `puntos-v1`, que es el espejo de hoy en su formato exacto, así que ve el día en curso intacto. `puntos-v2` se queda en el dispositivo sin uso; no se borra nada.
3. **Al volver a avanzar**: si la versión vieja cambió `puntos-v1`, se integra el día que escribió (los alimentos que ya existían conservan sus nutrientes). Los días intermedios registrados durante la vuelta atrás, si duró más de un día, **se pierden**, igual que la versión vieja pierde el día anterior al cambiar de día.
4. Recuperación manual: las claves `puntos-v1-respaldo` y `puntos-v2-danado` se pueden copiar desde DevTools / `chrome://inspect`.

### Decisión de diseño (ADR resumido)

- **Contexto**: v1 guardaba un solo día y sin nutrientes; #3 necesita 92 días con nutrientes; los datos solo existen en el móvil, sin servidor ni copia.
- **Decisión**: clave nueva `puntos-v2` + espejo de hoy en `puntos-v1` + copia única de respaldo.
- **Descartadas**: reescribir `puntos-v1` (rompería la vuelta atrás), una clave por día (poda y exportación más caras), IndexedDB (asíncrono y sin ventaja a este tamaño), un índice de productos aparte (se desincronizaría con la poda).
- **Consecuencias**: cada guardado escribe dos claves mientras exista el espejo; una migración futura debe seguir el patrón (leer vN, no borrar vN-1); #4 (exportar/importar, recientes) consume el objeto `puntos-v2`.
- **No verificado**: límite de `localStorage` y tiempos de guardado en el WebView del APK y en un móvil real; botón «atrás» con navegación por hash en el APK. La estimación (92 días × 15 alimentos) es < 400 000 caracteres, fijada con un test.

## Idiomas del escáner

- **Lector de etiquetas** (`src/js/label-parser.js`): reconoce la tabla nutricional en español, inglés, francés, alemán, italiano, portugués y neerlandés, con tilde o sin ella. No confunde «insaturadas» con «saturadas» ni toma el azúcar de la lista de ingredientes.
- **Selector** (desplegable «Idiomas del escáner», bajo los botones de foto): el español va siempre; el resto es opcional y se guarda en el dispositivo (`localStorage`, clave `puntos-idiomas-v1`). Por defecto solo español: sin descargas extra ni lectura más lenta.
- **Descarga por idioma** (una vez, aproximada): inglés 3,0 MB, francés 0,7, alemán 1,3, italiano 1,7, portugués 1,4, neerlandés 3,0 (los seis suman ~11 MB). Cuantos más idiomas, más lenta la lectura (no medido).
- **Aviso tras leer**: indica el idioma detectado, p. ej. «Etiqueta leída (por 100 g, en inglés)». Detectarlo no hace que se descargue su OCR: para leer una etiqueta en otro idioma hay que activarlo en el selector.
- Lógica del selector en `src/js/idiomas.js` (con tests en `tests/idiomas.test.js`). Al cambiar la combinación se reinicializa el mismo worker (`reinitialize`, solo descarga los idiomas que faltan); no se crea otro (`src/js/scanner.js`).

## Cómo lee el escáner

- **Carga al pulsar**: «Escanear» y «Galería» abren la cámara/galería y, a la vez, empiezan a cargar el motor OCR y los idiomas (`precargarOCR` en `src/js/app.js`, `precargar` en `src/js/scanner.js`). Sin aviso y sin esperar: si falla, `leerEtiqueta` lo reintenta al llegar la foto. Un solo worker por página.
- **Primera pasada**: la foto se escala a lado máximo 1600 px (las de lado menor de 1000 px se amplían como mucho ×2), se pasa a gris y se binariza con umbral de Otsu. Solo se pide texto al OCR (sin hOCR, TSV ni bloques).
- **Segunda pasada**: si la primera no da los 4 valores (`necesitaSegundaPasada`, `src/js/label-parser.js`), se relee con lado máximo 2000 px y umbral adaptativo (Bradley-Roth, útil con sombras) y se combinan los dos resultados con `combinar`. Esa lectura incompleta tarda más, porque hace dos reconocimientos. Preprocesado puro y con tests en `src/js/preprocesado.js` (`tests/preprocesado.test.js`).
- **Tiempo en el aviso**: el aviso tras leer añade «en N,N s», medido desde que la app recibe la foto hasta que pinta el resultado (no incluye el tiempo en la cámara).
- **Sin conexión tras actualizar**: el service worker (`src/sw.js`) guarda el motor OCR y los idiomas en una caché propia, `ocr-tesseract-5.1.1`, que no se borra al cambiar `VERSION` en cada despliegue; lo que hubiera en la caché vieja `puntos-*` se copia a ella al activarse. Si se cambia la versión de tesseract.js en `scanner.js` (`TESSERACT_URL`), hay que cambiar también `CACHE_OCR` y la expresión `OCR_URL` de `sw.js`. El service worker solo se registra en la web, no en el APK: el offline del OCR en el APK no está verificado.
- **Limitación conocida**: si falla la descarga del **español** al crear el worker (primer uso con la red cortada a medias), tesseract.js 5.1.1 no devuelve el worker y no se puede terminar; queda sin usar hasta recargar la página. Con un idioma extra sí se termina y el siguiente intento crea otro.
- **No verificado**: tiempos en un móvil real y funcionamiento en el WebView del APK.

### Banco de tiempos (`scripts/bench-ocr.mjs`)

Herramienta de desarrollo (no la ejecuta CI) para comparar tiempos y aciertos de dos versiones de la app con las mismas etiquetas. Necesita Node 22 o superior y Chrome; lanza Chrome sin ventana, genera en la página 7 etiquetas sintéticas con valores conocidos (limpia, foto grande, sombra, desenfoque y ruido, pequeña, en inglés y sin fila de proteínas) y las escanea por la interfaz, midiendo en frío (página recién cargada) y en caliente. Hace una ronda de calentamiento que descarta.

```powershell
powershell -ExecutionPolicy Bypass -File scripts/serve.ps1 -Port 8080
node scripts/bench-ocr.mjs --url http://localhost:8080/ --perfil <carpeta fuera del repo> [--rondas 3] [--camara-ms 3000] [--out <fichero.json fuera del repo>] [--chrome <ruta>]
```

- Solo acepta `localhost`, `127.0.0.1` o `[::1]`: nunca la web publicada.
- `--perfil` y `--out` tienen que estar **fuera del repo** (un perfil de Chrome guarda cookies y estado).
- Chrome: `--chrome`, la variable de entorno `CHROME` o, por defecto, `C:/Program Files/Google/Chrome/Application/chrome.exe`.
- `--camara-ms` simula el tiempo que el usuario pasa en la cámara antes de entregar la foto.
- Los tiempos son de Chrome de escritorio con etiquetas sintéticas: sirven para comparar versiones, no son los de un móvil.

## Estructura

```
src/                  ← la app (lo que se publica y lo que empaqueta el APK)
  index.html
  css/styles.css
  js/calc.js          ← fórmula y estado del día (lógica pura, con tests)
  js/historico.js     ← histórico de 92 días, migración, poda, calendario y productos (lógica pura, con tests)
  js/grafica.js       ← geometría de la gráfica SVG (lógica pura, con tests)
  js/vista-historial.js ← vistas Historial y Productos
  js/label-parser.js  ← extrae los 4 valores del texto OCR y detecta el idioma (con tests)
  js/idiomas.js       ← idiomas OCR disponibles y su selección (con tests)
  js/preprocesado.js  ← escala y binarización de la foto antes del OCR (con tests)
  js/scanner.js       ← cámara + OCR en el dispositivo
  js/app.js           ← interfaz
  sw.js, manifest.webmanifest, icons/   ← PWA instalable y offline
tests/                ← node --test
.github/workflows/
  ci.yml              ← tests en cada push/PR + publica en GitHub Pages
  android.yml         ← compila el APK en la nube; con etiqueta v* crea una Release
scripts/
  serve.ps1           ← servidor local sin instalar nada
  bench-ocr.mjs       ← banco de tiempos y aciertos del escáner (ver «Banco de tiempos»)
  make-icons.ps1      ← regenera los iconos
capacitor.config.json ← empaquetado Android (Capacitor)
```

## El flujo de trabajo

```
cambio en rama ──► Pull Request ──► CI: tests ✔ ──► merge a main
                                                     │
                                ┌────────────────────┼─────────────────────┐
                                ▼                                          ▼
                     GitHub Pages actualizada                    APK en Actions → Artifacts
                     (la PWA del móvil se actualiza sola)
                                                     │
                              git tag v1.1.0 && git push --tags
                                                     ▼
                                        Release con el APK descargable
```

1. **Probar en local** (sin instalar nada):
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts/serve.ps1
   ```
   y abre http://localhost:8080. Con Node instalado: `npm test` y `npm run serve`.
2. **Subir cambios**: rama → PR → los tests corren solos → merge a `main`.
3. **Publicar**: al entrar en `main` se actualiza la web y se compila un APK de prueba.
4. **Versión estable**: `git tag v1.1.0` + `git push --tags` crea una Release con el APK.

## Puesta en marcha en GitHub (una vez)

1. Instala [Git para Windows](https://git-scm.com/download/win).
2. Crea un repositorio vacío en GitHub llamado `calculadora-puntos`.
3. En esta carpeta:
   ```powershell
   git init -b main
   git add .
   git commit -m "Calculadora de Puntos: PWA + APK Android"
   git remote add origin https://github.com/<tu-usuario>/calculadora-puntos.git
   git push -u origin main
   ```
4. En GitHub: **Settings → Pages → Source: GitHub Actions**.
5. La web queda en `https://<tu-usuario>.github.io/calculadora-puntos/`.

## Notas

- El APK que se genera es de tipo *debug*, válido para instalarlo en tu móvil. Para subirla a Google Play haría falta firmarla con una clave propia (`assembleRelease` + keystore en los *secrets* del repo).
- Los datos se guardan en el propio móvil (localStorage), 92 días; ver «Historial y Productos». «Hoy» pasa a un día nuevo a medianoche, hora local.
- La lectura de etiquetas puede fallar con poca luz o con la foto torcida: revisa siempre los números antes de añadir.
