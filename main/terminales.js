// Plain terminal windows: every terminal window on Hyprland gets a card, not only the ones that run a Claude session.
// Pure parts + small /proc helpers (the /proc folder is a parameter, so the tests use fixtures).
const fs = require('fs');
const path = require('path');

// Hyprland/Sway app_id, KDE resourceClass or X11 WM_CLASS of the usual terminals (GNOME, KDE, Mint, Xfce, MATE...).
const CLASES_TERMINAL = Object.freeze(['windowsterminal', 'openconsole', 'conhost', 'cmd', 'powershell', 'pwsh', 'wezterm-gui', 'alacritty', 'kitty', 'foot', 'org.wezfurlong.wezterm', 'com.mitchellh.ghostty', 'konsole', 'org.kde.konsole', 'xterm',
  'org.gnome.terminal', 'gnome-terminal', 'gnome-terminal-server', 'org.gnome.ptyxis', 'org.gnome.console', 'kgx', 'xfce4-terminal', 'mate-terminal',
  'tilix', 'com.gexperts.tilix', 'terminator', 'lxterminal', 'qterminal', 'wezterm']);
const MAX_CLASES = 24;
const DIRECCION = /^0x[0-9a-f]+$/;

const corto = (s, n) => String(s || '').replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

// What is in ajustes.json → a clean lowercase list. Not an array (or nothing usable) → the defaults. A list typed by the user as text ("a, b") works too.
function limpiarClases(v) {
  const l = typeof v === 'string' ? v.split(/[,\s]+/) : v;
  if (!Array.isArray(l)) return [...CLASES_TERMINAL];
  const r = [];
  for (const x of l) {
    const c = typeof x === 'string' ? x.trim().toLowerCase() : '';
    if (c && c.length <= 80 && /^[a-z0-9_.+-]+$/.test(c) && !r.includes(c) && r.length < MAX_CLASES) r.push(c);
  }
  return r;
}

// Is this Hyprland client a terminal window? (class compared in lowercase, initialClass too)
function esTerminal(c, clases = CLASES_TERMINAL) {
  if (!c || typeof c !== 'object' || typeof c.address !== 'string' || !DIRECCION.test(c.address) || c.mapped === false || !Number.isInteger(c.pid)) return false;
  const l = new Set(clases);
  return l.has(String(c.class || '').toLowerCase()) || l.has(String(c.initialClass || '').toLowerCase());
}

// pid → [child pids] from /proc (one pass). Used to find the shell that runs inside a terminal window.
function hijosPorPid(proc = '/proc') {
  const m = new Map();
  if (process.platform === 'win32' && proc === '/proc') {   // Windows: from the background process snapshot
    for (const [pid, x] of require('./windows-ayudante').procesos()) { if (!m.has(x.ppid)) m.set(x.ppid, []); m.get(x.ppid).push({ pid, inicio: Number(x.inicio) || 0 }); }
    return m;
  }
  let nombres; try { nombres = fs.readdirSync(proc); } catch { return m; }
  for (const n of nombres) {
    if (!/^\d+$/.test(n)) continue;
    let t; try { t = fs.readFileSync(`${proc}/${n}/stat`, 'utf8'); } catch { continue; }
    const r = t.slice(t.lastIndexOf(')') + 1).trim().split(/\s+/);
    const ppid = Number(r[1]), inicio = Number(r[19]);
    if (!Number.isInteger(ppid)) continue;
    if (!m.has(ppid)) m.set(ppid, []);
    m.get(ppid).push({ pid: Number(n), inicio: Number.isFinite(inicio) ? inicio : 0 });
  }
  return m;
}

// Is Paddock's window out of sight (hidden, minimized) or unfocused for a long while? Then the pollers can slow down.
// Asks Electron lazily: outside Electron (tests) it answers false. `ahora` and `ventanas` can be faked.
let sinFocoDesde = 0;
function ventanaLenta({ ahora = Date.now, ventanas = null, sinFocoMs = 60000 } = {}) {
  let ws = null;
  try { ws = ventanas ? ventanas() : require('electron').BrowserWindow.getAllWindows(); } catch { return false; }
  if (!Array.isArray(ws) || !ws.length) return false;
  const vivas = ws.filter((w) => w && !w.isDestroyed());
  if (!vivas.length) return false;
  if (!vivas.some((w) => w.isVisible() && !w.isMinimized())) return true;
  if (vivas.some((w) => w.isFocused())) { sinFocoDesde = 0; return false; }
  if (!sinFocoDesde) sinFocoDesde = ahora();
  return ahora() - sinFocoDesde > sinFocoMs;
}

// The current folder of the shell inside a terminal window: /proc/<shell pid>/cwd. The shell is the first child of the window process
// (some terminals fork a server first: then it is the first descendant that has a readable cwd). null when it cannot be read.
function carpetaDeShell(pidVentana, hijos, proc = '/proc') {
  const leer = (pid) => { try { return fs.readlinkSync(`${proc}/${pid}/cwd`).replace(/ \(deleted\)$/, ''); } catch { return null; } };
  let nivel = [pidVentana];
  for (let prof = 0; prof < 4 && nivel.length; prof++) {
    const sig = [];
    for (const p of nivel) for (const h of [...(hijos.get(p) || [])].sort((a, b) => a.inicio - b.inicio || a.pid - b.pid)) sig.push(h.pid);
    for (const p of sig) { const c = leer(p); if (c && path.isAbsolute(c)) return c; }
    nivel = sig;
  }
  const propia = leer(pidVentana);   // last resort: the terminal's own folder (a single-process terminal, or a shell exec'd in place)
  return propia && path.isAbsolute(propia) ? propia : null;
}

// Git root of a folder (walks up looking for `.git`, at most 12 levels), else the folder itself. Used to group cards by project.
function proyectoDe(carpeta, existe = (p) => fs.existsSync(p)) {
  if (!carpeta || !path.isAbsolute(carpeta)) return carpeta || '';
  let d = carpeta;
  for (let i = 0; i < 12; i++) {
    try { if (existe(path.join(d, '.git'))) return d; } catch {}
    const p = path.dirname(d);
    if (p === d) break;
    d = p;
  }
  return carpeta;
}

// Shell cards. clientes = `hyprctl clients -j`; lista = what is already shown (agent sessions, with `ventana.address` and `pid`).
// A terminal window that holds a session already shown is skipped (it has its agent card): checked by window address AND by the
// process tree (a session pid that descends from the window pid). carpetaDe(pid) → folder or null.
function armarShells(clientes, lista, { clases = CLASES_TERMINAL, carpetaDe = () => null, cadena = null, proyecto = (c) => c, desde = 1 } = {}) {
  const usadas = new Set((lista || []).map((x) => x && x.ventana && x.ventana.address).filter(Boolean));
  const pids = (lista || []).map((x) => x && x.pid).filter(Number.isInteger);
  const salida = [];
  for (const c of Array.isArray(clientes) ? clientes : []) {
    if (!esTerminal(c, clases) || usadas.has(c.address)) continue;
    if (cadena && pids.some((p) => cadena(p).includes(c.pid))) continue;
    const carpeta = carpetaDe(c.pid) || '';
    const ws = c.workspace && Number.isInteger(c.workspace.id) ? c.workspace.id : null;
    salida.push({ id: `sh-${c.address}`, tipo: 'shell', pid: c.pid, nombre: 'Shell', titulo: corto(c.title, 120), carpeta, proyecto: proyecto(carpeta), estado: 'listo', necesita: null, desde: null, espera: '',
      ventana: { address: c.address, ws, wsNombre: corto(c.workspace && c.workspace.name, 30), clase: corto(c.class || c.initialClass, 40), maximizada: c.fullscreen === 1 }, puedeOrdenes: false, tarea: '' });
  }
  salida.sort((a, b) => a.pid - b.pid || (a.id < b.id ? -1 : 1));
  return salida.map((x, i) => ({ ...x, n: desde + i }));
}

module.exports = { CLASES_TERMINAL, limpiarClases, esTerminal, hijosPorPid, ventanaLenta, carpetaDeShell, proyectoDe, armarShells };
