// Ciclo de vida del worker OCR (precargar / obtenerWorker) con un Tesseract falso: sin red ni navegador.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';

let n = 0;
const ventanaOriginal = globalThis.window;
const documentoOriginal = globalThis.document;
afterEach(() => {
  if (ventanaOriginal === undefined) delete globalThis.window; else globalThis.window = ventanaOriginal;
  if (documentoOriginal === undefined) delete globalThis.document; else globalThis.document = documentoOriginal;
});

/** Instancia fresca de scanner.js (cada query string es un módulo distinto) con un window.Tesseract falso. */
async function conFalso({ createWorker, reinitialize } = {}) {
  const r = { create: [], reinit: [], term: 0 };
  globalThis.window = {
    Tesseract: {
      createWorker(langs, oem, opts) {
        r.create.push([langs, oem, opts]);
        if (createWorker) return createWorker(opts);
        return Promise.resolve({
          async reinitialize(l, o) { r.reinit.push([l, o]); if (reinitialize) await reinitialize(l); },
          async terminate() { r.term++; },
        });
      },
    },
  };
  const m = await import(new URL('../src/js/scanner.js?t=' + ++n, import.meta.url));
  return { m, r };
}

test('solo español: createWorker("spa", 1) y ningún reinitialize', async () => {
  const { m, r } = await conFalso();
  assert.equal(await m.precargar(['spa']), true);
  assert.equal(r.create.length, 1);
  assert.equal(r.create[0][0], 'spa');
  assert.equal(r.create[0][1], 1);
  assert.equal(typeof r.create[0][2].errorHandler, 'function');
  assert.equal(r.reinit.length, 0);
});

test('español + inglés: se crea con español y se reinicializa con los dos', async () => {
  const { m, r } = await conFalso();
  assert.equal(await m.precargar(['spa', 'eng']), true);
  assert.equal(r.create.length, 1);
  assert.equal(r.create[0][0], 'spa');
  assert.deepEqual(r.reinit, [[['spa', 'eng'], 1]]);
});

test('dos precargas a la vez comparten worker', async () => {
  const { m, r } = await conFalso();
  assert.deepEqual(await Promise.all([m.precargar(['spa', 'eng']), m.precargar(['spa', 'eng'])]), [true, true]);
  assert.equal(r.create.length, 1);
  assert.equal(r.reinit.length, 1);
});

test('cambiar de idiomas reutiliza el worker', async () => {
  const { m, r } = await conFalso();
  assert.equal(await m.precargar(['spa']), true);
  assert.equal(await m.precargar(['spa', 'fra']), true);
  assert.equal(r.create.length, 1);
  assert.deepEqual(r.reinit, [[['spa', 'fra'], 1]]);
  assert.equal(r.term, 0);
});

test('H1: si reinitialize falla se termina el worker y el siguiente intento crea otro', async () => {
  const { m, r } = await conFalso({ reinitialize: async () => { throw new Error('sin red'); } });
  assert.equal(await m.precargar(['spa', 'deu']), false);
  assert.equal(r.term, 1);
  assert.equal(await m.precargar(['spa']), true);
  assert.equal(r.create.length, 2);
});

test('createWorker colgado que avisa por errorHandler → false, sin colgarse', { timeout: 2000 }, async () => {
  const { m, r } = await conFalso({ createWorker: opts => { opts.errorHandler('x'); return new Promise(() => {}); } });
  assert.equal(await m.precargar(['spa']), false);
  assert.equal(r.create.length, 1);
});

test('cargarScript pide tesseract con integrity y crossorigin', async () => {
  const { m } = await conFalso();
  const tesseract = window.Tesseract;
  globalThis.window = {};
  const anadidos = [];
  globalThis.document = {
    createElement: tipo => ({ tipo }),
    head: {
      append(s) {
        anadidos.push({ ...s }); // copia: integrity y crossOrigin tienen que estar ANTES de append
        window.Tesseract = tesseract;
        s.onload();
      },
    },
  };
  assert.equal(await m.precargar(['spa']), true);
  assert.equal(anadidos.length, 1);
  const [s] = anadidos;
  assert.equal(s.tipo, 'script');
  assert.equal(s.src, 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js');
  assert.equal(s.integrity, 'sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F');
  assert.equal(s.crossOrigin, 'anonymous');
});

test('lista blanca: los idiomas se filtran antes de llegar a Tesseract', async () => {
  const { m, r } = await conFalso();
  assert.equal(await m.precargar(['../x', 'eng']), true);
  assert.equal(r.create[0][0], 'spa');
  assert.deepEqual(r.reinit, [[['spa', 'eng'], 1]]);
});
