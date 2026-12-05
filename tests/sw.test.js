// El service worker precachea la app para que funcione sin conexión: un módulo de src/js que no esté en APP
// rompe el modo sin conexión. Se lee sw.js como texto (no hay navegador); el handler fetch se ejecuta con vm.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const raiz = new URL('../src/', import.meta.url);

test('sw: precachea todos los módulos de src/js', () => {
  const sw = readFileSync(new URL('sw.js', raiz), 'utf8');
  const lista = sw.match(/const APP = \[([\s\S]*?)\];/);
  assert.ok(lista, 'no encuentro la lista APP en sw.js');
  const modulos = readdirSync(new URL('js/', raiz)).filter(f => f.endsWith('.js'));
  assert.ok(modulos.includes('copia.js') && modulos.includes('vista-copia.js'));
  for (const m of modulos) assert.ok(lista[1].includes(`'js/${m}'`), `falta 'js/${m}' en APP de sw.js`);
});

// A partir de aquí sí se ejecuta sw.js, en un contexto vm con self/caches/fetch falsos.
const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';

/** Carga sw.js con un acierto de caché `hit` y una red que devuelve `deRed`. */
function cargarSW({ hit, deRed }) {
  const handlers = {};
  const r = { fetch: 0, put: 0 };
  const contexto = {
    self: { addEventListener: (tipo, fn) => { handlers[tipo] = fn; }, skipWaiting() {}, clients: { claim() {} } },
    caches: {
      match: async () => hit,
      open: async () => ({ put: async () => { r.put++; } }),
      keys: async () => [],
    },
    fetch: async () => { r.fetch++; return deRed; },
    location: { origin: 'https://ejemplo.test' },
    URL,
    RegExp,
  };
  vm.runInNewContext(readFileSync(new URL('sw.js', raiz), 'utf8'), contexto);
  return { fetch: handlers.fetch, r };
}

/** Lanza el handler fetch del SW y devuelve lo que entrega a respondWith. */
function pedir(fetch, mode) {
  return new Promise(ok => {
    fetch({ request: { method: 'GET', url: TESSERACT_URL, mode }, respondWith: ok, waitUntil() {} });
  });
}

test('sw: no sirve una respuesta opaca a una petición CORS', async () => {
  const opaca = { type: 'opaque', ok: false };
  const cors = { type: 'cors', ok: true, clone() { return this; } };
  const { fetch, r } = cargarSW({ hit: opaca, deRed: cors });
  assert.equal(await pedir(fetch, 'cors'), cors);
  assert.equal(r.fetch, 1);
});

test('sw: con no-cors sí sirve la opaca', async () => {
  const opaca = { type: 'opaque', ok: false };
  const cors = { type: 'cors', ok: true, clone() { return this; } };
  const { fetch } = cargarSW({ hit: opaca, deRed: cors });
  assert.equal(await pedir(fetch, 'no-cors'), opaca);
});
