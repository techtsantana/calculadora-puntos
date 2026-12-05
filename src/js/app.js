import { puntos, parseNum, tieneValores, totalDia, hoyLocal, META_MAX } from './calc.js';
import { IDIOMA_BASE, CLAVE_IDIOMAS, IDIOMAS_OCR, normalizarIdiomas, nombreIdioma } from './idiomas.js';
import {
  CLAVE_HISTORICO, CLAVE_V1, CLAVE_V1_RESPALDO, CLAVE_DANADO, CLAVE_PREVIA,
  cargarHistorico, serializar, podar, crearItem, itemsDe, anadirItem, quitarItem, vaciarDia, ponerMeta,
  recientes, formularioDe,
} from './historico.js';
import { montarVistas } from './vista-historial.js';
import { reemplazarHistorico, restaurarPrevia } from './copia.js';
import { montarCopia } from './vista-copia.js';

const $ = id => document.getElementById(id);
const fmt = (n, d = 2) => n.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });

let modo = '100';
let diaActual = hoyLocal();
let st = arrancarHistorico();

function leerCrudo(clave) { try { return localStorage.getItem(clave); } catch { return null; } }

/** Escribe una copia de seguridad solo si esa clave aún no existe (nunca pisa una anterior). */
function copiarSiFalta(clave, valor) {
  if (valor === null || leerCrudo(clave) !== null) return;
  try { localStorage.setItem(clave, valor); } catch { /* sin almacenamiento */ }
}

function arrancarHistorico() {
  const { st: s, danado, respaldoV1 } = cargarHistorico(leerCrudo(CLAVE_HISTORICO), leerCrudo(CLAVE_V1), diaActual);
  copiarSiFalta(CLAVE_DANADO, danado);
  copiarSiFalta(CLAVE_V1_RESPALDO, respaldoV1);
  return s;
}

/** Guarda el histórico y el espejo de hoy en formato v1. false si el dispositivo no lo admite (cuota, sin almacenamiento). */
function guardar() {
  const { v2, v1 } = serializar(st, hoyLocal());
  try {
    // Primero el espejo v1 y después v2: si v2 falla por cuota, en la siguiente carga v1 ≠ espejoV1 y
    // fusionarV1 recupera la lista de hoy desde v1 (el último item no se pierde, aunque entre sin nutrientes).
    localStorage.setItem(CLAVE_V1, v1);
    localStorage.setItem(CLAVE_HISTORICO, v2);
    return true;
  } catch {
    aviso('No se ha podido guardar en el dispositivo.', 'err');
    return false;
  }
}

const valores = () => ({ kcal: $('kcal').value, sat: $('sat').value, azu: $('azu').value, pro: $('pro').value });
const calcular = () => puntos(valores(), { modo, cantidad: $('peso').value });

function aviso(t, clase) { const h = $('hint'); h.textContent = t; h.className = 'hint' + (clase ? ' ' + clase : ''); }

function pintarResultado() {
  const p = calcular();
  $('pts').textContent = Math.round(p) + ' pts';
  $('exacto').textContent = 'Valor exacto: ' + fmt(p) + ' puntos';
}

function ponerModo(m, { resetCantidad = true } = {}) {
  modo = m;
  $('t100').setAttribute('aria-selected', m === '100');
  $('trac').setAttribute('aria-selected', m === 'rac');
  $('pesoLbl').innerHTML = m === '100'
    ? 'Peso de tu ración <span>(en gramos o ml que vas a comer)</span>'
    : 'Número de raciones <span>(las que vas a comer)</span>';
  if (resetCantidad) $('peso').value = m === '100' ? 100 : 1;
  pintarResultado();
}

function pintarDia() {
  const hoy = hoyLocal();
  if (hoy !== diaActual) { diaActual = hoy; st = podar(st, hoy); guardar(); }
  const items = itemsDe(st, hoy);
  const meta = st.dias[hoy] ? st.dias[hoy].meta : st.meta;
  const tot = totalDia(items);
  $('tot').textContent = Math.round(tot);
  $('meta').textContent = meta;
  $('reset').textContent = 'Reiniciar día (' + Math.round(tot) + ' pts)';
  $('bar').querySelector('i').style.width = Math.min(100, tot / meta * 100) + '%';
  $('bar').classList.toggle('over', tot > meta);
  pintarRecientes();
  const L = $('list');
  L.textContent = '';
  if (!items.length) {
    const e = document.createElement('li'); e.className = 'empty';
    e.textContent = 'Aún no has añadido alimentos hoy.'; L.append(e); return;
  }
  items.forEach((it, i) => {
    const li = document.createElement('li');
    const d = document.createElement('div'); d.textContent = it.n;
    const em = document.createElement('em'); em.textContent = it.h + ' · ' + it.d; d.append(em);
    const s = document.createElement('strong'); s.textContent = Math.round(it.p) + ' pts';
    const x = document.createElement('button');
    x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', 'Quitar ' + it.n);
    x.onclick = () => { st = quitarItem(st, hoy, i); guardar(); pintarDia(); };
    li.append(d, s, x); L.append(li);
  });
}

/** «Recientes»: los últimos productos distintos; al tocar uno se rellena el formulario (no se añade nada). */
function pintarRecientes() {
  const lista = recientes(st);
  const ul = $('recList');
  ul.textContent = '';
  $('recientes').hidden = !lista.length;
  for (const p of lista) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'rec';
    b.setAttribute('aria-label', 'Cargar ' + p.n + ' en el formulario');
    const nombre = document.createElement('span'); nombre.textContent = p.n;
    const pts = document.createElement('small');
    pts.textContent = Math.round(p.puntosRef) + (p.modo === '100' ? ' pts por 100 g' : ' pts por ración');
    b.append(nombre, pts);
    b.onclick = () => cargarProducto(p);
    li.append(b); ul.append(li);
  }
}

function cargarProducto(p) {
  const f = formularioDe(p);
  $('nombre').value = f.nombre;
  $('kcal').value = f.kcal; $('sat').value = f.sat; $('azu').value = f.azu; $('pro').value = f.pro;
  $('peso').value = f.peso;
  ponerModo(f.modo, { resetCantidad: false });
  aviso('Cargado «' + p.n + '». Ajusta la cantidad y pulsa Añadir.', 'ok');
  $('peso').focus(); $('peso').select();
}

function limpiar() {
  ['nombre', 'kcal', 'sat', 'azu', 'pro'].forEach(id => $(id).value = '');
  ponerModo(modo); aviso('');
}

$('t100').onclick = () => ponerModo('100');
$('trac').onclick = () => ponerModo('rac');
['kcal', 'sat', 'azu', 'pro', 'peso'].forEach(id => $(id).addEventListener('input', pintarResultado));
$('clear').onclick = limpiar;

$('add').onclick = () => {
  if (!tieneValores(valores())) { aviso('Introduce al menos un valor.', 'err'); return; }
  const c = parseNum($('peso').value);
  if (!c) { aviso(modo === '100' ? 'Indica cuántos gramos vas a comer.' : 'Indica cuántas raciones.', 'err'); return; }
  const d = modo === '100' ? fmt(c, 0) + ' g' : fmt(c, c % 1 ? 1 : 0) + (c === 1 ? ' ración' : ' raciones');
  const item = crearItem({
    n: $('nombre').value, d, h: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
    valores: valores(), modo, cantidad: $('peso').value,
  });
  st = anadirItem(st, hoyLocal(), item);
  limpiar(); // antes de guardar: limpiar() borra el aviso y así no tapa el de error de guardar()
  if (guardar()) aviso('Añadido: ' + Math.round(item.p) + ' pts', 'ok');
  pintarDia();
  $('dia').scrollIntoView({ behavior: 'smooth', block: 'start' });
};

$('reset').onclick = () => {
  const b = $('reset');
  if (b.dataset.c) { st = vaciarDia(st, hoyLocal()); guardar(); pintarDia(); delete b.dataset.c; return; }
  b.dataset.c = 1; b.textContent = '¿Seguro? Pulsa otra vez para borrar';
  setTimeout(() => { delete b.dataset.c; pintarDia(); }, 3000);
};

$('editGoal').onclick = () => { $('goalBox').classList.toggle('on'); $('goalIn').value = st.meta; $('goalIn').focus(); };
$('goalOk').onclick = () => {
  const v = Math.round(parseNum($('goalIn').value));
  if (v >= 1 && v <= META_MAX) { st = ponerMeta(st, v, hoyLocal()); guardar(); pintarDia(); }
  else if ($('goalIn').value.trim()) { aviso('El objetivo tiene que estar entre 1 y ' + META_MAX + '.', 'err'); return; }
  $('goalBox').classList.remove('on');
};

/* ---- Idiomas del escáner ---- */
let idiomas = normalizarIdiomas(leerIdiomas());

function leerIdiomas() { try { return JSON.parse(localStorage.getItem(CLAVE_IDIOMAS)); } catch { return null; } }
function guardarIdiomas() { try { localStorage.setItem(CLAVE_IDIOMAS, JSON.stringify(idiomas)); } catch { /* sin almacenamiento */ } }

function pintarResumenIdiomas() {
  const nombres = IDIOMAS_OCR.filter(l => idiomas.includes(l.ocr)).map(l => l.nombre);
  $('langsSum').textContent = 'Idiomas del escáner: ' + nombres.join(', ');
}

function pintarIdiomas() {
  const fs = $('idiomas');
  IDIOMAS_OCR.filter(l => l.ocr !== IDIOMA_BASE).forEach(l => {
    const lab = document.createElement('label');
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.value = l.ocr; cb.checked = idiomas.includes(l.ocr);
    cb.onchange = () => {
      const marcados = [...fs.querySelectorAll('input[type=checkbox]:checked')].map(x => x.value);
      idiomas = normalizarIdiomas(marcados);
      guardarIdiomas(); pintarResumenIdiomas();
    };
    const mb = document.createElement('span');
    mb.textContent = '(' + fmt(l.mb, 1) + ' MB)';
    lab.append(cb, ' ' + l.nombre + ' ', mb);
    fs.append(lab);
  });
  pintarResumenIdiomas();
}

/* ---- Escáner ---- */
// El motor OCR empieza a cargarse al pulsar, mientras el usuario hace la foto. Sin esperar ni avisar:
// si falla, leerEtiqueta lo reintenta y da el error que toque.
function precargarOCR() { import('./scanner.js').then(m => m.precargar(idiomas)).catch(() => {}); }
$('scanBtn').onclick = () => { $('cam').click(); precargarOCR(); };
$('galBtn').onclick = () => { $('gal').click(); precargarOCR(); };

async function alFoto(e) {
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!f) return;
  const t0 = performance.now();
  const seg = () => fmt((performance.now() - t0) / 1000, 1);
  const capa = $('scanning'), txt = $('scanTxt');
  capa.classList.add('on'); txt.textContent = 'Preparando la foto…'; aviso('');
  try {
    const { leerEtiqueta } = await import('./scanner.js');
    const { valores: v } = await leerEtiqueta(f, t => { txt.textContent = t; }, idiomas);
    if (!v) { aviso(`No he encontrado la tabla nutricional (${seg()} s). Prueba con más luz y la tabla de frente.`, 'err'); return; }
    const put = (id, x) => { $(id).value = String(x > 0 ? x : 0).replace('.', ','); };
    put('kcal', v.kcal); put('sat', v.sat); put('azu', v.azu); put('pro', v.pro);
    if (modo !== '100') ponerModo('100'); else pintarResultado();
    const idi = nombreIdioma(v.idioma) ? ', en ' + nombreIdioma(v.idioma) : '';
    const s = seg();
    aviso(v.encontrados < 4
      ? `Leídos ${v.encontrados} de 4 valores (por 100 g${idi}) en ${s} s. Completa el resto a mano.`
      : `Etiqueta leída (por 100 g${idi}) en ${s} s. Revisa los valores antes de añadir.`, v.encontrados < 4 ? 'err' : 'ok');
  } catch (err) {
    aviso(err && err.code === 'offline'
      ? 'Necesitas internet la primera vez que usas el escáner o un idioma nuevo.'
      : 'No se pudo leer la foto. Inténtalo de nuevo o escribe los valores.', 'err');
    console.error(err);
  } finally { capa.classList.remove('on'); }
}
$('cam').onchange = alFoto;
$('gal').onchange = alFoto;

/* ---- Secciones (Hoy / Historial / Productos) por el hash de la URL ---- */
const vistas = montarVistas({ estado: () => st, hoy: hoyLocal });

/* ---- Copia de seguridad (tarjeta al final de Historial) ---- */
// Reemplazar y deshacer escriben en localStorage con copia previa (copia.js); solo si va bien cambia st.
function trasCambioDeHistorico() { pintarDia(); vistas.refrescar({ volverAHoy: false }); }
const copia = montarCopia({
  estado: () => st,
  hoy: hoyLocal,
  reemplazar: nuevo => {
    let r;
    try { r = reemplazarHistorico(localStorage, st, nuevo, hoyLocal()); } catch { return { ok: false, error: 'previa' }; }
    if (r.ok) { st = nuevo; trasCambioDeHistorico(); }
    return r;
  },
  deshacer: () => {
    let r;
    try { r = restaurarPrevia(localStorage, st, hoyLocal()); } catch { return { ok: false, error: 'sin-previa' }; }
    if (r.ok) { st = r.st; trasCambioDeHistorico(); }
    return r;
  },
  hayPrevia: () => leerCrudo(CLAVE_PREVIA) !== null,
});

// El hash solo se compara con la lista cerrada de secciones: nunca se usa como selector ni como HTML.
function vistaDeHash(h) { return h === '#historial' ? 'hist' : h === '#productos' ? 'prod' : 'hoy'; }

function mostrarVista() {
  const v = vistaDeHash(location.hash);
  $('vistaHoy').hidden = v !== 'hoy';
  $('vistaHist').hidden = v !== 'hist';
  $('vistaProd').hidden = v !== 'prod';
  for (const [id, vista] of [['navHoy', 'hoy'], ['navHist', 'hist'], ['navProd', 'prod']]) {
    if (vista === v) $(id).setAttribute('aria-current', 'page'); else $(id).removeAttribute('aria-current');
  }
  if (v !== 'hoy') vistas.refrescar();
  if (v === 'hist') copia.refrescar();
  return v;
}
window.addEventListener('hashchange', () => { mostrarVista(); window.scrollTo(0, 0); });

// Si la app queda abierta pasada la medianoche, empieza un día nuevo al volver.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const antes = diaActual;
  pintarDia();
  // Solo vuelve al mes de hoy si ha cambiado el día; si no, repinta sin mover el mes que se estaba mirando.
  if (vistaDeHash(location.hash) !== 'hoy') vistas.refrescar({ volverAHoy: diaActual !== antes });
});

ponerModo('100');
guardar(); // deja escritos el histórico ya migrado/podado y el espejo v1 desde el primer arranque
pintarDia();
pintarIdiomas();
mostrarVista();

if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !window.Capacitor) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
