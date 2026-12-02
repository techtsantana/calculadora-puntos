import { test } from 'node:test';
import assert from 'node:assert/strict';
import { puntos, parseNum, tieneValores, totalDia, hoyLocal, cargarEstado } from '../src/js/calc.js';

const casi = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test('fórmula por 100 g', () => {
  // 250*0.0305 + 2*0.275 + 10*0.12 - 5*0.098 = 7.625 + 0.55 + 1.2 - 0.49 = 8.885
  casi(puntos({ kcal: 250, sat: 2, azu: 10, pro: 5 }), 8.885);
});

test('escala por gramos de la ración', () => {
  casi(puntos({ kcal: 250, sat: 2, azu: 10, pro: 5 }, { modo: '100', cantidad: 50 }), 8.885 / 2);
});

test('modo ración multiplica por nº de raciones', () => {
  casi(puntos({ kcal: 100 }, { modo: 'rac', cantidad: 2 }), 6.1);
  casi(puntos({ kcal: 100 }, { modo: 'rac' }), 3.05);
});

test('nunca devuelve negativos (mucha proteína)', () => {
  assert.equal(puntos({ kcal: 10, pro: 30 }), 0);
});

test('acepta coma decimal y texto', () => {
  assert.equal(parseNum('1,5'), 1.5);
  assert.equal(parseNum(' 2.25 '), 2.25);
  assert.equal(parseNum(''), 0);
  assert.equal(parseNum('abc'), 0);
  assert.equal(parseNum(-3), 0);
  casi(puntos({ kcal: '100', sat: '1,0' }), 3.05 + 0.275);
});

test('tieneValores', () => {
  assert.equal(tieneValores({ kcal: '', sat: '0' }), false);
  assert.equal(tieneValores({ pro: '3' }), true);
});

test('totalDia suma los puntos', () => {
  casi(totalDia([{ p: 1.5 }, { p: 2.25 }, {}]), 3.75);
});

test('hoyLocal usa la fecha local, no UTC', () => {
  assert.equal(hoyLocal(new Date(2026, 0, 5, 0, 30)), '2026-01-05');
});

test('cargarEstado: día nuevo vacía la lista y conserva la meta', () => {
  const st = cargarEstado({ dia: '2026-01-01', items: [{ p: 3 }], meta: 25 }, '2026-01-02');
  assert.deepEqual(st, { dia: '2026-01-02', items: [], meta: 25 });
});

test('cargarEstado: mismo día conserva la lista; datos corruptos → valores por defecto', () => {
  assert.equal(cargarEstado({ dia: '2026-01-02', items: [{ p: 3 }] }, '2026-01-02').items.length, 1);
  assert.deepEqual(cargarEstado('basura', '2026-01-02'), { dia: '2026-01-02', items: [], meta: 33 });
  assert.equal(cargarEstado({ dia: '2026-01-02', items: null, meta: -1 }, '2026-01-02').meta, 33);
});
