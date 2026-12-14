// Real terminals: one node-pty process per console. Output is batched for a few milliseconds before it is sent
// to the page (fewer IPC messages when a program prints a lot, e.g. htop or a build).
const pty = require('node-pty');
const os = require('os');
const congelar = require('./congelar');

const MAX_CONSOLAS = 32;
const JUNTAR_MS = 6;
// Backpressure: when the page has more than ALTO chars it has not drawn yet, the terminal is paused (the program
// waits, like in a real terminal); it resumes under BAJO. If the page stops answering (reload, hang), it resumes
// after SIN_ACK_MS anyway so a console never stays frozen.
const ALTO = 512 * 1024, BAJO = 128 * 1024, SIN_ACK_MS = 5000;

// Clean environment for the terminal: like a normal terminal, without variables that reveal Electron.
function entornoPara(base, pathTexto, nombreApp) {
  const env = { ...base };
  for (const k of Object.keys(env)) if (k.startsWith('CLAUDE_CODE_') || k.startsWith('ELECTRON_') || k === 'CHROME_DESKTOP' || k === 'NODE_OPTIONS' || k === 'CLAUDECODE') delete env[k];
  // Started from an AppImage: its own variables (and library folders inside its mount) must not reach the user's programs.
  const dirApp = env.APPDIR;
  for (const k of ['APPDIR', 'APPIMAGE', 'ARGV0', 'OWD']) delete env[k];
  if (dirApp && env.LD_LIBRARY_PATH) {
    const resto = env.LD_LIBRARY_PATH.split(':').filter((d) => d && !d.startsWith(dirApp)).join(':');
    if (resto) env.LD_LIBRARY_PATH = resto; else delete env.LD_LIBRARY_PATH;
  }
  // Windows names its variable "Path": a plain copy keeps that key, so a second "PATH" would leave two in the child. Keep one.
  for (const k of Object.keys(env)) if (k !== 'PATH' && k.toUpperCase() === 'PATH') delete env[k];
  env.PATH = pathTexto;
  env.TERM = 'xterm-256color';
  env.COLORTERM = 'truecolor';
  env.TERM_PROGRAM = nombreApp;
  if (!env.LANG) env.LANG = 'en_US.UTF-8';
  return env;
}

// Windows: a .cmd / .bat (npm puts codex.cmd, gemini.cmd... in %APPDATA%\\npm) cannot be started directly, only through cmd.exe.
// node-pty takes a string as the raw command line there; /s strips the outer quotes and keeps the inner ones.
function lanzamientoWindows(archivo, args, comspec = process.env.ComSpec || 'cmd.exe') {
  if (!/\.(cmd|bat)$/i.test(archivo)) return { archivo, args };
  const q = (a) => `"${String(a).replace(/"/g, '""')}"`;
  return { archivo: comspec, args: `/d /s /c "${[archivo, ...args].map(q).join(' ')}"` };
}

function crearGestor({ enviar, nombreApp, senalar = congelar.senalar }) {
  const vivas = new Map(); // id → { proc, buffer, reloj }
  let siguiente = 1;

  function vaciar(id) {
    const t = vivas.get(id); if (!t) return;
    clearTimeout(t.reloj); t.reloj = null;   // the pending flush timer goes too: one flush now, not a second one later
    if (!t.buffer) return;
    const d = t.buffer; t.buffer = ''; enviar('pty:datos', id, d);
    t.sinDibujar += d.length;
    if (!t.pausada && t.sinDibujar > ALTO) pausar(t);
  }
  function pausar(t) {
    try { t.proc.pause(); } catch { return; }
    t.pausada = true; t.pausas++;
    clearTimeout(t.vigia);
    t.vigia = setTimeout(() => { t.sinDibujar = 0; reanudar(t); }, SIN_ACK_MS); t.vigia.unref?.();
  }
  function reanudar(t) {
    clearTimeout(t.vigia); t.vigia = null;
    if (!t.pausada) return;
    t.pausada = false; try { t.proc.resume(); } catch {}
  }
  // The page drew `n` chars of console `id`.
  function dibujado(id, n) {
    const t = vivas.get(id); if (!t || !(n > 0)) return;
    t.sinDibujar = Math.max(0, t.sinDibujar - n);
    if (t.pausada) {
      if (t.sinDibujar < BAJO) reanudar(t);
      else { clearTimeout(t.vigia); t.vigia = setTimeout(() => { t.sinDibujar = 0; reanudar(t); }, SIN_ACK_MS); t.vigia.unref?.(); }
    }
  }

  // file and args already resolved by the main process from agentes.json.
  function crear({ archivo, args, cwd, cols, rows, env }) {
    if (vivas.size >= MAX_CONSOLAS) throw new Error(`${MAX_CONSOLAS} consoles are open: close one first.`);
    const id = siguiente++;
    const proc = pty.spawn(archivo, args, {
      name: 'xterm-256color', cols: limitar(cols, 20, 500, 100), rows: limitar(rows, 5, 300, 30),
      cwd: cwd || os.homedir(), env,
    });
    const t = { proc, buffer: '', reloj: null, sinDibujar: 0, pausada: false, vigia: null, pausas: 0, congelada: false };
    vivas.set(id, t);
    proc.onData((d) => {
      t.buffer += d;
      if (t.buffer.length > 256 * 1024) vaciar(id);
      else if (!t.reloj) t.reloj = setTimeout(() => vaciar(id), JUNTAR_MS);
    });
    proc.onExit(({ exitCode, signal }) => {
      if (t.congelada) { t.congelada = false; try { senalar(proc.pid, 'SIGCONT'); } catch {} }   // its jobs may still be stopped: never leave them frozen
      vaciar(id); clearTimeout(t.vigia);
      vivas.delete(id);
      enviar('pty:salida', id, { codigo: exitCode, senal: signal || 0 });
    });
    return { id, pid: proc.pid };
  }

  const escribir = (id, datos) => { const t = vivas.get(id); if (t) t.proc.write(datos); };
  function tamano(id, cols, rows) {
    const t = vivas.get(id); if (!t) return;
    try { t.proc.resize(limitar(cols, 2, 500, 80), limitar(rows, 1, 300, 24)); } catch {}
  }
  // Close: first the hang-up signal (SIGHUP, as when a terminal is closed); if it is still alive, kill it forcibly.
  function cerrar(id) {
    const t = vivas.get(id); if (!t) return;
    descongelar(id);   // a stopped process would not act on SIGHUP: resume it first so it can close
    try { t.proc.kill(process.platform === 'win32' ? undefined : 'SIGHUP'); } catch {}
    setTimeout(() => { if (vivas.get(id) === t) { try { t.proc.kill('SIGKILL'); } catch {} } }, 1500).unref?.();
  }
  // All: SIGHUP, and after 1.5 s SIGKILL for the ones still alive (they stay in `vivas` until they exit: onExit removes them).
  // Pause all (emergency brake): SIGSTOP to every process group of the console (the program and its children), SIGCONT to resume.
  // On Windows: NtSuspendProcess on the console's process tree (congelar.js). → true when the state changed.
  function congelarConsola(id) {
    const t = vivas.get(id); if (!t || t.congelada || !congelar.soportado()) return false;
    if (!senalar(t.proc.pid, 'SIGSTOP')) return false;
    t.congelada = true; return true;
  }
  function descongelar(id) {
    const t = vivas.get(id); if (!t || !t.congelada) return false;
    t.congelada = false; senalar(t.proc.pid, 'SIGCONT'); return true;
  }
  // On quit or crash: nothing may stay stopped as an orphan.
  const descongelarTodas = () => { for (const id of [...vivas.keys()]) descongelar(id); };
  const congeladas = () => [...vivas].filter(([, t]) => t.congelada).map(([id]) => id);
  const cerrarTodas = () => { for (const id of [...vivas.keys()]) cerrar(id); };
  // On quit: SIGHUP, and after `esperaMs` SIGKILL straight to what is still alive (the unref'd timer of cerrar() may never run once the app exits).
  const matarAlSalir = (esperaMs = 300, alTerminar = () => {}) => {
    cerrarTodas();
    return setTimeout(() => { for (const t of vivas.values()) { try { t.proc.kill('SIGKILL'); } catch {} } try { alTerminar(); } catch {} }, esperaMs);
  };
  // pids of the live consoles: the outside-session list uses them to leave out Claude sessions that run inside Paddock
  const pids = () => [...vivas.values()].map((t) => t.proc.pid);
  const flujo = (id) => { const t = vivas.get(id); return t ? { sinDibujar: t.sinDibujar, pausada: t.pausada, pausas: t.pausas } : null; };
  return { crear, escribir, tamano, cerrar, cerrarTodas, matarAlSalir, congelar: congelarConsola, descongelar, descongelarTodas, congeladas, pids, dibujado, flujo, vivas: () => vivas.size, ALTO, BAJO };
}

function limitar(v, min, max, defecto) {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : defecto;
}

module.exports = { lanzamientoWindows, crearGestor, entornoPara };
