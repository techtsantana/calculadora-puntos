import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escala, rutaBarra, geometria, ESCALA_MAX } from '../src/js/grafica.js';

const casi = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${a} ≈ ${b}`);

// Serie sintética de 31 días: sin registro cada 4 días, por encima del objetivo cada 7.
const serie31 = Array.from({ length: 31 }, (_, i) => ({
  dia: `2026-12-${String(i + 1).padStart(2, '0')}`, num: i + 1,
  puntos: i % 4 === 3 ? null : i % 7 === 0 ? 45 : 20 + (i % 10), meta: i < 15 ? 33 : 30,
}));

test('escala: paso bonito, margen del 10 % y 3–5 marcas', () => {
  assert.deepEqual(escala(0), { yMax: 2, paso: 1, marcas: [0, 1, 2] });
  assert.deepEqual(escala(33), { yMax: 40, paso: 10, marcas: [0, 10, 20, 30, 40] });
  assert.deepEqual(escala(47), { yMax: 60, paso: 20, marcas: [0, 20, 40, 60] });
  assert.deepEqual(escala(120), { yMax: 150, paso: 50, marcas: [0, 50, 100, 150] });
  for (const m of [0, 1, 3, 7, 12, 33, 36.4, 47, 99, 120, 333, 1000, NaN, -5]) {
    const e = escala(m);
    assert.ok(e.marcas.length >= 3 && e.marcas.length <= 5, `${m}: ${e.marcas}`);
    if (m > 0) assert.ok(e.yMax >= m * 1.1 - 1e-9, `${m}: ${e.yMax}`);
    assert.equal(e.marcas[e.marcas.length - 1], e.yMax);
  }
});

const numeros = d => (d.match(/-?\d+(\.\d+)?/g) || []).map(Number);

test('rutaBarra: base plana y radio limitado', () => {
  // radio 4 normal: la ruta empieza y termina en la base (y + h) y los arcos tienen radio 4
  const d = rutaBarra(10, 20, 10, 50);
  assert.match(d, /^M10 70V24A4 4 0 0 1 14 20H16A4 4 0 0 1 20 24V70Z$/);
  // radio limitado por w/2
  assert.match(rutaBarra(0, 0, 3, 50), /A1\.5 1\.5 /);
  // radio limitado por h
  assert.match(rutaBarra(0, 47, 10, 3), /A3 3 /);
  // base plana: los dos verticales bajan a la misma y (la base) y no hay arcos abajo
  const d2 = rutaBarra(5, 10, 8, 30);
  assert.equal((d2.match(/A/g) || []).length, 2);
  assert.ok(d2.startsWith('M5 40') && d2.endsWith('V40Z'));
  // altura 0 o anchura 0: sin barra
  assert.equal(rutaBarra(0, 0, 10, 0), '');
  assert.equal(rutaBarra(0, 0, 0, 10), '');
});

test('geometria: 31 días a 330 px', () => {
  const g = geometria(serie31, { ancho: 330 });
  assert.equal(g.alto, 180);
  assert.equal(g.x0, 30);
  assert.equal(g.plotW, 294);
  assert.equal(g.plotH, 150);
  assert.equal(g.yBase, 158);
  const ranura = g.plotW / 31;
  assert.equal(g.barras.length, 31);
  g.barras.forEach((b, i) => {
    assert.equal(b.toque.w, ranura);
    assert.equal(b.toque.h, g.plotH);
    assert.equal(b.toque.y, 8);
    casi(b.toque.x, g.x0 + i * ranura);
    if (serie31[i].puntos === null) { assert.equal(b.d, ''); assert.equal(b.encima, false); return; }
    // M x base V y+r A r r 0 0 1 x+r y H x+w-r A r r 0 0 1 x+w y+r V base Z → x = n[0], x+w = n[16], y = n[9]
    const n = numeros(b.d);
    assert.equal(n.length, 19, b.d);
    const x = n[0], xDer = n[16], yArriba = n[9];
    assert.ok(x >= g.x0 && xDer <= g.x0 + g.plotW + 1e-6, `barra ${i} fuera del área`);
    assert.ok(yArriba >= 8 && yArriba < g.yBase, `barra ${i} fuera del área en vertical`);
    casi(x, g.x0 + i * ranura + 1, 0.01);
    casi(xDer - x, ranura - 2, 0.02);
    assert.equal(n[1], g.yBase);
    assert.equal(n[18], g.yBase);
    assert.equal(b.encima, serie31[i].puntos > serie31[i].meta);
  });
  // hueco exacto de 2 px entre una barra y la siguiente
  for (let i = 0; i < 30; i++) {
    const finI = g.x0 + i * ranura + 1 + (ranura - 2);
    const iniSig = g.x0 + (i + 1) * ranura + 1;
    casi(iniSig - finI, 2);
  }
  assert.ok(Math.max(2, ranura - 2) >= 2);
  // radio ≤ 4 y solo arriba
  for (const b of g.barras.filter(b => b.d)) {
    for (const m of b.d.matchAll(/A([\d.]+) ([\d.]+)/g)) assert.ok(Number(m[1]) <= 4);
    assert.equal((b.d.match(/A/g) || []).length, 2);
  }
  // etiquetas X: ≤ 7, separadas ≥ 24 px y dentro del área
  assert.ok(g.etiquetasX.length <= 7 && g.etiquetasX.length >= 2);
  assert.deepEqual(g.etiquetasX.map(e => e.texto), ['1', '5', '10', '15', '20', '25', '30']);
  for (let i = 1; i < g.etiquetasX.length; i++) assert.ok(g.etiquetasX[i].x - g.etiquetasX[i - 1].x >= 24);
  // marcas del eje Y: 3–5, de la base hacia arriba
  assert.ok(g.marcas.length >= 3 && g.marcas.length <= 5);
  assert.equal(g.marcas[0].y, g.yBase);
  assert.equal(g.marcas[g.marcas.length - 1].y, 8);
  assert.deepEqual(g.marcas.map(m => m.valor), [0, 20, 40, 60]);
});

test('geometria: objetivo escalonado con la meta de cada día', () => {
  const g = geometria(serie31, { ancho: 330 });
  // una sola subida/bajada (33 → 30 en el día 16) y 31 tramos horizontales
  assert.equal((g.objetivo.match(/V/g) || []).length, 1);
  assert.equal((g.objetivo.match(/H/g) || []).length, 31);
  assert.ok(g.objetivo.startsWith('M30 '));
  const y33 = g.yBase - 33 / g.yMax * g.plotH, y30 = g.yBase - 30 / g.yMax * g.plotH;
  assert.ok(g.objetivo.startsWith(`M30 ${Math.round(y33 * 100) / 100}`));
  assert.ok(g.objetivo.includes(`V${Math.round(y30 * 100) / 100}`));
  assert.ok(g.objetivo.endsWith(`H${g.x0 + g.plotW}`));
});

test('geometria: meses de 28 días y ancho estrecho sin etiquetas solapadas', () => {
  const s28 = serie31.slice(0, 28);
  for (const ancho of [330, 260, 240, 200]) {
    const g = geometria(s28, { ancho });
    const t = g.etiquetasX.map(e => e.texto);
    assert.equal(t[0], '1');
    assert.equal(t[t.length - 1], '28');
    for (let i = 1; i < g.etiquetasX.length; i++) assert.ok(g.etiquetasX[i].x - g.etiquetasX[i - 1].x >= 24, `${ancho}: ${t}`);
  }
});

test('geometria: mes sin registros', () => {
  const vacia = serie31.map(s => ({ ...s, puntos: null }));
  const g = geometria(vacia, { ancho: 330 });
  assert.ok(g.barras.every(b => b.d === '' && !b.encima));
  assert.ok(g.yMax >= 33 * 1.1);
});

/* ---- S9: valores enormes o infinitos (el bucle de escala no terminaba con Number.MAX_VALUE) ---- */

test('escala: valores enormes o infinitos terminan con números finitos', () => {
  const tope = escala(ESCALA_MAX);
  for (const m of [Number.MAX_VALUE, Infinity, 1.6e308]) {
    const e = escala(m);
    assert.deepEqual(e, tope, String(m));
    assert.ok(Number.isFinite(e.yMax), `${m}: ${e.yMax}`);
    assert.ok(e.marcas.every(Number.isFinite), `${m}: ${e.marcas}`);
  }
  // -Infinity se trata como 0
  assert.deepEqual(escala(-Infinity), escala(0));
});

test('geometria: puntos enormes no salen del área ni generan NaN/Infinity', () => {
  const enorme = serie31.map((s, i) => ({ ...s, puntos: i === 2 ? Number.MAX_VALUE : i === 5 ? Infinity : s.puntos, meta: 33 }));
  const g = geometria(enorme, { ancho: 330 });
  assert.ok(Number.isFinite(g.yMax));
  for (const b of g.barras) {
    assert.ok(!/NaN|Infinity/.test(b.d), b.d);
    if (!b.d) continue;
    const n = numeros(b.d);
    assert.ok(n.every(Number.isFinite), b.d);
    const yArriba = n[9];
    assert.ok(yArriba >= 8 - 1e-6 && g.yBase - yArriba <= g.plotH + 1e-6, `altura fuera del área: ${b.d}`);
  }
  assert.ok(!/NaN|Infinity/.test(g.objetivo), g.objetivo);
  assert.ok(g.marcas.every(m => Number.isFinite(m.y) && Number.isFinite(m.valor)));
});
