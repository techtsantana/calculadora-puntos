// Idiomas del escáner (OCR): lógica pura, sin DOM, para poder testearla.
// El español va siempre; el resto lo marca el usuario y se descarga la primera vez que se usa.

export const IDIOMA_BASE = 'spa';
export const CLAVE_IDIOMAS = 'puntos-idiomas-v1'; // clave de localStorage; valor: JSON string[]

// Orden fijo = orden en la UI y en createWorker. mb: tamaño aproximado del modelo descargado.
export const IDIOMAS_OCR = Object.freeze([
  { ocr: 'spa', cod: 'es', nombre: 'español', mb: 2.1 },
  { ocr: 'eng', cod: 'en', nombre: 'inglés', mb: 3.0 },
  { ocr: 'fra', cod: 'fr', nombre: 'francés', mb: 0.7 },
  { ocr: 'deu', cod: 'de', nombre: 'alemán', mb: 1.3 },
  { ocr: 'ita', cod: 'it', nombre: 'italiano', mb: 1.7 },
  { ocr: 'por', cod: 'pt', nombre: 'portugués', mb: 1.4 },
  { ocr: 'nld', cod: 'nl', nombre: 'neerlandés', mb: 3.0 },
].map(l => Object.freeze(l)));

/**
 * Lista blanca: cualquier entrada (null, string, array con basura) → códigos OCR válidos, sin
 * duplicados, en el orden de IDIOMAS_OCR y siempre empezando por 'spa'. Compara por igualdad
 * contra IDIOMAS_OCR (nunca un objeto usado como mapa), así que '__proto__' o 'constructor' no pasan.
 */
export function normalizarIdiomas(lista) {
  const pedidos = Array.isArray(lista) ? lista.filter(x => typeof x === 'string') : [];
  return IDIOMAS_OCR
    .filter(l => l.ocr === IDIOMA_BASE || pedidos.includes(l.ocr))
    .map(l => l.ocr);
}

/** 'en' → 'inglés'; null, undefined o código desconocido → null. */
export function nombreIdioma(cod) {
  if (typeof cod !== 'string') return null;
  const l = IDIOMAS_OCR.find(x => x.cod === cod);
  return l ? l.nombre : null;
}
