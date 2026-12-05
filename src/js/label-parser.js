// Extrae kcal, saturadas, azúcares y proteínas del texto OCR de una etiqueta nutricional europea.
// Idiomas: español, inglés, francés, alemán, italiano, portugués y neerlandés (catalán y gallego
// entran por las mismas raíces). Se toma el primer número tras cada palabra clave, que en las
// tablas de la UE es la columna "por 100 g".

const KJ_POR_KCAL = 4.184;
const LETRA = 'a-zà-öø-ÿ';
// Nada de letras justo antes: así "insaturadas", "unsaturated" o "ungesättigte" no cuentan como saturadas.
const raiz = alts => new RegExp(`(?<![${LETRA}])(?:${alts})[${LETRA}]*`, 'i');

export const CLAVES = {
  sat: raiz('satur|ges[äa]e?ttigt|verzadigd'),
  azu: raiz('az[uú]car|a[cç][uú]car|sugar|sucre|zucker|zucch|suiker'),
  // Tolera lo que el OCR hace con la palabra sobre franja negra: «Pr0teínas», «Prote1nas»,
  // «Protelnas», «Proteimas», «Proteías». «Proteger» o «Protector» no casan.
  pro: raiz('pr[o0]t[eé][iíïl1|]?[nm]|eiwei|eiwit'),
  energia: raiz('energ|brennwert|valor energ|valeur [eé]nerg|valore energ'),
};

// Palabras para adivinar el idioma de la etiqueta (solo informativo).
const IDIOMAS = [
  ['es', /az[uú]cares|prote[ií]nas|saturadas|grasas/i],
  ['en', /sugars|protein\b|saturates|fat\b/i],
  ['fr', /sucres|prot[eé]ines|satur[eé]s|mati[eè]res grasses|lipides/i],
  ['de', /zucker|eiwei|ges[äa]ttigte|brennwert|fett\b/i],
  ['it', /zuccheri|proteine\b|saturi|grassi/i],
  ['pt', /a[cç][uú]cares|l[ií]pidos|saturados|prote[ií]nas/i],
  ['nl', /suikers|eiwitten|verzadigd|vetten/i],
];

const NUM_G = /(\d+(?:[.,]\d+)?)(\s*g\b)?/g;
const toNum = s => parseFloat(s.replace(',', '.'));

function limpiar(texto) {
  return String(texto || '')
    .replace(/\r/g, '')
    // errores típicos del OCR dentro de cifras: O→0, l/I→1 cuando van pegados a dígitos
    .replace(/(?<=\d)[oO]+(?=[\d\s,.gk]|$)/gm, m => '0'.repeat(m.length))
    // una o suelta delante de una cifra es un 0: «o7g» → «07g» (la coma la recupera numerosTras)
    .replace(/(?<![a-zà-ÿ\d])[oO](?=\d)/gi, '0')
    .replace(/(?<=\d[.,]?)[lI](?=\d)/g, '1')
    .replace(/k\s?ca[l1I|]\b/gi, 'kcal')
    .replace(/[<≤]\s*(?=\d)/g, '');
}

/**
 * Números de la línea a partir de idx. Con gramos=true corrige el fallo típico de Tesseract
 * que lee " g" como un "9" pegado ("22 g" → "229", "4,5 g" → "4,59"): si en la línea no aparece
 * ninguna unidad "g", se quita el 9 final. Con gramos=true, además, un número que empieza por 0
 * sin coma la ha perdido: "07" → 0,7, "02g" → 0,2 (sobre franja negra el OCR se come la coma).
 */
function numerosTras(linea, idx, gramos = false) {
  const trozo = linea.slice(idx);
  const ms = [...trozo.matchAll(NUM_G)];
  const sinUnidades = gramos && !ms.some(m => m[2]);
  return ms.map(m => {
    let s = m[1];
    if (sinUnidades && s.length > 1 && s.endsWith('9')) s = s.slice(0, -1).replace(/[.,]$/, '');
    if (gramos && /^0\d+$/.test(s)) s = '0.' + s.slice(1);
    return { v: toNum(s), hueco: trozo.slice(0, m.index) };
  });
}

// Entre la palabra clave y su número solo debería haber cosas como " (g) ", ": ", " of which ".
// Si hay más texto, es una frase (ingredientes, alegaciones) y no la fila de la tabla.
const huecoCorto = h => h.replace(/\(g\)|\bg\b|[^a-zà-ÿ]/gi, '').length <= 12;

/**
 * Busca el valor de una palabra clave en tres pasadas, de más a menos fiable:
 * 1) número en la misma línea y pegado a la palabra; 2) cualquier número en la misma línea
 * (salvo líneas con %, típicas de ingredientes); 3) primer número de la línea siguiente, solo si
 * no lleva letras delante (en "Z a7al”— 18]" el 7 es basura del OCR, no el valor de la fila).
 */
function valorDe(lineas, re, gramos = false) {
  const hits = [];
  lineas.forEach((l, i) => { const m = l.match(re); if (m) hits.push({ i, nums: numerosTras(l, m.index + m[0].length, gramos) }); });
  for (const h of hits) if (h.nums.length && huecoCorto(h.nums[0].hueco)) return h.nums[0].v;
  for (const h of hits) if (h.nums.length && !lineas[h.i].includes('%')) return h.nums[0].v;
  for (const h of hits) {
    const sig = lineas[h.i + 1] && numerosTras(lineas[h.i + 1], 0, gramos);
    if (sig && sig.length && !/[a-zà-ÿ]/i.test(sig[0].hueco)) return sig[0].v;
  }
  return null;
}

function kcalDe(texto, lineas) {
  // "kJ/kcal 1046/250"
  const par = texto.match(/kj\s*\/\s*kcal\)?[^\d]*(\d+(?:[.,]\d+)?)\s*(?:kj)?\s*\/\s*(\d+(?:[.,]\d+)?)/i);
  if (par) return toNum(par[2]);
  const directo = texto.match(/(\d+(?:[.,]\d+)?)\s*kcal/i);
  if (directo) return toNum(directo[1]);
  const tras = texto.match(/kcal\)?\s*[:\-]?\s*(\d+(?:[.,]\d+)?)/i);
  if (tras) return toNum(tras[1]);
  const kj = texto.match(/(\d+(?:[.,]\d+)?)\s*kj/i);
  if (kj) return Math.round(toNum(kj[1]) / KJ_POR_KCAL);
  return valorDe(lineas, CLAVES.energia);
}

export function detectarIdioma(texto) {
  let mejor = null, max = 0;
  for (const [cod, re] of IDIOMAS) {
    const n = (String(texto).match(new RegExp(re.source, 'gi')) || []).length;
    if (n > max) { max = n; mejor = cod; }
  }
  return mejor;
}

/**
 * Valores crudos de la etiqueta, sin redondear.
 * @param {string} texto Texto reconocido por OCR.
 * @returns {{kcal:number|null, sat:number|null, azu:number|null, pro:number|null}} null = no encontrado.
 */
export function leerValores(texto) {
  const t = limpiar(texto);
  const lineas = t.split('\n').map(l => l.trim()).filter(Boolean);
  return {
    kcal: kcalDe(t, lineas),
    sat: valorDe(lineas, CLAVES.sat, true),
    azu: valorDe(lineas, CLAVES.azu, true),
    pro: valorDe(lineas, CLAVES.pro, true),
  };
}

const CAMPOS = ['kcal', 'sat', 'azu', 'pro'];
const redondear = v => (v === null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10);

/**
 * @param {string} texto Texto reconocido por OCR.
 * @returns {{kcal:number, sat:number, azu:number, pro:number, encontrados:number, idioma:string|null} | null}
 */
export function parseEtiqueta(texto) {
  const v = leerValores(texto);
  const encontrados = CAMPOS.filter(k => v[k] !== null).length;
  if (!encontrados) return null;
  const r = k => redondear(v[k]) ?? 0;
  return { kcal: r('kcal'), sat: r('sat'), azu: r('azu'), pro: r('pro'), encontrados, idioma: detectarIdioma(limpiar(texto)) };
}

/** kcal por gramo de cada nutriente, para descartar lecturas imposibles. */
export const ENERGIA_POR_GRAMO = { sat: 9, azu: 4, pro: 4 };

/**
 * Une la pasada A y la pasada B. Manda A: lo que A encontró se queda, aunque sea 0. B solo rellena
 * los campos que A no encontró, y sat/azu/pro de B se descartan si no son plausibles (más de 100 g,
 * o más energía que el total de kcal + 2).
 * @param {string} textoA Texto OCR de la pasada A.
 * @param {string} textoB Texto OCR de la pasada B.
 * @returns {ReturnType<typeof parseEtiqueta>} Misma forma que parseEtiqueta; null si no hay ningún valor.
 */
export function completar(textoA, textoB) {
  const a = leerValores(textoA), b = leerValores(textoB), r = {};
  for (const k of CAMPOS) r[k] = redondear(a[k]) ?? redondear(b[k]);
  const kcal = r.kcal ?? 0;
  for (const k of ['sat', 'azu', 'pro']) {
    if (redondear(a[k]) !== null || r[k] === null) continue;
    if (r[k] > 100 || (kcal > 0 && ENERGIA_POR_GRAMO[k] * r[k] > kcal + 2)) r[k] = null;
  }
  const encontrados = CAMPOS.filter(k => r[k] !== null).length;
  if (!encontrados) return null;
  return {
    kcal: r.kcal ?? 0, sat: r.sat ?? 0, azu: r.azu ?? 0, pro: r.pro ?? 0,
    encontrados, idioma: detectarIdioma(textoA) ?? detectarIdioma(textoB),
  };
}

/** true si hace falta una segunda lectura con otro preprocesado: no hay tabla o faltan valores. */
export function necesitaSegundaPasada(v) {
  return v === null || v === undefined || v.encontrados < 4;
}
