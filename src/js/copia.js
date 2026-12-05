// Copia de seguridad del histórico en un fichero JSON: exportar, leer (entrada NO fiable), reemplazar y deshacer.
// Lógica pura, sin DOM: el almacenamiento llega inyectado ({ getItem, setItem, removeItem }) para poder testearla.
// Lo importado pasa por la misma lista blanca que localStorage (sanearCopia → sanearV2 + podar).

import { CLAVE_HISTORICO, CLAVE_V1, CLAVE_PREVIA, serializar, sanearCopia } from './historico.js';

export const MAX_COPIA = 2_000_000;          // caracteres del texto y bytes de File.size
export const APP_COPIA = 'calculadora-puntos';

const esObjeto = x => x !== null && typeof x === 'object' && !Array.isArray(x);

/** Nombre del fichero exportado: calculadora-puntos-AAAA-MM-DD.json */
export function nombreCopia(hoy) {
  return `${APP_COPIA}-${hoy}.json`;
}

/** Texto del fichero: { v:2, app, exportado, meta, dias }. Sin espejoV1 y sin sangría. */
export function exportarCopia(st, hoy) {
  return JSON.stringify({ v: 2, app: APP_COPIA, exportado: hoy, meta: st.meta, dias: st.dias });
}

/** Items de entrada que parecen items (para contar los descartados por el saneado). */
function itemsDeEntrada(dias) {
  let n = 0;
  for (const k of Object.keys(dias)) {
    const d = dias[k];
    if (esObjeto(d) && Array.isArray(d.items)) n += d.items.length;
  }
  return n;
}

/**
 * Texto de un fichero → copia saneada. Nunca lanza ni muta nada.
 * → { ok:true, st, dias, items, descartados, desde, hasta } | { ok:false, error:'tamano'|'json'|'formato'|'vacia' }
 */
export function leerCopia(texto, hoy) {
  if (typeof texto !== 'string' || texto.length > MAX_COPIA) return { ok: false, error: 'tamano' };
  let o;
  try { o = JSON.parse(texto); } catch { return { ok: false, error: 'json' }; }
  if (!esObjeto(o) || o.v !== 2 || !esObjeto(o.dias) || (o.app !== undefined && o.app !== APP_COPIA)) {
    return { ok: false, error: 'formato' };
  }
  const st = sanearCopia(o, hoy);
  const claves = st ? Object.keys(st.dias).sort() : [];
  if (!claves.length) return { ok: false, error: 'vacia' };
  const items = claves.reduce((n, k) => n + st.dias[k].items.length, 0);
  return {
    ok: true, st, dias: claves.length, items,
    descartados: Math.max(0, itemsDeEntrada(o.dias) - items),
    desde: claves[0], hasta: claves[claves.length - 1],
  };
}

/** Escribe v1 (espejo) y después v2, como guardar() en app.js. Lanza si falla. */
function escribir(storage, s) {
  storage.setItem(CLAVE_V1, s.v1);
  storage.setItem(CLAVE_HISTORICO, s.v2);
}

/** Si la escritura del estado nuevo falló, intenta dejar v1 y v2 como estaban (ignorando errores). */
function reponer(storage, s) {
  try { storage.setItem(CLAVE_V1, s.v1); } catch { /* sin almacenamiento */ }
  try { storage.setItem(CLAVE_HISTORICO, s.v2); } catch { /* sin almacenamiento */ }
}

/**
 * Reemplaza el histórico guardado por `nuevo`. Antes guarda `actual` en CLAVE_PREVIA (para «Deshacer»);
 * si eso falla no toca nada. Si falla la escritura de v1/v2, repone las de `actual`. No lanza.
 * No toca CLAVE_V1_RESPALDO ni CLAVE_DANADO.
 * → { ok:true } | { ok:false, error:'previa'|'guardar' }
 */
export function reemplazarHistorico(storage, actual, nuevo, hoy) {
  const prev = serializar(actual, hoy);
  try { storage.setItem(CLAVE_PREVIA, prev.v2); } catch { return { ok: false, error: 'previa' }; }
  try {
    escribir(storage, serializar(nuevo, hoy));
    return { ok: true };
  } catch {
    reponer(storage, prev);
    return { ok: false, error: 'guardar' };
  }
}

/**
 * Deshace la última importación con CLAVE_PREVIA (que se vuelve a sanear: también es entrada no fiable).
 * Sin copia previa → 'sin-previa'; ilegible → 'danada' (sin escribir nada); si falla la escritura repone
 * `actual` → 'guardar'. Si va bien borra CLAVE_PREVIA. Un estado previo sin días es válido. No lanza.
 * → { ok:true, st } | { ok:false, error:'sin-previa'|'danada'|'guardar' }
 */
export function restaurarPrevia(storage, actual, hoy) {
  let raw;
  try { raw = storage.getItem(CLAVE_PREVIA); } catch { raw = null; }
  if (raw === null || raw === undefined) return { ok: false, error: 'sin-previa' };
  let o;
  try { o = JSON.parse(raw); } catch { return { ok: false, error: 'danada' }; }
  const st = sanearCopia(o, hoy);
  if (!st) return { ok: false, error: 'danada' };
  try {
    escribir(storage, serializar(st, hoy));
  } catch {
    reponer(storage, serializar(actual, hoy));
    return { ok: false, error: 'guardar' };
  }
  try { storage.removeItem(CLAVE_PREVIA); } catch { /* queda la copia: deshacer otra vez no cambia nada */ }
  return { ok: true, st };
}
