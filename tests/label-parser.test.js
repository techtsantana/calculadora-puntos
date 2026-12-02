import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEtiqueta, combinar, detectarIdioma, necesitaSegundaPasada } from '../src/js/label-parser.js';

test('tabla típica con kJ y kcal en la misma línea y dos columnas', () => {
  const ocr = `INFORMACIÓN NUTRICIONAL   Por 100 g   Por ración (30 g)
Valor energético   1046 kJ / 250 kcal   314 kJ / 75 kcal
Grasas   9,0 g   2,7 g
de las cuales saturadas   4,5 g   1,4 g
Hidratos de carbono   35 g   10,5 g
de los cuales azúcares   22 g   6,6 g
Proteínas   6,2 g   1,9 g
Sal   0,4 g   0,12 g`;
  assert.deepEqual(parseEtiqueta(ocr), { kcal: 250, sat: 4.5, azu: 22, pro: 6.2, encontrados: 4, idioma: 'es' });
});

test('formato "kJ/kcal 1046/250"', () => {
  const ocr = `Valor energético (kJ/kcal) 1046/250
Saturadas 1.2
Azúcares 3
Proteínas 10`;
  assert.deepEqual(parseEtiqueta(ocr), { kcal: 250, sat: 1.2, azu: 3, pro: 10, encontrados: 4, idioma: 'es' });
});

test('solo kJ: convierte a kcal', () => {
  assert.equal(parseEtiqueta('Energía 418 kJ\nProteínas 2 g').kcal, 100);
});

test('ignora "sin azúcares añadidos" de los ingredientes', () => {
  const ocr = `Ingredientes: leche, fresa. Sin azúcares añadidos.
Valor energético 60 kcal
de los cuales azúcares 4,7 g
Proteínas 3,5 g`;
  assert.equal(parseEtiqueta(ocr).azu, 4.7);
});

test('número en la línea siguiente (OCR por columnas)', () => {
  const ocr = `de las cuales saturadas
0,8 g
Proteinas
12 g`;
  const r = parseEtiqueta(ocr);
  assert.equal(r.sat, 0.8);
  assert.equal(r.pro, 12);
  assert.equal(r.encontrados, 2);
});

test('corrige O leída en vez de 0 y "<0,5"', () => {
  const r = parseEtiqueta('Valor energético 1OO kcal\nAzúcares <0,5 g');
  assert.equal(r.kcal, 100);
  assert.equal(r.azu, 0.5);
});

test('Tesseract lee " g" como "9" pegado (texto OCR real)', () => {
  const ocr = 'INFORMACIÓN NUTRICIONAL\n\nPor 100 9\n\nValor energético 1046 kJ / 250 kcal\nGrasas 9,09\n\n' +
    'de las cuales saturadas 4,59\n\nHidratos de carbono 359\n\nde los cuales azúcares 229\n\nProteínas 6,29\n\nSal 0,49\n';
  assert.deepEqual(parseEtiqueta(ocr), { kcal: 250, sat: 4.5, azu: 22, pro: 6.2, encontrados: 4, idioma: 'es' });
});

test('no recorta el 9 cuando la línea sí trae la unidad g', () => {
  assert.equal(parseEtiqueta('Proteínas 19 g 5,7 g').pro, 19);
  assert.equal(parseEtiqueta('Azúcares 9 g').azu, 9);
});

test('texto sin tabla nutricional → null', () => {
  assert.equal(parseEtiqueta('Consumir preferentemente antes del fin de'), null);
  assert.equal(parseEtiqueta(''), null);
});

// Misma tabla (250 kcal, 4,5 g saturadas, 22 g azúcares, 6,2 g proteínas) en los 7 idiomas.
const TABLAS = {
  es: 'Valor energético 1046 kJ / 250 kcal\nde las cuales saturadas 4,5 g\nde los cuales azúcares 22 g\nProteínas 6,2 g',
  en: 'Energy 1046kJ / 250kcal\nof which saturates 4.5g\nof which sugars 22g\nProtein 6.2g',
  fr: 'Énergie 1046 kJ / 250 kcal\ndont acides gras saturés 4,5 g\ndont sucres 22 g\nProtéines 6,2 g',
  de: 'Brennwert 1046 kJ / 250 kcal\ndavon gesättigte Fettsäuren 4,5 g\ndavon Zucker 22 g\nEiweiß 6,2 g',
  it: 'Energia 1046 kJ / 250 kcal\ndi cui acidi grassi saturi 4,5 g\ndi cui zuccheri 22 g\nProteine 6,2 g',
  pt: 'Energia 1046 kJ / 250 kcal\ndos quais saturados 4,5 g\ndos quais açúcares 22 g\nProteínas 6,2 g',
  nl: 'Energie 1046 kJ / 250 kcal\nwaarvan verzadigde vetzuren 4,5 g\nwaarvan suikers 22 g\nEiwitten 6,2 g',
};
const NOMBRES = { es: 'español', en: 'inglés', fr: 'francés', de: 'alemán', it: 'italiano', pt: 'portugués', nl: 'neerlandés' };

for (const [cod, texto] of Object.entries(TABLAS)) {
  test(`tabla en ${NOMBRES[cod]}`, () => {
    assert.deepEqual(parseEtiqueta(texto), { kcal: 250, sat: 4.5, azu: 22, pro: 6.2, encontrados: 4, idioma: cod });
  });
}

test('con tilde y sin ella', () => {
  assert.equal(parseEtiqueta('Proteinas 6 g').pro, 6);
  assert.equal(parseEtiqueta('PROTEÍNAS 6 g').pro, 6);
  assert.equal(parseEtiqueta('proteïnes 5 g').pro, 5);
  assert.equal(parseEtiqueta('acucares 5 g').azu, 5);
  assert.equal(parseEtiqueta('AÇÚCARES 5 g').azu, 5);
  assert.equal(parseEtiqueta('Eiweiß 5 g').pro, 5);
  assert.equal(parseEtiqueta('EIWEISS 5 g').pro, 5);
});

test('no confunde insaturadas con saturadas', () => {
  for (const fila of [
    'de las cuales insaturadas 3 g',
    'of which unsaturates 3 g',
    'davon ungesättigte Fettsäuren 3 g',
    'dont acides gras mono-insaturés 3 g',
  ]) {
    const r = parseEtiqueta(fila + '\nde los cuales azúcares 5 g');
    assert.equal(r.sat, 0, fila);
    assert.equal(r.azu, 5, fila);
  }
  assert.equal(parseEtiqueta('Grasas 9 g\nde las cuales insaturadas 3 g\nde las cuales saturadas 4,5 g').sat, 4.5);
});

test('azúcar de ingredientes: toma la fila de la tabla', () => {
  const ocr = 'Ingredients: sugar, wheat flour, cocoa butter (12%), milk\nof which sugars 48 g';
  assert.equal(parseEtiqueta(ocr).azu, 48);
});

test('kca1/kcaI leídos por OCR cuentan como kcal', () => {
  assert.equal(parseEtiqueta('Energy 250 kca1').kcal, 250);
  assert.equal(parseEtiqueta('Energy 120 kcaI').kcal, 120);
});

test('combinar rellena los huecos campo a campo', () => {
  const a = { kcal: 250, sat: 0, azu: 22, pro: 0, encontrados: 2, idioma: 'es' };
  const b = { kcal: 0, sat: 4.5, azu: 0, pro: 6.2, encontrados: 2, idioma: null };
  assert.deepEqual(combinar(a, b), { kcal: 250, sat: 4.5, azu: 22, pro: 6.2, encontrados: 4, idioma: 'es' });
  assert.equal(combinar(null, b), b);
  assert.equal(combinar(a, null), a);
});

test('necesitaSegundaPasada', () => {
  assert.equal(necesitaSegundaPasada(null), true);
  assert.equal(necesitaSegundaPasada({ kcal: 250, sat: 4.5, azu: 22, pro: 0, encontrados: 3, idioma: 'es' }), true);
  assert.equal(necesitaSegundaPasada({ kcal: 250, sat: 4.5, azu: 22, pro: 6.2, encontrados: 4, idioma: 'es' }), false);
});

test('detectarIdioma sin texto → null', () => {
  assert.equal(detectarIdioma(''), null);
});
