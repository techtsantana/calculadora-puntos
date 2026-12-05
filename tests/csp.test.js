// La CSP de index.html es la del contrato (ADR-0003) y casa con las URL del OCR de scanner.js y sw.js.
// Se leen como texto: no hay navegador. Si sube tesseract.js, estos tests obligan a cambiarlo todo a la vez.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const raiz = new URL('../src/', import.meta.url);
const leer = ruta => readFileSync(new URL(ruta, raiz), 'utf8');
const html = leer('index.html');
const scanner = leer('js/scanner.js');
const sw = leer('sw.js');

const CSP_CONTRATO = {
  'default-src': ["'self'"],
  'script-src': [
    "'self'", "'wasm-unsafe-eval'",
    'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',
    'https://cdn.jsdelivr.net/npm/tesseract.js@v5.1.1/dist/worker.min.js',
    'https://cdn.jsdelivr.net/npm/tesseract.js-core@v5.1.1/',
  ],
  'worker-src': ["'self'", 'blob:'],
  'connect-src': ["'self'", 'data:', 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/'],
  'img-src': ["'self'", 'blob:'],
  'style-src': ["'self'"],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'none'"],
};

const metasCSP = [...html.matchAll(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"\s*>/gi)];

/** 'a b; c d' → { a: ['b'], c: ['d'] } */
function parsear(csp) {
  const dir = {};
  for (const trozo of csp.split(';')) {
    const [nombre, ...fuentes] = trozo.trim().split(/\s+/).filter(Boolean);
    if (nombre) dir[nombre] = fuentes;
  }
  return dir;
}

const csp = () => parsear(metasCSP[0][1]);

test('csp: la meta de index.html es la del contrato y va antes de cualquier recurso', () => {
  assert.equal(metasCSP.length, 1, 'tiene que haber exactamente una <meta> CSP');
  assert.equal((html.match(/http-equiv="Content-Security-Policy"/gi) || []).length, 1);
  const pos = metasCSP[0].index;
  assert.ok(pos < html.indexOf('<link'), 'la CSP tiene que ir antes del primer <link>');
  assert.ok(pos < html.indexOf('<script'), 'la CSP tiene que ir antes del primer <script>');
  assert.ok(html.indexOf('<meta charset="utf-8">') < pos, 'la CSP va tras <meta charset>');
  assert.deepEqual(csp(), CSP_CONTRATO);
});

test('csp: sin comodines ni inline', () => {
  const fuentes = Object.values(csp()).flat();
  for (const prohibida of ["'unsafe-inline'", "'unsafe-eval'", 'https:', '*', 'https://cdn.jsdelivr.net', 'https://cdn.jsdelivr.net/']) {
    assert.ok(!fuentes.includes(prohibida), `fuente prohibida en la CSP: ${prohibida}`);
  }
  for (const f of fuentes.filter(x => x.startsWith('https://'))) {
    assert.ok(new URL(f).pathname.length > 1, `host sin ruta en la CSP: ${f}`);
  }
  assert.ok(!/<script(?![^>]*\ssrc=)[^>]*>/i.test(html), 'script inline en index.html');
  assert.ok(!/<style[\s>]/i.test(html), '<style> en index.html');
  assert.ok(!/\sstyle=/i.test(html), 'atributo style= en index.html');
  assert.ok(!/\son[a-z]+=/i.test(html), 'manejador on*= en index.html');
});

test('csp: las URL del OCR coinciden con scanner.js y sw.js', () => {
  const url = scanner.match(/const TESSERACT_URL = '([^']+)';/);
  assert.ok(url, 'no encuentro TESSERACT_URL en scanner.js');
  const scriptSrc = csp()['script-src'];
  assert.ok(scriptSrc.includes(url[1]), 'TESSERACT_URL no está en script-src');

  const version = url[1].match(/tesseract\.js@(\d+\.\d+\.\d+)\//)[1];
  assert.equal(version, '5.1.1');
  const ocr = [...scriptSrc, ...csp()['connect-src']].filter(f => f.includes('tesseract'));
  for (const v of [`tesseract.js@${version}/dist/tesseract.min.js`, `tesseract.js@v${version}/dist/worker.min.js`, `tesseract.js-core@v${version}/`]) {
    assert.ok(ocr.some(f => f.endsWith(v)), `falta ${v} en la CSP`);
  }
  assert.ok(sw.includes(`const CACHE_OCR = 'ocr-tesseract-${version}';`), 'CACHE_OCR no casa con TESSERACT_URL');

  const sri = scanner.match(/const TESSERACT_SRI = '([^']+)';/);
  assert.ok(sri, 'no encuentro TESSERACT_SRI en scanner.js');
  assert.match(sri[1], /^sha384-[A-Za-z0-9+/]{64}$/);
});
