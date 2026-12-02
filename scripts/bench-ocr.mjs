// Banco de tiempos del escáner (herramienta de desarrollo; no la ejecuta CI).
// Abre la app en Chrome headless por CDP, genera en la página etiquetas sintéticas con valores conocidos
// y las escanea por la UI (igual para cualquier versión de la app), midiendo desde que llega la foto
// hasta que aparece el aviso.
//
// Uso (Node ≥ 22, app servida en local con scripts/serve.ps1):
//   node scripts/bench-ocr.mjs --url http://localhost:8080/ --perfil <dir fuera del repo>
//        [--rondas 3] [--camara-ms 3000] [--out <fichero.json fuera del repo>] [--chrome <ruta>]
//
// Solo acepta URLs de localhost (nunca la web publicada) y exige perfil y salida fuera del repo
// (un perfil de Chrome lleva cookies y estado). El puerto de depuración lo elige Chrome (0) y se lee
// de DevToolsActivePort, para no dejar un puerto fijo abierto a otros procesos.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const espera = ms => new Promise(r => setTimeout(r, ms));

function fallo(msg) { process.stderr.write(msg + '\n'); process.exit(2); }

function leerArgs(argv) {
  const a = { rondas: 3, camaraMs: 3000, chrome: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe' };
  for (let i = 0; i < argv.length; i += 2) {
    const [k, v] = [argv[i], argv[i + 1]];
    if (v === undefined) fallo(`Falta el valor de ${k}`);
    if (k === '--url') a.url = v;
    else if (k === '--perfil') a.perfil = path.resolve(v);
    else if (k === '--rondas') a.rondas = Number(v);
    else if (k === '--camara-ms') a.camaraMs = Number(v);
    else if (k === '--out') a.out = path.resolve(v);
    else if (k === '--chrome') a.chrome = v;
    else fallo(`Opción desconocida: ${k}`);
  }
  if (!a.url || !a.perfil) fallo('Uso: node scripts/bench-ocr.mjs --url http://localhost:PUERTO/ --perfil <dir> [--rondas 3] [--camara-ms 3000] [--out <json>] [--chrome <ruta>]');
  let u;
  try { u = new URL(a.url); } catch { fallo(`--url no es una URL: ${a.url}`); }
  if (!/^https?:$/.test(u.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) {
    fallo('--url tiene que ser de localhost o 127.0.0.1: el banco no se lanza contra la web publicada.');
  }
  const dentro = p => { const r = path.relative(REPO, p); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
  if (dentro(a.perfil)) fallo('--perfil tiene que estar fuera del repo.');
  if (a.out && dentro(a.out)) fallo('--out tiene que estar fuera del repo.');
  if (!Number.isInteger(a.rondas) || a.rondas < 1) fallo('--rondas tiene que ser un entero ≥ 1.');
  if (!Number.isFinite(a.camaraMs) || a.camaraMs < 0) fallo('--camara-ms tiene que ser un número ≥ 0.');
  return a;
}

// Etiquetas sintéticas: verdad en el formato de la app (lo que no está en la etiqueta, la app lo deja a 0).
const ETIQUETAS = [
  { id: 'E1', que: 'limpia 1200×900', v: { kcal: 250, sat: 4.5, azu: 22, pro: 6.2 } },
  { id: 'E2', que: 'móvil 4000×3000, fondo gris', v: { kcal: 312, sat: 1.8, azu: 9.5, pro: 11 } },
  { id: 'E3', que: 'sombra 100 %→35 %', v: { kcal: 180, sat: 0.6, azu: 3.1, pro: 7.4 } },
  { id: 'E4', que: 'desenfoque + ruido', v: { kcal: 455, sat: 12, azu: 38, pro: 5.6 } },
  { id: 'E5', que: 'pequeña 640×480', v: { kcal: 98, sat: 0.2, azu: 4.7, pro: 3.3 } },
  { id: 'E6', que: 'inglés (leída solo con spa)', v: { kcal: 250, sat: 4.5, azu: 22, pro: 6.2 }, ingles: true },
  { id: 'E7', que: 'sin fila de proteínas', v: { kcal: 210, sat: 2, azu: 15, pro: 0 }, sinPro: true },
];

// Se evalúa en la página: dibuja la etiqueta y la deja en window.__foto como File JPEG (como una cámara).
function generador(e) {
  return `(async () => {
    const e = ${JSON.stringify(e)};
    let s = 0x2f6b3a1d; // PRNG mulberry32 con semilla fija: mismo ruido en cada ejecución
    const azar = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const es = n => String(n).replace('.', ',');
    const v = e.v, kj = Math.round(v.kcal * 4.184);
    const filas = e.ingles
      ? ['Nutrition information per 100 g', 'Energy ' + kj + ' kJ / ' + v.kcal + ' kcal', 'Fat 9.1 g', '  of which saturates ' + v.sat + ' g',
         'Carbohydrate 31 g', '  of which sugars ' + v.azu + ' g', 'Protein ' + v.pro + ' g', 'Salt 0.8 g']
      : ['Información nutricional por 100 g', 'Valor energético ' + kj + ' kJ / ' + v.kcal + ' kcal', 'Grasas 9,1 g', '  de las cuales saturadas ' + es(v.sat) + ' g',
         'Hidratos de carbono 31 g', '  de los cuales azúcares ' + es(v.azu) + ' g']
        .concat(e.sinPro ? [] : ['Proteínas ' + es(v.pro) + ' g']).concat(['Sal 0,8 g']);
    const etiqueta = (w, h) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
      const paso = h / (filas.length + 1), fuente = Math.round(paso * 0.55);
      x.fillStyle = '#111'; x.font = fuente + 'px Arial'; x.textBaseline = 'middle';
      x.strokeStyle = '#111'; x.lineWidth = Math.max(1, fuente / 16); x.strokeRect(w * 0.03, paso * 0.4, w * 0.94, h - paso * 0.8);
      filas.forEach((t, i) => x.fillText(t.trim(), w * (t.startsWith('  ') ? 0.1 : 0.06), paso * (i + 1)));
      return c;
    };
    let c;
    if (e.id === 'E2') {
      c = document.createElement('canvas'); c.width = 4000; c.height = 3000;
      const x = c.getContext('2d'); x.fillStyle = '#8a8a8a'; x.fillRect(0, 0, 4000, 3000);
      x.drawImage(etiqueta(1800, 1350), 1100, 825);
    } else if (e.id === 'E5') {
      c = etiqueta(640, 480);
    } else {
      c = etiqueta(1200, 900);
    }
    if (e.id === 'E3') {
      const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, c.width, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.65)');
      x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
    }
    if (e.id === 'E4') {
      const d = document.createElement('canvas'); d.width = c.width; d.height = c.height;
      const x = d.getContext('2d', { willReadFrequently: true }); x.filter = 'blur(1.2px)'; x.drawImage(c, 0, 0); x.filter = 'none';
      const img = x.getImageData(0, 0, d.width, d.height), p = img.data;
      for (let i = 0; i < p.length; i += 4) { const r = Math.round((azar() * 2 - 1) * 25); p[i] += r; p[i + 1] += r; p[i + 2] += r; }
      x.putImageData(img, 0, 0); c = d;
    }
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92));
    window.__foto = new File([b], e.id + '.jpg', { type: 'image/jpeg' });
    return b.size;
  })()`;
}

// Mete window.__foto en #cam como haría la cámara y espera al aviso. Devuelve ms y lo que quedó en pantalla.
const ENTREGAR = `(async () => {
  const $ = id => document.getElementById(id);
  const listo = () => !$('scanning').classList.contains('on') && $('hint').textContent.trim() !== '';
  const dt = new DataTransfer(); dt.items.add(window.__foto);
  const cam = $('cam'); cam.files = dt.files;
  const t0 = performance.now();
  cam.dispatchEvent(new Event('change'));
  await new Promise((ok, ko) => {
    if (listo()) return ok();
    const mo = new MutationObserver(() => { if (listo()) { mo.disconnect(); clearTimeout(tt); ok(); } });
    mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
    const tt = setTimeout(() => { mo.disconnect(); ko(new Error('sin aviso en 180 s')); }, 180000);
  });
  const ms = performance.now() - t0;
  return { ms, aviso: $('hint').textContent, kcal: $('kcal').value, sat: $('sat').value, azu: $('azu').value, pro: $('pro').value };
})()`;

const numApp = s => { const n = parseFloat(String(s).replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const aciertosDe = (r, v) => ['kcal', 'sat', 'azu', 'pro'].filter(k => Math.abs(numApp(r[k]) - v[k]) < 1e-6).length;
function encontradosDe(aviso) {
  if (/^Etiqueta leída/.test(aviso)) return 4;
  const m = aviso.match(/^Leídos (\d) de 4/);
  return m ? Number(m[1]) : 0;
}
const mediana = xs => { const o = [...xs].sort((a, b) => a - b), k = o.length >> 1; return o.length % 2 ? o[k] : (o[k - 1] + o[k]) / 2; };

async function lanzarChrome(a) {
  mkdirSync(a.perfil, { recursive: true });
  const puertoFich = path.join(a.perfil, 'DevToolsActivePort');
  rmSync(puertoFich, { force: true });
  const chrome = spawn(a.chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${a.perfil}`,
    '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) {
    if (existsSync(puertoFich)) {
      const [puerto] = readFileSync(puertoFich, 'utf8').split('\n');
      if (/^\d+$/.test(puerto.trim())) return { chrome, puerto: puerto.trim() };
    }
    await espera(100);
  }
  chrome.kill();
  throw new Error('Chrome no ha abierto el puerto de depuración');
}

async function conectar(puerto) {
  for (let i = 0; i < 50; i++) {
    try {
      const l = await (await fetch(`http://127.0.0.1:${puerto}/json`)).json();
      const p = l.find(t => t.type === 'page');
      if (p) return p.webSocketDebuggerUrl;
    } catch { /* aún arrancando */ }
    await espera(200);
  }
  throw new Error('sin CDP');
}

async function main() {
  const a = leerArgs(process.argv.slice(2));
  const { chrome, puerto } = await lanzarChrome(a);
  let ws, id = 0;
  const pend = new Map(), cargas = [];
  const cmd = (method, params = {}) => new Promise((ok, ko) => { const i = ++id; pend.set(i, { ok, ko }); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr, userGesture = false) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const navegar = async () => {
    const cargada = new Promise(r => cargas.push(r));
    await cmd('Page.navigate', { url: a.url });
    await cargada;
  };
  try {
    ws = new WebSocket(await conectar(puerto));
    await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
    ws.onmessage = m => {
      const d = JSON.parse(m.data);
      if (d.id && pend.has(d.id)) { const p = pend.get(d.id); pend.delete(d.id); d.error ? p.ko(new Error(d.error.message)) : p.ok(d.result); }
      if (d.method === 'Page.loadEventFired') cargas.splice(0).forEach(r => r());
    };
    await cmd('Page.enable'); await cmd('Runtime.enable');
    // La cámara no se abre: Chrome avisa del selector de ficheros en vez de mostrarlo.
    await cmd('Page.setInterceptFileChooserDialog', { enabled: true });
    const { product } = await cmd('Browser.getVersion');

    await navegar();
    await ev('localStorage.clear()'); // idiomas = solo español

    const medidas = new Map(ETIQUETAS.map(e => [e.id, { frio: [], caliente: [] }]));
    for (let ronda = 0; ronda <= a.rondas; ronda++) { // ronda 0: calentamiento (descargas, compilación), se descarta
      for (const e of ETIQUETAS) {
        await navegar();                                   // worker frío
        await ev(generador(e));
        await ev(`document.getElementById('scanBtn').click()`, true);
        await espera(a.camaraMs);                          // el usuario haciendo la foto
        const frio = await ev(ENTREGAR);
        const caliente = await ev(ENTREGAR);               // misma foto, sin recargar
        if (ronda > 0) { medidas.get(e.id).frio.push(frio); medidas.get(e.id).caliente.push(caliente); }
        process.stderr.write(`ronda ${ronda}${ronda ? '' : ' (calentamiento)'} ${e.id}: frío ${Math.round(frio.ms)} ms, caliente ${Math.round(caliente.ms)} ms\n`);
      }
    }

    const resultados = [];
    for (const e of ETIQUETAS) {
      for (const escenario of ['frio', 'caliente']) {
        const xs = medidas.get(e.id)[escenario];
        const ult = xs[xs.length - 1];
        resultados.push({
          etiqueta: e.id, escenario,
          ms: xs.map(x => Math.round(x.ms)),
          mediana: Math.round(mediana(xs.map(x => x.ms))),
          aciertos: Math.min(...xs.map(x => aciertosDe(x, e.v))),
          encontrados: Math.min(...xs.map(x => encontradosDe(x.aviso))),
          aviso: ult.aviso,
        });
      }
    }
    // Sin rutas locales ni userAgent completo: el JSON y la tabla van al PR de un repo público.
    const salida = { url: a.url, fecha: new Date().toISOString(), rondas: a.rondas, camaraMs: a.camaraMs, userAgent: product + ' (headless)', resultados };
    if (a.out) writeFileSync(a.out, JSON.stringify(salida, null, 2) + '\n');
    const tabla = ['| Etiqueta | Qué simula | Escenario | Mediana (ms) | Rondas (ms) | Aciertos | Encontrados |', '|---|---|---|---:|---|---:|---:|']
      .concat(resultados.map(r => `| ${r.etiqueta} | ${ETIQUETAS.find(e => e.id === r.etiqueta).que} | ${r.escenario} | ${r.mediana} | ${r.ms.join(', ')} | ${r.aciertos}/4 | ${r.encontrados} |`));
    process.stdout.write(tabla.join('\n') + '\n');
  } finally {
    try { await Promise.race([cmd('Browser.close'), espera(2000)]); } catch { /* ya cerrado */ }
    try { ws && ws.close(); } catch { /* ya cerrado */ }
    chrome.kill();
  }
}

main().catch(e => { process.stderr.write(`ERROR ${e && e.stack || e}\n`); process.exit(1); });
