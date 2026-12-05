# ADR-0002 — Copia de seguridad en JSON: fichero v2 congelado, Filesystem + Share en el APK y reemplazar al importar

- **Estado:** Aceptada
- **Fecha:** 2026-12-05
- **Tarea:** #4
- **Decide:** Tomás

## Contexto
Los datos solo viven en `localStorage` (ADR-0001). La PWA y el APK tienen almacenamiento separado, y un móvil nuevo o una reinstalación empiezan de cero. #4 pide exportar e importar el histórico en la PWA y en el APK. El WebView del APK no descarga con `<a download>` (Capacitor no registra `DownloadListener`) y no tiene `navigator.share`; `<input type="file">` sí funciona. El proyecto `android/` se regenera en cada build de Actions, así que no se puede versionar código nativo. La importación es entrada no fiable.

## Decisión
- **Formato.** Fichero `calculadora-puntos-AAAA-MM-DD.json` con `{v:2, app:'calculadora-puntos', exportado, meta, dias}` (`exportarCopia`, `src/js/copia.js`). Sin `espejoV1`. Queda **congelado**: una v3 deberá seguir leyendo v2. Al importar se acepta también un `puntos-v2` sin `app`; `exportado` y cualquier otra clave se ignoran.
- **Exportar.** PWA: Blob + `<a download>`. APK: `@capacitor/filesystem` escribe en la caché privada (`directory: 'CACHE'`, sin permisos) y `@capacitor/share` abre la hoja de compartir (`src/js/vista-copia.js`). Ambos plugins fijados a la versión exacta `6.0.4`; `cap sync` los registra sin tocar `android.yml`.
- **Importar.** `<input type="file">` en las dos plataformas. El texto pasa por `leerCopia` (límite `MAX_COPIA` = 2 000 000 caracteres, JSON, forma, `app`) y por `sanearCopia`, la misma lista blanca que `localStorage` (`sanearV2` + `podar`).
- **Reemplazar, no fusionar.** El histórico importado sustituye al actual, tras una copia previa en `puntos-v2-antes-de-importar` y con un botón «Deshacer la última importación» (`reemplazarHistorico`, `restaurarPrevia`).
- **Tope del objetivo.** `META_MAX` = 999 (`src/js/calc.js`), aplicado en el formulario, en el saneado y por tanto en la importación; además `escala` y `geometria` (`src/js/grafica.js`) acotan los valores enormes (S9: `escala(Number.MAX_VALUE)` no terminaba).

## Opciones consideradas
| Opción | A favor | En contra |
|---|---|---|
| **Filesystem + Share (`CACHE`)** | Funciona en el APK, sin permisos, el usuario elige destino | Dos dependencias nativas; solo se puede verificar en Actions y en un móvil |
| Portapapeles | Sin dependencias | Hasta 400 000 caracteres en el portapapeles es mala experiencia; no verificado en el WebView |
| `Share.share({text})` con el JSON | Una sola dependencia | El texto viaja en el `Intent`: riesgo de `TransactionTooLargeException` (~1 MB) |
| Filesystem en `DOCUMENTS` | El fichero queda visible | Pide `WRITE_EXTERNAL_STORAGE` en Android 10 o anterior; el usuario tiene que encontrarlo |
| `<a download>` / `navigator.share` en el APK | Sin dependencias | No funcionan en el WebView |
| Plugin propio o código nativo | Control total | `android/` se regenera en cada build: se perdería |
| Solo PWA | Cero dependencias | Incumple la issue |
| Fusionar al importar | No pierde días locales | Ambiguo qué gana en un día que está en los dos sitios; importar dos veces tendría que ser idempotente |
| **Reemplazar con copia previa y «Deshacer»** | Predecible e idempotente; cubre móvil nuevo, reinstalación y paso PWA ↔ APK | Se pierde lo local que no esté en el fichero (mitigado con la copia previa) |

## Consecuencias
- El formato de fichero es contrato con versiones futuras. `puntos-v2` y `puntos-v1` no cambian; solo se descarta una meta > 999 (pasa a ser 33 si es la general, o la general si es la de un día).
- Nace la clave `puntos-v2-antes-de-importar`: contiene hasta 92 días de consumo, **no se poda ni caduca**; se borra solo al deshacer y se sobrescribe en la siguiente importación. Se suma al pendiente de `puntos-v1-respaldo` y `puntos-v2-danado` (README).
- El fichero exportado contiene el histórico de alimentos: hay que guardarlo en un sitio privado. `.gitignore` excluye `calculadora-puntos-*.json`.
- Caché del APK: antes de cada exportación se borran las anteriores que casen con `calculadora-puntos-AAAA-MM-DD.json`; queda como mucho el fichero de la última exportación hasta que el sistema limpie la caché. No se borra tras compartir, para no romper la app que lo recibe.
- Nuevo módulo en el precache de `src/sw.js`: `tests/sw.test.js` comprueba que todo `src/js/*.js` está listado.
- Verificado: el APK compila con los plugins (Actions, run 47526088951: `cap sync` detecta `@capacitor/filesystem@6.0.4` y `@capacitor/share@6.0.4`, Gradle BUILD SUCCESSFUL).
- No verificado (falta un móvil real): la hoja de compartir, importar, el selector de ficheros sin `accept` y la cuota de `localStorage` en el WebView con la copia previa.
- Revisar si Capacitor sube a la 7 (plugins con peer `@capacitor/core ^6`), si se quiere fusionar al importar (bastaría una función pura nueva que sustituya a `nuevo` en `reemplazarHistorico`) o si se acota con más detalle el saneado de números y textos.
