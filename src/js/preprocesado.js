// Preprocesado de la foto antes del OCR: lógica pura, sin DOM, para poder testearla.
// scanner.js pinta la foto en un <canvas>, saca sus píxeles RGBA y los pasa por aquí.

export const LADO_MAX_A = 1600;   // pasada A
export const LADO_MAX_B = 2000;   // pasada B
export const LADO_MIN = 1000;     // por debajo se amplía (como mucho ×2)
export const FRANJAS_B = 2;       // la pasada B lee la imagen en franjas horizontales…
export const ALTO_FRANJA_B = 0.6; // …de este alto (fracción de la imagen): 2 × 0,6 → 20 % de solape

/**
 * Factor de escala: lado mayor L > ladoMax → ladoMax/L; L < ladoMin → min(2, ladoMin/L); si no, 1.
 * Entradas no finitas o ≤ 0 → 1.
 */
export function factorEscala(ancho, alto, ladoMax, ladoMin = LADO_MIN) {
  if (!Number.isFinite(ancho) || !Number.isFinite(alto) || ancho <= 0 || alto <= 0) return 1;
  const L = Math.max(ancho, alto);
  if (L > ladoMax) return ladoMax / L;
  if (L < ladoMin) return Math.min(2, ladoMin / L);
  return 1;
}

/**
 * n franjas horizontales de alto h = round(fraccion·alto), la primera arriba y la última abajo, repartidas
 * a pasos iguales: top = round(i·(alto − h)/(n − 1)). Se solapan si n·fraccion > 1. Son rectángulos
 * para la opción `rectangle` de Tesseract: así lee por trozos sin crear canvas nuevos.
 * Ancho o alto no finitos o ≤ 0 → []. n no entero o < 2, o fraccion fuera de (0, 1) → la imagen entera.
 * @returns {Array<{left:number, top:number, width:number, height:number}>}
 */
export function franjasHorizontales(ancho, alto, n = FRANJAS_B, fraccion = ALTO_FRANJA_B) {
  if (!Number.isFinite(ancho) || !Number.isFinite(alto) || ancho <= 0 || alto <= 0) return [];
  if (!Number.isInteger(n) || n < 2 || !(fraccion > 0 && fraccion < 1)) return [{ left: 0, top: 0, width: ancho, height: alto }];
  const h = Math.round(fraccion * alto);
  const franjas = [];
  for (let i = 0; i < n; i++) {
    const top = Math.round((i * (alto - h)) / (n - 1));
    franjas.push({ left: 0, top, width: ancho, height: Math.min(alto - top, h) });
  }
  return franjas;
}

/** RGBA (longitud 4n) → gris (longitud n), g = round(0.299 R + 0.587 G + 0.114 B). Ignora el alfa. */
export function aGrises(rgba) {
  const n = rgba.length >> 2, g = new Uint8ClampedArray(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) g[i] = Math.round(0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2]);
  return g;
}

/**
 * Umbral de Otsu en [0,255]: maximiza la varianza entre las clases {≤t} y {>t}; en empate, el t menor.
 * Si ningún t deja las dos clases con píxeles (imagen uniforme o vacía) → 127.
 */
export function umbralOtsu(gris) {
  const hist = new Float64Array(256);
  for (let i = 0; i < gris.length; i++) hist[gris[i]]++;
  const n = gris.length;
  let sumaTotal = 0;
  for (let v = 0; v < 256; v++) sumaTotal += v * hist[v];
  let w0 = 0, suma0 = 0, mejor = -1, t = 127;
  for (let v = 0; v < 255; v++) {
    w0 += hist[v]; suma0 += v * hist[v];
    const w1 = n - w0;
    if (w0 === 0 || w1 === 0) continue;
    const d = suma0 / w0 - (sumaTotal - suma0) / w1;
    const entre = w0 * w1 * d * d;
    if (entre > mejor) { mejor = entre; t = v; }
  }
  return t;
}

/** v > umbral → 255; si no → 0. */
export function binarizar(gris, umbral) {
  const r = new Uint8ClampedArray(gris.length);
  for (let i = 0; i < gris.length; i++) r[i] = gris[i] > umbral ? 255 : 0;
  return r;
}

/**
 * Umbral adaptativo de Bradley-Roth: compara cada píxel con la media m de la ventana ventana×ventana
 * centrada en él (recortada en los bordes), calculada con una imagen integral. Píxel = 0 si
 * v·100 ≤ m·(100 − sensibilidad); si no, 255. Aguanta sombras y luz desigual, que un umbral global no.
 * Por defecto ventana = máx(15, round(ancho/16)) forzada a impar y sensibilidad = 15.
 * La integral es Uint32Array: vale mientras ancho·alto·255 < 2³² (≈ 16,8 Mpx); scanner.js la llama con
 * la foto ya escalada a lado ≤ LADO_MAX_B (≤ 4 Mpx).
 */
export function binarizarAdaptativo(gris, ancho, alto, { ventana, sensibilidad = 15 } = {}) {
  if (gris.length !== ancho * alto) throw new RangeError(`gris tiene ${gris.length} píxeles y debería tener ${ancho}×${alto}`);
  if (ventana === undefined) {
    ventana = Math.max(15, Math.round(ancho / 16));
    if (ventana % 2 === 0) ventana++;
  }
  const r = Math.floor(ventana / 2), W1 = ancho + 1;
  const integral = new Uint32Array(W1 * (alto + 1));
  for (let y = 0; y < alto; y++) {
    let fila = 0;
    for (let x = 0; x < ancho; x++) {
      fila += gris[y * ancho + x];
      integral[(y + 1) * W1 + x + 1] = integral[y * W1 + x + 1] + fila;
    }
  }
  const factor = 100 - sensibilidad;
  const out = new Uint8ClampedArray(gris.length);
  for (let y = 0; y < alto; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(alto, y + r + 1);
    for (let x = 0; x < ancho; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(ancho, x + r + 1);
      const cuenta = (x1 - x0) * (y1 - y0);
      const suma = integral[y1 * W1 + x1] - integral[y0 * W1 + x1] - integral[y1 * W1 + x0] + integral[y0 * W1 + x0];
      // v·100 ≤ (suma/cuenta)·factor, sin divisiones
      out[y * ancho + x] = gris[y * ancho + x] * 100 * cuenta <= suma * factor ? 0 : 255;
    }
  }
  return out;
}

/** Vuelca un gris en un RGBA existente (R = G = B = v, A = 255). Devuelve rgba. */
export function volcarGris(gris, rgba) {
  for (let i = 0, j = 0; i < gris.length; i++, j += 4) {
    rgba[j] = rgba[j + 1] = rgba[j + 2] = gris[i];
    rgba[j + 3] = 255;
  }
  return rgba;
}
