// Escáner de etiquetas con OCR en el propio dispositivo (Tesseract.js).
// No envía la foto a ningún servidor; solo descarga el motor y cada idioma la primera vez.
import { parseEtiqueta, completar, necesitaSegundaPasada } from './label-parser.js';
import { IDIOMA_BASE, normalizarIdiomas } from './idiomas.js';
import {
  LADO_MAX_A, LADO_MAX_B, factorEscala, aGrises, umbralOtsu, binarizar, binarizarAdaptativo, volcarGris,
  franjasHorizontales,
} from './preprocesado.js';

// Si cambia la versión, cambia también TESSERACT_SRI, la CSP de index.html y CACHE_OCR/OCR_URL en sw.js.
const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
// SRI de tesseract.min.js 5.1.1 (sha384 del fichero del CDN, idéntico al del paquete npm).
const TESSERACT_SRI = 'sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F';
// Solo texto: sin hOCR, TSV ni bloques, que el parser no usa y cuestan tiempo.
const SALIDA = { text: true, blocks: false, hocr: false, tsv: false };

let worker = null;         // handle del worker vivo (uno por página)
let workerIdiomas = '';    // idiomas con los que está inicializado ('spa', 'spa+eng'…)
let workerPromesa = null;  // último paso pedido (crear y/o reinicializar)
let workerClave = '';      // idiomas que dejará listos workerPromesa
let alProgreso = () => {};

const sinRed = () => typeof navigator !== 'undefined' && navigator.onLine === false;
const comoOffline = (e, mensaje) => (sinRed() ? Object.assign(new Error(mensaje), { code: 'offline', cause: e }) : e);

function cargarScript(src, integrity) {
  if (window.Tesseract) return Promise.resolve();
  return new Promise((ok, ko) => {
    const s = document.createElement('script');
    s.src = src; s.async = true;
    s.integrity = integrity; s.crossOrigin = 'anonymous';
    s.onload = ok;
    s.onerror = () => ko(Object.assign(new Error('No se pudo descargar el lector'), { code: 'offline' }));
    document.head.append(s);
  });
}

/** Crea el worker con el idioma base (mismo coste que antes para quien solo usa español). */
async function crearWorker() {
  await cargarScript(TESSERACT_URL, TESSERACT_SRI);
  let pendiente = true;
  try {
    // tesseract.js 5.1.1 no rechaza createWorker si falla la descarga de un idioma: avisa por
    // errorHandler y la promesa se queda colgada. Mientras se crea, lo convertimos en un rechazo;
    // después no hace nada, porque cada job fallido ya rechaza su propia promesa.
    return await new Promise((ok, ko) => {
      window.Tesseract.createWorker(IDIOMA_BASE, 1, {
        logger: m => alProgreso(m),
        errorHandler: e => { if (pendiente) ko(e); },
      }).then(ok, ko);
    });
  } catch (e) {
    throw comoOffline(e, 'No se pudo descargar el idioma');
  } finally { pendiente = false; }
}

/**
 * Un único worker por página. Si cambia la combinación de idiomas, se reinicializa el mismo worker
 * (solo descarga los que falten). Si eso falla, se termina —tesseract.js ya lo da por cargado— y el
 * siguiente intento crea otro.
 * @param {string[]} langs Códigos OCR ya normalizados (lista blanca de idiomas.js).
 */
function obtenerWorker(langs) {
  const clave = langs.join('+');
  if (workerPromesa && workerClave === clave) return workerPromesa;
  const previa = workerPromesa;
  const promesa = (async () => {
    if (previa) await previa.catch(() => {}); // de uno en uno sobre el mismo worker
    if (!worker) { worker = await crearWorker(); workerIdiomas = IDIOMA_BASE; }
    if (workerIdiomas !== clave) {
      const w = worker;
      try {
        await w.reinitialize(langs, 1);
        workerIdiomas = clave;
      } catch (e) {
        if (worker === w) { worker = null; workerIdiomas = ''; }
        try { await w.terminate(); } catch { /* ya no sirve: se ignora */ }
        throw comoOffline(e, 'No se pudo descargar el idioma');
      }
    }
    return worker;
  })();
  promesa.catch(() => { if (workerPromesa === promesa) { workerPromesa = null; workerClave = ''; } });
  workerPromesa = promesa;
  workerClave = clave;
  return promesa;
}

/**
 * Empieza a cargar el motor y los idiomas sin bloquear (se llama al pulsar «Escanear»). Nunca rechaza.
 * @param {string[]} idiomas Se filtran con normalizarIdiomas.
 * @returns {Promise<boolean>} true si el worker quedó listo; false si falló (el siguiente intento reintenta).
 */
export function precargar(idiomas = [IDIOMA_BASE]) {
  return obtenerWorker(normalizarIdiomas(idiomas)).then(() => true, () => false);
}

/** Decodifica la foto una sola vez. liberar() revoca el object URL. */
async function cargarImagen(file) {
  const url = URL.createObjectURL(file);
  const liberar = () => URL.revokeObjectURL(url);
  try {
    const img = await new Promise((ok, ko) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => ko(Object.assign(new Error('Imagen no válida'), { code: 'img' }));
      i.src = url;
    });
    return { img, liberar };
  } catch (e) { liberar(); throw e; }
}

/** Escala la foto (lado ≤ ladoMax; las pequeñas se amplían) y la deja en blanco y negro con binarizador. */
function lienzo(img, ladoMax, binarizador) {
  const f = factorEscala(img.width, img.height, ladoMax);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * f)); c.height = Math.max(1, Math.round(img.height * f));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  volcarGris(binarizador(aGrises(d.data), c.width, c.height), d.data);
  ctx.putImageData(d, 0, 0);
  return c;
}

const pasadaA = g => binarizar(g, umbralOtsu(g));
const pasadaB = (g, w, h) => binarizarAdaptativo(g, w, h);

/**
 * Lee la etiqueta: pasada A (Otsu, lado ≤ 1600) y, si faltan valores, pasada B (umbral adaptativo,
 * lado ≤ 2000) en 2 franjas solapadas; A manda y B completa (completar). La foto se prepara mientras
 * termina de cargar el motor.
 * @param {File} file
 * @param {(texto:string)=>void} onEstado
 * @param {string[]} idiomas Códigos OCR (p. ej. ['spa','eng']); se filtran con normalizarIdiomas.
 * @returns {Promise<{valores: ReturnType<typeof parseEtiqueta>, texto: string, pasadas: 1|2}>}
 */
export async function leerEtiqueta(file, onEstado = () => {}, idiomas = [IDIOMA_BASE]) {
  alProgreso = m => {
    if (m.status === 'recognizing text') onEstado(`Leyendo la etiqueta… ${Math.round(m.progress * 100)} %`);
    else if (/load|initializ/i.test(m.status)) onEstado('Preparando el lector (solo la primera vez)…');
  };
  const pWorker = obtenerWorker(normalizarIdiomas(idiomas));
  pWorker.catch(() => {}); // si falla la foto antes, que no quede un rechazo sin atender
  const { img, liberar } = await cargarImagen(file);
  try {
    const [canvasA, w] = await Promise.all([Promise.resolve().then(() => lienzo(img, LADO_MAX_A, pasadaA)), pWorker]);
    const textoA = (await w.recognize(canvasA, {}, SALIDA)).data.text;
    const vA = parseEtiqueta(textoA);
    if (!necesitaSegundaPasada(vA)) return { valores: vA, texto: textoA, pasadas: 1 };
    onEstado('Repasando la foto para completar valores…');
    const canvasB = lienzo(img, LADO_MAX_B, pasadaB);
    const trozos = [];
    for (const rectangle of franjasHorizontales(canvasB.width, canvasB.height)) {
      trozos.push((await w.recognize(canvasB, { rectangle }, SALIDA)).data.text);
    }
    const textoB = trozos.join('\n');
    return { valores: completar(textoA, textoB), texto: `${textoA}\n---\n${textoB}`, pasadas: 2 };
  } finally { liberar(); }
}
