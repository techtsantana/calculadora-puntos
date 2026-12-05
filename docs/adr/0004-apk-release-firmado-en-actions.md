# ADR-0004 — APK de release firmado en un job aislado, con aprobación por tag

- **Estado:** Aceptada
- **Fecha:** 2026-12-05
- **Tarea:** #8 (parte B)
- **Decide:** Tomás

## Contexto
`android.yml` publicaba como Release un APK *debug* y tenía `contents: write` en todo el workflow; `npm install` sin lockfile. El repo es público: la clave de firma no puede estar al alcance de cualquier rama, y el job que ejecuta código de terceros (npm, Gradle) no debe ver secretos.

## Decisión
- **Tres jobs** en `.github/workflows/android.yml`, con `permissions: contents: read` por defecto (`ci.yml` igual; `deploy` añade `pages: write` e `id-token: write`):
  - `apk`: sin secretos. En un tag `v*` compila `assembleRelease` **sin firmar** (artefacto `calculadora-puntos-sin-firmar`); en cualquier otro evento, `assembleDebug` (`calculadora-puntos-debug-apk`).
  - `firmar`: solo en tags `v*`, con `environment: firma-apk`. Sin `checkout`, sin `setup-java` ni `setup-node`: descarga el APK, decodifica la clave a `$RUNNER_TEMP` (se borra al salir), alinea con `zipalign`, firma con `apksigner` y verifica. Las contraseñas van por `env:`, nunca en argumentos. El alias `calculadora-puntos` es un literal, no un secreto.
  - `release`: el único con `contents: write`. Crea la Release como **borrador** (`draft: true`); la publica Tomás.
- **Environment `firma-apk`**: política de despliegue solo para tags `v*` y Tomás como revisor obligatorio. Los dos secretos (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`) viven ahí, no en el repo. Sin ellos, `firmar` falla en claro y no se publica nada.
- Las Actions de `firmar` y `release` van **fijadas por SHA** (comentario con la versión). `package-lock.json` + `npm ci` en CI.
- `.gitignore` excluye `*.jks`, `*.keystore` y `*.p12`.

## Opciones consideradas
| Opción | A favor | En contra |
|---|---|---|
| **Job `firmar` aparte + Environment con aprobación por tag** | La clave solo la ve un job sin código de terceros, tras aprobación humana y solo en tags | Más YAML; aprobar a mano cada versión; `firmar` necesita `download-artifact` (de GitHub, fijada por SHA) antes de usar los secretos |
| Secretos de repositorio | Más simple | Cualquier rama o `workflow_dispatch` con permiso de escritura podría leerlos |
| Environment con `main` + `v*` | APK firmado también en `main` | Un despliegue pendiente de aprobación en cada merge |
| `npx cap build android --keystorepass …` | Una orden | Contraseñas en argumentos |
| `-Pandroid.injected.signing.*` en Gradle | Firma en la misma build | Secretos en el job que ejecuta dependencias npm/Gradle, y en argumentos |
| Editar con `sed` el `build.gradle` generado | Firma integrada | Frágil: `android/` se regenera |

## Consecuencias
- **La clave es para siempre.** Si se pierde, ninguna versión podrá actualizar la instalada: hay que desinstalar.
- **Pasar del APK debug al firmado obliga a desinstalar una vez** (firma distinta; Android da «La aplicación no se ha instalado») y se pierde el histórico del APK. Hay que **exportar antes una copia** (Historial → Copia de seguridad) e importarla después. Los APK de `main` seguirán siendo debug y tampoco se instalan sobre el firmado.
- Un tag `v*` empujado sobre un commit que no esté en `main` solo lo frena la aprobación humana: antes de aprobar hay que comprobar que el commit del tag está en `main` (README). Proteger la creación de tags con un ruleset queda pendiente.
- Las Actions fijadas por SHA no se actualizan solas: subirlas es manual. El job `apk` no está fijado por SHA (no tiene secretos ni escritura).
- La firma release pone el APK en `debuggable=false`: no se puede inspeccionar con `chrome://inspect`.
- **No verificado hasta el primer tag:** que `assembleRelease` y la ruta `app-release-unsigned.apk` del job `apk` funcionen (nunca se han ejecutado; solo `assembleDebug`), que el JDK de `ubuntu-latest` sirva para `apksigner` sin `setup-java` (el paso falla en claro si no hay `java`), la espera de aprobación y la política del Environment, la firma y su verificación, y la Release en borrador. Ya verificado: `workflow_dispatch` en la rama compila debug con `npm ci`, y `firmar` y `release` se omiten sin pedir el Environment.
- Revisar si hay más de un revisor posible (hoy `prevent_self_review: false`, porque Tomás es el único).
