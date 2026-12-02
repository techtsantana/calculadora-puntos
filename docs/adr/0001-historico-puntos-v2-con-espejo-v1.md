# ADR-0001 — Histórico en `puntos-v2` con espejo de hoy en `puntos-v1`

- **Estado:** Aceptada
- **Fecha:** 2026-12-02
- **Tarea:** #3 · rama `feat/3-historico` (PR aún sin abrir)
- **Decide:** Tomás

## Contexto
`puntos-v1` guardaba un único día y sin nutrientes. #3 necesita 92 días con nutrientes (kcal, saturadas, azúcares, proteínas). Los datos viven solo en `localStorage` del dispositivo: sin servidor ni copia. Hay que poder volver a la versión anterior sin perder el día en curso, y #4 (exportar/importar, recientes) consumirá el formato nuevo.

## Decisión
Clave nueva `puntos-v2` con el histórico. Cada guardado escribe además el día de hoy en `puntos-v1` en su formato exacto (espejo), primero `puntos-v1` y después `puntos-v2` (`guardar()` en `src/js/app.js`). Antes de la primera migración se hace una copia única en `puntos-v1-respaldo`; si `puntos-v2` no se puede interpretar se copia a `puntos-v2-danado` y se reconstruye desde `puntos-v1`. Detalle de claves y poda: README, sección «Cómo se guarda».

## Opciones consideradas
| Opción | A favor | En contra |
|---|---|---|
| **`puntos-v2` + espejo v1 + respaldo** | Vuelta atrás sin perder el día en curso; datos viejos intactos | Dos escrituras por guardado; algo más de código |
| Reescribir `puntos-v1` | Lo más simple | Rompe la vuelta atrás: la versión vieja no entendería el formato |
| IndexedDB | Más capacidad | Asíncrono y más complejo, sin ganancia a este tamaño (< 400 000 caracteres estimados, fijado con un test) |
| Una clave por día | Poda sencilla de borrar | Poda y exportación más caras |
| Índice de productos aparte | Consulta directa | Se desincroniza con la poda; `productos` se deriva de los días |

## Consecuencias
- Vuelta atrás: la versión vieja lee `puntos-v1` y ve hoy intacto; al volver a avanzar se integra lo que escribió (ver README, «Marcha atrás»). Los días intermedios registrados en la versión vieja se pierden si duró más de un día.
- El orden v1 → v2 evita perder el último alimento si falla la cuota en la segunda escritura: en la carga siguiente `puntos-v1` difiere del último espejo escrito y se reconstruye hoy desde él (sin nutrientes, porque v1 no los guarda). Si falla la primera, no se escribe nada.
- Mientras exista el espejo, cada guardado escribe dos claves. Una migración futura (v3) debe seguir el patrón: leer vN, no borrar vN-1.
- `puntos-v1-respaldo` y `puntos-v2-danado` no se podan ni caducan (pendiente conocido, README).
- #4 exporta/importa el objeto `puntos-v2`.
- No verificado: límite de `localStorage` y tiempos de guardado en el WebView del APK y en un móvil real; botón «atrás» con navegación por hash en el APK.
- Revisar si el espejo deja de hacer falta (ya no se quiera soportar la vuelta atrás) o si el histórico supera lo estimado.
