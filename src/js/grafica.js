// Geometría de la gráfica de puntos por día (SVG hecho a mano, sin librerías): lógica pura, sin DOM.
// Una sola serie de barras finas con la línea del objetivo diario. Todo lo que devuelve son números o
// rutas SVG construidas con números: ningún texto del usuario llega a los atributos.

const r2 = n => Math.round(n * 100) / 100;

/** Tope del eje Y: un máximo mayor (o Infinity) se trata como este. Así el bucle de escala siempre termina. */
export const ESCALA_MAX = 1e6;

/**
 * Paso "bonito" (1, 2, 5 × 10^k, mínimo 1) y yMax = múltiplo del paso >= maximo × 1,1; 3–5 marcas.
 * maximo se acota a [0, ESCALA_MAX]: NaN, negativos y -Infinity → 0; Infinity o mayores → ESCALA_MAX.
 */
export function escala(maximo) {
  const m = maximo > 0 ? Math.min(maximo, ESCALA_MAX) : 0;
  const objetivo = m * 1.1;
  let paso = 1;
  for (let k = 1; ; k *= 10) {
    const p = [1, 2, 5].map(x => x * k).find(x => Math.ceil(objetivo / x) <= 4);
    if (p) { paso = p; break; }
  }
  const n = Math.max(2, Math.ceil(objetivo / paso));
  const marcas = Array.from({ length: n + 1 }, (_, i) => i * paso);
  return { yMax: n * paso, paso, marcas };
}

/** Ruta SVG de una barra con las esquinas SUPERIORES redondeadas r = min(4, w/2, h) y base plana. */
export function rutaBarra(x, y, w, h) {
  if (!(w > 0) || !(h > 0)) return '';
  const r = Math.min(4, w / 2, h);
  const b = y + h;
  return `M${r2(x)} ${r2(b)}V${r2(y + r)}A${r2(r)} ${r2(r)} 0 0 1 ${r2(x + r)} ${r2(y)}`
    + `H${r2(x + w - r)}A${r2(r)} ${r2(r)} 0 0 1 ${r2(x + w)} ${r2(y + r)}V${r2(b)}Z`;
}

const MARGEN = { izq: 30, dcha: 6, sup: 8, inf: 22 };
const SEPARACION_ETIQUETAS = 24;

/**
 * Geometría del SVG. serie: salida de serieMes. ancho: px del contenedor; alto: 180 por defecto.
 * hueco = 2 px entre barras: ranura = plotW / serie.length; w = max(2, ranura - 2); x = x0 + i*ranura + 1.
 * Días sin registro: sin barra (d = '') pero con ranura y zona de toque. encima = puntos > meta.
 */
export function geometria(serie, { ancho, alto = 180 }) {
  const x0 = MARGEN.izq, yTop = MARGEN.sup;
  const plotW = Math.max(1, ancho - MARGEN.izq - MARGEN.dcha);
  const plotH = Math.max(1, alto - MARGEN.sup - MARGEN.inf);
  const yBase = yTop + plotH;
  const maximo = Math.max(0, ...serie.map(s => s.puntos ?? 0), ...serie.map(s => s.meta));
  const { yMax, marcas } = escala(maximo);
  const yDe = v => yBase - (v / yMax) * plotH;
  const n = Math.max(1, serie.length);
  const ranura = plotW / n;
  const w = Math.max(2, ranura - 2);

  const barras = serie.map((s, i) => {
    const x = x0 + i * ranura + 1;
    const h = s.puntos ? Math.min(plotH, (s.puntos / yMax) * plotH) : 0;   // acotada: puntos > yMax no salen del área
    return {
      dia: s.dia, num: s.num, puntos: s.puntos, meta: s.meta,
      encima: s.puntos !== null && s.puntos > s.meta,
      d: s.puntos !== null ? rutaBarra(x, yBase - h, w, h) : '',
      toque: { x: x0 + i * ranura, y: yTop, w: ranura, h: plotH },
    };
  });

  let objetivo = '';
  serie.forEach((s, i) => {
    const y = r2(yDe(s.meta));
    if (i === 0) objetivo = `M${r2(x0)} ${y}`;
    else if (y !== r2(yDe(serie[i - 1].meta))) objetivo += `V${y}`;
    objetivo += `H${r2(x0 + (i + 1) * ranura)}`;
  });

  const etiquetasX = [];
  const ultimo = serie.length;
  const nums = [1, 5, 10, 15, 20, 25, 30].map(d => (d === 30 && ultimo < 30 ? ultimo : d)).filter(d => d <= ultimo);
  for (const num of [...new Set(nums)]) {
    const e = { x: r2(x0 + (num - 1) * ranura + ranura / 2), texto: String(num) };
    const prev = etiquetasX[etiquetasX.length - 1];
    if (prev && e.x - prev.x < SEPARACION_ETIQUETAS) {
      if (num === nums[nums.length - 1] && etiquetasX.length > 1) etiquetasX[etiquetasX.length - 1] = e;
      continue;
    }
    etiquetasX.push(e);
  }

  return {
    ancho, alto, x0, yBase, plotW, plotH, yMax,
    marcas: marcas.map(valor => ({ y: r2(yDe(valor)), valor })),
    barras, objetivo, etiquetasX,
  };
}
