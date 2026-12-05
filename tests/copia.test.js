import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLAVE_HISTORICO, CLAVE_V1, CLAVE_V1_RESPALDO, CLAVE_DANADO, CLAVE_PREVIA,
  sumarDias, crearItem, cargarHistorico, serializar, anadirItem,
} from '../src/js/historico.js';
import {
  MAX_COPIA, APP_COPIA, nombreCopia, exportarCopia, leerCopia, reemplazarHistorico, restaurarPrevia,
} from '../src/js/copia.js';

// Datos sintéticos: nombres genéricos, fechas fijas. Nunca un fichero exportado real.
const HOY = '2026-11-15';
const plano = x => JSON.parse(JSON.stringify(x));
const nuevo = (n, kcal = 250, h = '10:00', cantidad = 50) =>
  crearItem({ n, d: cantidad + ' g', h, valores: { kcal, sat: 2, azu: 10, pro: 5 }, modo: '100', cantidad });
const st0 = (meta = 33) => ({ v: 2, meta, dias: Object.create(null) });

function ejemplo() {
  let st = st0(30);
  st = anadirItem(st, sumarDias(HOY, -10), nuevo('Producto A', 250, '09:00'));
  st = anadirItem(st, sumarDias(HOY, -10), nuevo('Producto B', 120, '13:30'));
  st = anadirItem(st, sumarDias(HOY, -3), nuevo('Producto C', 80, '08:15', 125));
  st = anadirItem(st, HOY, nuevo('Producto A', 250, '10:00', 30));
  return st;
}

/** localStorage falso: un Map, con fallo programable en la escritura número `fallaEn` (1, 2, 3…) o en una clave. */
function almacen({ inicial = {}, fallaEn = 0, fallaClave = null } = {}) {
  const m = new Map(Object.entries(inicial));
  let escrituras = 0;
  return {
    m,
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem(k, v) {
      escrituras++;
      if (escrituras === fallaEn || k === fallaClave) throw new Error('QuotaExceededError');
      m.set(k, String(v));
    },
    removeItem: k => { m.delete(k); },
  };
}

test('nombreCopia: nombre con la fecha', () => {
  assert.equal(APP_COPIA, 'calculadora-puntos');
  assert.equal(nombreCopia('2026-12-02'), 'calculadora-puntos-2026-12-02.json');
});

test('exportarCopia: formato y sin espejoV1', () => {
  const st = ejemplo();
  const texto = exportarCopia(st, HOY);
  assert.ok(!texto.includes('\n'), 'sin sangría');
  const o = JSON.parse(texto);
  assert.deepEqual(Object.keys(o), ['v', 'app', 'exportado', 'meta', 'dias']);
  assert.equal(o.v, 2);
  assert.equal(o.app, 'calculadora-puntos');
  assert.equal(o.exportado, HOY);
  assert.equal(o.meta, 30);
  assert.deepEqual(o.dias, plano(st.dias));
  assert.equal('espejoV1' in o, false);
  // aunque el estado traiga un espejoV1, no se exporta
  assert.equal('espejoV1' in JSON.parse(exportarCopia({ ...st, espejoV1: 'x' }, HOY)), false);
});

test('leerCopia: ida y vuelta con exportarCopia', () => {
  const st = ejemplo();
  const r = leerCopia(exportarCopia(st, HOY), HOY);
  assert.equal(r.ok, true);
  assert.deepEqual(plano(r.st), plano(st));
  assert.equal(r.dias, 3);
  assert.equal(r.items, 4);
  assert.equal(r.descartados, 0);
  assert.equal(r.desde, sumarDias(HOY, -10));
  assert.equal(r.hasta, HOY);
  assert.equal(Object.getPrototypeOf(r.st.dias), null);
});

test('leerCopia: acepta un puntos-v2 sin app', () => {
  const st = ejemplo();
  const { v2 } = serializar(st, HOY);          // lo que hay en localStorage, con espejoV1
  const r = leerCopia(v2, HOY);
  assert.equal(r.ok, true);
  assert.deepEqual(plano(r.st), plano(st));
  assert.equal('espejoV1' in r.st, false);
});

test('leerCopia: rechaza tamaño, JSON, formato y copia vacía', () => {
  const st = ejemplo();
  const casos = [
    ['x'.repeat(MAX_COPIA + 1), 'tamano'],
    [' '.repeat(MAX_COPIA - 2) + '{}', 'formato'],          // justo en el límite: se lee
    [null, 'tamano'], [undefined, 'tamano'], [42, 'tamano'], [{ v: 2, dias: {} }, 'tamano'],
    ['{', 'json'], ['', 'json'], ['no es json', 'json'],
    ['[]', 'formato'], ['null', 'formato'], ['"texto"', 'formato'], ['7', 'formato'],
    [JSON.stringify({ v: 3, dias: {} }), 'formato'],
    [JSON.stringify({ dias: {} }), 'formato'],
    [JSON.stringify({ v: 2, dias: [] }), 'formato'],
    [JSON.stringify({ v: 2 }), 'formato'],
    [JSON.stringify({ v: 2, app: 'otra', dias: {} }), 'formato'],
    [JSON.stringify({ ...JSON.parse(exportarCopia(st, HOY)), app: 'otra' }), 'formato'],
    [JSON.stringify({ v: 2, meta: 30, dias: {} }), 'vacia'],
    [JSON.stringify({ v: 2, app: APP_COPIA, meta: 30, dias: { [sumarDias(HOY, -120)]: { meta: 30, items: [nuevo('A')] } } }), 'vacia'],
    [JSON.stringify({ v: 2, meta: 30, dias: { [HOY]: { meta: 30, items: [{ n: 'A' }] } } }), 'vacia'],
  ];
  for (const [texto, error] of casos) {
    let r;
    assert.doesNotThrow(() => { r = leerCopia(texto, HOY); }, String(texto).slice(0, 40));
    assert.deepEqual(r, { ok: false, error }, String(texto).slice(0, 40));
  }
});

test('leerCopia: misma lista blanca que cargarHistorico', () => {
  // La misma fixture sintética que 'saneado: lista blanca' en historico.test.js
  const ok = nuevo('Producto A');
  const raw = JSON.stringify({
    v: 2, app: APP_COPIA, meta: -1, espejoV1: '{"dia":"x"}', extra: { a: 1 },
    dias: {
      ['__proto__']: { meta: 33, items: [ok] },
      constructor: { meta: 33, items: [ok] },
      '2026-13-99x': { meta: 33, items: [ok] },
      '2026-13-01': { meta: 33, items: [ok] },
      '2026-02-30': { meta: 33, items: [ok] },
      '2026-11-10': {
        meta: 0,
        items: [
          ok,
          { ...ok, p: 'x' }, { ...ok, p: -1 }, { ...ok, p: Infinity }, { ...ok, n: 5 }, { ...ok, h: null },
          { ...ok, kcal: '1' }, { ...ok, kcal: -3 }, { ...ok, b: { modo: 'x', c: 1, v: ok.b.v } },
          { ...ok, b: { ...ok.b, c: 0 } }, { ...ok, b: { ...ok.b, v: { kcal: 1 } } }, null, 'texto', [ok],
          { ...ok, extra: '<img src=x>' },
        ],
      },
      '2026-11-11': { meta: 30, items: [{ ...ok, p: 'x' }] },
      '2026-11-12': 'no es un día',
    },
  });
  assert.ok(raw.includes('"__proto__"'));
  const antes = Object.getOwnPropertyNames(Object.prototype).join();
  const r = leerCopia(raw, HOY);
  const sinApp = JSON.parse(raw); delete sinApp.app;
  const esperado = cargarHistorico(JSON.stringify(sinApp), null, HOY).st;
  assert.equal(r.ok, true);
  assert.deepEqual(plano(r.st), plano(esperado));
  assert.deepEqual(Object.keys(r.st.dias), ['2026-11-10']);
  assert.equal(r.st.meta, 33);
  assert.equal(r.st.dias['2026-11-10'].items.length, 2);
  assert.equal('extra' in r.st.dias['2026-11-10'].items[1], false);
  assert.equal('extra' in r.st, false);
  assert.equal('espejoV1' in r.st, false);
  assert.equal(Object.getOwnPropertyNames(Object.prototype).join(), antes);
  assert.equal({}.meta, undefined);
  assert.equal({}.items, undefined);
  assert.equal(Object.getPrototypeOf(r.st.dias), null);
  // entrada: 5 días con 1 item (claves inválidas) + 15 + 1 = 21 items; quedan 2 → 19 descartados
  assert.equal(r.items, 2);
  assert.equal(r.descartados, 19);
  assert.equal(r.dias, 1);
  assert.equal(r.desde, '2026-11-10');
  assert.equal(r.hasta, '2026-11-10');
});

test('leerCopia: meta Number.MAX_VALUE en el fichero → 33', () => {
  const st = ejemplo();
  const o = JSON.parse(exportarCopia(st, HOY));
  o.meta = Number.MAX_VALUE;
  o.dias[HOY].meta = 1000;
  const r = leerCopia(JSON.stringify(o), HOY);
  assert.equal(r.ok, true);
  assert.equal(r.st.meta, 33);
  assert.equal(r.st.dias[HOY].meta, 33);
  assert.equal(r.st.dias[sumarDias(HOY, -3)].meta, 30);
});

test('reemplazarHistorico: copia previa antes de escribir', () => {
  const actual = ejemplo();
  const nuevoSt = anadirItem(st0(25), sumarDias(HOY, -1), nuevo('Producto Z'));
  const orden = [];
  const s = almacen({ inicial: { [CLAVE_V1_RESPALDO]: 'r', [CLAVE_DANADO]: 'd' } });
  const set = s.setItem;
  s.setItem = (k, v) => { orden.push(k); set(k, v); };
  assert.deepEqual(reemplazarHistorico(s, actual, nuevoSt, HOY), { ok: true });
  assert.deepEqual(orden, [CLAVE_PREVIA, CLAVE_V1, CLAVE_HISTORICO]);
  assert.equal(s.m.get(CLAVE_PREVIA), serializar(actual, HOY).v2);
  assert.equal(s.m.get(CLAVE_V1), serializar(nuevoSt, HOY).v1);
  assert.equal(s.m.get(CLAVE_HISTORICO), serializar(nuevoSt, HOY).v2);
  assert.equal(s.m.get(CLAVE_V1_RESPALDO), 'r');
  assert.equal(s.m.get(CLAVE_DANADO), 'd');
  // lo guardado se vuelve a cargar igual que el importado
  assert.deepEqual(plano(cargarHistorico(s.m.get(CLAVE_HISTORICO), s.m.get(CLAVE_V1), HOY).st), plano(nuevoSt));
});

test('reemplazarHistorico: si falla la copia previa no toca v1 ni v2', () => {
  const actual = ejemplo();
  const antes = serializar(actual, HOY);
  const s = almacen({ inicial: { [CLAVE_V1]: antes.v1, [CLAVE_HISTORICO]: antes.v2 }, fallaClave: CLAVE_PREVIA });
  let r;
  assert.doesNotThrow(() => { r = reemplazarHistorico(s, actual, st0(), HOY); });
  assert.deepEqual(r, { ok: false, error: 'previa' });
  assert.equal(s.m.get(CLAVE_V1), antes.v1);
  assert.equal(s.m.get(CLAVE_HISTORICO), antes.v2);
  assert.equal(s.m.has(CLAVE_PREVIA), false);
});

test('reemplazarHistorico: si falla v2 deja v1 y v2 como estaban', () => {
  const actual = ejemplo();
  const nuevoSt = anadirItem(st0(25), sumarDias(HOY, -1), nuevo('Producto Z'));
  const antes = serializar(actual, HOY);
  // escrituras: 1 = previa, 2 = v1 nuevo, 3 = v2 nuevo (falla), 4 = v1 repuesto, 5 = v2 repuesto
  const s = almacen({ inicial: { [CLAVE_V1]: antes.v1, [CLAVE_HISTORICO]: antes.v2 }, fallaEn: 3 });
  assert.deepEqual(reemplazarHistorico(s, actual, nuevoSt, HOY), { ok: false, error: 'guardar' });
  assert.equal(s.m.get(CLAVE_V1), antes.v1);
  assert.equal(s.m.get(CLAVE_HISTORICO), antes.v2);
  // si falla v1 nuevo (escritura 2), igual
  const s2 = almacen({ inicial: { [CLAVE_V1]: antes.v1, [CLAVE_HISTORICO]: antes.v2 }, fallaEn: 2 });
  assert.deepEqual(reemplazarHistorico(s2, actual, nuevoSt, HOY), { ok: false, error: 'guardar' });
  assert.equal(s2.m.get(CLAVE_V1), antes.v1);
  assert.equal(s2.m.get(CLAVE_HISTORICO), antes.v2);
});

test('restaurarPrevia: restaura y borra la copia previa', () => {
  const previo = ejemplo();
  const importado = anadirItem(st0(25), sumarDias(HOY, -1), nuevo('Producto Z'));
  const s = almacen();
  assert.deepEqual(reemplazarHistorico(s, previo, importado, HOY), { ok: true });
  const r = restaurarPrevia(s, importado, HOY);
  assert.equal(r.ok, true);
  assert.deepEqual(plano(r.st), plano(previo));
  assert.equal(Object.getPrototypeOf(r.st.dias), null);
  assert.equal(s.m.get(CLAVE_HISTORICO), serializar(previo, HOY).v2);
  assert.equal(s.m.get(CLAVE_V1), serializar(previo, HOY).v1);
  assert.equal(s.m.has(CLAVE_PREVIA), false);
  // un estado previo sin días también vale
  const s2 = almacen();
  reemplazarHistorico(s2, st0(40), importado, HOY);
  const r2 = restaurarPrevia(s2, importado, HOY);
  assert.equal(r2.ok, true);
  assert.deepEqual(plano(r2.st), { v: 2, meta: 40, dias: {} });
  // si falla la escritura, repone el estado actual y conserva la copia previa
  const s3 = almacen();
  reemplazarHistorico(s3, previo, importado, HOY);
  const set = s3.setItem; let n = 0;
  s3.setItem = (k, v) => { if (++n === 2) throw new Error('cuota'); set(k, v); };
  assert.deepEqual(restaurarPrevia(s3, importado, HOY), { ok: false, error: 'guardar' });
  assert.equal(s3.m.get(CLAVE_HISTORICO), serializar(importado, HOY).v2);
  assert.equal(s3.m.get(CLAVE_V1), serializar(importado, HOY).v1);
  assert.equal(s3.m.has(CLAVE_PREVIA), true);
});

test('restaurarPrevia: sin previa o dañada no escribe nada', () => {
  const actual = ejemplo();
  const antes = serializar(actual, HOY);
  for (const [previa, error] of [[undefined, 'sin-previa'], ['{roto', 'danada'], ['[]', 'danada'], ['{"v":1}', 'danada'], ['null', 'danada']]) {
    const inicial = { [CLAVE_V1]: antes.v1, [CLAVE_HISTORICO]: antes.v2 };
    if (previa !== undefined) inicial[CLAVE_PREVIA] = previa;
    const s = almacen({ inicial });
    let escrituras = 0;
    const set = s.setItem; s.setItem = (k, v) => { escrituras++; set(k, v); };
    let r;
    assert.doesNotThrow(() => { r = restaurarPrevia(s, actual, HOY); });
    assert.deepEqual(r, { ok: false, error }, String(previa));
    assert.equal(escrituras, 0);
    assert.equal(s.m.get(CLAVE_V1), antes.v1);
    assert.equal(s.m.get(CLAVE_HISTORICO), antes.v2);
    assert.equal(s.m.get(CLAVE_PREVIA), previa);
  }
});
