// App icons (the dock): GUI apps the user keeps open. The board shows a small icon per app: lit when it runs, dim when not, with a
// workspace badge. A click brings the app to you (out of a scratchpad when it is hidden), or opens it when it is closed. Config lives in
// ajustes.json `apps`. Types: 'ventana' (a Hyprland window by class), 'navegador' (a browser tab by title) and 'proceso' (no window: it
// "runs" when a process with that name exists, e.g. a shell bar; a click does nothing).
// estadoApps and limpiarApps are pure; crearApps polls `hyprctl clients -j` only when Hyprland is there.
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');

const NAVEGADORES = Object.freeze(['librewolf', 'firefox', 'chromium', 'google-chrome', 'brave-browser', 'vivaldi-stable']);
// Suggestions, not anyone's personal list: apps most people use. On the first run only the ones installed on this computer are kept
// (main/index.js), so the dock starts with what the user really has, or empty.
const v = (id, nombre, clases, abrir) => Object.freeze({ id, nombre, tipo: 'ventana', clases: Object.freeze(clases), abrir, activa: true });
const APPS_DEFECTO = Object.freeze([
  v('firefox', 'Firefox', ['firefox', 'org.mozilla.firefox'], 'firefox'),
  v('google-chrome', 'Google Chrome', ['google-chrome', 'google-chrome-stable'], 'google-chrome-stable'),
  v('brave-browser', 'Brave', ['brave-browser'], 'brave-browser'),
  v('code', 'VS Code', ['code', 'code-oss', 'code-url-handler'], 'code'),
  v('discord', 'Discord', ['discord'], 'discord'),
  v('slack', 'Slack', ['slack'], 'slack'),
  v('telegram', 'Telegram', ['org.telegram.desktop', 'telegramdesktop', 'telegram-desktop'], 'telegram-desktop'),
  v('spotify', 'Spotify', ['spotify'], 'spotify'),
  v('obsidian', 'Obsidian', ['obsidian'], 'obsidian'),
]);
// Version of the defaults list (ajustes.json `appsVersion`). A settings file older than the version that introduced a default gets that
// default added ONCE; after that the file is saved with the current version, so an app the user removes does not come back.
const VERSION_DEFECTOS = 3;
const NUEVOS_DESDE = Object.freeze({ discord: 2 });
const MAX_AUTO = 24;
const PROPIA = require('./constantes').NOMBRE_APP;
const PROCESO = /^[A-Za-z0-9._-]{1,40}$/;
const MAX_APPS = 24;   // the dock is the user's own now (they add apps from it): room for a full row
const ESPERA_MS = 20000;
const NOMBRE_WS = /^[A-Za-z0-9_:.-]{1,60}$/;
const DIRECCION = /^0x[0-9a-f]+$/;

const txt = (v, max) => (typeof v === 'string' ? v.replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const idDe = (s) => txt(s, 40).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
function urlHttp(u) {
  if (typeof u !== 'string' || u.length > 500 || /[\s\x00-\x1f]/.test(u)) return '';
  try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : ''; } catch { return ''; }
}
const clone = (a) => ({ ...a, ...(a.clases ? { clases: [...a.clases] } : {}) });
const defectoApps = () => APPS_DEFECTO.map(clone);

// What is in ajustes.json → a clean list. Not an array → the defaults. Bad entries are dropped; at most MAX_APPS; ids unique.
function limpiarApps(v, version = VERSION_DEFECTOS) {
  if (!Array.isArray(v)) return defectoApps();
  const r = [], ids = new Set();
  for (const x of v) {
    if (r.length >= MAX_APPS) break;
    if (!x || typeof x !== 'object') continue;
    const nombre = txt(x.nombre, 30), tipo = x.tipo;
    if (!nombre || (tipo !== 'ventana' && tipo !== 'navegador' && tipo !== 'proceso')) continue;
    let id = idDe(x.id) || idDe(nombre);
    if (!id || ids.has(id)) continue;
    const a = { id, nombre, tipo };
    if (tipo === 'ventana') {
      const clases = (Array.isArray(x.clases) ? x.clases : []).map((c) => txt(c, 80).toLowerCase()).filter(Boolean).slice(0, 8);
      const abrir = typeof x.abrir === 'string' && !x.abrir.includes('\0') ? x.abrir.trim() : '';
      if (!clases.length || !abrir || abrir.length > 300 || /[\r\n]/.test(abrir)) continue;
      a.clases = clases; a.abrir = abrir;
      if (typeof x.bloque === 'boolean') a.bloque = x.bloque;
    } else if (tipo === 'proceso') {
      const proceso = typeof x.proceso === 'string' ? x.proceso.trim() : '';
      if (!PROCESO.test(proceso)) continue;
      a.proceso = proceso.toLowerCase();
    } else {
      const titulo = txt(x.titulo, 80), abrir = urlHttp(x.abrir);
      if (!titulo || !abrir) continue;
      a.titulo = titulo; a.abrir = abrir;
      const nav = (Array.isArray(x.navegadores) ? x.navegadores : []).map((c) => txt(c, 60).toLowerCase()).filter(Boolean).slice(0, 12);
      if (nav.length) a.navegadores = nav;
    }
    const icono = txt(x.icono, 120);
    if (icono && !icono.includes('/') ) a.icono = icono;
    a.activa = x.activa !== false;
    ids.add(id); r.push(a);
  }
  if (r.length && Number.isInteger(version) && version < VERSION_DEFECTOS) {   // a file from before a default existed: add it once (never into an empty list)
    for (const d of defectoApps()) if (NUEVOS_DESDE[d.id] > version && !ids.has(d.id) && r.length < MAX_APPS) { ids.add(d.id); r.push(d); }
  }
  return r;
}

// Is a process with that name running? comm (/proc/<pid>/comm) starts with it, or argv[0] does; a quickshell / qs process is also
// matched by any of its arguments (`qs -c my-shell`). The /proc folder is a parameter (tests).
function hayProceso(nombre, proc = '/proc') {
  const n = String(nombre || '').toLowerCase();
  if (!n) return false;
  let ids; try { ids = fs.readdirSync(proc).filter((x) => /^\d+$/.test(x)); } catch { return false; }
  for (const id of ids) {
    let comm; try { comm = fs.readFileSync(`${proc}/${id}/comm`, 'utf8').trim().toLowerCase(); } catch { continue; }
    if (comm.startsWith(n)) return true;
    if (comm !== 'qs' && comm !== 'quickshell') continue;   // cmdline is only read for quickshell: `qs -c my-shell`
    let args = []; try { args = fs.readFileSync(`${proc}/${id}/cmdline`, 'utf8').split('\0').filter(Boolean).slice(0, 12).map((x) => x.split('/').pop().toLowerCase()); } catch {}
    if (args.some((x) => x.startsWith(n))) return true;
  }
  return false;
}

// fn(key) with the answer kept ttlMs per key (the /proc scan and the PATH look-ups are not worth repeating every 2 s).
function conCache(fn, ttlMs, ahora = Date.now) {
  const m = new Map();
  return (k) => { const t = ahora(), e = m.get(k); if (e && t - e.t < ttlMs) return e.v; const v = fn(k); if (m.size > 200) m.clear(); m.set(k, { t, v }); return v; };
}
const ejecutable = (f) => { try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile(); } catch { return false; } };
const enPathReal = (cmd, pathTexto) => {
  if (!cmd) return false;
  if (path.isAbsolute(cmd)) return ejecutable(cmd);
  return String(pathTexto || '').split(path.delimiter).filter(Boolean).some((d) => ejecutable(path.join(d, cmd)));
};
// A favourite that is closed and not installed on this machine is not shown (the suggestions name Spotify, Discord, VS Code...).
// apps = clean config, lista = estadoApps output, instalada(app) → boolean. Open apps and automatic entries always stay.
function ocultarNoInstaladas(lista, apps, instalada) {
  const por = new Map((Array.isArray(apps) ? apps : []).map((a) => [a.id, a]));
  return lista.filter((e) => { const a = por.get(e.id); if (!a || e.auto || e.estado !== 'closed' || a.tipo === 'navegador') return true; try { return !!instalada(a); } catch { return true; } });
}

// apps = clean list, clients = `hyprctl clients -j` (array or null), proceso = (name) => boolean for the 'proceso' apps.
// → [{ id, nombre, tipo, estado: 'open' | 'hidden' | 'closed', address, ws, wsNum }]. Apps that are off (activa === false) are left out.
// 'hidden' = the window sits on a special workspace (a scratchpad). wsNum = the number of its workspace (null for special ones and apps with no window).
function estadoApps(apps, clients, proceso = () => false, auto = null) {
  const cl = (Array.isArray(clients) ? clients : []).filter((c) => c && typeof c.address === 'string' && DIRECCION.test(c.address) && c.mapped !== false);
  const out = [];
  for (const a of Array.isArray(apps) ? apps : []) {
    if (!a || a.activa === false) continue;
    if (a.tipo === 'proceso') { out.push({ id: a.id, nombre: a.nombre, tipo: 'proceso', estado: proceso(a.proceso) ? 'open' : 'closed', address: null, ws: null, wsNum: null }); continue; }
    const todas = cl.filter((c) => coincide(a, c));   // several windows: the one that is not in a scratchpad wins (like the automatic entries)
    const w = todas.find((c) => !String((c.workspace && c.workspace.name) || '').startsWith('special:')) || todas[0] || null;
    const wsNombre = w && w.workspace ? String(w.workspace.name || '') : '';
    const wsNum = w && w.workspace && Number.isInteger(w.workspace.id) && w.workspace.id > 0 && !wsNombre.startsWith('special:') ? w.workspace.id : null;
    out.push({ id: a.id, nombre: a.nombre, tipo: a.tipo, estado: !w ? 'closed' : wsNombre.startsWith('special:') ? 'hidden' : 'open', address: w ? w.address : null, ws: w ? wsNombre : null, wsNum });
  }
  if (auto) out.push(...appsAutomaticas(apps, cl, auto));
  return out;
}
const slugClase = (c) => String(c).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const mayus = (c) => String(/^[a-z]{2,}(\.[a-z0-9-]+){2,}$/i.test(String(c)) ? String(c).split('.').pop() : c).replace(/[-_.]+/g, ' ').trim().replace(/(^|\s)\p{L}/gu, (m) => m.toUpperCase()).slice(0, 30);
// The windows that no configured app covers, one entry per window class (the "mirror" part of the dock). Left out: terminals (they are
// Shell cards), the app itself, windows with no class and anything a configured window app already matches (even if its icon is off).
// auto = { clasesTerminal: string[] (lowercase), nombreDe?: (clase) => string }. cl = already filtered clients.
function appsAutomaticas(apps, cl, { clasesTerminal = [], nombreDe = mayus } = {}) {
  const fuera = new Set([PROPIA, ...clasesTerminal.map((x) => String(x).toLowerCase())]);
  const configuradas = (Array.isArray(apps) ? apps : []).filter((a) => a && (a.tipo === 'ventana' || a.tipo === 'navegador'));
  const grupos = new Map();
  for (const c of cl) {
    const clase = String(c.class || '').trim(), k = clase.toLowerCase(), ini = String(c.initialClass || '').toLowerCase();
    if (!k || fuera.has(k) || fuera.has(ini) || !slugClase(k)) continue;
    if (configuradas.some((a) => a.tipo === 'ventana' && (a.clases || []).some((x) => x === k || x === ini))) continue;
    if (!grupos.has(k)) grupos.set(k, { clase, ws: [] });
    grupos.get(k).ws.push(c);
  }
  const out = [];
  for (const k of [...grupos.keys()].sort()) {
    const g = grupos.get(k), id = `auto-${slugClase(k)}`;
    if (configuradas.some((a) => a.id === id) || out.some((o) => o.id === id)) continue;
    const esEsp = (c) => String((c.workspace && c.workspace.name) || '').startsWith('special:');
    const w = g.ws.find((c) => !esEsp(c)) || g.ws[0];
    const wsNombre = w.workspace ? String(w.workspace.name || '') : '';
    const wsNum = w.workspace && Number.isInteger(w.workspace.id) && w.workspace.id > 0 && !wsNombre.startsWith('special:') ? w.workspace.id : null;
    let nombre = ''; try { nombre = txt(nombreDe(g.clase), 30); } catch {}
    out.push({ id, nombre: nombre || mayus(g.clase) || g.clase, tipo: 'ventana', auto: true, clase: g.clase.toLowerCase(), n: g.ws.length, estado: esEsp(w) ? 'hidden' : 'open', address: w.address, pid: Number.isInteger(w.pid) ? w.pid : null, ws: wsNombre, wsNum });
    if (out.length >= MAX_AUTO) break;
  }
  return out;
}
function coincide(a, c) {
  const clase = String(c.class || '').toLowerCase(), inicial = String(c.initialClass || '').toLowerCase();
  if (a.tipo === 'ventana') return (a.clases || []).some((k) => k === clase || k === inicial);
  const navs = a.navegadores && a.navegadores.length ? a.navegadores : NAVEGADORES;
  return navs.includes(clase) && String(c.title || '').toLowerCase().includes(String(a.titulo || '').toLowerCase());
}

// Apps marked `bloque` show as a card on the board while they have a window (like an agent), not in the dock. Pure.
// apps = clean config, clients = `hyprctl clients -j` → [{ id: 'ap-<app id>', tipo: 'app', app, nombre, titulo, ventana: { address, ws, wsNombre, clase, stableId, oculta } }]
const STABLE = /^[0-9a-f]{1,16}$/;
// Where "Minimize" on an app card sends the window: a scratchpad of Paddock's own. The app keeps running (music keeps playing),
// it has no card while it is there, and its dock icon brings it back.
const MINIMIZADO = 'special:paddock-min';
function armarBloques(apps, clients, desde = 1) {
  const cl = (Array.isArray(clients) ? clients : []).filter((c) => c && typeof c.address === 'string' && DIRECCION.test(c.address) && c.mapped !== false);
  const out = [];
  for (const a of Array.isArray(apps) ? apps : []) {
    if (!a || a.activa === false || !a.bloque || a.tipo !== 'ventana') continue;
    const todas = cl.filter((c) => coincide(a, c));
    const w = todas.find((c) => !String((c.workspace && c.workspace.name) || '').startsWith('special:')) || todas[0];
    if (!w) continue;
    const wsNombre = txt(w.workspace && w.workspace.name, 30), oculta = wsNombre.startsWith('special:');
    if (wsNombre === MINIMIZADO) continue;   // minimized from its card: only the dock icon shows it
    const stableId = typeof w.stableId === 'string' && STABLE.test(w.stableId) ? w.stableId : '';
    out.push({ id: `ap-${a.id}`, tipo: 'app', app: a.id, pid: w.pid, nombre: a.nombre, titulo: txt(w.title, 120), carpeta: '', proyecto: '', estado: 'listo', necesita: null, desde: null, espera: '',
      ventana: { address: w.address, ws: !oculta && w.workspace && Number.isInteger(w.workspace.id) ? w.workspace.id : null, wsNombre, clase: txt(w.class, 40), stableId, oculta, maximizada: w.fullscreen === 1, cuantas: todas.length }, puedeOrdenes: false, tarea: '' });
  }
  return out.map((x, i) => ({ ...x, n: desde + i }));
}
// The dock leaves out the block apps that are open (they are on the board); closed ones stay there to be opened.
const sinBloques = (lista, apps) => { const b = new Set((Array.isArray(apps) ? apps : []).filter((a) => a && a.bloque).map((a) => a.id)); return lista.filter((e) => !(b.has(e.id) && e.estado !== 'closed' && e.ws !== MINIMIZADO)); };   // a minimized block app is back in the dock

// hypr = { disponible, run(args[]) }, zoom = crearZoom(...). ejecutarAbrir / lanzar can be faked in tests.
function crearApps({ hypr, zoom, leerApps = () => defectoApps(), alCambiar = () => {}, intervaloMs = 2000, lentoMs = 5000, lenta = () => require('./terminales').ventanaLenta(), esperaMs = ESPERA_MS, pausaMs = 400,
  env = () => process.env, lanzar = lanzarReal, abrirUrl = abrirUrlReal, proceso = conCache((n) => hayProceso(n), 10000), ahora = Date.now,
  dirsDesktop = () => require('./iconos-app').dirsDesktopPorDefecto(), instalada = null, clasesTerminal = () => require('./terminales').CLASES_TERMINAL, nombreDe = nombreDeClase } = {}) {
  let lista = [], firma = '', reloj = null, ocupado = false, ultimosClientes = null, ultimoTick = 0;
  const enPath = conCache((k) => { const i = k.indexOf('\0'); return enPathReal(k.slice(i + 1), k.slice(0, i)); }, 60000, ahora);
  const conDesktop = conCache((id) => { const a = apps().find((x) => x.id === id); if (!a) return false; try { return !!require('./iconos-app').buscarDesktop(a, dirsDesktop()); } catch { return false; } }, 60000, ahora);
  const estaInstalada = instalada || ((a) => {
    const p = String((env() || {}).PATH || '');
    if (a.tipo === 'proceso') return enPath(`${p}\0${a.proceso}`) || enPath(`${p}\0${a.proceso}-shell`);
    return enPath(`${p}\0${String(a.abrir || '').trim().split(/\s+/)[0]}`) || conDesktop(a.id);
  });
  const apps = () => limpiarApps(leerApps());
  async function clientes() { const j = JSON.parse((await hypr.run(['clients', '-j'])) || '[]'); return Array.isArray(j) ? j : []; }

  async function tick() {
    if (ocupado || !hypr || !hypr.disponible) return lista;
    ocupado = true;
    ultimoTick = ahora();
    try {
      const a = apps();
      let c = null; try { c = await clientes(); ultimosClientes = c; } catch { c = ultimosClientes; }   // hyprctl failed: keep the last window list, do not paint everything closed
      lista = sinBloques(ocultarNoInstaladas(estadoApps(a, c || [], proceso, c ? { clasesTerminal: clasesTerminal(), nombreDe } : null), a, estaInstalada), a);   // without a window list every window app is closed (processes are still checked)
      const f = JSON.stringify(lista.map(({ address, ...r }) => r));   // the address changes with no visible change: not worth a push
      if (f !== firma) { firma = f; try { alCambiar(lista); } catch {} }
    } finally { ocupado = false; }
    return lista;
  }
  const iniciar = () => { if (reloj || !hypr || !hypr.disponible) return; tick().catch(() => {}); reloj = setInterval(() => { let l = false; try { l = lenta(); } catch {} if (l && ahora() - ultimoTick < lentoMs) return; tick().catch(() => {}); }, intervaloMs); if (reloj.unref) reloj.unref(); };
  const parar = () => { if (reloj) clearInterval(reloj); reloj = null; };

  const buscar = async (a) => estadoApps([a], await clientes(), proceso)[0];
  async function activo() { return String((JSON.parse((await hypr.run(['activeworkspace', '-j'])) || '{}')).name || ''); }

  // Click on an app icon: open it when closed, bring it out of the scratchpad when hidden (zoom remembers where to give it back for
  // `paddock back` / Super+B), then focus it where it is. Apps are never maximized.
  async function ir(id) {
    if (!hypr || !hypr.disponible) return { ok: false, error: require('./escritorio').sinEscritorio(hypr, 'Jumping') };
    let a = apps().find((x) => x.id === id && x.activa !== false);
    if (!a && /^auto-/.test(id)) {   // an automatic entry: the class comes from the live window list, never from the page
      let c = []; try { c = await clientes(); } catch {}
      const e = estadoApps(apps(), c, proceso, { clasesTerminal: clasesTerminal(), nombreDe }).find((x) => x.auto && x.id === id);
      if (e) a = { id: e.id, nombre: e.nombre, tipo: 'ventana', clases: [e.clase], abrir: '', activa: true };
    }
    if (!a) return { ok: false, error: 'That app is not set up.' };
    if (a.tipo === 'proceso') return { ok: true, sinAccion: true };   // a shell bar has no window: nothing to bring
    try {
      let e = await buscar(a);
      if (e.estado === 'closed') {
        if (!a.abrir && a.tipo === 'ventana') return { ok: false, error: `${a.nombre} is not open any more.` };
        try {
          if (a.tipo === 'ventana') lanzar(a.abrir, env()); else await abrirUrl(a.abrir);
        } catch (x) { return { ok: false, error: `Could not open ${a.nombre}: ${String((x && x.message) || x).slice(0, 120)}` }; }
        const fin = Date.now() + esperaMs;
        while (Date.now() < fin) { await new Promise((r) => setTimeout(r, pausaMs)); e = await buscar(a); if (e.estado !== 'closed') break; }
        if (e.estado === 'closed') return { ok: false, error: `${a.nombre} did not open in ${Math.round(esperaMs / 1000)} s.` };
      }
      if (e.estado === 'open') {   // several windows (two Chrome windows): when one of them already has the focus, the click brings the next one
        const todas = (await clientes()).filter((c) => c && typeof c.address === 'string' && DIRECCION.test(c.address) && c.mapped !== false && coincide(a, c) && !String((c.workspace && c.workspace.name) || '').startsWith('special:'));
        if (todas.length > 1) {
          let act = ''; try { act = String((JSON.parse((await hypr.run(['activewindow', '-j'])) || '{}')).address || ''); } catch {}
          const i = todas.findIndex((c) => c.address === act);
          if (i >= 0) e = { ...e, address: todas[(i + 1) % todas.length].address };
        }
      }
      let devolverA, movida = null;
      if (e.estado === 'hidden') {
        const destino = await activo();
        if (!NOMBRE_WS.test(destino) || !NOMBRE_WS.test(e.ws || '')) return { ok: false, error: `Could not bring ${a.nombre} out of the scratchpad.` };
        const r = await hypr.run(['dispatch', `hl.dsp.window.move({ workspace = "${destino}", window = "address:${e.address}", follow = false })`]);
        if (r !== 'ok') return { ok: false, error: `The desktop did not move ${a.nombre}.` };
        devolverA = e.ws; movida = { address: e.address, ws: e.ws };
      }
      try { await zoom.ir(e.address, devolverA ? { devolverA } : undefined); }   // focus and maximize, like a terminal card: never split the screen
      catch (x) {
        if (movida && DIRECCION.test(movida.address)) { try { await hypr.run(['dispatch', `hl.dsp.window.move({ workspace = "${movida.ws}", window = "address:${movida.address}", follow = false })`]); } catch {} }   // back to the scratchpad it came from
        throw x;
      }
      tick().catch(() => {});
      return { ok: true };
    } catch (x) { return { ok: false, error: String((x && x.message) || x).slice(0, 160) }; }
  }
  // Minimize (the card's — button): every visible window of the app goes to Paddock's scratchpad. Nothing is closed.
  async function minimizar(id) {
    if (!hypr || !hypr.disponible) return { ok: false, error: require('./escritorio').sinEscritorio(hypr, 'Minimizing') };
    const a = apps().find((x) => x.id === id && x.tipo === 'ventana');
    if (!a) return { ok: false, error: 'That app is not set up.' };
    try {
      const vis = (await clientes()).filter((c) => c && typeof c.address === 'string' && DIRECCION.test(c.address) && c.mapped !== false && coincide(a, c) && !String((c.workspace && c.workspace.name) || '').startsWith('special:'));
      if (!vis.length) return { ok: false, error: `${a.nombre} is not open.` };
      for (const c of vis) {
        const r = await hypr.run(['dispatch', `hl.dsp.window.move({ workspace = "${MINIMIZADO}", window = "address:${c.address}", follow = false })`]);
        if (r !== 'ok') return { ok: false, error: `The desktop did not minimize ${a.nombre}.` };
      }
      tick().catch(() => {});
      return { ok: true };
    } catch (x) { return { ok: false, error: String((x && x.message) || x).slice(0, 160) }; }
  }
  return { tick, iniciar, parar, ir, minimizar, lista: () => lista, apps, instalada: estaInstalada };
}

// Name of a window class for the dock: the .desktop that belongs to it (cached), else the class capitalized.
const nombresCache = new Map();
function nombreDeClase(clase) {
  const k = String(clase).toLowerCase();
  if (!nombresCache.has(k)) {
    let n = ''; try { const h = require('./iconos-app').buscarDesktop({ id: k, clases: [k] }, require('./iconos-app').dirsDesktopPorDefecto()); n = h && h.d.name ? h.d.name : ''; } catch {}
    let w = null; try { w = !n && require('./iconos-app').webApp(k); } catch {}
    nombresCache.set(k, n || (w ? `${w.navegador} app` : mayus(clase)));
  }
  return nombresCache.get(k);
}

// The app's own command, detached, with the app's PATH. Split on spaces: no shell, so nothing in it is interpreted.
function lanzarReal(comando, env) {
  const [exe, ...args] = String(comando).trim().split(/\s+/);
  const p = spawn(exe, args, { detached: true, stdio: 'ignore', env });
  p.on('error', () => {});
  p.unref();
}
// The command line that started a window's process, as an `abrir` command (split on spaces, no shell): '' when it cannot be told
// or an argument has spaces in it (it would not survive the split).
function comandoDeProceso(pid, proc = '/proc') {
  if (!Number.isInteger(pid) || pid < 2) return '';
  let partes = [];
  try { partes = fs.readFileSync(`${proc}/${pid}/cmdline`, 'utf8').split('\0').filter(Boolean); } catch { return ''; }
  if (!partes.length || partes.some((x) => /\s/.test(x) || /[\r\n\0]/.test(x))) return '';
  const linea = partes.join(' ');
  return linea.length <= 300 ? linea : '';
}
// Show an app on the board (or back in the dock). A configured window app just gets its `bloque` flag; a window the dock found by itself
// (auto-…) becomes a configured app, with the command line of its running process to open it again. → new apps list | { error }.
function marcarBloque(apps, id, on, auto = [], comando = comandoDeProceso) {
  const lista = (Array.isArray(apps) ? apps : []).map(clone);
  const i = lista.findIndex((a) => a.id === id);
  if (i >= 0) {
    if (lista[i].tipo !== 'ventana') return { error: 'Only apps with a window can be shown on the board.' };
    lista[i] = { ...lista[i], bloque: !!on, activa: true };
    return lista;
  }
  const x = (Array.isArray(auto) ? auto : []).find((e) => e && e.auto && e.id === id);
  if (!x || !x.clase) return { error: 'That app is not open any more.' };
  if (lista.length >= MAX_APPS) return { error: `The dock holds ${MAX_APPS} apps at most. Remove one in Settings first.` };
  const abrir = comando(x.pid) || x.clase;
  let nuevo = idDe(x.id.replace(/^auto-/, '')) || idDe(x.nombre);
  for (let k = 2; lista.some((a) => a.id === nuevo); k++) nuevo = `${idDe(x.id.replace(/^auto-/, ''))}-${k}`;
  lista.push({ id: nuevo, nombre: txt(x.nombre, 30) || x.clase, tipo: 'ventana', clases: [x.clase], abrir, activa: true, bloque: !!on });
  return lista;
}
// The URL goes as ONE argument to xdg-open (never through a shell).
// Windows / macOS: Electron's shell.openExternal (the system's default handler).
function abrirUrlReal(url) {
  if (process.platform !== 'linux') return require('electron').shell.openExternal(url);
  return new Promise((ok, mal) => execFile('xdg-open', [url], { timeout: 5000 }, (err) => (err ? mal(err) : ok())));
}

// A small live picture of a window (grim -T, the ext-foreign-toplevel id Hyprland gives as `stableId`): works on hidden workspaces too.
// → data URL (JPEG) or null. Only a validated id goes to grim, as one argument (no shell).
function capturarVentana(stableId, { ejecutar = execFile, escala = 0.3 } = {}) {
  if (typeof stableId !== 'string' || !STABLE.test(stableId)) return Promise.resolve(null);
  return new Promise((ok) => ejecutar('grim', ['-s', String(escala), '-t', 'jpeg', '-q', '70', '-T', stableId, '-'], { timeout: 4000, encoding: 'buffer', maxBuffer: 8 * 1024 * 1024 }, (err, out) => {
    ok(!err && out && out.length > 100 ? `data:image/jpeg;base64,${Buffer.from(out).toString('base64')}` : null);
  }));
}

module.exports = { MINIMIZADO, marcarBloque, comandoDeProceso, armarBloques, sinBloques, capturarVentana, conCache, ocultarNoInstaladas, hayProceso, appsAutomaticas, VERSION_DEFECTOS, APPS_DEFECTO, NAVEGADORES, MAX_APPS, defectoApps, limpiarApps, estadoApps, crearApps };
