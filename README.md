# Calculadora de Puntos

Calcula los puntos de un alimento a partir de 4 valores de la etiqueta (kcal, grasas saturadas, azúcares y proteínas), lleva la cuenta del día y **escanea la etiqueta con la cámara**. El OCR (Tesseract) funciona en el propio móvil: la foto no se envía a ningún servidor.

Fórmula (orientativa): `(kcal × 0,0305) + (saturadas × 0,275) + (azúcares × 0,12) − (proteínas × 0,098)`, nunca por debajo de 0.

## Dos formas de tenerla en Android

| | Cómo se instala | Actualizaciones |
|---|---|---|
| **PWA** (recomendada) | Abre la web de GitHub Pages en Chrome → menú ⋮ → *Instalar aplicación* | Automáticas al abrirla |
| **APK** | Descarga `calculadora-puntos.apk` desde *Releases* (o *Actions → Artifacts*) e instálalo permitiendo "orígenes desconocidos" | Instalando el APK nuevo |

Las dos funcionan sin conexión. El escáner necesita internet **la primera vez**, para descargar el motor OCR (tamaño no medido) y el idioma español (~2,1 MB), y otra vez la primera que actives un idioma nuevo. Después queda guardado.

## Idiomas del escáner

- **Lector de etiquetas** (`src/js/label-parser.js`): reconoce la tabla nutricional en español, inglés, francés, alemán, italiano, portugués y neerlandés, con tilde o sin ella. No confunde «insaturadas» con «saturadas» ni toma el azúcar de la lista de ingredientes.
- **Selector** (desplegable «Idiomas del escáner», bajo los botones de foto): el español va siempre; el resto es opcional y se guarda en el dispositivo (`localStorage`, clave `puntos-idiomas-v1`). Por defecto solo español: sin descargas extra ni lectura más lenta.
- **Descarga por idioma** (una vez, aproximada): inglés 3,0 MB, francés 0,7, alemán 1,3, italiano 1,7, portugués 1,4, neerlandés 3,0 (los seis suman ~11 MB). Cuantos más idiomas, más lenta la lectura (no medido).
- **Aviso tras leer**: indica el idioma detectado, p. ej. «Etiqueta leída (por 100 g, en inglés)». Detectarlo no hace que se descargue su OCR: para leer una etiqueta en otro idioma hay que activarlo en el selector.
- Lógica del selector en `src/js/idiomas.js` (con tests en `tests/idiomas.test.js`); el worker se recrea al cambiar la combinación (`src/js/scanner.js`).


## Estructura

```
src/                  ← la app (lo que se publica y lo que empaqueta el APK)
  index.html
  css/styles.css
  js/calc.js          ← fórmula y estado del día (lógica pura, con tests)
  js/label-parser.js  ← extrae los 4 valores del texto OCR y detecta el idioma (con tests)
  js/idiomas.js       ← idiomas OCR disponibles y su selección (con tests)
  js/scanner.js       ← cámara + OCR en el dispositivo
  js/app.js           ← interfaz
  sw.js, manifest.webmanifest, icons/   ← PWA instalable y offline
tests/                ← node --test
.github/workflows/
  ci.yml              ← tests en cada push/PR + publica en GitHub Pages
  android.yml         ← compila el APK en la nube; con etiqueta v* crea una Release
scripts/
  serve.ps1           ← servidor local sin instalar nada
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
- Los datos del día se guardan en el propio móvil (localStorage) y se reinician a medianoche, hora local.
- La lectura de etiquetas puede fallar con poca luz o con la foto torcida: revisa siempre los números antes de añadir.
