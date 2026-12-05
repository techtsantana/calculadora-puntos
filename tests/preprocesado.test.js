import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LADO_MAX_A, LADO_MAX_B, LADO_MIN,
  factorEscala, aGrises, umbralOtsu, binarizar, binarizarAdaptativo, volcarGris,
  FRANJAS_B, ALTO_FRANJA_B, franjasHorizontales,
} from '../src/js/preprocesado.js';

const casi = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≈ ${b}`);

test('constantes de escala', () => {
  assert.equal(LADO_MAX_A, 1600);
  assert.equal(LADO_MAX_B, 2000);
  assert.equal(LADO_MIN, 1000);
});

test('factorEscala: reduce las grandes, amplía las pequeñas (como mucho ×2) y deja las intermedias', () => {
  casi(factorEscala(4000, 3000, LADO_MAX_A), 0.4);
  casi(factorEscala(4000, 3000, LADO_MAX_B), 0.5);
  casi(factorEscala(800, 600, LADO_MAX_A), 1.25);
  assert.equal(factorEscala(300, 200, LADO_MAX_A), 2);
  assert.equal(factorEscala(1200, 900, LADO_MAX_A), 1);
  // el lado mayor manda, sea ancho o alto
  casi(factorEscala(3000, 4000, LADO_MAX_A), 0.4);
});

test('factorEscala: entradas no válidas → 1', () => {
  assert.equal(factorEscala(0, 10, LADO_MAX_A), 1);
  assert.equal(factorEscala(NaN, 5, LADO_MAX_A), 1);
  assert.equal(factorEscala(-3, 5, LADO_MAX_A), 1);
  assert.equal(factorEscala(10, Infinity, LADO_MAX_A), 1);
});

test('aGrises: luminancia redondeada e ignora el alfa', () => {
  const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 0]);
  const g = aGrises(rgba);
  assert.ok(g instanceof Uint8ClampedArray);
  assert.deepEqual([...g], [76, 150, 29, 255]);
});

test('umbralOtsu: imagen bimodal → umbral entre las dos poblaciones y binarizar las separa', () => {
  const g = new Uint8ClampedArray(200);
  g.fill(20, 0, 100); g.fill(220, 100);
  const t = umbralOtsu(g);
  assert.ok(Number.isInteger(t));
  assert.ok(t >= 20 && t < 220, `t = ${t}`);
  const b = binarizar(g, t);
  assert.ok(b.slice(0, 100).every(v => v === 0));
  assert.ok(b.slice(100).every(v => v === 255));
});

test('umbralOtsu: imagen uniforme o vacía → 127', () => {
  assert.equal(umbralOtsu(new Uint8ClampedArray(50).fill(200)), 127);
  assert.equal(umbralOtsu(new Uint8ClampedArray(0)), 127);
});

test('binarizar: solo 0 y 255, blanco si v > umbral', () => {
  const b = binarizar(new Uint8ClampedArray([0, 99, 100, 101, 255]), 100);
  assert.ok(b instanceof Uint8ClampedArray);
  assert.deepEqual([...b], [0, 0, 0, 255, 255]);
});

// 64×64: luz que cae de 255 (izquierda) a 90 (derecha) y un trazo vertical 60 niveles más oscuro
// que su fondo en cada mitad. Simula una etiqueta con sombra.
function conSombra() {
  const W = 64, H = 64, g = new Uint8ClampedArray(W * H);
  const fondo = x => Math.round(255 - (165 * x) / (W - 1));
  const trazo = x => (x >= 14 && x <= 16) || (x >= 46 && x <= 48);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) g[y * W + x] = fondo(x) - (trazo(x) && y >= 8 && y < 56 ? 60 : 0);
  }
  return { W, H, g, trazo };
}

test('binarizarAdaptativo: con sombra, el trazo sale negro en las dos mitades y el fondo blanco', () => {
  const { W, H, g, trazo } = conSombra();
  const b = binarizarAdaptativo(g, W, H);
  assert.ok(b instanceof Uint8ClampedArray);
  assert.equal(b.length, W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const esTrazo = trazo(x) && y >= 8 && y < 56;
      assert.equal(b[y * W + x], esTrazo ? 0 : 255, `(${x},${y})`);
    }
  }
  // Un umbral global no lo consigue: o pierde el trazo de la mitad clara o ennegrece fondo de la oscura.
  const global = binarizar(g, umbralOtsu(g));
  const pierdeTrazoClaro = global[20 * W + 15] !== 0;
  const ennegreceFondoOscuro = global[20 * W + 60] === 0;
  assert.ok(pierdeTrazoClaro || ennegreceFondoOscuro, 'el umbral global debería fallar con esta sombra');
});

test('binarizarAdaptativo: respeta ventana y sensibilidad explícitas', () => {
  const { W, H, g } = conSombra();
  const b = binarizarAdaptativo(g, W, H, { ventana: 9, sensibilidad: 15 });
  assert.equal(b[20 * W + 15], 0);
  assert.equal(b[20 * W + 47], 0);
  assert.equal(b[2 * W + 30], 255);
});

test('binarizarAdaptativo: longitud que no cuadra → RangeError', () => {
  assert.throws(() => binarizarAdaptativo(new Uint8ClampedArray(10), 4, 4), RangeError);
});

test('volcarGris: R = G = B = v y alfa 255 sobre el RGBA dado', () => {
  const rgba = new Uint8ClampedArray(8).fill(7);
  const r = volcarGris(new Uint8ClampedArray([0, 200]), rgba);
  assert.equal(r, rgba);
  assert.deepEqual([...rgba], [0, 0, 0, 255, 200, 200, 200, 255]);
});

test('constantes de la pasada B en franjas', () => {
  assert.equal(FRANJAS_B, 2);
  assert.equal(ALTO_FRANJA_B, 0.6);
});

test('franjasHorizontales: 2 franjas de 0,6 solapadas sobre 1500×2000', () => {
  assert.deepEqual(franjasHorizontales(1500, 2000), [
    { left: 0, top: 0, width: 1500, height: 1200 },
    { left: 0, top: 800, width: 1500, height: 1200 },
  ]);
});

test('franjasHorizontales: 3 franjas de 0,45 sobre 100×1000', () => {
  const f = franjasHorizontales(100, 1000, 3, 0.45);
  assert.deepEqual(f.map(r => r.top), [0, 275, 550]);
  assert.deepEqual(f.map(r => r.height), [450, 450, 450]);
});

test('franjasHorizontales: cubren la imagen entera, sin huecos y dentro de sus límites', () => {
  for (const [ancho, alto] of [[1500, 2000], [1200, 1600], [999, 1001], [7, 13]]) {
    for (let n = 2; n <= 6; n++) {
      for (const fraccion of [0.25, 0.3, 0.36, 0.4, 0.45, 0.5, 0.6, 0.9]) {
        if (n * fraccion <= 1) continue;
        const caso = `${ancho}×${alto}, n=${n}, fracción=${fraccion}`;
        const f = franjasHorizontales(ancho, alto, n, fraccion);
        assert.equal(f.length, n, caso);
        assert.equal(f[0].top, 0, caso);
        assert.equal(f.at(-1).top + f.at(-1).height, alto, caso);
        for (let i = 0; i < f.length; i++) {
          const r = f[i];
          assert.ok(r.left === 0 && r.width === ancho, caso);
          assert.ok(r.top >= 0 && r.height > 0 && r.top + r.height <= alto, caso);
          if (i > 0) assert.ok(r.top <= f[i - 1].top + f[i - 1].height, `${caso}: hueco antes de la franja ${i}`);
        }
      }
    }
  }
});

test('franjasHorizontales: entradas no válidas → la imagen entera, o [] si las medidas no valen', () => {
  const entera = [{ left: 0, top: 0, width: 1500, height: 2000 }];
  assert.deepEqual(franjasHorizontales(1500, 2000, 1), entera);
  assert.deepEqual(franjasHorizontales(1500, 2000, 2, 0), entera);
  assert.deepEqual(franjasHorizontales(1500, 2000, 2, 1), entera);
  assert.deepEqual(franjasHorizontales(1500, 2000, NaN), entera);
  assert.deepEqual(franjasHorizontales(1500, 2000, 2, NaN), entera);
  assert.deepEqual(franjasHorizontales(0, 2000), []);
  assert.deepEqual(franjasHorizontales(1500, NaN), []);
});
