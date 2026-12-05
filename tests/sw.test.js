// El service worker precachea la app para que funcione sin conexión: un módulo de src/js que no esté en APP
// rompe el modo sin conexión. Se lee sw.js como texto (no se ejecuta: no hay navegador).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const raiz = new URL('../src/', import.meta.url);

test('sw: precachea todos los módulos de src/js', () => {
  const sw = readFileSync(new URL('sw.js', raiz), 'utf8');
  const lista = sw.match(/const APP = \[([\s\S]*?)\];/);
  assert.ok(lista, 'no encuentro la lista APP en sw.js');
  const modulos = readdirSync(new URL('js/', raiz)).filter(f => f.endsWith('.js'));
  assert.ok(modulos.includes('copia.js') && modulos.includes('vista-copia.js'));
  for (const m of modulos) assert.ok(lista[1].includes(`'js/${m}'`), `falta 'js/${m}' en APP de sw.js`);
});
