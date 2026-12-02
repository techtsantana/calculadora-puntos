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
  pro: raiz('prot[eé][iíï]n|eiwei|eiwit'),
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
    .replace(/(?<=\d[.,]?)[lI](?=\d)/g, '1')
    .replace(/k\s?ca[l1I|]\b/gi, 'kcal')
    .replace(/[<≤]\s*(?=\d)/g, '');
}

/**
 * Números de la línea a partir de idx. Con gramos=true corrige el fallo típico de Tesseract
 * que lee " g" como un "9" pegado ("22 g" → "229", "4,5 g" → "4,59"): si en la línea no aparece
 * ninguna unidad "g", se quita el 9 final.
 */
function numerosTras(linea, idx, gramos = false) {
  const trozo = linea.slice(idx);
  const ms = [...trozo.matchAll(NUM_G)];
  const sinUnidades = gramos && !ms.some(m => m[2]);
  return ms.map(m => {
    let s = m[1];
    if (sinUnidades && s.length > 1 && s.endsWith('9')) s = s.slice(0, -1).replace(/[.,]$/, '');
    return { v: toNum(s), hueco: trozo.slice(0, m.index) };
  });
}

// Entre la palabra clave y su número solo debería haber cosas como " (g) ", ": ", " of which ".
// Si hay más texto, es una frase (ingredientes, alegaciones) y no la fila de la tabla.
const huecoCorto = h => h.replace(/\(g\)|\bg\b|[^a-zà-ÿ]/gi, '').length <= 12;

/**
 * Busca el valor de una palabra clave en tres pasadas, de más a menos fiable:
 * 1) número en la misma línea y pegado a la palabra; 2) cualquier número en la misma línea
 * (salvo líneas con %, típicas de ingredientes); 3) primer número de la línea siguiente.
 */
function valorDe(lineas, re, gramos = false) {
  const hits = [];
  lineas.forEach((l, i) => { const m = l.match(re); if (m) hits.push({ i, nums: numerosTras(l, m.index + m[0].length, gramos) }); });
  for (const h of hits) if (h.nums.length && huecoCorto(h.nums[0].hueco)) return h.nums[0].v;
  for (const h of hits) if (h.nums.length && !lineas[h.i].includes('%')) return h.nums[0].v;
  for (const h of hits) {
    const sig = lineas[h.i + 1] && numerosTras(lineas[h.i + 1], 0, gramos);
    if (sig && sig.length) return sig[0].v;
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
 * @param {string} texto Texto reconocido por OCR.
 * @returns {{kcal:number, sat:number, azu:number, pro:number, encontrados:number, idioma:string|null} | null}
 */
export function parseEtiqueta(texto) {
  const t = limpiar(texto);
  const lineas = t.split('\n').map(l => l.trim()).filter(Boolean);
  const kcal = kcalDe(t, lineas);
  const sat = valorDe(lineas, CLAVES.sat, true);
  const azu = valorDe(lineas, CLAVES.azu, true);
  const pro = valorDe(lineas, CLAVES.pro, true);
  const encontrados = [kcal, sat, azu, pro].filter(v => v !== null).length;
  if (!encontrados) return null;
  const r = v => (v === null || !Number.isFinite(v) ? 0 : Math.round(v * 10) / 10);
  return { kcal: r(kcal), sat: r(sat), azu: r(azu), pro: r(pro), encontrados, idioma: detectarIdioma(t) };
}

/** Combina dos lecturas quedándose, campo a campo, con el valor que sí se encontró. */
export function combinar(a, b) {
  if (!a) return b; if (!b) return a;
  if (b.encontrados > a.encontrados) [a, b] = [b, a];
  const r = { ...a };
  for (const k of ['kcal', 'sat', 'azu', 'pro']) if (!r[k] && b[k]) r[k] = b[k];
  r.encontrados = Math.max(a.encontrados, ['kcal', 'sat', 'azu', 'pro'].filter(k => r[k] > 0).length);
  return r;
}

/** true si hace falta una segunda lectura con otro preprocesado: no hay tabla o faltan valores. */
export function necesitaSegundaPasada(v) {
  return v === null || v === undefined || v.encontrados < 4;
}
