import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEtiqueta, leerValores, completar, detectarIdioma, necesitaSegundaPasada } from '../src/js/label-parser.js';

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

// Textos OCR reales (#12): bebida de avena con tabla ES/PT, columnas 100 ml | 250 ml y las filas de
// grasas, hidratos, fibra, proteínas y sal en blanco sobre franja negra. Esperado: 35 kcal, sat 0,2,
// azúcares 0, proteínas 0,7.
const OCR_FRANJAS_ROT_1 =
  'jc Le A\na —_\n| SÍ —\nE hala al AA] — e\nbebes o\nremalmenaria/fibra _ O5al|_— 13) | —_\n' +
  'Proteínas o7g/ —\no _ —_\n_ ) —_\no e a —_ |\nE E E e\nLo , -\n; Ad ——— o\n- E” MA UU —\n' +
  '_— _—\n\ny Car o — mi - o\n] | 06 oscuales/ « |\nE | Avica A\n! mee so y A\n. ——\' | o\n' +
  'L "ema _\n" —— |\ncoompcomeneaaconeezio NO\no X\nde Y\no\n— Am _ si\no”. el PA A\n\n| : Y\n' +
  '. oe 105 cuales/ , “ |\n| dos quais:\n- Azúcares/ 0g 0\nF | Acúcares\n' +
  '| Fibra alimentaria/Fibra 0,59 | 139\n Proseimas 079 29)\nE oJoglf — 0,259)\n' +
  'Este envase contiene 4 raciones de 250 mi/\nEsta embalagem contém d porcóes de 250 mi. 1 L\n';

const OCR_PASADA_A_ROT_MAS_1 =
  '(8%), aceite refinado de girasol Wu\n0 a one (goma gellan), sal. Puede ,\n' +
  'alto e de coja y frutos de cáscara.\ncontener trazas .\n(8%), óleo de girasol com alto N\n' +
  'avela (ghiten) (5%), -\n0 ácido oleico, estabilizador (goma gelana), sal.\n' +
  'sor ventiglos de soja e frutos de casca rija. .\n100 mi _ 4 Y 250 mi > d -\n: [Valor l ”\n' +
  '/ 148 kJ 369 kJ " -\nEnergísico 35 kcal 88 kcal ”\nGrasas/ 14g |\nLípidos !\n' +
  '> | dejas cuales/\n¿| des quais:\n| - Saturadas/ 029 059 y\nE | Saturados\n' +
  'a) Hidratos de 4,7\n| —?\n%€ 105 cuales/ Pa Y,\n90% quars:\n| | -Azúcares/ Ph N\n' +
  '. | Aclicares 9 o !\nFibra alimentaria/Fibra 0,5 | 13d\nProteínas =- |\nZ a7al”— 18]\n' +
  'E aa za)\nEsta ampos Contiene d raciones de 250 mi/\nentulogor contm 4 porcóas de 20d ml,\n' +
  ', ,\nMES a >»\n';

const OCR_PASADA_A_ORIGINAL =
  'Liu —\n| — gluten ,aceite refinado de girasol\n(iguana o toma gellan), sal. Puede , |\n' +
  'aros soja y frutos de cáscara.\n8%), óleo de girassol comalto N\nGlam (A "\n' +
  '| ¿cido oleico, estabilizador (goma gelana), sal. q\n' +
  'Medecestar vestigios de soja e frutos de cascarija.\nValor ?\nl 148 kJ 369 KI |\n' +
  '— nervésico 35kcal| 88kcal| —* 2\nGrasas/ 1,4g | |\nLípidos |\n1 | dejas cuales/\n' +
  ': 905 quals:\nE | -Saturadas/ 02g 059 ,\n: Saturados\n| Hidratos de 479 N\n| Carbono\n' +
  '9%e ¡os cuales/ xa\n908 quals: .\n- Azúcares/ 0g 0\n- Acúcares\n' +
  '| Fibra alimentaria/Fibra 0,59 _ 1398\n— 80)\nCE\n| E entegon comám poes de 250 ml.\n- AL\n' +
  'AE. o\n';

test('texto OCR real: franjas negras, proteínas 0,7', () => {
  assert.equal(parseEtiqueta(OCR_FRANJAS_ROT_1).pro, 0.7);
});

test('texto OCR real: no inventa valores de la línea siguiente', () => {
  assert.deepEqual(parseEtiqueta(OCR_PASADA_A_ROT_MAS_1), { kcal: 35, sat: 0.2, azu: 0, pro: 0, encontrados: 2, idioma: 'es' });
});

test('texto OCR real de la foto original', () => {
  assert.deepEqual(parseEtiqueta(OCR_PASADA_A_ORIGINAL), { kcal: 35, sat: 0.2, azu: 0, pro: 0, encontrados: 3, idioma: 'es' });
});

test('variantes de línea leídas por el OCR sobre franja negra', () => {
  for (const fila of [
    'Proteimas 0,79 ET]', 'Proteinas o7al_ sal', 'Proteínas o7g/ —', 'Proteinas 079 29)',
    'Proteinas o7o| -— 18018!', 'Prote1nas 0,7 g', 'Pr0teínas 0,7 g', 'Protelnas 0,7 g',
  ]) assert.equal(parseEtiqueta(fila)?.pro, 0.7, fila);
  assert.equal(parseEtiqueta('| -Saturadas/ 02g 059').sat, 0.2);
});

test('variantes de línea: sin falsos positivos', () => {
  assert.equal(parseEtiqueta('Proteger del calor 5 g'), null);
  assert.equal(parseEtiqueta('Protector 3 g'), null);
  assert.equal(parseEtiqueta('Proteínas =- |\nZ a7al”— 18]'), null);
});

test('leerValores: valores crudos, null si no se encuentran', () => {
  assert.deepEqual(leerValores('Valor energético 250 kcal\nProteínas 6,2 g'), { kcal: 250, sat: null, azu: null, pro: 6.2 });
});

const OCR_ORIGINAL_A =
  '94), aceite refinado de girasol\n[A gellan), sal. Puede .\n' +
  'alto oleico. de soja y frutos de cáscara.\ncontener 18! 9%), óleo de girassol comalto N\n' +
  'avela (ghiten) (8%) --\n| [ 2:07 dcido oleico, estabilizador (goma gelana), sal. n\n' +
  'sor e vestigios de soja e frutos de casca rija.\n100 mi _ 1 W250 mi > d -\n; |Valor .\n' +
  'Energético 148 kJ 369 kJ L -\nEnergia , 35 kcal| 88 kcal \'\nGrasas/ 14g 48 |\nLípidos !\n' +
  '$ | detas cuales/\nf |oe quals: ,\n: | -Saturadas/ 0,29 0,59\n: Saturados\n' +
  '| Hidratos de 4,79 b\nCarbono\nde ¡os cuales/ a x\n905 quais:\n- Azúcares/ 0g Clos »\n' +
  'Acúcares !\nMI | Fibra alimentaria/Fibra 0,5g | 1398\n| —!8g)\n= Oo —o0z59)\n' +
  '- Es ese contiene 4 raciones de 250 mi/\n| Et eneigon comám 4 porcs de 230 mi.\n| UL\n—)\n' +
  'AE“. o\n';

const OCR_ORIGINAL_B_2_FRANJAS =
  '| Do —- p\n- E ascUae E >_—\n+ “Saurado-— — 02g| —O5a| r” _—\n— Saturad ——— o o\n' +
  ', de cos ATI) a 12 gl | —_ ——\n“E sema] —_\n| desquis |] ÓN\nas :\nA 591 — 13/08\n' +
  'Proteínas —o7oll — 161 ME\n— _ ; _ ; \'\n- Está embalagem a o\nO “ -\no — a _\no a\n' +
  '| —_"n "Un, — ct ,\nACB o\n\n| de ias cuales/ — —\n- | dos quats: — >\n' +
  '<| -Saturadas/ 0,29 059 | :\n\n“| Saturados\nsE) Hidratos de ven 479 12 ¡E >\n' +
  '4 de los cuales/ -\n| -Azúcares/\n“| Acúcares 09 Oy\n\n' +
  '| Fibra alimentaria/Fibra osgh — 138\n\nhor oa 189)\n\nE OO gif — 0.250\n\n' +
  'Es eme contiene 4 raciones de 250 ml\n\n“agem contéma porcóes de 250 ml,\n, | . FU O "\n' +
  'KEN\n';

const OCR_RECORTE_A =
  'Valor\nA 148 kJ 369 kJ\nEnergético! 35 kcal| 88 kcal\nLípidos |\nde ¡as cuales/\n' +
  '90s quais:\n| -Saturadas/ 02g 059\nSaturados\nME! Hidratos de 4,79 |\n| Carbono\n' +
  '92€ 105 Cuales/ | d\nj 905 quals:\n| —-Azúcares/ 0g Calo\nAcúcares\n' +
  'Fibra alimentaria/Fibra 0,59 | 13\n1\nTal — 18d\nSal T\nE ET\n' +
  '| Esta ens contiene 4 raciones de 250 mi/\n| embalagen contém 4 porches de 250 ml, ——\n';

const OCR_RECORTE_B_3_FRANJAS =
  'E nda “E\n\n| -Azúcares/ a! al 4\n- — e E\n“ Fibra - 05 3al\n—| -\nm_—o y\nNVac erre. — —\n' +
  'Esta embalanom - 4\n\n: o o > CN - RO \' -\n\nA\n cucares/ 0g —0g —\n| o CANES x\n' +
  'ÁÁemommentaria/Fibra — 059 -— 13q18 E\nE — =— — Y\nEgo ese COM\n57 AMM porcíes ecsOmi, —\n\n' +
  '“| dos quais: u\n\n* | - Azúcares/ Og a /\n\n| Acúcares :\n' +
  '|Fibra alimentaria/Fibra — 0,5 ExEr \'\nProteías 2 mE\nSal — 00 - 0254)\n' +
  'Éste envase contiene 4 raciones de 250 mi/ |\nEsa embalagem contém 4 porcóes de 290 ml ——-\n';

test('completar: foto original, pasada A + pasada B en 2 franjas', () => {
  assert.deepEqual(completar(OCR_ORIGINAL_A, OCR_ORIGINAL_B_2_FRANJAS), { kcal: 35, sat: 0.2, azu: 0, pro: 0.7, encontrados: 4, idioma: 'es' });
});

test('completar: A manda: el 0 de azúcares de A no lo pisa B', () => {
  assert.deepEqual(completar(OCR_RECORTE_A, OCR_RECORTE_B_3_FRANJAS), { kcal: 35, sat: 0.2, azu: 0, pro: 0, encontrados: 3, idioma: 'pt' });
});

test('completar rellena los huecos campo a campo', () => {
  assert.deepEqual(
    completar('Valor energético 250 kcal\nde los cuales azúcares 22 g', 'de las cuales saturadas 4,5 g\nProteínas 6,2 g'),
    { kcal: 250, sat: 4.5, azu: 22, pro: 6.2, encontrados: 4, idioma: 'es' },
  );
});

test('completar: plausibilidad de lo que viene de B', () => {
  // 150 g > 100 g; 9 · 20 g de saturadas > 100 kcal + 2
  assert.deepEqual(completar('Energía 100 kcal\nAzúcares 5 g', 'Proteínas 150 g\nSaturadas 20 g'), { kcal: 100, sat: 0, azu: 5, pro: 0, encontrados: 2, idioma: 'es' });
});

test('completar sin valores → null; con uno solo, encontrados 1', () => {
  assert.equal(completar('', ''), null);
  const r = completar('Proteínas 3 g', '');
  assert.equal(r.pro, 3);
  assert.equal(r.encontrados, 1);
});

test('necesitaSegundaPasada', () => {
  assert.equal(necesitaSegundaPasada(null), true);
  assert.equal(necesitaSegundaPasada({ kcal: 250, sat: 4.5, azu: 22, pro: 0, encontrados: 3, idioma: 'es' }), true);
  assert.equal(necesitaSegundaPasada({ kcal: 250, sat: 4.5, azu: 22, pro: 6.2, encontrados: 4, idioma: 'es' }), false);
});

test('detectarIdioma sin texto → null', () => {
  assert.equal(detectarIdioma(''), null);
});
