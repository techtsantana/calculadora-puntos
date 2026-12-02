import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEtiqueta } from '../src/js/label-parser.js';

test('tabla típica con kJ y kcal en la misma línea y dos columnas', () => {
  const ocr = `INFORMACIÓN NUTRICIONAL   Por 100 g   Por ración (30 g)
Valor energético   1046 kJ / 250 kcal   314 kJ / 75 kcal
Grasas   9,0 g   2,7 g
de las cuales saturadas   4,5 g   1,4 g
Hidratos de carbono   35 g   10,5 g
de los cuales azúcares   22 g   6,6 g
Proteínas   6,2 g   1,9 g
Sal   0,4 g   0,12 g`;
  assert.deepEqual(parseEtiqueta(ocr), { kcal: 250, sat: 4.5, azu: 22, pro: 6.2, encontrados: 4 });
});

test('formato "kJ/kcal 1046/250"', () => {
  const ocr = `Valor energético (kJ/kcal) 1046/250
Saturadas 1.2
Azúcares 3
Proteínas 10`;
  assert.deepEqual(parseEtiqueta(ocr), { kcal: 250, sat: 1.2, azu: 3, pro: 10, encontrados: 4 });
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
  assert.deepEqual(parseEtiqueta(ocr), { kcal: 250, sat: 4.5, azu: 22, pro: 6.2, encontrados: 4 });
});

test('no recorta el 9 cuando la línea sí trae la unidad g', () => {
  assert.equal(parseEtiqueta('Proteínas 19 g 5,7 g').pro, 19);
  assert.equal(parseEtiqueta('Azúcares 9 g').azu, 9);
});

test('texto sin tabla nutricional → null', () => {
  assert.equal(parseEtiqueta('Consumir preferentemente antes del fin de'), null);
  assert.equal(parseEtiqueta(''), null);
});
