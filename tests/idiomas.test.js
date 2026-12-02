import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDIOMA_BASE, CLAVE_IDIOMAS, IDIOMAS_OCR, normalizarIdiomas, nombreIdioma } from '../src/js/idiomas.js';
import { detectarIdioma } from '../src/js/label-parser.js';

test('constantes', () => {
  assert.equal(IDIOMA_BASE, 'spa');
  assert.equal(CLAVE_IDIOMAS, 'puntos-idiomas-v1');
  assert.equal(IDIOMAS_OCR[0].ocr, 'spa');
  assert.ok(Object.isFrozen(IDIOMAS_OCR));
});

test('normalizarIdiomas: entrada ausente o corrupta → solo español', () => {
  for (const x of [null, undefined, 'basura', {}, 42, [], ['xxx']]) {
    assert.deepEqual(normalizarIdiomas(x), ['spa'], String(x));
  }
});

test('normalizarIdiomas: el español va siempre y primero', () => {
  assert.deepEqual(normalizarIdiomas(['eng']), ['spa', 'eng']);
});

test('normalizarIdiomas: lista blanca, sin duplicados y en el orden de IDIOMAS_OCR', () => {
  assert.deepEqual(normalizarIdiomas(['nld', 'spa', 'eng', 'eng', 'xxx', '../x']), ['spa', 'eng', 'nld']);
  assert.deepEqual(normalizarIdiomas(JSON.parse('["../x","eng","eng"]')), ['spa', 'eng']);
});

test('normalizarIdiomas: claves de prototipo y no-strings no pasan', () => {
  assert.deepEqual(normalizarIdiomas(['constructor', '__proto__', 'toString', 'eng']), ['spa', 'eng']);
  assert.deepEqual(normalizarIdiomas([{ toString: () => 'eng' }, ['fra'], 1, null]), ['spa']);
  assert.deepEqual(normalizarIdiomas(JSON.parse('{"__proto__":["eng"]}')), ['spa']);
});

test('nombreIdioma', () => {
  assert.equal(nombreIdioma('en'), 'inglés');
  assert.equal(nombreIdioma('es'), 'español');
  assert.equal(nombreIdioma(null), null);
  assert.equal(nombreIdioma(undefined), null);
  assert.equal(nombreIdioma('xx'), null);
});

test('nombreIdioma: claves de prototipo y no-strings → null', () => {
  for (const x of ['constructor', '__proto__', 'toString', { toString: () => 'en' }, 1]) {
    assert.equal(nombreIdioma(x), null, String(x));
  }
});

test('cada idioma OCR corresponde a un idioma que detecta el parser', () => {
  const tablas = {
    es: 'de los cuales azúcares 22 g\nProteínas 6,2 g\nde las cuales saturadas 4,5 g',
    en: 'of which sugars 22g\nProtein 6.2g\nof which saturates 4.5g',
    fr: 'dont sucres 22 g\nProtéines 6,2 g\ndont acides gras saturés 4,5 g',
    de: 'davon Zucker 22 g\nEiweiß 6,2 g\ndavon gesättigte Fettsäuren 4,5 g',
    it: 'di cui zuccheri 22 g\nProteine 6,2 g\ndi cui acidi grassi saturi 4,5 g',
    pt: 'dos quais açúcares 22 g\nProteínas 6,2 g\ndos quais saturados 4,5 g',
    nl: 'waarvan suikers 22 g\nEiwitten 6,2 g\nwaarvan verzadigde vetzuren 4,5 g',
  };
  assert.equal(IDIOMAS_OCR.length, 7);
  for (const { cod } of IDIOMAS_OCR) {
    assert.ok(tablas[cod], cod);
    assert.equal(detectarIdioma(tablas[cod]), cod);
  }
});
