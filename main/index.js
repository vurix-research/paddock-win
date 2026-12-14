// Main process: the window, the terminals (node-pty), the settings, the agents and the vault reading.
const { app, BrowserWindow, ipcMain, dialog, Menu, shell, nativeTheme, safeStorage, screen, net, utilityProcess } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');
const { NOMBRE_APP, NOMBRE_VISIBLE, ID_APP } = require('./constantes');
const A = require('./ajustes');
const G = require('./agentes');
const { leerBoveda, mirarBoveda } = require('./boveda');
const { crearGestor } = require('./pty');
const H = require('./hooks');
const { crearServidor } = require('./servidor-hooks');
const { crearVigia } = require('./coord');
const { crearPuente } = require('./puente');
const { crearTraspasos } = require('./traspaso');
const PF = require('./perfiles');
const MEM = require('./memoria');
const IMG = require('./imagenes');
const VZ = require('./voz');
const VL = require('./voz-local');
const { crearExternas } = require('./externas');
const { crearZoom, conCacheClientes } = require('./zoom');
const { crearEscritorio } = require('./escritorio');
const { crearManejador } = require('./externas-cli');
const AP = require('./apps');
const { crearMusica } = require('./musica');
const { crearResumen } = require('./resumen');
let musica = crearMusica({ traer: (u, o) => require('electron').net.fetch(u, o) });   // swapped by ponerMusica in the visual tests
const { crearApps } = AP;
const { Worker } = require('worker_threads');
const TR = require('./transcripto');
const VISTA = require('./vista');
const VA = require('./vista-archivos');
// Previews of local .html files: each opened folder is served on its own paddock-file://<token>/ origin (see main/vista-archivos.js).
// The scheme must be declared before the app is ready.
require('electron').protocol.registerSchemesAsPrivileged([{ scheme: VA.ESQUEMA, privileges: VA.PRIVILEGIOS }]);
const archivosVista = VA.crearArchivos({ home: os.homedir() });
const vistaPermitida = (u) => VISTA.esLocal(u) || archivosVista.conocida(u);
const { TERMINALES } = require('./abrir-fuera');
const NT = require('./notion');

const RAIZ = path.join(__dirname, '..');
// bin/ (the `paddock` command) goes on the PATH of every console; inside a packaged app it lives outside the asar.
const BIN = path.join(RAIZ, 'bin').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
const PAGINA = path.join(RAIZ, 'renderer', 'index.html');

// Test mode (PADDOCK_PRUEBA: no native dialogs, no real Hyprland, export folder from PADDOCK_EXPORT_DIR) only exists in an unpackaged run.
const PADDOCK_PRUEBA = !!process.env.PADDOCK_PRUEBA && !app.isPackaged;
app.setName(NOMBRE_APP);
if (process.platform === 'win32') app.setAppUserModelId(ID_APP);
// For tests: another data folder (so it does not mix with the user's).
if (process.env.PADDOCK_DATOS) app.setPath('userData', path.resolve(process.env.PADDOCK_DATOS));
nativeTheme.themeSource = 'dark';

let ventana = null;
let pathTexto = G.armarPath();
const resumenes = crearResumen({ comando: () => G.buscarComando('claude', pathTexto) || 'claude', env: () => ({ ...process.env, PATH: pathTexto }) });
let dejarDeMirar = () => {};
let servidorHooks = null;   // { ruta, cerrar } of the socket where hook.js events arrive
let vigiaCoord = null;      // watcher of the claude-coord files (consoles working in the same repo)
let archivoHooks = '';      // hooks JSON for `claude --settings`
const datos = () => app.getPath('userData');

// What is sent to the page, only while the window is still alive.
function enviar(canal, ...args) {
  if (ventana && !ventana.isDestroyed() && !ventana.webContents.isDestroyed()) ventana.webContents.send(canal, ...args);
}
const gestor = crearGestor({ enviar, nombreApp: NOMBRE_APP });
// Pause all: whatever happens (quit, crash), consoles paused by Paddock are resumed before the process goes away.
process.on('exit', () => { try { gestor.descongelarTodas(); } catch {} });
// `paddock` CLI requests are answered by the page (it owns the board): this bridge carries them there and back.
const puente = crearPuente({
  enviarAPagina: (canal, id, req) => { if (ventana && !ventana.isDestroyed() && !ventana.webContents.isDestroyed()) { ventana.webContents.send(canal, id, req); return true; } return false; },
  esCarpeta: (c) => carpetaValida(c),
  // `paddock dictate --send` without a console id skips the Connect rules: the user approves each target once per session.
  confirmarExterno: async (destino) => PADDOCK_PRUEBA || (await dialog.showMessageBox(ventana || undefined, { type: 'warning', buttons: ['Allow for this session', 'Deny'], defaultId: 1, cancelId: 1, title: NOMBRE_VISIBLE,
    message: destino ? `Allow a command from outside a console to type into @${destino}?` : 'Allow a command from outside a console to type into the focused card?',
    detail: 'It came from `paddock dictate --send`. If you did not run it (or your voice assistant did not), an agent may be trying to drive another console.', noLink: true })).response === 0,
});
const traspasos = crearTraspasos();
// Outside Claude sessions (other terminals) and the jump to their window (Hyprland, Sway, KDE Plasma 6 or X11: see escritorio.js). `hyprActual` can be swapped (ponerHypr) so tests never touch the real one.
let hyprActual = PADDOCK_PRUEBA ? { disponible: false, run: async () => '' } : crearEscritorio();   // in tests there is no real desktop unless a fake one is set
const hyprDirecto = { get disponible() { return !!hyprActual.disponible; }, get nombre() { return hyprActual.nombre; }, get motivo() { return hyprActual.motivo; }, run: (a) => hyprActual.run(a) };
const hypr = conCacheClientes(hyprDirecto);   // the two pollers (outside sessions, app icons) share one `clients -j` per second; zoom and `paddock` close read it fresh
let clasesCache = { t: 0, v: null };   // the list of terminal classes is read from ajustes.json at most every 4 s
const clasesTerminalCache = () => { const t = Date.now(); if (!clasesCache.v || t - clasesCache.t > 4000) clasesCache = { t, v: A.leerAjustes(app.getPath('userData')).terminalesClases }; return clasesCache.v; };
let appsCache = { t: 0, v: null };   // the app list (for the board blocks) is read at most every 2 s
const appsBloqueCache = () => { const t = Date.now(); if (!appsCache.v || t - appsCache.t > 2000) appsCache = { t, v: A.leerAjustes(app.getPath('userData')).apps }; return appsCache.v; };
const externas = crearExternas({ umbralAtasco: () => A.leerAjustes(app.getPath('userData')).atasco, propios: () => gestor.pids(), hypr, clasesTerminal: clasesTerminalCache, bloques: appsBloqueCache, alCambiar: (l) => enviar('externas:lista', l), alVista: (v) => enviar('externas:vista', v) });
const zoom = crearZoom({ hypr: hyprDirecto });
const manejadorExternas = crearManejador({ externas, zoom, hypr: hyprDirecto });
const appsMain = crearApps({ hypr, zoom, leerApps: () => A.leerAjustes(app.getPath('userData')).apps, alCambiar: (l) => enviar('apps:lista', l), clasesTerminal: clasesTerminalCache, env: () => ({ ...process.env, PATH: pathTexto }) });
// Dictation: audio comes from the page (MediaRecorder); the transcript goes back as text. The key stays in here (safeStorage).
// On Linux without a keyring, Electron falls back to a "basic_text" backend that only obfuscates: that is NOT treated as secure
// (the automatic test accepts it, since a build machine has no keyring).
const almacenSeguro = {
  isAsyncEncryptionAvailable: async () => {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) return false;
    if (process.platform === 'linux' && !PADDOCK_PRUEBA) { try { return !['basic_text', 'unknown'].includes(safeStorage.getSelectedStorageBackend()); } catch { return false; } }
    return true;
  },
  encryptStringAsync: (t) => safeStorage.encryptStringAsync(t),
  decryptStringAsync: (b) => safeStorage.decryptStringAsync(b),
};
// Voice "On this computer": the model is downloaded only from Settings › Voice; the engine is its own process (voz-local.js).
const modeloLocal = VL.crearModeloLocal({ dir: app.getPath('userData'), fetchFn: (u, o) => net.fetch(u, o), alVerificado: (e) => enviar('voz:local-estado', e) });
const motorLocal = VL.crearMotor({ fork: (m) => utilityProcess.fork(m, [], { serviceName: 'Paddock voice', stdio: 'ignore' }), modulo: path.join(__dirname, 'voz-local-proceso.js'), carpetaModelo: modeloLocal.carpeta });
const localeSistema = () => { try { return (app.getPreferredSystemLanguages && app.getPreferredSystemLanguages()[0]) || app.getLocale(); } catch { return ''; } };
const voz = VZ.crearVoz({ dir: app.getPath('userData'), safeStorage: almacenSeguro, leerVoz: () => A.leerAjustes(app.getPath('userData')).voz, env: () => ({ ...process.env, PATH: pathTexto }), local: { modelo: modeloLocal, motor: motorLocal, locale: localeSistema } });
// Notion (optional second brain): its secret is stored encrypted the same way, in notion-key.bin.
const claveNotion = VZ.crearAlmacenClave({ dir: app.getPath('userData'), safeStorage: almacenSeguro, nombre: 'notion-key.bin' });
// Phone notice (off until turned on in Settings). The Discord webhook and the Telegram token are encrypted files, never settings.
const AC = require('./aviso-celular');
let ultimaActividad = Date.now();   // last time the person touched the Paddock window (focus, a key, the mouse)
const celular = { secretos: {
  discord: VZ.crearAlmacenClave({ dir: app.getPath('userData'), safeStorage: almacenSeguro, nombre: 'phone-discord.bin' }),
  telegram: VZ.crearAlmacenClave({ dir: app.getPath('userData'), safeStorage: almacenSeguro, nombre: 'phone-telegram.bin' }),
} };
celular.servicio = AC.crearAvisoCelular({ leerAjustes: () => A.leerAjustes(app.getPath('userData')).avisoCelular, secretos: celular.secretos, fetchFn: (u, o) => net.fetch(u, o),
  lejosMs: () => Date.now() - ultimaActividad });
setInterval(() => { celular.servicio.vaciar().catch(() => {}); }, 60000).unref();   // what waited during the quiet hours goes out when they end
let notionEstado = { sincronizando: false, ultima: 0, resultado: null, error: '' };
async function sincronizarNotion() {
  if (notionEstado.sincronizando) return notionEstado;
  notionEstado = { ...notionEstado, sincronizando: true, error: '' };
  enviar('notion:estado', notionEstado);
  try {
    const dir = NT.carpetaNotion(datos());
    const resultado = await NT.sincronizar({ token: await claveNotion.leer(), dir, alProgreso: (n, t) => enviar('notion:estado', { ...notionEstado, progreso: [n, t] }) });
    notionEstado = { sincronizando: false, ultima: Date.now(), resultado, error: '' };
    const aj = A.leerAjustes(datos());
    if (aj.fuenteNotas === 'notion' && aj.boveda !== dir) { A.guardarAjustes(datos(), { boveda: dir }); mirar(); }
    bovedaActual().then((b) => enviar('boveda:cambio', b)).catch(() => {});
  } catch (e) { notionEstado = { ...notionEstado, sincronizando: false, error: String((e && e.message) || e) }; }
  enviar('notion:estado', notionEstado);
  return notionEstado;
}
const exportador = IMG.crearExportador();   // PNGs (image + marks) for agents, in a temp folder
const objetivosAprobados = new Set(); // "folder\0command" pairs the user already confirmed in this session

// PATH of the user's login shell (when the app is opened from the menu, Electron does not inherit it in full).
function pathDeLogin() {
  if (process.platform === 'win32') return Promise.resolve();
  const sh = process.env.SHELL || '/bin/bash';
  return new Promise((ok) => {
    execFile(sh, ['-ilc', 'printf "__PADDOCK__%s__PADDOCK__" "$PATH"'], { timeout: 4000, env: { ...process.env, TERM: 'dumb' } }, (_err, salida) => {
      const m = /__PADDOCK__(.*?)__PADDOCK__/s.exec(String(salida || ''));
      if (m && m[1]) pathTexto = G.armarPath(m[1] + path.delimiter + (process.env.PATH || ''));
      ok();
    });
  });
}

// ---------- window ----------
function leerEstadoVentana() {
  const e = A.leerJson(path.join(datos(), 'ventana.json'));
  return e && Number.isFinite(e.width) && Number.isFinite(e.height) ? e : { width: 1440, height: 900 };
}
// The saved top-left corner must fall inside the work area of some connected display.
function posicionVisible(e) {
  try { return screen.getAllDisplays().some(({ workArea: w }) => e.x >= w.x && e.y >= w.y && e.x < w.x + w.width && e.y < w.y + w.height); } catch { return true; }
}
function guardarEstadoVentana() {
  if (!ventana || ventana.isDestroyed()) return;
  try { A.escribirJson(path.join(datos(), 'ventana.json'), { ...ventana.getNormalBounds(), maximizada: ventana.isMaximized() }); } catch {}
}

// Light theme: Hyprland setups with active_opacity < 1 let a dark wallpaper through and turn the white board grey, so the
// window is made opaque while the theme is light; the dark theme keeps the user's transparency. Silently does nothing elsewhere.
async function opacidadSegunTema(tema = A.leerAjustes(datos()).tema) {
  if (!hyprDirecto.disponible || hyprDirecto.nombre !== 'hyprland') return;
  try {
    const w = JSON.parse((await hyprDirecto.run(['clients', '-j'])) || '[]').find((c) => String(c.class || '').toLowerCase() === NOMBRE_APP.toLowerCase());
    if (w && /^0x[0-9a-f]+$/.test(String(w.address))) await hyprDirecto.run(['dispatch', `hl.dsp.window.set_prop({ prop = "opaque", value = "${tema === 'claro' ? 1 : 0}", window = "address:${w.address}" })`]);
  } catch {}
}
function crearVentana() {
  const e = { ...leerEstadoVentana() }, mac = process.platform === 'darwin';
  if (!Number.isFinite(e.x) || !Number.isFinite(e.y) || !posicionVisible(e)) { delete e.x; delete e.y; } // saved on a monitor that is gone
  ventana = new BrowserWindow({
    x: e.x, y: e.y, width: e.width, height: e.height, minWidth: 880, minHeight: 560,
    title: NOMBRE_VISIBLE, backgroundColor: (() => { try { return A.leerAjustes(datos()).tema === 'claro' ? '#EAEAED' : '#0C0C0D'; } catch { return '#0C0C0D'; } })(), show: false,
    frame: mac, titleBarStyle: mac ? 'hiddenInset' : undefined, trafficLightPosition: mac ? { x: 16, y: 18 } : undefined,
    icon: path.join(RAIZ, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(RAIZ, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, spellcheck: false,
      // Preview cards (<webview>). Every guest is hardened in will-attach-webview below: local src only, own session, no Node, no preload.
      webviewTag: true,
    },
  });
  ventana.webContents.on('will-attach-webview', (ev, prefs, params) => { if (!VISTA.blindarWebview(prefs, params, vistaPermitida)) ev.preventDefault(); });
  if (e.maximizada) ventana.maximize();
  ventana.loadFile(PAGINA, { search: PADDOCK_PRUEBA ? 'prueba=1' : '' });
  ventana.once('ready-to-show', () => { ventana.show(); setTimeout(() => opacidadSegunTema(), 800); });
  // If the page reloads, its terminals are orphaned: they are closed.
  // Only a load of the page itself counts: a preview card (<webview>) attaching also fires this event on the window.
  ventana.webContents.on('did-start-loading', () => { if (!ventana.webContents.isLoadingMainFrame()) return; gestor.cerrarTodas(); puente.cancelarTodo('The Paddock window was reloaded.'); });
  // The page never navigates elsewhere or opens windows: external links go to the browser.
  ventana.webContents.on('will-navigate', (ev, url) => { if (url !== ventana.webContents.getURL()) ev.preventDefault(); });
  // Only http(s) leaves the app, parsed (not just a prefix test), at most one per 2 s.
  let ultimoAbrir = 0;
  ventana.webContents.setWindowOpenHandler(({ url }) => {
    let u = null; try { u = new URL(url); } catch {}
    if (u && /^https?:$/i.test(u.protocol) && Date.now() - ultimoAbrir >= 2000) { ultimoAbrir = Date.now(); shell.openExternal(u.href); }
    return { action: 'deny' };
  });
  for (const ev of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) ventana.on(ev, () => enviar('ventana:estado', { maximizada: ventana.isMaximized() || ventana.isFullScreen() }));
  let reloj = null;
  const guardarLuego = () => { clearTimeout(reloj); reloj = setTimeout(guardarEstadoVentana, 500); };
  ventana.on('resize', guardarLuego); ventana.on('move', guardarLuego);
  const tocar = () => { ultimaActividad = Date.now(); };
  ventana.on('focus', tocar); ventana.on('blur', tocar); ventana.webContents.on('before-input-event', tocar); ventana.webContents.on('input-event', (_e, ev) => { if (ev && /^(mouse|key|raw|char|touch|gesture)/i.test(ev.type || '')) tocar(); });
  ventana.on('close', guardarEstadoVentana);
  ventana.on('closed', () => { ventana = null; gestor.cerrarTodas(); });
  return ventana;
}

// ---------- vault ----------
async function bovedaActual() {
  const { boveda } = A.leerAjustes(datos());
  return boveda ? leerBoveda(boveda) : null;
}
function mirar() {
  dejarDeMirar();
  const { boveda } = A.leerAjustes(datos());
  dejarDeMirar = boveda ? mirarBoveda(boveda, () => { bovedaActual().then((b) => enviar('boveda:cambio', b)).catch(() => {}); }) : () => {};
}

// ---------- Claude Code hooks ----------
// Generated in userData on startup (Electron's path can change between versions); the socket is opened here.
async function iniciarHooks() {
  try {
    archivoHooks = H.escribirSettings(datos(), { exe: process.execPath, script: path.join(__dirname, 'hook.js'), statusline: path.join(__dirname, 'statusline.js') });
    servidorHooks = await crearServidor({ ruta: H.rutaSocket(datos()), alEvento: (e) => { enviar('hook:evento', e); if (vigiaCoord && e.sessionId) vigiaCoord.nota(e.sessionId, e.consola); }, alPeticion: (m) => manejadorExternas.peticion(m) || puente.pedir(m), alUso: (u) => enviar('plan:uso', u) });
    if (!servidorHooks) archivoHooks = '';
    if (!vigiaCoord) { vigiaCoord = crearVigia({ alCambiar: (l) => enviar('coord:repos', l) }); vigiaCoord.iniciar(); }
  } catch { archivoHooks = ''; servidorHooks = null; }
}

// ---------- token usage (a worker thread reads the transcripts) ----------
// PADDOCK_CLAUDE_DIR replaces ~/.claude (tests and screenshots use sample transcripts); CLAUDE_CONFIG_DIR is Claude Code's own setting.
const dirClaude = () => process.env.PADDOCK_CLAUDE_DIR || process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
function leerTokens() {
  const ags = G.leerAgentes(datos());
  const raices = [{ ruta: path.join(dirClaude(), 'projects'), perfil: '' },
    ...PF.raicesPerfiles(datos(), PF.leerPerfiles(datos(), ags), ags)];
  return new Promise((ok) => {
    const w = new Worker(path.join(__dirname, 'tokens-worker.js'), { workerData: { raices, cache: path.join(datos(), 'uso-cache.json') } });
    const fin = (r) => { ok(r); w.terminate().catch(() => {}); };
    w.once('message', (m) => fin(m.ok ? { ok: true, archivos: m.archivos } : { ok: false, error: m.error }));
    w.once('error', (e) => fin({ ok: false, error: String(e && e.message || e) }));
    w.once('exit', (c) => fin({ ok: false, error: `The usage reader stopped (exit ${c}).` }));   // no message at all: do not wait forever
  });
}

// Temp folders left by a crash (images sent to agents, handoffs, voice clips): only ours, only older than a day.
function barrerTemporales() {
  const tmp = os.tmpdir(), dia = Date.now() - 24 * 3600e3;
  let nombres = []; try { nombres = fs.readdirSync(tmp); } catch { return; }
  for (const n of nombres) {
    if (!/^paddock-(img|handoff|voice)-[A-Za-z0-9]{6}$/.test(n)) continue;
    const r = path.join(tmp, n);
    try { const st = fs.lstatSync(r); if (st.isDirectory() && st.uid === process.getuid() && st.mtimeMs < dia) fs.rmSync(r, { recursive: true, force: true }); } catch {}
  }
}

// ---------- IPC: only ids and texts; everything is validated here ----------
function deLaApp(ev) {
  // Only the top frame of the main window (the app has no other window; preview <webview>s and iframes are never trusted).
  if (!ventana || ventana.isDestroyed() || ev.sender !== ventana.webContents || ev.senderFrame !== ev.sender.mainFrame) return false;
  const url = ev.senderFrame && ev.senderFrame.url;
  return typeof url === 'string' && url.startsWith('file://') && decodeURIComponent(new URL(url).pathname).endsWith('/renderer/index.html');
}
function manejar(canal, fn) {
  ipcMain.handle(canal, (ev, ...args) => { if (!deLaApp(ev)) throw new Error('origin not allowed'); return fn(...args); });
}
function escuchar(canal, fn) {
  ipcMain.on(canal, (ev, ...args) => { if (deLaApp(ev)) fn(...args); });
}
// Transcript roots where a Claude conversation can live: ~/.claude (or PADDOCK_CLAUDE_DIR) and the config folders of the profiles.
function raicesClaude(perfil) {
  const ags = G.leerAgentes(datos());
  const base = path.join(dirClaude(), 'projects');
  const extra = PF.raicesPerfiles(datos(), PF.leerPerfiles(datos(), ags), ags).filter((r) => !perfil || r.perfil === perfil.id).map((r) => r.ruta);
  return perfil ? extra : [base, ...extra];
}
const revisorAtasco = require('./atasco').crearRevisor({ raices: () => raicesClaude(null) });
const raicesBusqueda = () => { const ags = G.leerAgentes(datos()); return [{ ruta: path.join(dirClaude(), 'projects') }, ...PF.raicesPerfiles(datos(), PF.leerPerfiles(datos(), ags), ags)]; };
const sesionResumible = (id, cwd, perfil) => TR.tieneConversacion(raicesClaude(perfil), id, cwd);
const conInstalado = (lista) => lista.map((a) => ({ ...a, instalado: !!G.buscarComando(a.comando, pathTexto) }));
const conRuta = (lista) => lista.map((p) => ({ ...p, ruta: PF.carpetaPerfil(datos(), p.id) }));
// Terminals installed here, for the pickers (first start, Settings): 'auto' picks the first one.
const terminalesInstaladas = () => (process.platform === 'darwin' ? ['terminal', ...(fs.existsSync('/Applications/iTerm.app') ? ['iterm'] : [])]
  : TERMINALES[process.platform === 'win32' ? 'win32' : 'linux'].filter((t) => G.buscarComando(t, pathTexto)));
// Memory for every new agent (Settings › Second brain › "Give it to every new agent"): the global note + the note of its folder.
function textoMemoria(aj, carpeta, elegida = null) {   // elegida: the picker's per-console switch (true / false), null = the setting
  if (!(typeof elegida === 'boolean' ? elegida : aj.memoriaAuto) || !aj.boveda || !carpetaValida(aj.boveda)) return '';
  const g = MEM.leerMemoria(aj.boveda, aj.memoriaSub, '').texto.trim();
  const p = carpetaValida(carpeta) ? MEM.leerMemoria(aj.boveda, aj.memoriaSub, carpeta).texto.trim() : '';
  if (!g && !p) return '';
  const t = ['The user keeps these notes for every agent (Paddock memory). Keep them in mind:', g ? '## Global\n' + g : '', p ? '## This project\n' + p : ''].filter(Boolean).join('\n\n');
  return t.slice(0, 6000).split(']==]').join('] ==]').replace(/\0/g, '');
}
const carpetaValida = (c) => { try { return typeof c === 'string' && c && fs.statSync(c).isDirectory(); } catch { return false; } };

// IPC handlers by domain (main/ipc/*.js), registered in this order.
const IPC = [
  require('./ipc/ajustes'),
  require('./ipc/git'),
  require('./ipc/sistema'),
  require('./ipc/ajustes-guardar'),
  require('./ipc/celular'),
  require('./ipc/combustible'),
  require('./ipc/voz'),
  require('./ipc/agentes'),
  require('./ipc/vista'),
  require('./ipc/notas'),
  require('./ipc/pty'),
  require('./ipc/apps'),
  require('./ipc/externas'),
  require('./ipc/puertos'),
  require('./ipc/version'),
  require('./ipc/tablero'),
  require('./ipc/ventana'),
];
function registrarIpc() {
  // What the handlers of main/ipc/*.js need. Anything this file reassigns (ventana, pathTexto, ...) is a getter, so it is read fresh on every use.
  const ctx = {
    manejar, escuchar, deLaApp, datos, enviar, carpetaValida, conInstalado, conRuta, terminalesInstaladas, textoMemoria, leerTokens, bovedaActual, mirar,
    sesionResumible, raicesBusqueda, revisorAtasco, sincronizarNotion, BIN, PADDOCK_PRUEBA, gestor, puente, traspasos, objetivosAprobados, exportador,
    resumenes, hypr, hyprDirecto, externas, zoom, manejadorExternas, appsMain, archivosVista, voz, modeloLocal, motorLocal, claveNotion, localeSistema, celular,
    get ventana() { return ventana; }, get pathTexto() { return pathTexto; }, get vigiaCoord() { return vigiaCoord; }, get servidorHooks() { return servidorHooks; },
    get archivoHooks() { return archivoHooks; }, get notionEstado() { return notionEstado; }, get musica() { return musica; },
    invalidarClases: () => { clasesCache = { t: 0, v: null }; }, invalidarApps: () => { appsCache = { t: 0, v: null }; },
    opacidadSegunTema,
  };
  // Same order as the handlers had when they lived here.
  for (const modulo of IPC) modulo.registrar(ctx);
}

// On Mac a menu is needed for copy/paste and quit; on Linux and Windows the window has no menu.
function menu() {
  if (process.platform !== 'darwin') { Menu.setApplicationMenu(null); return; }
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'appMenu' },
    { role: 'editMenu' },
    { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'togglefullscreen' }] },
  ]));
}

if (!PADDOCK_PRUEBA && !app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (ventana) { if (ventana.isMinimized()) ventana.restore(); ventana.focus(); } });
  app.whenReady().then(async () => {
    // First run (no saved dock yet): keep only the suggested apps that are installed here; none installed = an empty dock.
    try {
      const crudo = A.leerJson(path.join(app.getPath('userData'), 'ajustes.json'));
      if (!crudo || !Array.isArray(crudo.apps)) A.guardarAjustes(app.getPath('userData'), { apps: AP.defectoApps().filter((x) => { try { return appsMain.instalada(x); } catch { return false; } }) });
    } catch {}
    barrerTemporales();
    // No browser permissions (camera, notifications, etc.): the app does not use them.
    const { session } = require('electron');
    // The only exception: the microphone (audio only) for dictation, and only for the app's own page.
    const soloMicrofono = (permiso, detalles) => permiso === 'media' && Array.isArray(detalles && detalles.mediaTypes) && detalles.mediaTypes.length > 0 && detalles.mediaTypes.every((t) => t === 'audio');
    session.defaultSession.on('will-download', (ev) => ev.preventDefault());   // the page never downloads anything
    session.defaultSession.setPermissionRequestHandler((_wc, permiso, ok, detalles) => ok(soloMicrofono(permiso, detalles) && String(detalles.requestingUrl || '').startsWith('file://')));
    session.defaultSession.setPermissionCheckHandler((_wc, permiso, _origen, detalles) => permiso === 'media' && detalles.mediaType === 'audio');
    // Preview cards: their own in-memory session with no permissions at all; every guest page is locked to this machine.
    VISTA.blindarSesion(session.fromPartition(VISTA.PARTICION), { archivos: archivosVista, esquema: VA.ESQUEMA });
    const fueraVista = (u) => { if (PADDOCK_PRUEBA) (global.__vistaFuera ||= []).push(u); else shell.openExternal(u); };   // the tests never open a browser
    app.on('web-contents-created', (_ev, wc) => { if (wc.getType() === 'webview') { VISTA.blindarInvitado(wc, fueraVista, Date.now, archivosVista.mismaCarpeta); archivosVista.seguir(wc); } });
    menu();
    registrarIpc();
    await iniciarHooks();
    await Promise.race([pathDeLogin(), new Promise((ok) => setTimeout(ok, 1500))]);
    crearVentana();
    mirar();
    externas.iniciar(); appsMain.iniciar();
    // Notion: sync at start and every 30 min, only when it is the chosen second brain and a secret is stored.
    const notionAuto = () => { const aj = A.leerAjustes(datos()); if (aj.fuenteNotas === 'notion' && claveNotion.existe() && !PADDOCK_PRUEBA) sincronizarNotion().catch(() => {}); };
    setTimeout(notionAuto, 8000); setInterval(notionAuto, 30 * 60 * 1000).unref();
    app.on('activate', async () => {
      if (ventana) return;
      // macOS: closing the last window stopped the poller and the hooks server; bring them back with the new window
      if (!servidorHooks) await iniciarHooks();
      externas.iniciar(); appsMain.iniciar(); mirar();
      crearVentana();
    });
  });
  app.on('window-all-closed', () => { externas.parar(); appsMain.parar(); gestor.cerrarTodas(); dejarDeMirar(); if (vigiaCoord) { vigiaCoord.parar(); vigiaCoord = null; } if (servidorHooks) { servidorHooks.cerrar(); servidorHooks = null; } if (process.platform !== 'darwin' || PADDOCK_PRUEBA) app.quit(); });
  let saliendo = false;
  let guardadoFinal = false, limpiadoAlSalir = false;
  app.on('before-quit', (ev) => {
    // First pass: ask the renderer for a last board save (it answers with tablero:guardado-final); wait at most 500 ms.
    if (!guardadoFinal && ventana && !ventana.isDestroyed() && !ventana.webContents.isDestroyed()) {
      guardadoFinal = true; ev.preventDefault();
      let listo = false;
      const seguir = () => { if (listo) return; listo = true; ipcMain.removeListener('tablero:guardado-final', seguir); app.quit(); };
      ipcMain.once('tablero:guardado-final', seguir);
      setTimeout(seguir, 500).unref();
      try { ventana.webContents.send('tablero:guardar-ya'); } catch { seguir(); }
      return;
    }
    // Quit is held ~300 ms so consoles that ignored SIGHUP get SIGKILL before the process goes away (the timer in pty.cerrar would not run).
    if (!saliendo && gestor.vivas() > 0) { saliendo = true; ev.preventDefault(); gestor.descongelarTodas(); gestor.matarAlSalir(300, () => app.quit()); return; }
    if (!limpiadoAlSalir) { limpiadoAlSalir = true; gestor.descongelarTodas(); gestor.cerrarTodas(); traspasos.borrarTodo(); } exportador.borrarTodo(); motorLocal.parar(); modeloLocal.cancelar(); archivosVista.cerrar(); });
}

module.exports = { ponerHypr: (h) => { hyprActual = h; }, ponerMusica: (m) => { musica = m; }, externas, zoom, apps: appsMain };
