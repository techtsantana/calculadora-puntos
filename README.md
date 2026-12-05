# Calculadora de Puntos

Calcula los puntos de un alimento a partir de 4 valores de la etiqueta (kcal, grasas saturadas, azúcares y proteínas), lleva la cuenta del día y **escanea la etiqueta con la cámara**. El OCR (Tesseract) funciona en el propio móvil: la foto no se envía a ningún servidor.

Fórmula (orientativa): `(kcal × 0,0305) + (saturadas × 0,275) + (azúcares × 0,12) − (proteínas × 0,098)`, nunca por debajo de 0.

## Dos formas de tenerla en Android

| | Cómo se instala | Actualizaciones |
|---|---|---|
| **PWA** (recomendada) | Abre la web de GitHub Pages en Chrome → menú ⋮ → *Instalar aplicación* | Automáticas al abrirla |
| **APK** | Descarga `calculadora-puntos.apk` desde *Releases* (firmado) e instálalo permitiendo "orígenes desconocidos". El APK de *Actions → Artifacts* de `main` es *debug* y no se instala encima del firmado (ver «Publicar una versión firmada») | Instalando el APK nuevo |

Las dos funcionan sin conexión. El escáner necesita internet **la primera vez**, para descargar el motor OCR (tamaño no medido) y el idioma español (~2,1 MB), y otra vez la primera que actives un idioma nuevo. Después queda guardado (ver «Cómo lee el escáner»).

## Historial y Productos

Tres vistas, elegidas por el hash de la URL (`#` Hoy, `#historial`, `#productos`) con la barra «Secciones» de arriba.

- **Historial** (`src/js/vista-historial.js`): calendario mensual (lunes primero) navegable por los últimos 92 días (al cambiar de mes con ‹ › se selecciona el último día con registro de ese mes). Cada día con registro muestra sus puntos; si superan el objetivo de ese día lleva «↑», franja roja y se anuncia en su `aria-label`. Al tocar un día se ve su detalle (alimentos, nutrientes y totales, solo lectura: borrar sigue siendo de «Hoy»). Debajo, una gráfica de puntos por día **del mes mostrado** con línea de objetivo y tooltip, y un resumen del mes: media diaria, días dentro del objetivo, media de kcal y de azúcares. Las medias de puntos cuentan solo días con registro; las de kcal y azúcares excluyen los días con alimentos sin nutrientes.
- **Productos**: cada producto de los últimos 92 días con su puntuación de referencia (por 100 g o por ración), nº de veces y última vez, más sus valores de referencia. Se calcula en el momento a partir de los alimentos guardados (`productos` en `src/js/historico.js`), no se guarda aparte, así que se poda a la vez. Dos alimentos son el mismo producto si coinciden nombre (sin distinguir mayúsculas ni espacios de los extremos), modo y los 4 valores. Solo consulta: para recargar un producto en el formulario está «Recientes», en Hoy.
- **Alimentos anteriores a esta versión**: los guardados antes del histórico solo tienen nombre, puntos, cantidad y hora. No tienen nutrientes ni valores de referencia: salen en el calendario y el detalle («Sin detalle nutricional»), no cuentan en las medias de kcal y azúcares y no aparecen en Productos. No se pueden reconstruir.

### Recientes

En «Hoy», sobre el formulario, aparecen los últimos 5 productos distintos (`RECIENTES_MAX`, `recientes` en `src/js/historico.js`), el más reciente primero, con su puntuación de referencia («N pts por 100 g» o «por ración»). Al tocar uno se rellenan nombre, los 4 valores, el modo y la última cantidad usada, y el foco queda en la cantidad para ajustarla; **no se añade nada hasta pulsar «Añadir»**. El bloque se oculta si no hay productos; los alimentos anteriores a esta versión (sin nutrientes) no entran, igual que en Productos.

### Copia de seguridad

Tarjeta al final de «Historial» (`src/js/vista-copia.js`; lógica en `src/js/copia.js`). Sirve para recuperar el histórico en otro móvil o tras reinstalar, y para pasarlo entre la PWA y el APK, que tienen `localStorage` separado.

- **Exportar copia.** PWA: descarga `calculadora-puntos-AAAA-MM-DD.json`. APK: se escribe el fichero en la caché privada de la app y se abre la hoja de compartir de Android (Drive, Archivos, correo…) para guardarlo o enviarlo. Contiene `v`, `app`, `exportado`, `meta` y `dias` (los últimos 92 días).
- **Importar copia.** En las dos plataformas se elige el fichero con el selector. Se muestra un resumen (días, rango, alimentos, y cuántos se descartan por no ser válidos o tener más de 3 meses) y hay que confirmar con «Sustituir mi histórico» (o «Cancelar»). Se rechazan ficheros de más de 2 MB, que no sean JSON, que no sean una copia de esta app o que no tengan días de los últimos 3 meses; en esos casos no se cambia nada.
- **Importar sustituye, no fusiona.** Antes de sustituir se guarda el histórico actual en `puntos-v2-antes-de-importar` y aparece «Deshacer la última importación», que lo restaura y borra esa copia. **Conviene exportar antes de importar**: el «Deshacer» solo cubre la última importación.
- **Lo importado se trata como no fiable**: pasa por la misma lista blanca que lo leído de `localStorage` (`sanearCopia`).
- **El fichero contiene tu histórico de alimentos** (dato que puede considerarse de salud): guárdalo en un sitio privado. `.gitignore` excluye `calculadora-puntos-*.json` para que no entre al repo por error.
- **Caché del APK.** Antes de cada exportación se borran las anteriores `calculadora-puntos-AAAA-MM-DD.json` de la caché de la app; queda como mucho el fichero de la última exportación, hasta que el sistema limpie la caché. No se borra justo tras compartir, para no romper la app que lo recibe.
- **Dependencias del APK:** `@capacitor/filesystem` y `@capacitor/share`, ambas `6.0.4` exactas (`package.json`); `cap sync` las registra en el build de Actions. Decisión: [ADR-0002](docs/adr/0002-copia-de-seguridad-json-con-filesystem-y-share.md).
- **Verificado**: el APK compila con los plugins (Actions, run 47526088951: `cap sync` detecta `@capacitor/filesystem@6.0.4` y `@capacitor/share@6.0.4` y Gradle termina en BUILD SUCCESSFUL).
- **No verificado** (falta un móvil real): la hoja de compartir al exportar, importar, si el selector de ficheros del APK deja elegir el `.json` (el `<input>` no lleva `accept` a propósito) y la cuota de `localStorage` en el WebView con la copia previa. En la PWA, exportar, importar, deshacer y ficheros erróneos sí se probaron en Chrome.

### Objetivo diario

El objetivo es un entero entre 1 y 999 (`META_MAX`, `src/js/calc.js`); el campo admite 3 cifras y fuera de rango muestra un error. Un objetivo guardado o importado mayor de 999 se descarta: el general vuelve al 33 por defecto y el de un día toma el general. La gráfica acota además los valores enormes (`ESCALA_MAX`, `src/js/grafica.js`).

### Cómo se guarda (`src/js/historico.js`)

Todo vive en `localStorage` del dispositivo; no sale a ninguna red.

| Clave | Contenido |
|---|---|
| `puntos-v2` | El histórico: objetivo actual y, por día (`AAAA-MM-DD`), su objetivo y sus alimentos con kcal, saturadas, azúcares y proteínas ya escaladas a lo consumido, más los valores de referencia, modo y cantidad |
| `puntos-v1` | **Espejo** del día de hoy en el formato antiguo (`{dia, items:[{n,p,d,h}], meta}`). Se escribe en cada guardado, antes que `puntos-v2`, para poder volver atrás |
| `puntos-v1-respaldo` | Copia literal de `puntos-v1` tal como estaba antes de la primera migración. Se escribe una vez |
| `puntos-v2-danado` | Copia literal de `puntos-v2` si no se pudo interpretar (JSON roto o versión desconocida); entonces se reconstruye desde `puntos-v1`. Se escribe una vez |
| `puntos-v2-antes-de-importar` | El histórico que había justo antes de la última importación (formato `puntos-v2`), para «Deshacer». Se sobrescribe en cada importación y se borra al deshacer |

- **Poda**: se conservan 92 días (hoy incluido, `DIAS_HISTORICO`); se poda al arrancar y al cambiar de día: se borran los anteriores y los días vacíos, y se conservan los días hasta mañana (los posteriores se descartan).
- **Migración**: al primer arranque se lee `puntos-v1` y su día (de hoy o anterior, si cae en los 92 días) pasa al histórico sin perder nada.
- **Datos leídos como no fiables**: solo se aceptan fechas válidas, números y textos con la forma esperada; lo inválido se descarta sin corregir.
- **Las copias `puntos-v1-respaldo`, `puntos-v2-danado` y `puntos-v2-antes-de-importar` NO se podan y no caducan** (la última solo desaparece al deshacer o al sustituirse en otra importación). `puntos-v2-danado` y `puntos-v2-antes-de-importar` pueden contener hasta 92 días de consumo alimentario (dato que puede considerarse de salud). Se quedan solo en este dispositivo, sin enviarse a ningún sitio; para borrarlas hay que quitarlas a mano (Ajustes del navegador → datos del sitio, o DevTools). Es un pendiente conocido: no hay caducidad automática.

### Marcha atrás

No hay runbook previo en el repo; el procedimiento previsto es:

1. PR con `git revert -m 1 <merge de #3>` a `main`. CI publica Pages con otra `VERSION` y la PWA se actualiza al abrirla. En el APK, instalar el APK anterior (Releases o Actions → Artifacts).
2. **Datos**: la versión anterior lee `puntos-v1`, que es el espejo de hoy en su formato exacto, así que ve el día en curso intacto. `puntos-v2` se queda en el dispositivo sin uso; no se borra nada.
3. **Al volver a avanzar**: si la versión vieja cambió `puntos-v1`, se integra el día que escribió (los alimentos que ya existían conservan sus nutrientes). Los días intermedios registrados durante la vuelta atrás, si duró más de un día, **se pierden**, igual que la versión vieja pierde el día anterior al cambiar de día.
4. Recuperación manual: las claves `puntos-v1-respaldo`, `puntos-v2-danado` y `puntos-v2-antes-de-importar` se pueden copiar desde DevTools / `chrome://inspect`.
5. **Revertir #4** (Recientes y copia de seguridad) se hace igual, con su propio merge: no cambia el formato de `puntos-v2` ni de `puntos-v1`, así que la versión anterior lee el mismo histórico, importado o no.

### Decisión de diseño

Histórico en `puntos-v2` con espejo de hoy en `puntos-v1` y copia única de respaldo, para poder volver a la versión anterior sin perder el día en curso. Contexto, opciones descartadas y consecuencias: [ADR-0001](docs/adr/0001-historico-puntos-v2-con-espejo-v1.md).

- **No verificado**: límite de `localStorage` y tiempos de guardado en el WebView del APK y en un móvil real; botón «atrás» con navegación por hash en el APK.

## Idiomas del escáner

- **Lector de etiquetas** (`src/js/label-parser.js`): reconoce la tabla nutricional en español, inglés, francés, alemán, italiano, portugués y neerlandés, con tilde o sin ella. No confunde «insaturadas» con «saturadas» ni toma el azúcar de la lista de ingredientes. Tolera errores típicos del OCR sobre filas de fondo oscuro: «Proteimas», «Prote1nas», «Pr0teínas»; una «o» pegada a una cifra cuenta como 0 («o7g» = 0,7); un «0» inicial sin coma recupera la coma («079» = 0,7, «02g» = 0,2). Si la fila no trae número, toma el primero de la línea siguiente solo si no va precedido de letras (basura del OCR).
- **Selector** (desplegable «Idiomas del escáner», bajo los botones de foto): el español va siempre; el resto es opcional y se guarda en el dispositivo (`localStorage`, clave `puntos-idiomas-v1`). Por defecto solo español: sin descargas extra ni lectura más lenta.
- **Descarga por idioma** (una vez, aproximada): inglés 3,0 MB, francés 0,7, alemán 1,3, italiano 1,7, portugués 1,4, neerlandés 3,0 (los seis suman ~11 MB). Cuantos más idiomas, más lenta la lectura (no medido).
- **Aviso tras leer**: indica el idioma detectado, p. ej. «Etiqueta leída (por 100 g, en inglés)». Detectarlo no hace que se descargue su OCR: para leer una etiqueta en otro idioma hay que activarlo en el selector.
- Lógica del selector en `src/js/idiomas.js` (con tests en `tests/idiomas.test.js`). Al cambiar la combinación se reinicializa el mismo worker (`reinitialize`, solo descarga los idiomas que faltan); no se crea otro (`src/js/scanner.js`).

## Cómo lee el escáner

- **Carga al pulsar**: «Escanear» y «Galería» abren la cámara/galería y, a la vez, empiezan a cargar el motor OCR y los idiomas (`precargarOCR` en `src/js/app.js`, `precargar` en `src/js/scanner.js`). Sin aviso y sin esperar: si falla, `leerEtiqueta` lo reintenta al llegar la foto. Un solo worker por página.
- **Primera pasada**: la foto se escala a lado máximo 1600 px (las de lado menor de 1000 px se amplían como mucho ×2), se pasa a gris y se binariza con umbral de Otsu. Solo se pide texto al OCR (sin hOCR, TSV ni bloques).
- **Segunda pasada**: si la primera no da los 4 valores (`necesitaSegundaPasada`, `src/js/label-parser.js`), se relee con lado máximo 2000 px y umbral adaptativo (Bradley-Roth, útil con sombras). La imagen de la pasada B se lee en `FRANJAS_B` = 2 franjas horizontales solapadas, cada una de `ALTO_FRANJA_B` = 0,6 del alto (`franjasHorizontales`, `src/js/preprocesado.js`), con un reconocimiento por franja sobre el mismo canvas. Se hace así porque, con filas apretadas de texto blanco sobre franja negra, a página completa el OCR pierde la fila de proteínas.
- **Unión de las pasadas** (`completar`, `src/js/label-parser.js`, sustituye a `combinar`): manda la pasada A; la B solo rellena los campos que A no encontró (un 0 de A no lo pisa B). Un valor de B de saturadas, azúcares o proteínas se descarta si no es plausible: más de 100 g, o más energía (9, 4 y 4 kcal por g) que el total de kcal más 2 (`ENERGIA_POR_GRAMO`).
- **Coste de la segunda pasada**: banco `scripts/bench-ocr.mjs`, Chrome de escritorio, 3 rondas, mediana frío/caliente. E7 (la que hace pasada B): 1464/1312 ms antes, 1904/1722 ms ahora (+30 %). E3 pasó de 741/624 ms a 2016/1848 ms y de 2 a 4 aciertos de 4: antes la pasada A daba 4 valores con 2 falsos y no hacía segunda pasada; ahora el parser rechaza esas lecturas y pasa a la B (esto último se deduce del tiempo, no se comprobó). E1, E2 y E4-E6 cambian como mucho un 3 %. Preprocesado puro y con tests en `src/js/preprocesado.js` (`tests/preprocesado.test.js`).
- **Marcha atrás de la pasada B en franjas**: poner `FRANJAS_B = 1` en `src/js/preprocesado.js` hace que `franjasHorizontales` devuelva la imagen entera (un solo reconocimiento, como antes) sin tocar el parser. Para volver del todo, `git revert` del merge de #12.
- **Tiempo en el aviso**: el aviso tras leer añade «en N,N s», medido desde que la app recibe la foto hasta que pinta el resultado (no incluye el tiempo en la cámara).
- **Sin conexión tras actualizar**: el service worker (`src/sw.js`) guarda el motor OCR y los idiomas en una caché propia, `ocr-tesseract-5.1.1`, que no se borra al cambiar `VERSION` en cada despliegue; lo que hubiera en la caché vieja `puntos-*` se copia a ella al activarse. Si se cambia la versión de tesseract.js, ver «Seguridad de la página» (hay más sitios que tocar). El service worker solo se registra en la web, no en el APK: el offline del OCR en el APK no está verificado.
- **Limitación conocida**: si falla la descarga del **español** al crear el worker (primer uso con la red cortada a medias), tesseract.js 5.1.1 no devuelve el worker y no se puede terminar; queda sin usar hasta recargar la página. Con un idioma extra sí se termina y el siguiente intento crea otro.
- **Limitaciones conocidas**: en la foto de prueba de #12 (bebida de avena, filas en blanco sobre franja negra), las fotos giradas ±2° siguen sin dar las proteínas y la app avisa «Leídos 3 de 4». Lo que más claramente las recupera es recortar la tabla antes de releer: está pendiente, fuera de #12. La configuración de 2 franjas se eligió con 7 variantes de una sola foto.
- **No verificado**: tiempos y lectura de la etiqueta real de #12 en un móvil real (PWA y APK) y funcionamiento en el WebView del APK; la pasada B en 2 franjas con esa foto dentro de la app (el banco usa etiquetas sintéticas; la lectura 35 / 0,2 / 0 / 0,7 solo se vio con los textos OCR del arnés y en los tests de `completar`); `scanner.js` no tiene test automático.

### Seguridad de la página

- **Qué protege**: `src/index.html` lleva una CSP en `<meta>` con las fuentes por ruta exacta (solo las tres rutas de tesseract de jsDelivr, nunca el host entero), y `tesseract.min.js` se carga con SRI (`TESSERACT_SRI` en `src/js/scanner.js`) y `crossorigin`. `worker.min.js` y el núcleo WASM no tienen integridad (los carga `importScripts`). La CSP por rutas es defensa en profundidad, no una frontera. Decisión y alternativas: [ADR-0003](docs/adr/0003-csp-y-sri-para-tesseract-desde-jsdelivr.md).
- **Requisito**: Chrome o WebView ≥ 97 (`'wasm-unsafe-eval'`). En uno anterior el escáner se queda en «Preparando el lector…» sin error visible.
- **Subir la versión de tesseract.js**: cambiar a la vez `TESSERACT_URL` y `TESSERACT_SRI` (`src/js/scanner.js`), las tres rutas de la CSP (`src/index.html`) y `CACHE_OCR` y `OCR_URL` (`src/sw.js`). El hash: `curl -s <TESSERACT_URL> | openssl dgst -sha384 -binary | openssl base64 -A`, con prefijo `sha384-`. `npm test` (`tests/csp.test.js`) detecta si la versión o la CSP no cuadran.
- **Si la caché del OCR está alterada**: el SRI la rechaza y el primer escaneo falla una vez con «Necesitas internet…»; el service worker la sustituye en la revalidación y el siguiente funciona.
- **No verificado**: el APK en un móvil real y la CSP dentro del WebView de Capacitor.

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
  js/historico.js     ← histórico de 92 días, migración, poda, calendario, productos y recientes (lógica pura, con tests)
  js/grafica.js       ← geometría de la gráfica SVG (lógica pura, con tests)
  js/vista-historial.js ← vistas Historial y Productos
  js/copia.js         ← exportar, leer, sustituir y deshacer la copia de seguridad (lógica pura, con tests)
  js/vista-copia.js   ← tarjeta «Copia de seguridad» (PWA y APK)
  js/label-parser.js  ← extrae los 4 valores del texto OCR y detecta el idioma (con tests)
  js/idiomas.js       ← idiomas OCR disponibles y su selección (con tests)
  js/preprocesado.js  ← escala y binarización de la foto antes del OCR (con tests)
  js/scanner.js       ← cámara + OCR en el dispositivo
  js/app.js           ← interfaz
  sw.js, manifest.webmanifest, icons/   ← PWA instalable y offline
tests/                ← node --test
.github/workflows/
  ci.yml              ← tests en cada push/PR + publica en GitHub Pages
  android.yml         ← compila el APK en la nube; con etiqueta v* lo firma (previa aprobación) y crea una Release en borrador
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
                              git tag v1.1.0 && git push origin v1.1.0
                                                     ▼
                                  aprobación de Tomás (Environment firma-apk)
                                                     ▼
                                  Release en borrador con el APK firmado
```

1. **Probar en local** (sin instalar nada):
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts/serve.ps1
   ```
   y abre http://localhost:8080. Con Node instalado: `npm test` y `npm run serve`.
2. **Subir cambios**: rama → PR → los tests corren solos → merge a `main`.
3. **Publicar**: al entrar en `main` se actualiza la web y se compila un APK *debug* de prueba (artefacto `calculadora-puntos-debug-apk`, sin secretos).
4. **Versión estable**: un tag `v*` compila el APK sin firmar, lo firma con la clave del Environment `firma-apk` (tras la aprobación) y deja una Release **en borrador**. Ver abajo.

## Publicar una versión firmada

Decisión y alternativas: [ADR-0004](docs/adr/0004-apk-release-firmado-en-actions.md).

### Preparación (una vez, la hace el dueño del repo)
Nada de esto se pega en un chat, una issue ni un PR. La clave nunca entra al repo (`.gitignore` excluye `*.p12`, `*.jks`, `*.keystore`).

1. **Exporta antes una copia de tus datos** del APK instalado (*Historial → Copia de seguridad → Exportar copia*). El APK firmado lleva otra firma que el *debug*: hay que **desinstalar el APK debug** antes de instalarlo, y eso borra el histórico del APK. Después, *Importar copia*.
2. **Crea la clave**, fuera del repo, con `keytool` (el de cualquier JDK/JRE). Alias exactamente `calculadora-puntos` (va escrito en el workflow); formato PKCS12; contraseña escrita por ti cuando la pida, no en la orden:
   ```powershell
   keytool -genkeypair -v -storetype PKCS12 -keystore "<ruta-fuera-del-repo>\calculadora-puntos-release.p12" `
     -alias calculadora-puntos -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Calculadora de Puntos"
   ```
   Si `keytool` no está en el `PATH`: `& "<carpeta del JDK/JRE>\bin\keytool.exe" -genkeypair …` con los mismos argumentos.
   El `-dname` acaba dentro de cada APK público: sin tu nombre ni tu correo. Si pide una contraseña de clave distinta, Intro (en PKCS12 es la del almacén).
3. **Guarda la clave y la contraseña** en un gestor de contraseñas y en una copia fuera del equipo. Si se pierden, ninguna versión futura podrá actualizar la instalada.
4. **Crea el Environment `firma-apk`**: tú como revisor obligatorio y una sola regla de despliegue, de tipo *tag*, `v*`.
   ```powershell
   $R  = '<dueño>/<repo>'
   $yo = gh api user --jq .id
   "{`"reviewers`":[{`"type`":`"User`",`"id`":$yo}],`"prevent_self_review`":false,`"deployment_branch_policy`":{`"protected_branches`":false,`"custom_branch_policies`":true}}" |
     gh api -X PUT "repos/$R/environments/firma-apk" --input -
   gh api -X POST "repos/$R/environments/firma-apk/deployment-branch-policies" -f name='v*' -f type=tag
   ```
   Comprobación: debe salir tu usuario como revisor y una sola política `{name: v*, type: tag}`:
   ```powershell
   gh api "repos/$R/environments/firma-apk" --jq '{revisores: [.protection_rules[]? | .reviewers[]? | .reviewer.login], politica: .deployment_branch_policy}'
   gh api "repos/$R/environments/firma-apk/deployment-branch-policies" --jq '.branch_policies[] | {name, type}'
   ```
   Por la web: *Settings → Environments → New environment* → *Required reviewers* → *Deployment branches and tags: Selected* → regla de tipo **Tag**, `v*`.
5. **Sube los dos secretos al Environment** (no al repo), sin `--body`, para que no queden en el historial:
   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("<ruta-de-la-clave>")) | gh secret set ANDROID_KEYSTORE_BASE64 --env firma-apk --repo $R
   gh secret set ANDROID_KEYSTORE_PASSWORD --env firma-apk --repo $R   # pide el valor
   gh secret list --env firma-apk --repo $R    # deben salir los 2 nombres
   gh secret list --repo $R                    # secretos de repo: vacío
   ```
   PowerShell 5.1 añade un salto de línea al base64; el workflow lo quita.

### Cada versión
1. Comprueba que el commit que vas a etiquetar está en `main`:
   ```powershell
   git fetch origin
   git merge-base --is-ancestor HEAD origin/main; if ($LASTEXITCODE -eq 0) { 'en main' } else { 'NO está en main: no etiquetes' }
   ```
   Solo si salió «en main», etiqueta y empuja solo ese tag:
   ```powershell
   git tag v1.1.0
   git push origin v1.1.0
   ```
2. En *Actions*, `firmar` queda esperando. **Antes de *Review deployments → firma-apk → Approve*, comprueba que el commit del tag está en `main`**: la política del Environment admite cualquier tag `v*`, también sobre un commit sin revisar, y la única barrera es tu aprobación. Con el tag ya empujado:
   ```powershell
   git fetch origin
   git merge-base --is-ancestor <tag> origin/main; if ($LASTEXITCODE -eq 0) { 'en main' } else { 'NO está en main: rechaza el despliegue' }
   ```
   (El código de salida 0 es «está en `main`»; se ve en `$LASTEXITCODE`.) Para el borrado de una prueba define antes `$R = '<dueño>/<repo>'`.
3. Cuando termine sale una Release **en borrador** con `calculadora-puntos.apk`. Revisa el APK, instálalo y publícala tú (*Edit → Publish release*). Si era una prueba: `gh release delete <tag> --cleanup-tag --repo $R`.

Sin los secretos en el Environment, `firmar` falla con un error explícito y no se crea Release.

### Qué produce cada evento
| Evento | Resultado |
|---|---|
| push a `main`, `workflow_dispatch`, ramas | APK *debug* como artefacto `calculadora-puntos-debug-apk`; `firmar` y `release` se omiten y no se tocan secretos |
| tag `v*` | `apk` (sin firmar) → `firmar` (espera aprobación) → `release` (borrador) |

### No verificado
`assembleRelease` y la ruta `app-release-unsigned.apk` del job `apk` no se han ejecutado nunca (solo `assembleDebug`). La ruta firmada tampoco: falta el primer tag con la clave y la aprobación. Sigue sin comprobar, entre otras cosas, que el JDK del runner sirva para `apksigner` sin `setup-java`, la política del Environment y que el APK firmado se instale en un móvil. Sí se ejecutó `workflow_dispatch` en la rama de la tarea: compila el debug con `npm ci` y omite `firmar` y `release`.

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

- El APK de `main` es de tipo *debug*; el de un tag `v*` va firmado con la clave propia (ver «Publicar una versión firmada»). Para subirlo a Google Play haría falta además un AAB y su alta; no está hecho.
- Los datos se guardan en el propio móvil (localStorage), 92 días; ver «Historial y Productos». «Hoy» pasa a un día nuevo a medianoche, hora local.
- La lectura de etiquetas puede fallar con poca luz o con la foto torcida: revisa siempre los números antes de añadir.
