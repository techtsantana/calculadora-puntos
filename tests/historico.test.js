import { test } from 'node:test';
import assert from 'node:assert/strict';
import { puntos, META_MAX } from '../src/js/calc.js';
import {
  CLAVE_HISTORICO, CLAVE_V1, CLAVE_V1_RESPALDO, CLAVE_DANADO, CLAVE_PREVIA, DIAS_HISTORICO, RECIENTES_MAX,
  sumarDias, crearItem, cargarHistorico, serializar, podar, fusionarV1,
  itemsDe, anadirItem, quitarItem, vaciarDia, ponerMeta, totalesDia,
  resumen, mesesNavegables, mesCalendario, serieMes, productos, recientes, formularioDe,
} from '../src/js/historico.js';

// Datos sintéticos: nombres genéricos, fechas fijas.
const HOY = '2026-11-15';
const casi = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≈ ${b}`);
// Los días viven en un objeto sin prototipo: para comparar, se pasa a JSON plano.
const plano = x => JSON.parse(JSON.stringify(x));
const legacy = (n, p, d = '100 g', h = '09:00') => ({ n, p, d, h });
const nuevo = (n, kcal = 250, h = '10:00', cantidad = 50) =>
  crearItem({ n, d: cantidad + ' g', h, valores: { kcal, sat: 2, azu: 10, pro: 5 }, modo: '100', cantidad });
const st0 = (dias = {}, meta = 33) => {
  const d = Object.create(null);
  for (const k of Object.keys(dias)) d[k] = dias[k];
  return { v: 2, meta, dias: d };
};

test('constantes', () => {
  assert.equal(CLAVE_HISTORICO, 'puntos-v2');
  assert.equal(CLAVE_V1, 'puntos-v1');
  assert.equal(CLAVE_V1_RESPALDO, 'puntos-v1-respaldo');
  assert.equal(CLAVE_DANADO, 'puntos-v2-danado');
  assert.equal(CLAVE_PREVIA, 'puntos-v2-antes-de-importar');
  assert.equal(DIAS_HISTORICO, 92);
  assert.equal(RECIENTES_MAX, 5);
});

test('sumarDias: cruces de mes y año, bisiesto y cambios de hora', () => {
  assert.equal(sumarDias('2026-01-31', 1), '2026-02-01');
  assert.equal(sumarDias('2026-03-01', -1), '2026-02-28');
  assert.equal(sumarDias('2026-12-31', 1), '2027-01-01');
  assert.equal(sumarDias('2027-01-01', -1), '2026-12-31');
  assert.equal(sumarDias('2028-02-28', 1), '2028-02-29');
  assert.equal(sumarDias('2028-02-29', 1), '2028-03-01');
  assert.equal(sumarDias('2026-03-28', 1), '2026-03-29');
  assert.equal(sumarDias('2026-03-29', 1), '2026-03-30');
  assert.equal(sumarDias('2026-10-25', 1), '2026-10-26');
  assert.equal(sumarDias('2026-10-26', -1), '2026-10-25');
  assert.equal(sumarDias(HOY, -91), '2026-08-16');
  assert.equal(sumarDias(HOY, 0), HOY);
});

test('crearItem: escala por gramos', () => {
  const it = crearItem({ n: ' Producto A ', d: '50 g', h: '08:30', valores: { kcal: '250', sat: '2', azu: '10', pro: '5' }, modo: '100', cantidad: '50' });
  assert.equal(it.n, 'Producto A');
  assert.equal(it.d, '50 g');
  assert.equal(it.h, '08:30');
  assert.equal(it.kcal, 125);
  assert.equal(it.sat, 1);
  assert.equal(it.azu, 5);
  assert.equal(it.pro, 2.5);
  assert.deepEqual(it.b, { modo: '100', c: 50, v: { kcal: 250, sat: 2, azu: 10, pro: 5 } });
  casi(it.p, puntos({ kcal: 250, sat: 2, azu: 10, pro: 5 }, { modo: '100', cantidad: 50 }));
});

test('crearItem: escala por raciones', () => {
  const it = crearItem({ n: '', d: '2 raciones', h: '13:00', valores: { kcal: '97', sat: '3,6', azu: '3', pro: '6' }, modo: 'rac', cantidad: '2' });
  assert.equal(it.n, 'Alimento');
  assert.equal(it.kcal, 194);
  assert.equal(it.sat, 7.2);
  assert.equal(it.azu, 6);
  assert.equal(it.pro, 12);
  assert.deepEqual(it.b, { modo: 'rac', c: 2, v: { kcal: 97, sat: 3.6, azu: 3, pro: 6 } });
  casi(it.p, puntos({ kcal: 97, sat: 3.6, azu: 3, pro: 6 }, { modo: 'rac', cantidad: 2 }));
});

test('crearItem: redondea los consumidos a 2 decimales', () => {
  const it = crearItem({ n: 'X', d: '33 g', h: '10:00', valores: { kcal: '97', sat: '3,61', azu: '3', pro: '6' }, modo: '100', cantidad: '33' });
  assert.equal(it.kcal, 32.01);
  assert.equal(it.sat, 1.19);
  assert.equal(it.azu, 0.99);
  assert.equal(it.pro, 1.98);
});

test('cargarHistorico: migra el día en curso de v1', () => {
  const raw = JSON.stringify({ dia: HOY, items: [legacy('Producto A', 3.2, '50 g', '09:00')], meta: 30 });
  const { st, danado, respaldoV1 } = cargarHistorico(null, raw, HOY);
  assert.equal(danado, null);
  assert.equal(respaldoV1, raw);
  assert.equal(st.v, 2);
  assert.equal(st.meta, 30);
  assert.deepEqual(plano(st.dias), {
    [HOY]: { meta: 30, items: [{ n: 'Producto A', p: 3.2, d: '50 g', h: '09:00', kcal: null, sat: null, azu: null, pro: null, b: null }] },
  });
});

test('cargarHistorico: conserva un día v1 anterior', () => {
  const ayer = sumarDias(HOY, -1);
  const raw = JSON.stringify({ dia: ayer, items: [legacy('Producto A', 3.2)], meta: 30 });
  const { st } = cargarHistorico(null, raw, HOY);
  assert.deepEqual(Object.keys(st.dias), [ayer]);
  assert.deepEqual(itemsDe(st, HOY), []);
  assert.equal(st.meta, 30);
  // fuera de los 92 días o en el futuro: no entra, pero la meta sí
  const viejo = JSON.stringify({ dia: sumarDias(HOY, -92), items: [legacy('A', 1)], meta: 25 });
  assert.deepEqual(Object.keys(cargarHistorico(null, viejo, HOY).st.dias), []);
  assert.equal(cargarHistorico(null, viejo, HOY).st.meta, 25);
  const futuro = JSON.stringify({ dia: sumarDias(HOY, 1), items: [legacy('A', 1)], meta: 25 });
  assert.deepEqual(Object.keys(cargarHistorico(null, futuro, HOY).st.dias), []);
});

test('cargarHistorico: ninguna clave → estado vacío con la meta por defecto', () => {
  const r = cargarHistorico(null, null, HOY);
  assert.deepEqual(plano(r.st), { v: 2, meta: 33, dias: {} });
  assert.equal(r.danado, null);
  assert.equal(r.respaldoV1, null);
});

test('cargarHistorico: v2 ilegible', () => {
  const v1 = JSON.stringify({ dia: HOY, items: [legacy('A', 2)], meta: 28 });
  for (const roto of ['{"v":2,"dias":', 'basura', '{"v":1,"meta":20,"dias":{}}', '[]', 'null', '42']) {
    let r;
    assert.doesNotThrow(() => { r = cargarHistorico(roto, v1, HOY); }, roto);
    assert.equal(r.danado, roto);
    assert.equal(r.respaldoV1, v1);
    assert.equal(r.st.meta, 28);
    assert.equal(itemsDe(r.st, HOY).length, 1, roto);
  }
  // también sin v1 legible
  const r = cargarHistorico('{x', '{y', HOY);
  assert.equal(r.danado, '{x');
  assert.deepEqual(plano(r.st), { v: 2, meta: 33, dias: {} });
});

test('saneado: lista blanca', () => {
  const ok = nuevo('Producto A');
  const raw = JSON.stringify({
    v: 2, meta: -1,
    dias: {
      ['__proto__']: { meta: 33, items: [ok] },  // clave computada: propiedad propia, como en un JSON
      constructor: { meta: 33, items: [ok] },
      '2026-13-99x': { meta: 33, items: [ok] },
      '2026-13-01': { meta: 33, items: [ok] },        // mes imposible
      '2026-02-30': { meta: 33, items: [ok] },        // día que no existe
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
      '2026-11-11': { meta: 30, items: [{ ...ok, p: 'x' }] }, // sin items válidos → fuera
    },
  });
  assert.ok(raw.includes('"__proto__"'));
  const antes = Object.getOwnPropertyNames(Object.prototype).join();
  const { st, danado } = cargarHistorico(raw, null, HOY);
  assert.equal(danado, null);
  assert.equal(st.meta, 33);
  assert.deepEqual(Object.keys(st.dias), ['2026-11-10']);
  assert.equal(st.dias['2026-11-10'].meta, 33);
  assert.equal(st.dias['2026-11-10'].items.length, 2);
  assert.equal('extra' in st.dias['2026-11-10'].items[1], false);
  assert.equal(Object.getOwnPropertyNames(Object.prototype).join(), antes);
  assert.equal({}.meta, undefined);
  assert.equal(Object.getPrototypeOf(st.dias), null);
  // JSON con __proto__ literal como clave
  const r2 = cargarHistorico('{"v":2,"meta":20,"dias":{"__proto__":{"meta":1,"items":[]}}}', null, HOY);
  assert.deepEqual(Object.keys(r2.st.dias), []);
  assert.equal({}.items, undefined);
});

test('metaValida: tope META_MAX', () => {
  assert.equal(META_MAX, 999);
  // meta general enorme (S9) → la de por defecto
  const r = cargarHistorico(JSON.stringify({ v: 2, meta: Number.MAX_VALUE, dias: {} }), null, HOY);
  assert.equal(r.st.meta, 33);
  // día con meta 1000 → la meta general
  const ok = nuevo('Producto A');
  const r2 = cargarHistorico(JSON.stringify({ v: 2, meta: 30, dias: { [HOY]: { meta: 1000, items: [ok] }, '2026-11-14': { meta: 999, items: [ok] } } }), null, HOY);
  assert.equal(r2.st.meta, 30);
  assert.equal(r2.st.dias[HOY].meta, 30);
  assert.equal(r2.st.dias['2026-11-14'].meta, 999);
  // v1 con meta enorme
  const r3 = cargarHistorico(null, JSON.stringify({ dia: HOY, items: [legacy('A', 1)], meta: 1e308 }), HOY);
  assert.equal(r3.st.meta, 33);
  // ponerMeta: 1000 no cambia nada, 999 sí
  const st = anadirItem(st0({}, 30), HOY, ok);
  const s1000 = ponerMeta(st, 1000, HOY);
  assert.equal(s1000.meta, 30);
  assert.equal(s1000.dias[HOY].meta, 30);
  assert.equal(ponerMeta(st, Number.MAX_VALUE, HOY).meta, 30);
  const s999 = ponerMeta(st, 999, HOY);
  assert.equal(s999.meta, 999);
  assert.equal(s999.dias[HOY].meta, 999);
});

test('saneado: los items de v1 pasan por la misma lista blanca', () => {
  const raw = JSON.stringify({
    dia: HOY, meta: 2.5,
    items: [legacy('A', 1), { n: 'B', p: 'x', d: '', h: '' }, { n: 'C', p: -2, d: '', h: '' }, { p: 1 }, null, legacy('D', 0)],
  });
  const { st } = cargarHistorico(null, raw, HOY);
  assert.equal(st.meta, 33); // meta no entera → por defecto
  assert.deepEqual(itemsDe(st, HOY).map(i => i.n), ['A', 'D']);
  // fusionarV1 también
  const f = fusionarV1(st0(), { dia: HOY, meta: 40, items: [legacy('E', 2), { n: 'F', p: NaN, d: '', h: '' }] }, HOY);
  assert.deepEqual(itemsDe(f, HOY).map(i => i.n), ['E']);
  assert.equal(f.meta, 40);
  assert.equal(fusionarV1(st0(), { dia: '2026-11-31', meta: 40, items: [legacy('E', 2)] }, HOY).dias['2026-11-31'], undefined);
});

test('fusionarV1: la versión vieja añadió y quitó items', () => {
  const a = nuevo('Producto A', 250, '08:00'), b = nuevo('Producto B', 300, '09:00'), c = nuevo('Producto C', 100, '10:00');
  let st = st0();
  st = anadirItem(st, HOY, a); st = anadirItem(st, HOY, b); st = anadirItem(st, HOY, c);
  const { v1 } = serializar(st, HOY);
  const viejo = JSON.parse(v1);
  // la versión vieja quita B, añade D y cambia la meta
  viejo.items = [viejo.items[0], viejo.items[2], legacy('Producto D', 4, '1 ración', '11:00')];
  viejo.meta = 35;
  const { v2 } = serializar(st, HOY);
  const r = cargarHistorico(v2, JSON.stringify(viejo), HOY);
  const items = itemsDe(r.st, HOY);
  assert.deepEqual(items.map(i => i.n), ['Producto A', 'Producto C', 'Producto D']);
  assert.deepEqual(items[0], a);
  assert.deepEqual(items[1], c);
  assert.equal(items[2].kcal, null);
  assert.equal(items[2].b, null);
  assert.equal(r.st.meta, 35);
  assert.equal(r.st.dias[HOY].meta, 35);
  assert.equal(r.respaldoV1, null);
});

test('cargarHistorico: v2 anterior y v1 nuevo (fallo de cuota entre las dos escrituras) no pierde el último item', () => {
  // guardar() escribe primero v1 y después v2: si v2 falla, queda el v2 anterior junto al v1 nuevo.
  const a = nuevo('Producto A', 250, '08:00'), b = nuevo('Producto B', 300, '09:00');
  const antes = anadirItem(st0(), HOY, a);
  const despues = anadirItem(antes, HOY, b);
  const v2Anterior = serializar(antes, HOY).v2;
  const v1Nuevo = serializar(despues, HOY).v1;
  const { st } = cargarHistorico(v2Anterior, v1Nuevo, HOY);
  const items = itemsDe(st, HOY);
  assert.deepEqual(items.map(i => i.n), ['Producto A', 'Producto B']);
  assert.deepEqual(items[0], a);          // conserva sus nutrientes
  assert.equal(items[1].p, b.p);          // el último entra (sin nutrientes: v1 no los lleva)
  assert.equal(items[1].kcal, null);
});

test('fusionarV1: items repetidos se emparejan 1 a 1 y una lista vacía borra el día', () => {
  const a = nuevo('Producto A');
  let st = anadirItem(anadirItem(st0(), HOY, a), HOY, a);
  const v1 = { dia: HOY, meta: 33, items: [legacy(a.n, a.p, a.d, a.h), legacy(a.n, a.p, a.d, a.h), legacy(a.n, a.p, a.d, a.h)] };
  const f = fusionarV1(st, v1, HOY);
  assert.deepEqual(itemsDe(f, HOY).map(i => i.b !== null), [true, true, false]);
  assert.deepEqual(Object.keys(fusionarV1(st, { dia: HOY, meta: 33, items: [] }, HOY).dias), []);
  // v1 sin cambios respecto al espejo → no se fusiona
  const s = serializar(st, HOY);
  assert.deepEqual(plano(cargarHistorico(s.v2, s.v1, HOY).st), plano(st));
});

test('podar: conserva 92 días con hoy incluido', () => {
  const it = [legacy('A', 1)];
  const d91 = sumarDias(HOY, -91), d92 = sumarDias(HOY, -92), manana = sumarDias(HOY, 1), pasado = sumarDias(HOY, 2);
  const st = st0({ [d92]: { meta: 33, items: it }, [d91]: { meta: 33, items: it }, [HOY]: { meta: 33, items: it },
    [manana]: { meta: 33, items: it }, [pasado]: { meta: 33, items: it }, '2026-11-01': { meta: 33, items: [] } });
  const p = podar(st, HOY);
  assert.deepEqual(Object.keys(p.dias).sort(), [d91, HOY, manana].sort());
  assert.equal(Object.keys(st.dias).length, 6); // no muta
  // desde el almacenamiento: fechas imposibles o muy futuras no sobreviven a la carga
  const raw = JSON.stringify({ v: 2, meta: 33, dias: { '2099-01-01': { meta: 33, items: [nuevo('A')] }, [manana]: { meta: 33, items: [nuevo('A')] } } });
  assert.deepEqual(Object.keys(cargarHistorico(raw, null, HOY).st.dias), [manana]);
});

test('serializar: espejo v1 exacto', () => {
  const a = nuevo('Producto A'), b = nuevo('Producto B', 100, '12:00');
  const st = anadirItem(anadirItem(anadirItem(st0({}, 30), HOY, a), HOY, b), sumarDias(HOY, -1), a);
  const { v1, v2 } = serializar(st, HOY);
  assert.equal(v1, JSON.stringify({ dia: HOY, items: [{ n: a.n, p: a.p, d: a.d, h: a.h }, { n: b.n, p: b.p, d: b.d, h: b.h }], meta: 30 }));
  assert.equal(JSON.parse(v2).espejoV1, v1);
  assert.equal(JSON.parse(v2).v, 2);
  // sin items hoy
  assert.equal(serializar(st0({}, 30), HOY).v1, JSON.stringify({ dia: HOY, items: [], meta: 30 }));
});

test('serializar: ida y vuelta', () => {
  let st = st0({}, 31);
  st = anadirItem(st, HOY, nuevo('Producto A'));
  st = anadirItem(st, sumarDias(HOY, -5), nuevo('Producto B'));
  st = fusionarV1(st, { dia: sumarDias(HOY, -2), meta: 31, items: [legacy('Producto C', 2)] }, HOY);
  const s = serializar(st, HOY);
  const r = cargarHistorico(s.v2, s.v1, HOY);
  assert.deepEqual(plano(r.st), plano(st));
  assert.equal('espejoV1' in r.st, false);
  assert.equal(r.danado, null);
  assert.equal(r.respaldoV1, null);
});

test('serializar: tamaño con 3 meses llenos', () => {
  let st = st0();
  for (let i = 0; i < DIAS_HISTORICO; i++) {
    for (let j = 0; j < 15; j++) {
      st = anadirItem(st, sumarDias(HOY, -i), crearItem({ n: 'Producto genérico ' + j, d: '125 g', h: '12:34',
        valores: { kcal: '123,45', sat: '12,34', azu: '23,45', pro: '7,89' }, modo: '100', cantidad: '125' }));
    }
  }
  const { v2, v1 } = serializar(st, HOY);
  assert.ok(v2.length < 400000, String(v2.length));
  assert.ok(v1.length < 5000);
});

test('operaciones del día: inmutables', () => {
  const a = nuevo('Producto A'), b = nuevo('Producto B');
  const s0 = st0({}, 30);
  const s1 = anadirItem(s0, HOY, a);
  assert.deepEqual(Object.keys(s0.dias), []);
  assert.equal(s1.dias[HOY].meta, 30);
  const s2 = anadirItem(s1, HOY, b);
  assert.equal(s1.dias[HOY].items.length, 1);
  assert.equal(s2.dias[HOY].items.length, 2);
  const s3 = quitarItem(s2, HOY, 0);
  assert.deepEqual(itemsDe(s3, HOY).map(i => i.n), ['Producto B']);
  assert.equal(s2.dias[HOY].items.length, 2);
  assert.deepEqual(Object.keys(quitarItem(s3, HOY, 0).dias), []);
  assert.deepEqual(plano(quitarItem(s3, '2026-01-01', 0)), plano(s3));
  const s4 = vaciarDia(s2, HOY);
  assert.deepEqual(Object.keys(s4.dias), []);
  assert.equal(s2.dias[HOY].items.length, 2);
  const s5 = ponerMeta(s2, 40, HOY);
  assert.equal(s5.meta, 40);
  assert.equal(s5.dias[HOY].meta, 40);
  assert.equal(s2.meta, 30);
  assert.equal(s2.dias[HOY].meta, 30);
  assert.equal(ponerMeta(s2, -3, HOY).meta, 30);
  assert.equal(ponerMeta(s0, 25, HOY).dias[HOY], undefined);
  const itemsCopia = itemsDe(s2, HOY);
  itemsCopia.pop();
  assert.equal(s2.dias[HOY].items.length, 2);
});

test('totalesDia: suma y marca incompletos', () => {
  const a = nuevo('A'), b = nuevo('B', 100);
  const t = totalesDia([a, b]);
  casi(t.p, a.p + b.p);
  casi(t.kcal, 125 + 50);
  assert.equal(t.completo, true);
  const t2 = totalesDia([a, { ...legacy('C', 2), kcal: null, sat: null, azu: null, pro: null, b: null }]);
  casi(t2.p, a.p + 2);
  casi(t2.kcal, 125);
  assert.equal(t2.completo, false);
  assert.deepEqual(totalesDia([]), { p: 0, kcal: 0, sat: 0, azu: 0, pro: 0, completo: true });
});

/* ---- Historial ---- */

// Item con unos puntos dados y nutrientes conocidos (sintético).
const conPuntos = (p, kcal = 100, azu = 10) => ({ n: 'Producto', p, d: '1 ración', h: '12:00', kcal, sat: 1, azu, pro: 1,
  b: { modo: 'rac', c: 1, v: { kcal, sat: 1, azu, pro: 1 } } });
const migrado = p => ({ ...legacy('Producto viejo', p), kcal: null, sat: null, azu: null, pro: null, b: null });

test('resumen: medias y días dentro', () => {
  const st = st0({
    '2026-11-02': { meta: 33, items: [conPuntos(30, 1500, 40)] },
    '2026-11-03': { meta: 33, items: [conPuntos(20, 1000, 20), conPuntos(13, 900, 30)] },
    '2026-11-04': { meta: 33, items: [conPuntos(40, 2000, 60)] },
    '2026-10-31': { meta: 33, items: [conPuntos(99)] },  // fuera del rango pedido
  });
  const r = resumen(st, '2026-11-01', '2026-11-30');
  assert.equal(r.dias, 3);
  casi(r.mediaPuntos, (30 + 33 + 40) / 3);
  assert.equal(r.dentro, 2);
  casi(r.mediaKcal, (1500 + 1900 + 2000) / 3);
  casi(r.mediaAzu, (40 + 50 + 60) / 3);
  // un día migrado cuenta para los puntos pero no para las medias de kcal/azúcares
  const st2 = anadirItem(st, '2026-11-05', migrado(10));
  const r2 = resumen(st2, '2026-11-01', '2026-11-30');
  assert.equal(r2.dias, 4);
  casi(r2.mediaPuntos, (30 + 33 + 40 + 10) / 4);
  assert.equal(r2.dentro, 3);
  casi(r2.mediaKcal, (1500 + 1900 + 2000) / 3);
  // la meta es la de cada día
  const st3 = anadirItem(st0({}, 50), '2026-11-06', conPuntos(40));
  assert.equal(resumen(ponerMeta(st3, 33, HOY), '2026-11-01', '2026-11-30').dentro, 1);
  // sin días
  assert.deepEqual(resumen(st0(), '2026-11-01', '2026-11-30'), { dias: 0, mediaPuntos: null, dentro: 0, mediaKcal: null, mediaAzu: null });
  assert.equal(resumen(st0({ '2026-11-07': { meta: 33, items: [migrado(5)] } }), '2026-11-01', '2026-11-30').mediaKcal, null);
});

test('mesesNavegables: del mes de hace 91 días al de hoy', () => {
  assert.deepEqual(mesesNavegables(HOY), { min: '2026-08', max: '2026-11' });
  assert.deepEqual(mesesNavegables('2027-01-31'), { min: '2026-11', max: '2027-01' });
  assert.deepEqual(mesesNavegables('2026-03-02'), { min: '2025-12', max: '2026-03' });
});

test('mesCalendario: lunes primero y estados', () => {
  const st = st0({
    '2026-11-03': { meta: 33, items: [conPuntos(40)] },
    '2026-11-04': { meta: 33, items: [conPuntos(33)] },
    '2026-11-05': { meta: 45, items: [conPuntos(40)] },
    '2026-08-15': { meta: 33, items: [conPuntos(10)] },  // hace 92 días: fuera de rango
  }, 35);
  const nov = mesCalendario(st, 2026, 11, HOY).semanas;
  assert.equal(nov.length, 6);
  assert.ok(nov.every(s => s.length === 7));
  assert.deepEqual(nov[0].slice(0, 6), [null, null, null, null, null, null]);
  assert.equal(nov[0][6].dia, '2026-11-01');
  assert.equal(nov[0][6].num, 1);
  assert.equal(nov[1][0].dia, '2026-11-02'); // lunes
  const celda = d => nov.flat().find(c => c && c.dia === d);
  assert.deepEqual(celda('2026-11-03'), { dia: '2026-11-03', num: 3, puntos: 40, meta: 33, estado: 'encima', enRango: true, esHoy: false });
  assert.equal(celda('2026-11-04').estado, 'dentro');
  assert.equal(celda('2026-11-05').estado, 'dentro'); // meta de ESE día
  assert.equal(celda('2026-11-05').meta, 45);
  assert.deepEqual(celda('2026-11-06'), { dia: '2026-11-06', num: 6, puntos: null, meta: 35, estado: 'sin', enRango: true, esHoy: false });
  assert.equal(celda(HOY).esHoy, true);
  assert.equal(celda('2026-11-16').enRango, false); // futuro
  assert.equal(nov.flat().filter(Boolean).length, 30);
  assert.deepEqual(nov[5].slice(1), [null, null, null, null, null, null]);

  const feb = mesCalendario(st, 2027, 2, '2027-02-20').semanas;
  assert.equal(feb.length, 4);
  assert.ok(feb.flat().every(Boolean));
  assert.equal(feb[0][0].dia, '2027-02-01');
  assert.equal(feb[3][6].dia, '2027-02-28');

  const ago = mesCalendario(st, 2026, 8, HOY).semanas.flat().filter(Boolean);
  const a15 = ago.find(c => c.num === 15), a16 = ago.find(c => c.num === 16);
  assert.equal(a15.enRango, false);
  assert.equal(a15.puntos, null);
  assert.equal(a15.estado, 'sin');
  assert.equal(a16.enRango, true);
});

test('serieMes: un elemento por día del mes', () => {
  const st = st0({ '2026-11-03': { meta: 33, items: [conPuntos(40)] } });
  const s = serieMes(st, 2026, 11, HOY);
  assert.equal(s.length, 30);
  assert.deepEqual(s[2], { dia: '2026-11-03', num: 3, puntos: 40, meta: 33 });
  assert.deepEqual(s[0], { dia: '2026-11-01', num: 1, puntos: null, meta: 33 });
  assert.equal(s[29].dia, '2026-11-30');
  assert.equal(serieMes(st, 2027, 2, '2027-02-20').length, 28);
  assert.equal(serieMes(st, 2028, 2, '2028-02-20').length, 29);
});

/* ---- Productos ---- */

const tomado = (n, v, h, cantidad = 50, modo = '100') =>
  crearItem({ n, d: cantidad + (modo === '100' ? ' g' : ' raciones'), h, valores: v, modo, cantidad });
const V1 = { kcal: 250, sat: 2, azu: 10, pro: 5 };

test('productos: agrupa y cuenta', () => {
  let st = st0();
  st = anadirItem(st, '2026-11-01', tomado('Producto A', V1, '09:00', 50));
  st = anadirItem(st, '2026-11-03', tomado('  producto a ', V1, '08:00', 80));
  st = anadirItem(st, '2026-11-03', tomado('PRODUCTO A', V1, '20:30', 120));
  st = anadirItem(st, '2026-11-02', tomado('Producto A', { ...V1, kcal: 260 }, '10:00'));  // otros valores → otro producto
  st = anadirItem(st, '2026-11-04', tomado('Producto B', { kcal: 97, sat: 3.6, azu: 3, pro: 6 }, '07:00', 2, 'rac'));
  st = anadirItem(st, '2026-11-05', migrado(4));                                            // sin base → no entra
  const ps = productos(st);
  assert.equal(ps.length, 3);
  // orden por último uso, descendente
  assert.deepEqual(ps.map(p => p.ultimoDia), ['2026-11-04', '2026-11-03', '2026-11-02']);
  const a = ps[1];
  assert.equal(a.veces, 3);
  assert.equal(a.n, 'PRODUCTO A');
  assert.equal(a.modo, '100');
  assert.deepEqual(a.v, V1);
  assert.equal(a.ultimoDia, '2026-11-03');
  assert.equal(a.ultimaHora, '20:30');
  assert.equal(a.ultimaCantidad, 120);
  casi(a.puntosRef, puntos(V1, { modo: '100', cantidad: 100 }));
  assert.equal(a.clave, 'producto a|100|250|2|10|5');
  const b = ps[0];
  assert.equal(b.modo, 'rac');
  assert.equal(b.veces, 1);
  assert.equal(b.ultimaCantidad, 2);
  casi(b.puntosRef, puntos({ kcal: 97, sat: 3.6, azu: 3, pro: 6 }, { modo: 'rac', cantidad: 1 }));
  assert.equal(ps[2].veces, 1);
  assert.equal(ps.some(p => p.n === 'Producto viejo'), false);
  // nombres que parecen claves de prototipo no rompen el agrupado
  const raro = anadirItem(anadirItem(st0(), HOY, tomado('__proto__', V1, '09:00')), HOY, tomado('constructor', V1, '10:00'));
  assert.deepEqual(productos(raro).map(p => p.n), ['constructor', '__proto__']);
  assert.equal({}.veces, undefined);
  assert.deepEqual(productos(st0()), []);
});

test('productos: se poda con los días', () => {
  let st = st0();
  st = anadirItem(st, sumarDias(HOY, -92), tomado('Producto viejo', V1, '09:00'));
  st = anadirItem(st, sumarDias(HOY, -91), tomado('Producto límite', V1, '09:00'));
  assert.equal(productos(st).length, 2);
  const p = productos(podar(st, HOY));
  assert.deepEqual(p.map(x => x.n), ['Producto límite']);
});

/* ---- Recientes ---- */

test('recientes: los 5 últimos productos distintos por último uso', () => {
  let st = st0();
  // 7 productos distintos, uno al día; el Producto 3 se repite el último día (pasa a ser el más reciente)
  for (let i = 1; i <= 7; i++) st = anadirItem(st, `2026-11-0${i}`, tomado('Producto ' + i, { ...V1, kcal: 100 + i }, '09:00', 10 * i));
  st = anadirItem(st, '2026-11-08', tomado('producto 3', { ...V1, kcal: 103 }, '08:00', 75));
  st = anadirItem(st, '2026-11-09', migrado(4));   // migrado de v1: sin base, no entra
  const r = recientes(st);
  assert.equal(r.length, 5);
  assert.deepEqual(r.map(p => p.n), ['producto 3', 'Producto 7', 'Producto 6', 'Producto 5', 'Producto 4']);
  assert.equal(r[0].ultimaCantidad, 75);
  assert.equal(r.some(p => p.n === 'Producto viejo'), false);
  assert.deepEqual(plano(r), plano(productos(st).slice(0, 5)));
  assert.equal(recientes(st, 2).length, 2);
  assert.deepEqual(recientes(st0()), []);
  assert.deepEqual(recientes(st0({ [HOY]: { meta: 33, items: [migrado(3)] } })), []);
});

test('formularioDe: textos con coma, modo y última cantidad, ida y vuelta', () => {
  let st = st0();
  const vRac = { kcal: 97.5, sat: 3.6, azu: 2.5, pro: 6 };
  st = anadirItem(st, '2026-11-04', tomado('Producto B', vRac, '07:00', 1.5, 'rac'));
  st = anadirItem(st, '2026-11-05', tomado('Producto A', V1, '09:00', 125));
  const [a, b] = recientes(st);
  const fa = formularioDe(a), fb = formularioDe(b);
  assert.deepEqual(fa, { nombre: 'Producto A', modo: '100', kcal: '250', sat: '2', azu: '10', pro: '5', peso: '125' });
  assert.deepEqual(fb, { nombre: 'Producto B', modo: 'rac', kcal: '97,5', sat: '3,6', azu: '2,5', pro: '6', peso: '1,5' });
  for (const [p, f] of [[a, fa], [b, fb]]) {
    const deTextos = puntos({ kcal: f.kcal, sat: f.sat, azu: f.azu, pro: f.pro }, { modo: f.modo, cantidad: f.peso });
    casi(deTextos, puntos(p.v, { modo: p.modo, cantidad: p.ultimaCantidad }));
  }
});
