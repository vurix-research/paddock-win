// User settings: ajustes.json in the data folder (app.getPath('userData')).
// Pure functions that take the folder as a parameter, so they can be tested without Electron.
const fs = require('fs');
const path = require('path');

const APPS = require('./apps');
const TM = require('./terminales');
const ACENTO_DEFECTO = '#E5484D';
const DEFECTO = Object.freeze({
  boveda: '',          // Obsidian vault folder ('' = not chosen yet)
  carpeta: '',         // default working folder ('' = home folder)
  letra: 12.5,         // terminal font size, in px
  acento: ACENTO_DEFECTO,
  tema: 'oscuro',      // 'oscuro' (default, the author's) or 'claro' (light mode for whoever likes it); the terminals stay dark
  vidrio: true,        // frosted glass (blur) behind bars, menus and panels; false = solid surfaces, for a slow or integrated GPU
  fondo: '',          // wallpaper of the board: an image saved in <userData>/imagenes (img-<hash>.<ext>), '' = none
  atenuar: true,       // calm cards: consoles and outside cards done or idle for 2 minutes are drawn slightly dimmed (never needs you / error)
  atasco: 10,          // minutes a working agent may go without transcript growth before it is flagged "stuck?" (0 = off, 5, 10, 20)
  notificaciones: true, // system notice when a console switches to "Te necesita" (needs you) and the window has no focus
  avisoPlan: 0,        // budget alert: warn when the plan's 5-hour window reaches this % (0 = off, or 50 / 75 / 90)
  avisoUsd: 0,         // budget alert: warn when today's estimated USD reaches this amount (0 = off)
  guiaVacia: true,     // show the Terminal / Agent / Open a page buttons when the current space is empty
  avisarPegado: true,  // ask for confirmation when pasting more than one line into a terminal
  pizarra: false,      // show the whiteboard tools (note, tasks, kanban, text, pen) in the left toolbar
  abrirAgentes: 'fuera', // new agents open in a real external terminal ('fuera', default) or inside Paddock ('dentro')
  espacioAgentes: 'auto', // Hyprland workspace for them: 'auto' (where most outside Claude sessions are, else the active one) or a number
  terminal: 'auto',    // terminal command used to open them: 'auto' (the first one installed, see abrir-fuera.js) or alacritty, kitty, foot, wezterm, any with -e
  recientes: [],       // latest folders used when creating consoles
  memoriaSub: 'Paddock/Memory', // subfolder of the vault where the memory notes live
  memoriaAuto: false,  // every new agent starts with the global + project memory (Claude: appended system prompt; others: typed once ready)
  fuenteNotas: 'carpeta', // second brain: 'carpeta' (Obsidian, Logseq or any folder of .md) or 'notion' (pages copied to a local folder, see notion.js)
  notasApp: 'obsidian', // which app opens a note: obsidian | sistema (the default app for .md) | vscode | carpeta (show in folder) | comando
  notasComando: '',    // when notasApp = 'comando': the command, with {file} where the path goes ("logseq {file}")
  voz: { modo: 'off', comando: '', url: 'https://api.openai.com/v1', modelo: 'whisper-1', idioma: 'en' }, // dictation (the API key is NOT here, see voz.js)
  avisoCelular: require('./aviso-celular').limpiar(null), // phone notice: off by default; no secret here (see aviso-celular.js)
  bienvenida: false,   // the welcome screen was shown (or skipped)
  apps: APPS.APPS_DEFECTO, // the app icons of the dock (common apps the user has installed): see apps.js
  appsVersion: APPS.VERSION_DEFECTOS, // version of the defaults the apps list was last migrated to (new defaults are added once)
  orden: [],           // Customize: order of the blocks that share a row or column (ids, saved whole per group)
  pantallas: [],       // Customize › Profiles: named screens [{ nombre, oculto, orden, posiciones }]
  pantalla: '',        // the profile in use (its name), '' when the screen was changed by hand
  posiciones: {},      // Customize: where each floating block (Spaces, dock, order bar, zoom) was dragged, as { id: { x, y } } fractions
  atajos: {},          // Shortcuts › Change: only the actions whose keys were changed, { action: ['Ctrl+Shift+T', 'T'] } (renderer/js/atajos.js)
  rielWidgets: [],     // Customize › widgets pinned to the left toolbar (widget classes, in the order they were added)
  oculto: [],          // Customize (brush): ids of the screen blocks the user hid (dock, zoom, tools…); see renderer/js/interfaz.js
  interfazVersion: 0,  // layout version the Customize values above were last migrated to (renderer/js/interfaz.js VERSION_INTERFAZ)
  terminalesClases: TM.CLASES_TERMINAL, // Hyprland window classes that get a Shell card (lowercase)
  worktrees: {},       // per repo (main checkout path): { copiar: git-ignored files to copy into a new worktree, preparar: setup command } (see worktrees.js)
});
const MAX_RECIENTES = 6;

const esTexto = (v, max = 4096) => typeof v === 'string' && v.length <= max && !v.includes('\0');
const esColor = (v) => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);

// Keeps only known keys with sane values; anything unusable goes back to the default value.
// Customize: block ids, floating places ({ id: { x, y } } in 0..1) and screen profiles (a name + what is hidden, the order and the places).
const LIBRES = ['espacios', 'dock', 'orden', 'zoom'];
const limpiarIds = (l, max) => (Array.isArray(l) ? [...new Set(l.filter((x) => typeof x === 'string' && /^[a-z][a-z-]{1,15}$/.test(x)))].slice(0, max) : []);   // 'w-reloj' = a pinned widget
// Widgets that can live as a button on the left toolbar (renderer/js/widgets.js CLASES).
const WIDGETS_RIEL = Object.freeze(['musica', 'agentes', 'git', 'foco', 'cuenta', 'reloj', 'temporizador', 'calendario', 'sistema', 'red']);
// Shortcuts: the shape only (action ids and key names are checked again by the page, atajos.js limpiar): at most 40 actions, 3 keys each.
function limpiarAtajos(o) {
  const r = {};
  if (!o || typeof o !== 'object' || Array.isArray(o)) return r;
  for (const [id, l] of Object.entries(o).slice(0, 40)) {
    if (!/^[a-zA-Z]{1,30}$/.test(id) || !Array.isArray(l)) continue;
    r[id] = [...new Set(l.filter((c) => typeof c === 'string' && c.length > 0 && c.length <= 40))].slice(0, 3);
  }
  return r;
}
const limpiarRielWidgets = (l) => (Array.isArray(l) ? [...new Set(l.filter((x) => WIDGETS_RIEL.includes(x)))] : []);
function limpiarPos(o) {
  const r = {};
  if (!o || typeof o !== 'object' || Array.isArray(o)) return r;
  for (const id of LIBRES) { const p = o[id]; if (p && typeof p === 'object' && Number.isFinite(p.x) && Number.isFinite(p.y)) r[id] = { x: Math.min(1, Math.max(0, p.x)), y: Math.min(1, Math.max(0, p.y)) }; }
  return r;
}
const MAX_PANTALLAS = 8;
function limpiarPantallas(l) {
  const out = [], vistos = new Set();
  for (const x of Array.isArray(l) ? l : []) {
    if (!x || typeof x !== 'object' || typeof x.nombre !== 'string') continue;
    const nombre = x.nombre.replace(/[\0\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 24);
    if (!nombre || vistos.has(nombre.toLowerCase()) || out.length >= MAX_PANTALLAS) continue;
    vistos.add(nombre.toLowerCase());
    out.push({ nombre, oculto: limpiarIds(x.oculto, 30), orden: limpiarIds(x.orden, 40), posiciones: limpiarPos(x.posiciones), ...(Array.isArray(x.rielWidgets) ? { rielWidgets: limpiarRielWidgets(x.rielWidgets) } : {}) });
  }
  return out;
}

function limpiar(o) {
  const a = { ...DEFECTO, oculto: [], orden: [], posiciones: {}, pantallas: [], rielWidgets: [], atajos: {}, recientes: [], voz: { ...DEFECTO.voz }, apps: APPS.defectoApps(), terminalesClases: [...TM.CLASES_TERMINAL], worktrees: {} };
  if (!o || typeof o !== 'object') return a;
  if (o.worktrees !== undefined) a.worktrees = require('./worktrees').limpiarAjustes(o.worktrees);
  if (esTexto(o.boveda)) a.boveda = o.boveda;
  if (esTexto(o.carpeta)) a.carpeta = o.carpeta;
  const l = Number(o.letra);
  if (Number.isFinite(l)) a.letra = Math.round(Math.min(22, Math.max(9, l)) * 2) / 2;
  if (esColor(o.acento)) a.acento = o.acento.toUpperCase();
  if (o.tema === 'oscuro' || o.tema === 'claro') a.tema = o.tema;
  if (typeof o.vidrio === 'boolean') a.vidrio = o.vidrio;
  if (typeof o.atenuar === 'boolean') a.atenuar = o.atenuar;
  if (o.fondo === '' || (typeof o.fondo === 'string' && require('./imagenes').NOMBRE.test(o.fondo))) a.fondo = o.fondo;
  if (typeof o.notificaciones === 'boolean') a.notificaciones = o.notificaciones;
  if ('atasco' in o) a.atasco = require('./atasco-core').limpiarMinutos(o.atasco);
  if (typeof o.guiaVacia === 'boolean') a.guiaVacia = o.guiaVacia;
  if ([0, 50, 75, 90].includes(Number(o.avisoPlan))) a.avisoPlan = Number(o.avisoPlan);
  if (Number.isFinite(Number(o.avisoUsd)) && o.avisoUsd !== null && o.avisoUsd !== '') a.avisoUsd = Math.min(100000, Math.max(0, Math.round(Number(o.avisoUsd) * 100) / 100));
  if (typeof o.avisarPegado === 'boolean') a.avisarPegado = o.avisarPegado;
  if (typeof o.pizarra === 'boolean') a.pizarra = o.pizarra;
  if (o.abrirAgentes === 'fuera' || o.abrirAgentes === 'dentro') a.abrirAgentes = o.abrirAgentes;
  if (o.espacioAgentes === 'auto' || /^[1-9][0-9]{0,2}$/.test(String(o.espacioAgentes))) a.espacioAgentes = String(o.espacioAgentes);
  if (typeof o.terminal === 'string' && /^[^\s\0][^\0\r\n]{0,199}$/.test(o.terminal.trim())) a.terminal = o.terminal.trim();
  if (o.voz !== undefined) a.voz = require('./voz').limpiarVoz(o.voz);
  if (o.avisoCelular !== undefined) a.avisoCelular = require('./aviso-celular').limpiar(o.avisoCelular);
  if (o.terminalesClases !== undefined) { const l = TM.limpiarClases(o.terminalesClases); a.terminalesClases = l.length ? l : [...TM.CLASES_TERMINAL]; }
  if (o.apps !== undefined) a.apps = APPS.limpiarApps(o.apps, Number.isInteger(o.appsVersion) ? o.appsVersion : 1);
  if (Array.isArray(o.orden)) a.orden = limpiarIds(o.orden, 40);
  if (o.posiciones !== undefined) a.posiciones = limpiarPos(o.posiciones);
  if (Array.isArray(o.oculto)) a.oculto = limpiarIds(o.oculto, 30);
  if (Array.isArray(o.rielWidgets)) a.rielWidgets = limpiarRielWidgets(o.rielWidgets);
  if (o.atajos !== undefined) a.atajos = limpiarAtajos(o.atajos);
  if (Array.isArray(o.pantallas)) a.pantallas = limpiarPantallas(o.pantallas);
  if (Number.isInteger(o.interfazVersion) && o.interfazVersion >= 0 && o.interfazVersion < 100) a.interfazVersion = o.interfazVersion;
  if (typeof o.pantalla === 'string') a.pantalla = a.pantallas.some((x) => x.nombre === o.pantalla.trim()) ? o.pantalla.trim() : '';
  if (typeof o.bienvenida === 'boolean') a.bienvenida = o.bienvenida;
  if (typeof o.memoriaAuto === 'boolean') a.memoriaAuto = o.memoriaAuto;
  if (o.fuenteNotas === 'carpeta' || o.fuenteNotas === 'notion') a.fuenteNotas = o.fuenteNotas;
  if (require('./abrir-notas').APPS_NOTAS.includes(o.notasApp)) a.notasApp = o.notasApp;
  if (typeof o.notasComando === 'string' && /^[^\0\r\n]{0,300}$/.test(o.notasComando)) a.notasComando = o.notasComando.trim();
  if (typeof o.memoriaSub === 'string') a.memoriaSub = require('./memoria').limpiarSub(o.memoriaSub);
  if (Array.isArray(o.recientes)) a.recientes = o.recientes.filter((r) => esTexto(r) && r).slice(0, MAX_RECIENTES);
  return a;
}

function leerJson(archivo) {
  let texto;
  try { texto = fs.readFileSync(archivo, 'utf8'); } catch { return null; } // missing / unreadable: defaults
  try { return JSON.parse(texto); } catch {
    // Corrupt JSON: keep it aside so the defaults that replace it do not silently overwrite the user's data.
    try { fs.renameSync(archivo, `${archivo}.corrupt-${Date.now()}`); } catch {}
    return null;
  }
}
// Strict read for data that must never be replaced by defaults: { datos, fallo }. A missing file is fine (datos null, no fallo);
// any other read error (EACCES, EIO...) sets fallo so the caller can refuse to overwrite the real file.
function leerJsonEstricto(archivo) {
  try { fs.readFileSync(archivo, 'utf8'); } catch (e) { return { datos: null, fallo: e && e.code === 'ENOENT' ? null : (e || new Error('read failed')) }; }
  return { datos: leerJson(archivo), fallo: null };
}
// Atomic write: first to a temp file, then renamed (so a power cut never leaves a half-written JSON).
function escribirJson(archivo, datos) {
  fs.mkdirSync(path.dirname(archivo), { recursive: true });
  const tmp = archivo + '.tmp-' + process.pid;
  try {
    const fd = fs.openSync(tmp, 'w');
    try { fs.writeFileSync(fd, JSON.stringify(datos, null, 2) + '\n'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }   // data on disk before the rename
    fs.renameSync(tmp, archivo);
    try { const dfd = fs.openSync(path.dirname(archivo), 'r'); try { fs.fsyncSync(dfd); } finally { fs.closeSync(dfd); } } catch {}   // persist the rename (best effort)
  } catch (e) { try { fs.unlinkSync(tmp); } catch {} throw e; }
}

const rutaAjustes = (dir) => path.join(dir, 'ajustes.json');
const leerAjustes = (dir) => limpiar(leerJson(rutaAjustes(dir)));
function guardarAjustes(dir, cambios) {
  const a = limpiar({ ...leerAjustes(dir), ...(cambios || {}) });
  escribirJson(rutaAjustes(dir), a);
  return a;
}
// Moves a folder to the top of the recent list (no duplicates).
function sumarReciente(dir, carpeta) {
  const a = leerAjustes(dir);
  return guardarAjustes(dir, { recientes: [carpeta, ...a.recientes.filter((r) => r !== carpeta)].slice(0, MAX_RECIENTES) });
}

module.exports = { DEFECTO, ACENTO_DEFECTO, limpiar, leerAjustes, guardarAjustes, sumarReciente, leerJson, leerJsonEstricto, escribirJson, esTexto, esColor };
