// Tarjeta «Copia de seguridad» (al final de Historial): exportar e importar el histórico en un fichero JSON.
// Solo DOM y plataforma: la lógica (formato, saneado, reemplazo y deshacer) está en copia.js. Todo texto que
// venga del fichero o del usuario entra con textContent (nunca como HTML).
//   PWA: Blob + <a download>.  APK (Capacitor): Filesystem escribe en la caché privada y Share abre la hoja de
//   compartir, porque el WebView no descarga ficheros ni tiene navigator.share. Importar: <input type="file">.

import { MAX_COPIA, APP_COPIA, nombreCopia, exportarCopia, leerCopia } from './copia.js';

const $ = id => document.getElementById(id);

// Solo los ficheros que escribe esta app en la caché del APK (calculadora-puntos-AAAA-MM-DD.json).
const RE_EXPORTADO = new RegExp('^' + APP_COPIA + '-\\d{4}-\\d{2}-\\d{2}\\.json$');

const MENSAJES = {
  tamano: 'El fichero es demasiado grande para ser una copia (máximo 2 MB).',
  json: 'El fichero no es una copia válida (no es JSON).',
  formato: 'El fichero no es una copia de la Calculadora de Puntos.',
  vacia: 'La copia no tiene días de los últimos 3 meses: no se ha importado nada.',
  previa: 'No se ha podido guardar la copia previa: no se ha importado nada.',
  guardar: 'No se ha podido guardar en el dispositivo: se mantiene tu histórico.',
  'sin-previa': 'No hay una importación que deshacer.',
  danada: 'La copia previa está dañada: no se ha cambiado nada.',
  'sin-plugins': 'Esta versión de la app no puede exportar. Actualiza el APK.',
  exportar: 'No se ha podido exportar la copia.',
  leer: 'No se ha podido leer el fichero.',
};

/** Borra de la caché del APK las exportaciones anteriores (salvo `nombre`): no se acumulan copias del histórico. */
async function limpiarExportaciones(fs, nombre) {
  try {
    const { files } = await fs.readdir({ path: '', directory: 'CACHE' });
    for (const f of files || []) {
      const n = typeof f === 'string' ? f : f && f.name;
      if (typeof n !== 'string' || n === nombre || !RE_EXPORTADO.test(n)) continue;
      try { await fs.deleteFile({ path: n, directory: 'CACHE' }); } catch { /* se intentará en la siguiente exportación */ }
    }
  } catch { /* sin listado: se exporta igual */ }
}

/**
 * Monta la tarjeta. estado(): Historico; hoy(): 'AAAA-MM-DD';
 * reemplazar(nuevo): {ok}|{ok:false,error}; deshacer(): {ok}|{ok:false,error}; hayPrevia(): boolean.
 * → { refrescar() } para enseñar u ocultar «Deshacer la última importación».
 */
export function montarCopia({ estado, hoy, reemplazar, deshacer, hayPrevia }) {
  let pendiente = null;   // resultado de leerCopia a la espera de confirmar

  function aviso(t, clase) {
    const h = $('copiaHint');
    h.textContent = t;
    h.className = 'hint' + (clase ? ' ' + clase : '');
  }
  const error = clave => aviso(MENSAJES[clave] || MENSAJES.leer, 'err');

  function cerrarConfirmacion() {
    pendiente = null;
    $('impConf').hidden = true;
    $('impTxt').textContent = '';
  }

  function refrescar() {
    let hay = false;
    try { hay = !!hayPrevia(); } catch { hay = false; }
    $('deshacerImp').hidden = !hay;
  }

  async function exportarNativo(cap, texto, nombre) {
    const fs = cap.Plugins && cap.Plugins.Filesystem, share = cap.Plugins && cap.Plugins.Share;
    if (!fs || !share) { error('sin-plugins'); return; }
    await limpiarExportaciones(fs, nombre);
    const { uri } = await fs.writeFile({ path: nombre, data: texto, directory: 'CACHE', encoding: 'utf8' });
    try {
      await share.share({ title: 'Copia de la Calculadora de Puntos', files: [uri], dialogTitle: 'Guardar o enviar la copia' });
    } catch (e) {
      if (String((e && e.message) || e).includes('Share canceled')) { aviso(''); return; }
      throw e;
    }
    aviso('');
  }

  function exportarWeb(texto, nombre) {
    const url = URL.createObjectURL(new Blob([texto], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = nombre;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    aviso('Copia descargada: ' + nombre + '.', 'ok');
  }

  $('expBtn').onclick = async () => {
    cerrarConfirmacion();
    try {
      const texto = exportarCopia(estado(), hoy());
      const nombre = nombreCopia(hoy());
      const cap = window.Capacitor;
      if (cap && cap.isNativePlatform && cap.isNativePlatform()) await exportarNativo(cap, texto, nombre);
      else exportarWeb(texto, nombre);
    } catch {
      error('exportar');
    }
  };

  $('impBtn').onclick = () => { cerrarConfirmacion(); aviso(''); $('impFile').click(); };

  $('impFile').onchange = async e => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    cerrarConfirmacion();
    if (!f) return;
    if (f.size > MAX_COPIA) { error('tamano'); return; }
    let texto;
    try { texto = await f.text(); } catch { error('leer'); return; }
    const r = leerCopia(texto, hoy());
    if (!r.ok) { error(r.error); return; }
    pendiente = r;
    const n = Object.keys(estado().dias).length;
    const descartes = r.descartados ? `; se descartan ${r.descartados} no válidos o de hace más de 3 meses` : '';
    $('impTxt').textContent = `La copia tiene ${r.dias} días (del ${r.desde} al ${r.hasta}) y ${r.items} alimentos${descartes}. `
      + `Sustituirá a tu histórico actual (${n} días). Antes se guarda una copia para poder deshacerlo.`;
    aviso('');
    $('impConf').hidden = false;
  };

  $('impOk').onclick = () => {
    const r = pendiente;
    cerrarConfirmacion();
    if (!r) return;
    const res = reemplazar(r.st);
    if (res && res.ok) aviso(`Importados ${r.dias} días y ${r.items} alimentos.`, 'ok');
    else error(res && res.error);
    refrescar();
  };

  $('impNo').onclick = () => { cerrarConfirmacion(); aviso(''); };

  $('deshacerImp').onclick = () => {
    cerrarConfirmacion();
    const res = deshacer();
    if (res && res.ok) aviso('Se ha recuperado el histórico de antes de importar.', 'ok');
    else error(res && res.error);
    refrescar();
  };

  refrescar();
  return { refrescar };
}
