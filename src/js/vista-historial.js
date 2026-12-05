// Vistas «Historial» (calendario, detalle del día, gráfica y resumen) y «Productos». Solo pintan: la lógica está en
// historico.js y grafica.js. Los textos del usuario entran siempre con textContent (nunca como HTML)
// y los atributos del SVG son solo números calculados por geometria().

import { itemsDe, totalesDia, resumen, mesesNavegables, mesCalendario, serieMes, productos } from './historico.js';
import { geometria } from './grafica.js';

const SVG = 'http://www.w3.org/2000/svg';
const $ = id => document.getElementById(id);
const CABECERA = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const DIA_CORTO = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
const fmtMes = new Intl.DateTimeFormat('es-ES', { month: 'long' });
const fmtDiaSemana = new Intl.DateTimeFormat('es-ES', { weekday: 'long' });

const num = (n, d = 0) => n.toLocaleString('es-ES', { maximumFractionDigits: d, useGrouping: 'always' });
const fecha = dia => { const [a, m, d] = dia.split('-').map(Number); return new Date(a, m - 1, d); };
const nombreMes = (anio, mes) => fmtMes.format(new Date(anio, mes - 1, 1)) + ' ' + anio;
const diaLargo = dia => { const f = fecha(dia); return fmtDiaSemana.format(f) + ' ' + f.getDate() + ' de ' + fmtMes.format(f); };
const diaCorto = dia => { const f = fecha(dia); return DIA_CORTO[f.getDay()] + ' ' + f.getDate() + ' ' + MES_CORTO[f.getMonth()]; };
const lineaNutrientes = v => num(v.kcal) + ' kcal · ' + num(v.sat, 1) + ' g sat. · ' + num(v.azu, 1) + ' g azúc. · ' + num(v.pro, 1) + ' g prot.';

function el(tag, clase, texto) {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

function svg(tag, attrs) {
  const e = document.createElementNS(SVG, tag);
  for (const k of Object.keys(attrs)) e.setAttribute(k, attrs[k]);
  return e;
}

/** Monta las vistas sobre los elementos de index.html. estado(): Historico actual; hoy(): 'AAAA-MM-DD'. */
export function montarVistas({ estado, hoy }) {
  let anio, mes, diaSel;

  /** Cambia de mes con ‹ ›: selecciona el último día con registro del mes nuevo, o si no hay, el último en
   *  rango; si ningún día está en rango, no hay detalle. Así el detalle nunca es de otro mes. */
  function irAMes(a, m) {
    anio = a; mes = m;
    const celdas = mesCalendario(estado(), anio, mes, hoy()).semanas.flat().filter(c => c && c.enRango);
    const conRegistro = celdas.filter(c => c.puntos !== null);
    const elegido = conRegistro[conRegistro.length - 1] || celdas[celdas.length - 1];
    diaSel = elegido ? elegido.dia : null;
    pintarHistorial();
  }

  function pintarCalendario(st, h) {
    const { min, max } = mesesNavegables(h);
    const clave = `${anio}-${String(mes).padStart(2, '0')}`;
    $('calTit').textContent = nombreMes(anio, mes);
    $('calPrev').disabled = clave <= min;
    $('calNext').disabled = clave >= max;
    const cal = $('cal');
    cal.textContent = '';
    for (const c of CABECERA) { const e = el('div', 'cab', c); e.setAttribute('aria-hidden', 'true'); cal.append(e); }
    const nm = fmtMes.format(new Date(anio, mes - 1, 1));
    for (const celda of mesCalendario(st, anio, mes, h).semanas.flat()) {
      if (!celda) { cal.append(el('div')); continue; }
      const b = el('button');
      b.type = 'button';
      b.append(el('span', 'n', String(celda.num)));
      let etiqueta = celda.num + ' de ' + nm + ': ';
      if (celda.puntos === null) etiqueta += 'sin registro';
      else {
        const p = el('span', 'p', String(Math.round(celda.puntos)));
        if (celda.estado === 'encima') p.append(el('span', 'flecha', '↑'));
        b.append(p);
        b.classList.add(celda.estado);
        etiqueta += Math.round(celda.puntos) + ' de ' + celda.meta + ' puntos' + (celda.estado === 'encima' ? ', por encima del objetivo' : '');
      }
      b.setAttribute('aria-label', etiqueta);
      if (celda.esHoy) b.classList.add('hoy');
      b.disabled = !celda.enRango;
      b.setAttribute('aria-pressed', String(celda.dia === diaSel));
      b.onclick = () => { diaSel = celda.dia; pintarCalendario(estado(), hoy()); pintarDetalle(estado()); };
      cal.append(b);
    }
  }

  function pintarDetalle(st) {
    const det = $('detalle');
    det.textContent = '';
    if (!diaSel) return;
    const items = itemsDe(st, diaSel);
    const meta = st.dias[diaSel] ? st.dias[diaSel].meta : st.meta;
    const t = totalesDia(items);
    det.append(el('h3', '', diaLargo(diaSel) + ' · ' + Math.round(t.p) + ' / ' + meta + ' pts'));
    if (!items.length) { det.append(el('p', 'nota', 'Sin registro este día.')); return; }
    const ul = el('ul');
    for (const it of items) {
      const li = el('li');
      const d = el('div', '', it.n);
      d.append(el('em', '', it.h + ' · ' + it.d));
      d.append(el('small', '', it.kcal === null ? 'Sin detalle nutricional (registro anterior)' : lineaNutrientes(it)));
      li.append(d, el('strong', '', Math.round(it.p) + ' pts'));
      ul.append(li);
    }
    det.append(ul);
    det.append(el('p', 'tot', 'Total: ' + lineaNutrientes(t)));
    const sinDetalle = items.filter(it => it.kcal === null).length;
    if (!t.completo) det.append(el('p', 'nota', 'Sin contar ' + sinDetalle + (sinDetalle === 1 ? ' alimento anterior' : ' alimentos anteriores') + ' a esta versión.'));
  }

  const tip = () => $('tip');

  function mostrarTip(barra, caja) {
    const t = tip();
    t.textContent = '';
    const linea1 = barra.puntos === null
      ? diaCorto(barra.dia) + ' · sin registro'
      : diaCorto(barra.dia) + ' · ' + Math.round(barra.puntos) + ' pts · objetivo ' + barra.meta;
    t.append(el('span', '', linea1));
    if (barra.encima) t.append(el('span', '', 'por encima del objetivo'));
    t.hidden = false;
    // Recolocar dentro del contenedor: centrado sobre la ranura, sin salirse por los lados ni por arriba.
    const ancho = $('graf').clientWidth;
    const izq = Math.min(Math.max(0, caja.cx - t.offsetWidth / 2), Math.max(0, ancho - t.offsetWidth));
    const arriba = Math.max(0, caja.yTop - t.offsetHeight - 6);
    t.style.left = izq + 'px';
    t.style.top = arriba + 'px';
  }

  function pintarGrafica(st, h) {
    const cont = $('graf');
    const viejo = cont.querySelector('svg');
    if (viejo) viejo.remove();
    tip().hidden = true;
    const ancho = cont.clientWidth;
    if (!ancho) return;
    const serie = serieMes(st, anio, mes, h);
    const g = geometria(serie, { ancho });
    const conReg = serie.filter(s => s.puntos !== null).length;
    const encima = g.barras.filter(b => b.encima).length;
    $('grafTit').textContent = 'Puntos por día · ' + nombreMes(anio, mes);
    const s = svg('svg', { viewBox: `0 0 ${g.ancho} ${g.alto}`, width: g.ancho, height: g.alto, role: 'img' });
    s.setAttribute('aria-label', 'Puntos por día de ' + nombreMes(anio, mes) + ': ' + conReg + ' días con registro, ' + encima + ' por encima del objetivo');
    for (const m of g.marcas) {
      s.append(svg('line', { class: 'rej', x1: g.x0, x2: g.x0 + g.plotW, y1: m.y, y2: m.y }));
      const tx = svg('text', { x: g.x0 - 5, y: m.y + 4, 'text-anchor': 'end' });
      tx.textContent = String(m.valor);
      s.append(tx);
    }
    for (const b of g.barras) if (b.d) s.append(svg('path', { class: b.encima ? 'b over' : 'b', d: b.d }));
    s.append(svg('path', { class: 'obj', d: g.objetivo }));
    for (const e of g.etiquetasX) {
      const tx = svg('text', { x: e.x, y: g.yBase + 16, 'text-anchor': 'middle' });
      tx.textContent = e.texto;
      s.append(tx);
    }
    let sel = null;
    g.barras.forEach((b, i) => {
      const r = svg('rect', { class: 't', x: b.toque.x, y: b.toque.y, width: b.toque.w, height: b.toque.h });
      const alto = b.puntos ? (b.puntos / g.yMax) * g.plotH : 0;
      const caja = { cx: b.toque.x + b.toque.w / 2, yTop: Math.min(g.yBase - alto, g.yBase - (b.meta / g.yMax) * g.plotH) };
      const ver = () => {
        if (sel) sel.classList.remove('sel');
        sel = r; r.classList.add('sel');
        mostrarTip(g.barras[i], caja);
      };
      r.addEventListener('pointerenter', ver);
      r.addEventListener('pointerdown', ver);
      s.append(r);
    });
    s.addEventListener('pointerleave', e => {
      if (e.pointerType !== 'mouse') return;
      tip().hidden = true;
      if (sel) { sel.classList.remove('sel'); sel = null; }
    });
    cont.prepend(s);
  }

  function pintarResumen(st, h) {
    const ultimo = new Date(anio, mes, 0).getDate();
    const pre = `${anio}-${String(mes).padStart(2, '0')}-`;
    const r = resumen(st, pre + '01', pre + String(ultimo).padStart(2, '0'));
    const dl = $('resumen');
    dl.textContent = '';
    const fila = (dt, dd) => dl.append(el('dt', '', dt), el('dd', '', dd));
    fila('Media diaria', r.mediaPuntos === null ? '—' : num(r.mediaPuntos, 1) + ' pts');
    fila('Días dentro del objetivo', r.dias ? r.dentro + ' de ' + r.dias : '—');
    fila('Media de kcal', r.mediaKcal === null ? '—' : num(r.mediaKcal));
    fila('Media de azúcares', r.mediaAzu === null ? '—' : num(r.mediaAzu) + ' g');
    const sinDetalle = serieMes(st, anio, mes, h)
      .filter(s => s.puntos !== null && !totalesDia(itemsDe(st, s.dia)).completo).length;
    const nota = dl.nextElementSibling && dl.nextElementSibling.classList.contains('nota') ? dl.nextElementSibling : null;
    if (nota) nota.remove();
    if (sinDetalle) dl.after(el('p', 'nota', 'Las medias de kcal y azúcares no cuentan ' + sinDetalle + (sinDetalle === 1 ? ' día' : ' días') + ' con alimentos anteriores a esta versión.'));
  }

  /** Lista de productos (solo consulta: para recargar uno en el formulario está «Recientes», en Hoy). */
  function pintarProductos(st) {
    const lista = productos(st);
    $('prodTit').textContent = 'Productos de los últimos 3 meses (' + lista.length + ')';
    const ul = $('prodList');
    ul.textContent = '';
    if (!lista.length) { ul.append(el('li', 'empty', 'Aún no hay productos guardados.')); return; }
    for (const p of lista) {
      const li = el('li');
      const d = el('div', '', p.n);
      const f = fecha(p.ultimoDia);
      d.append(el('em', '', (p.veces === 1 ? '1 vez' : p.veces + ' veces') + ' · última: ' + f.getDate() + ' ' + MES_CORTO[f.getMonth()]));
      d.append(el('small', '', (p.modo === '100' ? 'Por 100 g: ' : 'Por ración: ') + lineaNutrientes(p.v)));
      li.append(d, el('strong', '', Math.round(p.puntosRef) + (p.modo === '100' ? ' pts por 100 g' : ' pts por ración')));
      ul.append(li);
    }
  }

  function pintarHistorial() {
    const st = estado(), h = hoy();
    pintarCalendario(st, h);
    pintarDetalle(st);
    pintarGrafica(st, h);
    pintarResumen(st, h);
  }

  $('calPrev').onclick = () => { const f = new Date(anio, mes - 2, 1); irAMes(f.getFullYear(), f.getMonth() + 1); };
  $('calNext').onclick = () => { const f = new Date(anio, mes, 1); irAMes(f.getFullYear(), f.getMonth() + 1); };

  let espera = 0;
  window.addEventListener('resize', () => {
    clearTimeout(espera);
    espera = setTimeout(() => { if (anio && !$('vistaHist').hidden) pintarGrafica(estado(), hoy()); }, 150);
  });

  return {
    /**
     * Repinta. Con volverAHoy (por defecto, al entrar en la vista) vuelve al mes de hoy con hoy seleccionado;
     * con volverAHoy=false conserva el mes y el día que se estaban mirando.
     */
    refrescar({ volverAHoy = true } = {}) {
      const h = hoy();
      if (volverAHoy || !anio) {
        diaSel = h;
        anio = Number(h.slice(0, 4)); mes = Number(h.slice(5, 7));
      }
      if (!$('vistaHist').hidden) pintarHistorial();
      if (!$('vistaProd').hidden) pintarProductos(estado());
    },
  };
}
