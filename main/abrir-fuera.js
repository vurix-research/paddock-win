// Opens a new agent in a real external terminal. Hyprland runs `<terminal> ... <v9>/bin/paddock-run <agent>` in the chosen
// workspace without moving the view (`{ workspace = 'N silent' }`, same Lua dispatcher syntax as zoom.js and abrir-aqui).
// Without Hyprland the terminal is simply launched (any Linux desktop), on macOS through Terminal or iTerm (osascript), on Windows
// through Windows Terminal or cmd. The session shows up on the board by itself (outside card); `paddock-run` lets Paddock send it orders.
const path = require('path');
const { spawn } = require('child_process');

// 'auto' = the first of these that is installed (per system). On macOS 'terminal' and 'iterm' are the apps, not commands.
const TERMINALES = Object.freeze({
  linux: ['alacritty', 'kitty', 'ghostty', 'foot', 'wezterm', 'konsole', 'gnome-terminal', 'ptyxis', 'kgx', 'xfce4-terminal', 'mate-terminal', 'tilix', 'terminator', 'xterm'],
  darwin: ['iterm', 'terminal'],
  win32: ['wt', 'cmd'],
});
const sistema = (p) => (p === 'darwin' || p === 'win32' ? p : 'linux');
const ITERM = '/Applications/iTerm.app';

const comillas = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
const ESPACIO = /^[1-9][0-9]{0,2}$/;

// "auto" = the workspace that holds most outside Claude sessions (lowest number on a tie), else null (the caller uses the active one).
function espacioAuto(lista) {
  const n = new Map();
  for (const x of Array.isArray(lista) ? lista : []) { const w = x && x.ventana && x.ventana.ws; if (Number.isInteger(w) && w > 0) n.set(w, (n.get(w) || 0) + 1); }
  let mejor = null;
  for (const [w, c] of n) if (mejor === null || c > n.get(mejor) || (c === n.get(mejor) && w < mejor)) mejor = w;
  return mejor;
}

// The terminal setting is a command with optional plain arguments ("alacritty", "foot -a paddock"). → { exe, args } | null
function partirTerminal(t) {
  const p = String(t || '').trim().split(/\s+/).filter(Boolean);
  return p.length && !p.some((x) => x.includes('\0')) ? { exe: p[0], args: p.slice(1) } : null;
}

// Arguments of the terminal to run `prog` (absolute path + args) in `carpeta`.
function argsTerminal(exe, extra, carpeta, prog) {
  const b = path.basename(exe);
  if (b === 'alacritty') return [...extra, '--working-directory', carpeta, '-e', ...prog];
  if (b === 'kitty') return [...extra, '--directory', carpeta, ...prog];
  if (b === 'foot') return [...extra, `--working-directory=${carpeta}`, ...prog];
  if (b === 'wezterm') return ['start', ...extra, '--cwd', carpeta, '--', ...prog];
  if (b === 'ghostty') return [...extra, `--working-directory=${carpeta}`, '-e', ...prog];
  if (b === 'konsole') return [...extra, '--workdir', carpeta, '-e', ...prog];
  if (b === 'gnome-terminal' || b === 'ptyxis' || b === 'kgx') return [...extra, `--working-directory=${carpeta}`, '--', ...prog];
  if (b === 'mate-terminal') return [...extra, '--working-directory', carpeta, '-x', ...prog];
  if (b === 'xfce4-terminal') return [...extra, '--working-directory', carpeta, '-x', ...prog];
  return [...extra, '-e', 'sh', '-c', 'cd "$1" && shift && exec "$@"', 'sh', carpeta, ...prog];
}

// Builds the shell line Hyprland runs. null when something cannot be quoted safely.
function lineaComando({ terminal, exeTerminal, carpeta, paddockRun, comando, args = [] }) {
  const t = partirTerminal(terminal);
  if (!t || !path.isAbsolute(String(carpeta)) || /[\r\n\0]/.test(String(carpeta))) return null;
  const partes = [exeTerminal || t.exe, ...argsTerminal(t.exe, t.args, carpeta, [...(paddockRun ? [paddockRun] : []), comando, ...args])];
  const linea = partes.map(comillas).join(' ');
  return linea.includes(']==]') || linea.includes('\0') ? null : linea;
}
const luaExec = (linea, ws) => `hl.dsp.exec_cmd([==[${linea}]==], { workspace = '${ws} silent' })`;

// 'auto' → the first installed terminal of this system; a name → itself. → the setting text to use, or null.
function resolverTerminal(terminal, buscar, plataforma = process.platform, existe = () => false) {
  const t = String(terminal || 'auto').trim() || 'auto';
  if (t !== 'auto') return t;
  const so = sistema(plataforma);
  if (so === 'darwin') return existe(ITERM) ? 'iterm' : 'terminal';
  for (const c of TERMINALES[so]) if (buscar && buscar(c)) return c;
  return so === 'win32' ? 'cmd' : null;
}

// macOS: a shell line for Terminal / iTerm, run through AppleScript. → [exe, args]
function planMac(app, carpeta, prog) {
  const linea = `cd ${comillas(carpeta)} && exec ${prog.map(comillas).join(' ')}`;
  const cadena = (x) => '"' + x.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  const guion = app === 'iterm'
    ? ['tell application "iTerm"', 'activate', `create window with default profile command ${cadena('/bin/sh -c ' + comillas(linea))}`, 'end tell']
    : ['tell application "Terminal"', 'activate', `do script ${cadena(linea)}`, 'end tell'];
  return ['osascript', guion.flatMap((l) => ['-e', l])];
}
// Windows: Windows Terminal (wt -d <folder> <prog>) or a new cmd window (start "" /D <folder> <prog>). → [exe, args]
function planWindows(exe, carpeta, prog) {
  return path.win32.basename(String(exe)).toLowerCase().startsWith('wt') ? [exe, ['-d', carpeta, ...prog]] : ['cmd.exe', ['/d', '/c', 'start', '""', '/D', carpeta, ...prog]];
}
function lanzarSuelto(exe, args, cwd) {
  return new Promise((ok) => {
    let hijo;
    try { hijo = spawn(exe, args, { cwd, detached: true, stdio: 'ignore', windowsHide: false }); } catch (e) { return ok(String((e && e.message) || e)); }
    hijo.once('error', (e) => ok(String((e && e.message) || e)));
    hijo.once('spawn', () => { hijo.unref(); ok(null); });
  });
}

// options: { hypr, terminal, espacio ('auto' | '3'), carpeta, comando (absolute path of the agent), args, paddockRun, lista (outside sessions),
//   buscar(cmd) → path | null, plataforma, lanzar(exe, args, cwd) → Promise<error text | null>, existe(path) → bool }
async function abrirFuera({ hypr, terminal = 'auto', espacio = 'auto', carpeta, comando, args = [], paddockRun, lista = [], buscar, plataforma = process.platform, lanzar = lanzarSuelto, existe = require('fs').existsSync }) {
  const so = sistema(plataforma);
  const nombre = resolverTerminal(terminal, buscar, plataforma, existe);
  const t = partirTerminal(nombre);
  const sinPython = () => paddockRun && buscar && !buscar(so === 'win32' ? 'python' : 'python3') && !(so === 'win32' && buscar('py'));   // else the terminal flashes and closes
  const errPython = { ok: false, motivo: 'sin-python', error: 'Opening outside needs Python 3 (paddock-run is a Python script).' };
  const carpetaOk = typeof carpeta === 'string' && (so === 'win32' ? path.win32.isAbsolute(carpeta) : path.isAbsolute(carpeta)) && !/[\r\n\0]/.test(carpeta);
  if (!carpetaOk) return { ok: false, motivo: 'error', error: 'That folder or command cannot be launched from outside.' };
  const prog = [...(paddockRun ? (so === 'win32' ? [buscar ? (buscar('python') || buscar('py') || 'python') : 'python', paddockRun] : [paddockRun]) : []), comando, ...args];
  const suelto = async (exe, a) => { const e = await lanzar(exe, a, carpeta); return e ? { ok: false, motivo: 'error', error: e } : { ok: true, ws: null }; };
  if (so === 'darwin') {
    if (sinPython()) return errPython;
    const app = t && /^iterm/i.test(t.exe) ? 'iterm' : 'terminal';
    return suelto(...planMac(app, carpeta, prog));
  }
  const exe = t && buscar ? buscar(t.exe) : null;
  if (!t || !exe) return { ok: false, motivo: 'sin-terminal', error: t ? `The terminal "${t.exe}" is not installed or not in the PATH.` : 'No terminal found. Install one or set it in Settings › Consoles › Terminal.' };
  if (sinPython()) return errPython;
  if (so === 'win32') return suelto(...planWindows(exe, carpeta, prog));
  // Only Hyprland can open it on a chosen workspace without moving the view; any other Linux desktop just launches the terminal.
  if (!hypr || !hypr.disponible || (hypr.nombre && hypr.nombre !== 'hyprland')) return suelto(exe, argsTerminal(t.exe, t.args, carpeta, prog));
  const linea = lineaComando({ terminal: nombre, exeTerminal: exe, carpeta, paddockRun, comando, args });
  if (!linea) return { ok: false, motivo: 'error', error: 'That folder or command cannot be launched from outside.' };
  let ws = ESPACIO.test(String(espacio)) ? Number(espacio) : espacioAuto(lista);
  if (ws === null) {
    try { ws = Number(JSON.parse(await hypr.run(['activeworkspace', '-j'])).id); } catch { ws = null; }
    if (!Number.isInteger(ws) || ws < 1) return { ok: false, motivo: 'error', error: 'Could not tell which workspace is active.' };
  }
  try {
    const r = String(await hypr.run(['dispatch', luaExec(linea, ws)])).trim();
    if (r !== 'ok') return { ok: false, motivo: 'error', error: `Hyprland refused to open the terminal${r ? ': ' + r.slice(0, 120) : '.'}` };
  } catch (e) { return { ok: false, motivo: 'error', error: String((e && e.message) || e) }; }
  return { ok: true, ws, linea };
}

module.exports = { TERMINALES, resolverTerminal, planMac, planWindows, comillas, espacioAuto, partirTerminal, argsTerminal, lineaComando, luaExec, abrirFuera, ESPACIO };
