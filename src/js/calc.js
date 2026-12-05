// Lógica pura de la calculadora: sin DOM, para poder testearla.

export const COEF = Object.freeze({ kcal: 0.0305, sat: 0.275, azu: 0.12, pro: 0.098 });
export const META_POR_DEFECTO = 33;
export const META_MAX = 999;   // objetivo diario máximo admitido (formulario, saneado, importación)

/** Convierte "1,5", "1.5", 1.5 → 1.5. Negativos, vacíos o basura → 0. */
export function parseNum(v) {
  const n = parseFloat(String(v ?? '').trim().replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Puntos de un alimento.
 * @param {{kcal?:number, sat?:number, azu?:number, pro?:number}} valores
 * @param {{modo?: '100'|'rac', cantidad?: number}} opciones
 *   modo '100': valores por 100 g/ml y cantidad en gramos.
 *   modo 'rac': valores por ración y cantidad en nº de raciones.
 */
export function puntos(valores = {}, { modo = '100', cantidad = modo === '100' ? 100 : 1 } = {}) {
  const k = parseNum(valores.kcal), s = parseNum(valores.sat), a = parseNum(valores.azu), p = parseNum(valores.pro);
  const base = k * COEF.kcal + s * COEF.sat + a * COEF.azu - p * COEF.pro;
  const factor = modo === '100' ? parseNum(cantidad) / 100 : parseNum(cantidad);
  return Math.max(0, base * factor);
}

export const tieneValores = v => [v.kcal, v.sat, v.azu, v.pro].some(x => parseNum(x) > 0);

export const totalDia = items => items.reduce((acc, it) => acc + (Number(it.p) || 0), 0);

/** Fecha local AAAA-MM-DD (el original usaba UTC y reiniciaba el día a la 1:00/2:00 en España). */
export function hoyLocal(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Estado inicial o restaurado; si el día guardado no es hoy, vacía la lista y conserva la meta. */
export function cargarEstado(guardado, hoy = hoyLocal()) {
  const base = { dia: hoy, items: [], meta: META_POR_DEFECTO };
  const st = guardado && typeof guardado === 'object' ? { ...base, ...guardado } : base;
  if (!Array.isArray(st.items)) st.items = [];
  if (!(st.meta > 0)) st.meta = META_POR_DEFECTO;
  if (st.dia !== hoy) { st.dia = hoy; st.items = []; }
  return st;
}
