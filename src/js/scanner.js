// Escáner de etiquetas con OCR en el propio dispositivo (Tesseract.js).
// No envía la foto a ningún servidor; solo descarga el motor y el idioma la primera vez.
import { parseEtiqueta } from './label-parser.js';

const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
let workerPromesa = null;
let alProgreso = () => {};

function cargarScript(src) {
  if (window.Tesseract) return Promise.resolve();
  return new Promise((ok, ko) => {
    const s = document.createElement('script');
    s.src = src; s.async = true;
    s.onload = ok;
    s.onerror = () => ko(Object.assign(new Error('No se pudo descargar el lector'), { code: 'offline' }));
    document.head.append(s);
  });
}

function obtenerWorker() {
  if (!workerPromesa) {
    workerPromesa = (async () => {
      await cargarScript(TESSERACT_URL);
      return window.Tesseract.createWorker('spa', 1, { logger: m => alProgreso(m) });
    })().catch(e => { workerPromesa = null; throw e; });
  }
  return workerPromesa;
}

/** Escala la foto y la pasa a escala de grises con más contraste: mejora mucho el OCR. */
async function preparar(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, ko) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => ko(Object.assign(new Error('Imagen no válida'), { code: 'img' }));
      i.src = url;
    });
    const max = 2000, r = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const d = ctx.getImageData(0, 0, c.width, c.height), p = d.data;
    for (let i = 0; i < p.length; i += 4) {
      const g = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
      const v = Math.max(0, Math.min(255, (g - 128) * 1.4 + 128));
      p[i] = p[i + 1] = p[i + 2] = v;
    }
    ctx.putImageData(d, 0, 0);
    return c;
  } finally { URL.revokeObjectURL(url); }
}

/**
 * @param {File} file
 * @param {(texto:string)=>void} onEstado
 * @returns {Promise<{valores: ReturnType<typeof parseEtiqueta>, texto: string}>}
 */
export async function leerEtiqueta(file, onEstado = () => {}) {
  alProgreso = m => {
    if (m.status === 'recognizing text') onEstado(`Leyendo la etiqueta… ${Math.round(m.progress * 100)} %`);
    else if (/load|initializ/i.test(m.status)) onEstado('Preparando el lector (solo la primera vez)…');
  };
  const canvas = await preparar(file);
  const worker = await obtenerWorker();
  const { data } = await worker.recognize(canvas);
  return { valores: parseEtiqueta(data.text), texto: data.text };
}
