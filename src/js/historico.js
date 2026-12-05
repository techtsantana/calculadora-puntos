// Histórico de 92 días: modelo, migración desde puntos-v1, poda y operaciones del día.
// Lógica pura, sin DOM ni localStorage, para poder testearla. Todo lo leído del almacenamiento
// se trata como no fiable: pasa por una lista blanca y lo inválido se descarta, no se corrige.

import { puntos, parseNum, totalDia, hoyLocal, META_POR_DEFECTO, META_MAX } from './calc.js';

export const CLAVE_HISTORICO = 'puntos-v2';
export const CLAVE_V1 = 'puntos-v1';
export const CLAVE_V1_RESPALDO = 'puntos-v1-respaldo';
export const CLAVE_DANADO = 'puntos-v2-danado';
export const DIAS_HISTORICO = 92;
export const CLAVE_PREVIA = 'puntos-v2-antes-de-importar';   // histórico de antes de la última importación
export const RECIENTES_MAX = 5;

/** @typedef {'100'|'rac'} Modo */
/** @typedef {{kcal:number, sat:number, azu:number, pro:number}} Valores  números ≥ 0 (parseNum) */
/**
 * @typedef {Object} Item
 * @property {string} n   nombre ('Alimento' si vacío)
 * @property {number} p   puntos (sin redondear: igual que v1)
 * @property {string} d   descripción de la cantidad ('125 g', '2 raciones')
 * @property {string} h   hora 'HH:MM'
 * @property {number|null} kcal  consumidas, escaladas, redondeadas a 2 decimales; null en items migrados de v1
 * @property {number|null} sat
 * @property {number|null} azu
 * @property {number|null} pro
 * @property {{modo:Modo, c:number, v:Valores}|null} b  base: valores de referencia (por 100 g o por ración),
 *           modo y cantidad; null en items migrados de v1
 */
/** @typedef {{meta:number, items:Item[]}} Dia */
/**
 * @typedef {Object} Historico
 * @property {2} v
 * @property {number} meta                 objetivo actual (entero entre 1 y META_MAX)
 * @property {Object<string, Dia>} dias    claves 'AAAA-MM-DD'; solo días con items. Objeto sin prototipo
 * @property {string} [espejoV1]           último string escrito en CLAVE_V1 (solo en el JSON guardado)
 */

const RE_DIA = /^\d{4}-\d{2}-\d{2}$/;
const NUTRIENTES = ['kcal', 'sat', 'azu', 'pro'];
const round2 = x => Math.round(x * 100) / 100;
const esObjeto = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const numero0 = x => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const metaValida = m => (Number.isInteger(m) && m > 0 && m <= META_MAX ? m : null);

/** 'AAAA-MM-DD' que existe en el calendario (ida y vuelta con Date: '2026-02-30' o '2026-13-99' no pasan). */
function diaValido(s) {
  if (typeof s !== 'string' || !RE_DIA.test(s)) return false;
  const [a, m, d] = s.split('-').map(Number);
  const f = new Date(a, m - 1, d);
  return f.getFullYear() === a && f.getMonth() === m - 1 && f.getDate() === d;
}

/** 'AAAA-MM-DD' + n días (n puede ser negativo), por calendario local (sin problemas de horario de verano). */
export function sumarDias(dia, n) {
  const [a, m, d] = dia.split('-').map(Number);
  return hoyLocal(new Date(a, m - 1, d + n));
}

const primerDia = hoy => sumarDias(hoy, -(DIAS_HISTORICO - 1));

function nuevosDias(dias) {
  const o = Object.create(null);
  if (dias) for (const k of Object.keys(dias)) o[k] = dias[k];
  return o;
}

const historico = (meta, dias) => ({ v: 2, meta, dias });

/**
 * Item nuevo desde el formulario. p = puntos(valores,{modo,cantidad}); factor = modo==='100' ? c/100 : c;
 * kcal..pro = round2(parseNum(valores.x) * factor); b = { modo, c: parseNum(cantidad), v: {kcal,sat,azu,pro} parseNum }.
 */
export function crearItem({ n, d, h, valores = {}, modo, cantidad }) {
  const m = modo === 'rac' ? 'rac' : '100';
  const c = parseNum(cantidad);
  const v = { kcal: parseNum(valores.kcal), sat: parseNum(valores.sat), azu: parseNum(valores.azu), pro: parseNum(valores.pro) };
  const factor = m === '100' ? c / 100 : c;
  return {
    n: String(n ?? '').trim() || 'Alimento',
    p: puntos(valores, { modo: m, cantidad }),
    d: String(d ?? ''),
    h: String(h ?? ''),
    kcal: round2(v.kcal * factor),
    sat: round2(v.sat * factor),
    azu: round2(v.azu * factor),
    pro: round2(v.pro * factor),
    b: { modo: m, c, v },
  };
}

/* ---- Saneado (lista blanca) ---- */

/** Campos comunes a v1 y v2: n, d, h string y p número finito ≥ 0. Si no → null. */
function itemBasico(it) {
  if (!esObjeto(it)) return null;
  const { n, p, d, h } = it;
  if (typeof n !== 'string' || typeof d !== 'string' || typeof h !== 'string' || !numero0(p)) return null;
  return { n, p, d, h };
}

/** Item de v1 → formato v2 sin nutrientes (legacy). */
function itemLegacy(it) {
  const b = itemBasico(it);
  return b && { ...b, kcal: null, sat: null, azu: null, pro: null, b: null };
}

function baseValida(b) {
  if (b === null) return null;
  if (!esObjeto(b) || (b.modo !== '100' && b.modo !== 'rac') || !numero0(b.c) || !(b.c > 0) || !esObjeto(b.v)) return undefined;
  if (!NUTRIENTES.every(k => numero0(b.v[k]))) return undefined;
  return { modo: b.modo, c: b.c, v: { kcal: b.v.kcal, sat: b.v.sat, azu: b.v.azu, pro: b.v.pro } };
}

/** Item de v2: además, kcal..pro número ≥ 0 o null y b válido o null. Cualquier campo inválido → null. */
function itemV2(it) {
  const basico = itemBasico(it);
  if (!basico) return null;
  const out = { ...basico };
  for (const k of NUTRIENTES) {
    if (it[k] === null) out[k] = null;
    else if (numero0(it[k])) out[k] = it[k];
    else return null;
  }
  const b = baseValida(it.b);
  if (b === undefined) return null;
  out.b = b;
  return out;
}

function sanearV2(o) {
  const meta = metaValida(o.meta) ?? META_POR_DEFECTO;
  const dias = Object.create(null);
  if (esObjeto(o.dias)) {
    for (const k of Object.keys(o.dias)) {
      if (!diaValido(k)) continue;
      const d = o.dias[k];
      if (!esObjeto(d) || !Array.isArray(d.items)) continue;
      const items = d.items.map(itemV2).filter(Boolean);
      if (items.length) dias[k] = { meta: metaValida(d.meta) ?? meta, items };
    }
  }
  return { st: historico(meta, dias), espejoV1: typeof o.espejoV1 === 'string' ? o.espejoV1 : null };
}

function parsear(raw) {
  if (typeof raw !== 'string') return null;
  try { return JSON.parse(raw); } catch { return null; }
}

/** ¿El día de v1 puede entrar en el histórico? (válido, no futuro y dentro de los 92 días) */
const diaV1Usable = (v1, hoy) => esObjeto(v1) && diaValido(v1.dia) && v1.dia <= hoy && v1.dia >= primerDia(hoy);

function desdeV1(v1, hoy) {
  const meta = (esObjeto(v1) && metaValida(v1.meta)) || META_POR_DEFECTO;
  const dias = Object.create(null);
  if (diaV1Usable(v1, hoy) && Array.isArray(v1.items)) {
    const items = v1.items.map(itemLegacy).filter(Boolean);
    if (items.length) dias[v1.dia] = { meta, items };
  }
  return historico(meta, dias);
}

/**
 * Integra en st el día de v1 si la versión vieja lo modificó. La lista de ese día pasa a ser la de v1;
 * cada item de v1 se empareja con el primer item no usado igual en n,p,d,h y conserva su versión enriquecida.
 */
export function fusionarV1(st, v1, hoy) {
  const metaV1 = esObjeto(v1) ? metaValida(v1.meta) : null;
  const dias = nuevosDias(st.dias);
  const meta = metaV1 ?? st.meta;
  if (!diaV1Usable(v1, hoy)) return historico(meta, dias);
  const previos = st.dias[v1.dia] ? st.dias[v1.dia].items : [];
  const usados = new Set();
  const items = (Array.isArray(v1.items) ? v1.items : []).map(itemLegacy).filter(Boolean).map(it => {
    const i = previos.findIndex((x, k) => !usados.has(k) && x.n === it.n && x.p === it.p && x.d === it.d && x.h === it.h);
    if (i < 0) return it;
    usados.add(i);
    return previos[i];
  });
  if (items.length) dias[v1.dia] = { meta: metaV1 ?? (st.dias[v1.dia] ? st.dias[v1.dia].meta : st.meta), items };
  else delete dias[v1.dia];
  return historico(meta, dias);
}

/**
 * Lee las dos claves en crudo (string|null) y devuelve el estado listo para usar, ya podado. No lanza.
 * danado: el string de v2 si no se pudo interpretar (para guardarlo en CLAVE_DANADO), si no null.
 * respaldoV1: el string de v1 a copiar a CLAVE_V1_RESPALDO si es la primera migración, si no null.
 */
export function cargarHistorico(rawV2, rawV1, hoy) {
  let st = null, danado = null, respaldoV1 = null;
  if (rawV2 !== null && rawV2 !== undefined) {
    const o = parsear(rawV2);
    if (esObjeto(o) && o.v === 2) {
      const r = sanearV2(o);
      st = r.st;
      if (typeof rawV1 === 'string' && rawV1 !== r.espejoV1) st = fusionarV1(st, parsear(rawV1), hoy);
    } else {
      danado = String(rawV2);
    }
  }
  if (!st) {
    st = desdeV1(parsear(rawV1), hoy);
    if (typeof rawV1 === 'string') respaldoV1 = rawV1;
  }
  return { st: podar(st, hoy), danado, respaldoV1 };
}

/**
 * Objeto ya parseado de una copia de seguridad → Historico saneado con la misma lista blanca que
 * cargarHistorico (sanearV2) y podado a 92 días. null si no es un objeto con v === 2.
 * Ignora espejoV1 y cualquier clave que no sea meta/dias. No lanza.
 */
export function sanearCopia(o, hoy) {
  if (!esObjeto(o) || o.v !== 2) return null;
  return podar(sanearV2(o).st, hoy);
}

/** Para guardar: { v2, v1 }. v1 = espejo de hoy en formato v1 exacto; v2 lleva espejoV1 = v1. */
export function serializar(st, hoy) {
  const items = itemsDe(st, hoy).map(({ n, p, d, h }) => ({ n, p, d, h }));
  const v1 = JSON.stringify({ dia: hoy, items, meta: st.meta });
  const v2 = JSON.stringify({ v: 2, meta: st.meta, dias: st.dias, espejoV1: v1 });
  return { v2, v1 };
}

/**
 * Quita los días anteriores a los 92 (hoy incluido), los posteriores a mañana (reloj cambiado o fecha
 * imposible) y los días sin items.
 */
export function podar(st, hoy) {
  const desde = primerDia(hoy), hasta = sumarDias(hoy, 1);
  const dias = Object.create(null);
  for (const k of Object.keys(st.dias)) {
    const d = st.dias[k];
    if (k >= desde && k <= hasta && d && d.items.length) dias[k] = d;
  }
  return historico(st.meta, dias);
}

/* ---- Operaciones del día (devuelven un Historico nuevo, no mutan) ---- */

export function itemsDe(st, dia) {
  const d = st.dias[dia];
  return d ? d.items.slice() : [];
}

/** Si el día no existe, lo crea con meta = st.meta. */
export function anadirItem(st, dia, item) {
  const dias = nuevosDias(st.dias);
  const prev = st.dias[dia];
  dias[dia] = { meta: prev ? prev.meta : st.meta, items: [...(prev ? prev.items : []), item] };
  return historico(st.meta, dias);
}

export function quitarItem(st, dia, indice) {
  const dias = nuevosDias(st.dias);
  const prev = st.dias[dia];
  if (prev) {
    const items = prev.items.filter((_, i) => i !== indice);
    if (items.length) dias[dia] = { meta: prev.meta, items };
    else delete dias[dia];
  }
  return historico(st.meta, dias);
}

export function vaciarDia(st, dia) {
  const dias = nuevosDias(st.dias);
  delete dias[dia];
  return historico(st.meta, dias);
}

/** st.meta = meta y, si existe, dias[hoy].meta = meta. Una meta no válida no cambia nada. */
export function ponerMeta(st, meta, hoy) {
  const m = metaValida(meta);
  const dias = nuevosDias(st.dias);
  if (!m) return historico(st.meta, dias);
  if (dias[hoy]) dias[hoy] = { meta: m, items: dias[hoy].items };
  return historico(m, dias);
}

/* ---- Historial: resumen, calendario y serie de la gráfica ---- */

const pad2 = n => String(n).padStart(2, '0');

/**
 * Resumen entre dos fechas incluidas, sobre los días CON items. Medias de kcal/azúcares solo con días completos.
 * "dentro" = total del día <= meta de ESE día.
 */
export function resumen(st, desde, hasta) {
  let n = 0, suma = 0, dentro = 0, completos = 0, kcal = 0, azu = 0;
  for (const k of Object.keys(st.dias)) {
    if (k < desde || k > hasta || !st.dias[k].items.length) continue;
    const t = totalesDia(st.dias[k].items);
    n++; suma += t.p;
    if (t.p <= st.dias[k].meta) dentro++;
    if (t.completo) { completos++; kcal += t.kcal; azu += t.azu; }
  }
  return {
    dias: n,
    mediaPuntos: n ? suma / n : null,
    dentro,
    mediaKcal: completos ? kcal / completos : null,
    mediaAzu: completos ? azu / completos : null,
  };
}

/** Rango navegable: { min:'AAAA-MM', max:'AAAA-MM' } del mes de sumarDias(hoy,-91) al de hoy. */
export function mesesNavegables(hoy) {
  return { min: primerDia(hoy).slice(0, 7), max: hoy.slice(0, 7) };
}

/**
 * Calendario lunes-primero. semanas: filas de 7; null en huecos antes del día 1 / tras el último.
 * Celda: {dia, num, puntos, meta, estado:'sin'|'dentro'|'encima', enRango, esHoy}. meta: la del día si tiene
 * registro; si no, st.meta. enRango: dentro de los 92 días y <= hoy.
 */
export function mesCalendario(st, anio, mes, hoy) {
  const huecos = (new Date(anio, mes - 1, 1).getDay() + 6) % 7;
  const ultimo = new Date(anio, mes, 0).getDate();
  const desde = primerDia(hoy);
  const celdas = Array(huecos).fill(null);
  for (let num = 1; num <= ultimo; num++) {
    const dia = `${anio}-${pad2(mes)}-${pad2(num)}`;
    const reg = st.dias[dia];
    const enRango = dia >= desde && dia <= hoy;
    const puntosDia = reg && enRango && reg.items.length ? totalDia(reg.items) : null;
    const meta = reg ? reg.meta : st.meta;
    const estado = puntosDia === null ? 'sin' : puntosDia > meta ? 'encima' : 'dentro';
    celdas.push({ dia, num, puntos: puntosDia, meta, estado, enRango, esHoy: dia === hoy });
  }
  while (celdas.length % 7) celdas.push(null);
  const semanas = [];
  for (let i = 0; i < celdas.length; i += 7) semanas.push(celdas.slice(i, i + 7));
  return { semanas };
}

/** Serie de la gráfica: un elemento por día del mes; puntos null si no hay registro o está fuera de rango. */
export function serieMes(st, anio, mes, hoy) {
  return mesCalendario(st, anio, mes, hoy).semanas.flat().filter(Boolean)
    .map(({ dia, num, puntos: p, meta }) => ({ dia, num, puntos: p, meta }));
}

/* ---- Productos ---- */

/**
 * Productos de los items con base (b != null), agrupados por clave = nombre normalizado + modo + 4 valores
 * de referencia. Ordenados por último uso (día+hora) descendente. Se derivan de los días: la poda vale igual.
 * @typedef {{clave:string, n:string, modo:Modo, v:Valores, puntosRef:number, veces:number,
 *            ultimoDia:string, ultimaHora:string, ultimaCantidad:number}} Producto
 * ultimaCantidad + v + modo son lo que usa «Recientes» (recientes/formularioDe) para recargar el formulario.
 */
export function productos(st) {
  const grupos = new Map(); // Map, no {}: la clave lleva texto del usuario
  for (const dia of Object.keys(st.dias).sort()) {
    for (const it of st.dias[dia].items) {
      if (!it.b) continue;
      const { modo, v } = it.b;
      const clave = it.n.trim().toLocaleLowerCase('es') + '|' + modo + '|' + v.kcal + '|' + v.sat + '|' + v.azu + '|' + v.pro;
      let p = grupos.get(clave);
      if (!p) {
        p = { clave, n: it.n, modo, v: { ...v }, puntosRef: puntos(v, { modo, cantidad: modo === '100' ? 100 : 1 }),
          veces: 0, ultimoDia: dia, ultimaHora: it.h, ultimaCantidad: it.b.c };
        grupos.set(clave, p);
      }
      p.veces++;
      if (dia + ' ' + it.h >= p.ultimoDia + ' ' + p.ultimaHora) {
        p.n = it.n; p.ultimoDia = dia; p.ultimaHora = it.h; p.ultimaCantidad = it.b.c;
      }
    }
  }
  const cuando = p => p.ultimoDia + ' ' + p.ultimaHora;
  return [...grupos.values()].sort((a, b) => (cuando(a) < cuando(b) ? 1 : cuando(a) > cuando(b) ? -1 : 0));
}

/** Últimos n productos distintos con base, por último uso descendente: productos(st).slice(0, n). */
export function recientes(st, n = RECIENTES_MAX) {
  return productos(st).slice(0, n);
}

const texto = x => String(x).replace('.', ',');

/**
 * Textos para rellenar el formulario con un Producto: coma decimal (como put() en app.js), su modo y
 * su última cantidad. { nombre, modo, kcal, sat, azu, pro, peso }.
 */
export function formularioDe(p) {
  return {
    nombre: p.n, modo: p.modo,
    kcal: texto(p.v.kcal), sat: texto(p.v.sat), azu: texto(p.v.azu), pro: texto(p.v.pro),
    peso: texto(p.ultimaCantidad),
  };
}

/** Totales de una lista. completo=false si algún item no tiene nutrientes (migrado de v1). */
export function totalesDia(items) {
  const t = { p: totalDia(items), kcal: 0, sat: 0, azu: 0, pro: 0, completo: true };
  for (const it of items) {
    for (const k of NUTRIENTES) {
      if (it[k] === null || it[k] === undefined) t.completo = false;
      else t[k] += it[k];
    }
  }
  return t;
}
