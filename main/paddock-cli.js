// `paddock`: command line so an agent can drive other consoles of the board. It runs with Electron's node
// (ELECTRON_RUN_AS_NODE=1, see bin/paddock), talks to the app over the socket of the hooks (PADDOCK_SOCKET) and identifies
// itself with PADDOCK_CONSOLA_ID. The app decides what that console may touch: only consoles connected to it.
const net = require('net');
const path = require('path');
const fs = require('fs');
const { rutaSocket } = require('./hooks');
const { NOMBRE_APP } = require('./constantes');
const { normalizarUrl } = require('./vista');
const { rutaDeTexto, archivoHtml } = require('./vista-archivos');
const { pathToFileURL } = require('url');

const ALIAS = { list: 'lista', lista: 'lista', ls: 'lista', send: 'enviar', enviar: 'enviar', read: 'leer', leer: 'leer', create: 'crear', crear: 'crear', wait: 'esperar', esperar: 'esperar', dictate: 'dictar', dictar: 'dictar',
  jump: 'saltar', saltar: 'saltar', back: 'volver', volver: 'volver', outside: 'externas', externas: 'externas', key: 'tecla', tecla: 'tecla', preview: 'vista', vista: 'vista' };
// Commands that also work from any terminal (a Hyprland key bind, a voice assistant): no console id needed.
const SIN_CONSOLA = new Set(['dictar', 'saltar', 'volver', 'externas', 'tecla']);
const TECLAS = ['focus', 'move', 'close', 'full', 'new', 'jump'];
const DIRS = ['left', 'right', 'up', 'down'];
const OPCIONES = { lines: 'lineas', lineas: 'lineas', folder: 'carpeta', carpeta: 'carpeta', name: 'nombre', nombre: 'nombre', timeout: 'timeout', send: 'enviar', enviar: 'enviar', json: 'json', help: 'ayuda', h: 'ayuda' };
const CON_VALOR = new Set(['lineas', 'carpeta', 'nombre', 'timeout', 'enviar']);

const AYUDA = `paddock · drive other consoles of the Paddock board

Usage:
  paddock list                             consoles connected to this console (name, state, agent, folder, team)
  paddock send @name|@team "text"          type an order into a console (or a team) and press Enter
                                         (text starting with a dash: paddock send @name -- "-text")
  paddock read @name [--lines 60]          last lines of that console's screen, as plain text
  paddock create <agent> [--folder X] [--name Y]   open a new console (connected to this one automatically)
  paddock wait @name [--timeout 600]       block until the console is Ready or Needs you
  paddock preview <url|port|file>          show a page served on this computer, or a local .html file, in a Preview card
                                         linked to this console (http://localhost:5173, 127.0.0.1, [::1]; a bare port means
                                         localhost; a file path is relative to this console's folder and the preview reloads
                                         when a file of its folder changes; reuses this console's Preview if it has one)
  paddock dictate "text"                   put text in Paddock's order bar without sending it (for voice assistants; works
                                         from any terminal while Paddock is running, not only from a Paddock console)
  paddock dictate --send "text"            send it to the focused card only (safe delivery: it waits if the console needs you)
  paddock dictate --send @name|@team "text"  send it to that console or team (from inside a console: only the ones connected to it)

Outside sessions (Claude Code running in other terminals; these work from ANY terminal while Paddock is running):
  paddock outside                          list them: number, state, workspace, folder
  paddock jump [n]                         go to the terminal of outside session n and maximize it (no n: the next one
                                         that needs you). Needs Hyprland. Bind it to a key in your compositor.
  paddock back                             un-maximize what Paddock maximized and focus the Paddock window again

Board keys (for Hyprland binds: when Paddock is the focused window the compositor cannot hand it Super+keys):
  paddock key focus <left|right|up|down>   move the board focus to the nearest card (consoles and outside cards)
  paddock key move <left|right|up|down>    move the focused card one step on the board
  paddock key close                        close the focused card (a console asks first; a real terminal asks "Close the real terminal window of Kira?")
  paddock key full                         focus mode for the focused card (on / off)
  paddock key new                          new Claude Code (same as Ctrl T)
  paddock key jump                         jump to the real terminal of the focused outside card and maximize it
  Exit code: 0 handled · 1 NOT handled (no card there, none focused...: let the compositor do its own action) · 2 Paddock is not running.

Options: --json (machine-readable output)   -h, --help
Spanish aliases work too: lista, enviar, leer, crear, esperar, dictar, vista, --lineas, --carpeta, --nombre, --enviar.
Exit codes: 0 ok / Ready · 1 error · 2 Needs you (wait) · 3 timeout (wait) · paddock key: 0 handled / 1 not handled / 2 Paddock not running
Only consoles connected to this one can be used: press Connect on the orchestrator header.`;

// Strips ANSI escape sequences (colors, cursor moves, OSC titles) so a screen read is plain text.
function limpiarAnsi(s) {
  return String(s ?? '')
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\x1b[()][A-Za-z0-9]/g, '')
    .replace(/\x1b[@-Z\\-_=>]/g, '')
    .replace(/\r/g, '');
}

function parsear(argv) {
  const pos = [], opc = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { pos.push(...argv.slice(i + 1)); break; } // everything after -- is text, even if it starts with a dash
    const m = /^--?([A-Za-z][\w-]*)(?:=(.*))?$/.exec(a);
    if (m && a !== '-' && (a.startsWith('--') || m[1].length === 1) && !/^-\d/.test(a)) {
      const k = OPCIONES[m[1]];
      if (!k) return { error: `Unknown option ${a.split('=')[0]}. Try: paddock --help` };
      // `dictate --send` with no @target right after it: send to the focused card (the next word is text, not a target)
      if (k === 'enviar' && m[2] === undefined && !String(argv[i + 1] ?? '').startsWith('@')) { opc[k] = true; continue; }
      if (CON_VALOR.has(k)) {
        const v = m[2] !== undefined ? m[2] : argv[++i];
        if (v === undefined || v === '') return { error: `${a.split('=')[0]} needs a value.` };
        opc[k] = v;
      } else opc[k] = true;
    } else pos.push(a);
  }
  return { cmd: pos.length ? (ALIAS[pos[0]] || null) : null, palabra: pos[0], pos: pos.slice(1), opc };
}

// One request, one JSON line back. The socket stays open (no half-close: the app would drop the answer).
function pedir(ruta, msg, { timeoutMs = 30000, conectar = net.connect } = {}) {
  return new Promise((ok, mal) => {
    let buf = '', fin = false;
    const s = conectar(ruta);
    const cerrar = (f, v) => { if (fin) return; fin = true; clearTimeout(r); try { s.destroy(); } catch {} f(v); };
    const r = setTimeout(() => cerrar(mal, new Error('Paddock did not answer in time.')), timeoutMs);
    s.setEncoding('utf8');
    s.on('connect', () => s.write(JSON.stringify({ paddock: 1, ...msg }) + '\n'));
    s.on('data', (d) => {
      buf += d; const i = buf.indexOf('\n');
      if (i < 0) return;
      try { cerrar(ok, JSON.parse(buf.slice(0, i))); } catch { cerrar(mal, new Error('Paddock sent an answer that could not be read.')); }
    });
    s.on('error', (e) => cerrar(mal, new Error(e && e.code === 'ENOENT' || e && e.code === 'ECONNREFUSED' ? 'Paddock is not running (cannot reach its socket).' : `Cannot reach Paddock: ${e.message}`)));
    s.on('close', () => cerrar(mal, new Error('Paddock closed the connection without answering.')));
  });
}

// Where Paddock listens when the command runs outside a Paddock console (PADDOCK_SOCKET unset): Electron's default data folder.
function carpetaDatos(env, plataforma = process.platform) {
  if (env.PADDOCK_DATOS) return path.resolve(env.PADDOCK_DATOS);
  const home = env.HOME || env.USERPROFILE || require('os').homedir();
  if (plataforma === 'darwin') return path.join(home, 'Library', 'Application Support', NOMBRE_APP);
  if (plataforma === 'win32') return path.join(env.APPDATA || path.join(home, 'AppData', 'Roaming'), NOMBRE_APP);
  return path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), NOMBRE_APP);
}

const tabla = (filas) => {
  const w = filas[0].map((_, j) => Math.max(...filas.map((f) => String(f[j]).length)));
  return filas.map((f) => f.map((x, j) => String(x).padEnd(w[j])).join('  ').trimEnd()).join('\n');
};
const ETIQ = { trabajando: 'Working', necesita: 'Needs you', listo: 'Ready', error: 'Error', detenida: 'Stopped' };
const lim = (v) => String(v == null ? '' : v).replace(/[\x00-\x1f\x7f]/g, ' ');   // untrusted text (names, folders) never reaches the terminal with control characters
const RES = { enviada: 'Sent to', 'en cola': 'Queued (waiting for you to answer it) for', rechazada: 'Not delivered, it is stopped:', 'sin permiso': 'Not connected, skipped:', 'sin paddock-run': 'Read-only (not started with paddock-run), skipped:' };

// env: process.env; salida/error: functions that print a text. Resolves to the exit code.
async function ejecutar(argv, { env = process.env, salida = (t) => process.stdout.write(t + '\n'), error = (t) => process.stderr.write(t + '\n'), cwd = process.cwd(), conectar } = {}) {
  const p = parsear(argv);
  if (p.error) { error(`paddock: ${p.error}`); return 1; }
  if (p.opc.ayuda || !p.palabra || p.palabra === 'help') { salida(AYUDA); return 0; }
  if (!p.cmd) { error(`paddock: unknown command "${p.palabra}". Try: paddock --help`); return 1; }
  let consola = Number(env.PADDOCK_CONSOLA_ID), ruta = env.PADDOCK_SOCKET;
  if (SIN_CONSOLA.has(p.cmd)) { // commands that also work from outside a console
    if (!ruta) { ruta = rutaSocket(carpetaDatos(env)); if (process.platform !== 'win32' && !fs.existsSync(ruta)) { error('paddock: Paddock is not running (no socket found). Open the app first.'); return p.cmd === 'tecla' ? 2 : 1; } }
    if (!Number.isInteger(consola) || consola < 1) consola = 0;
  } else if (!ruta || !Number.isInteger(consola) || consola < 1) { error('paddock: this is not a Paddock console (PADDOCK_SOCKET / PADDOCK_CONSOLA_ID are not set). Run it from a console of the Paddock board.'); return 1; }

  const args = {}; let espera = 30000;
  if (p.cmd === 'enviar') {
    if (p.pos.length < 2) { error('paddock send: usage: paddock send @name|@team "text"'); return 1; }
    args.destino = p.pos[0]; args.texto = p.pos.slice(1).join(' ');
  } else if (p.cmd === 'leer') {
    if (p.pos.length !== 1) { error('paddock read: usage: paddock read @name [--lines 60]'); return 1; }
    args.destino = p.pos[0];
    if (p.opc.lineas !== undefined) { const n = Number(p.opc.lineas); if (!Number.isInteger(n) || n < 1 || n > 500) { error('paddock read: --lines must be a whole number between 1 and 500.'); return 1; } args.lineas = n; }
  } else if (p.cmd === 'crear') {
    if (p.pos.length !== 1) { error('paddock create: usage: paddock create <agent> [--folder X] [--name Y]'); return 1; }
    args.agente = p.pos[0];
    args.carpeta = path.resolve(cwd, p.opc.carpeta || '.');
    if (p.opc.nombre) args.nombre = String(p.opc.nombre).slice(0, 23);
  } else if (p.cmd === 'esperar') {
    if (p.pos.length !== 1) { error('paddock wait: usage: paddock wait @name [--timeout 600]'); return 1; }
    args.destino = p.pos[0];
    const t = p.opc.timeout === undefined ? 600 : Number(p.opc.timeout);
    if (!Number.isFinite(t) || t < 1 || t > 3600) { error('paddock wait: --timeout must be between 1 and 3600 seconds.'); return 1; }
    args.timeout = t; espera = t * 1000 + 20000;
  } else if (p.cmd === 'dictar') {
    if (!p.pos.length || !p.pos.join(' ').trim()) { error('paddock dictate: usage: paddock dictate [--send [@name|@team]] "text"'); return 1; }
    args.texto = p.pos.join(' ');
    if (p.opc.enviar === true) args.enfocada = true;
    else if (p.opc.enviar !== undefined) args.destino = p.opc.enviar;
  } else if (p.cmd === 'saltar') {
    if (p.pos.length > 1) { error('paddock jump: usage: paddock jump [n]'); return 1; }
    if (p.pos.length && p.pos[0] !== 'next') {
      const n = Number(p.pos[0]);
      if (!Number.isInteger(n) || n < 1 || n > 99) { error('paddock jump: n must be a whole number from 1 (see: paddock outside).'); return 1; }
      args.n = n;
    }
  } else if (p.cmd === 'vista') {
    if (p.pos.length !== 1) { error('paddock preview: usage: paddock preview <url|port|file.html>   (e.g. paddock preview 5173, paddock preview site/index.html)'); return 1; }
    args.url = normalizarUrl(p.pos[0]);
    if (!args.url) {
      // Not a local URL: a local .html file (a path relative to this console's folder, ~/…, an absolute path or file:///…).
      const home = env.HOME || env.USERPROFILE || require('os').homedir();
      const ruta = rutaDeTexto(p.pos[0], { home, cwd });
      const r = ruta ? archivoHtml(ruta, { home }) : { error: 'noRuta' };
      if (r.error === 'noExiste' && !/^\d+$/.test(p.pos[0])) { error(`paddock preview: file not found: ${ruta}`); return 1; }
      if (r.error === 'noHtml') { error(`paddock preview: not an .html file: ${ruta}`); return 1; }
      if (r.error === 'raiz') { error('paddock preview: put the page in its own folder (the preview may read everything in the folder of the page, so not the whole disk or home folder).'); return 1; }
      if (r.error) { error('paddock preview: only pages on this computer can be previewed: http(s)://localhost, 127.0.0.1 or [::1] with any port, or a local .html file.'); return 1; }
      args.url = pathToFileURL(r.archivo).href;
    }
  } else if (p.cmd === 'tecla') {
    const [accion, dir] = p.pos;
    const usa = 'usage: paddock key focus|move <left|right|up|down> · paddock key close|full|new|jump';
    if (!TECLAS.includes(accion) || p.pos.length > (accion === 'focus' || accion === 'move' ? 2 : 1)) { error(`paddock key: ${usa}`); return 1; }
    if ((accion === 'focus' || accion === 'move') && !DIRS.includes(dir)) { error(`paddock key ${accion}: direction must be left, right, up or down.`); return 1; }
    args.accion = accion; if (dir) args.dir = dir;
    espera = 8000;
  } else if (p.pos.length) { error(`paddock ${p.palabra}: this command takes no arguments.`); return 1; }

  let r;
  try { r = await pedir(ruta, { c: consola, cmd: p.cmd, args }, { timeoutMs: espera, conectar }); } catch (e) { error(`paddock: ${e.message}`); return p.cmd === 'tecla' && /^Paddock is not running/.test(e.message) ? 2 : 1; }
  if (!r || r.ok !== true) { error(`paddock: ${r && r.error ? r.error : 'the command failed.'}`); return 1; }
  const d = r.datos || {};
  if (p.opc.json) { salida(JSON.stringify(d)); return p.cmd === 'esperar' ? ({ listo: 0, necesita: 2, timeout: 3 }[d.estado] ?? 1) : 0; }

  if (p.cmd === 'lista') {
    const l = d.consolas || [];
    if (!l.length) { salida(d.nota || 'No consoles are connected to this console. Press Connect on its header, or run: paddock create <agent>'); return 0; }
    salida(tabla([['NAME', 'STATE', 'AGENT', 'FOLDER', 'TEAM'], ...l.map((c) => [lim(c.nombre), ETIQ[c.estado] || c.estado, lim(c.agente), lim(c.carpeta), lim(c.equipo) || '-'])]));
  } else if (p.cmd === 'enviar') {
    for (const x of d.resultados || []) salida(`${RES[x.resultado] || x.resultado} ${x.nombre}`);
    if ((d.resultados || []).some((x) => x.resultado === 'rechazada' || x.resultado === 'sin paddock-run')) return 1;
  } else if (p.cmd === 'leer') {
    salida(limpiarAnsi((d.lineas || []).join('\n')).replace(/\s+$/, ''));
  } else if (p.cmd === 'crear') {
    salida(`Created ${d.nombre} (${d.agente}) in ${d.carpeta}. It is connected to you: use @${d.nombre}`);
  } else if (p.cmd === 'dictar') {
    if (d.modo === 'barra') { salida('Text placed in the Paddock order bar (not sent).'); return 0; }
    for (const x of d.resultados || []) salida(`${RES[x.resultado] || x.resultado} ${x.nombre}`);
    if ((d.resultados || []).some((x) => x.resultado === 'rechazada' || x.resultado === 'sin paddock-run')) return 1;
  } else if (p.cmd === 'externas') {
    const l = d.sesiones || [];
    if (!l.length) { salida('No outside Claude sessions found.'); return 0; }
    salida(tabla([['#', 'NAME', 'STATE', 'WS', 'FOLDER'], ...l.map((x) => [x.n, lim(x.nombre), x.estado === 'necesita' ? `Needs you · ${x.necesita === 'pregunta' ? 'question' : 'permission'}` : ETIQ[x.estado] || x.estado, x.ws === null || x.ws === undefined ? '-' : x.ws, lim(x.carpeta)])]));
  } else if (p.cmd === 'saltar') {
    salida(`Jumped to #${d.n} ${lim(d.nombre)}${d.ws === null || d.ws === undefined ? '' : ` (workspace ${d.ws})`}`);
  } else if (p.cmd === 'volver') {
    salida('Back to Paddock.');
  } else if (p.cmd === 'vista') {
    salida(`${d.nueva ? 'Preview opened' : 'Preview updated'}: ${lim(d.url)} (linked to this console)`);
  } else if (p.cmd === 'tecla') {
    return 0;
  } else if (p.cmd === 'esperar') {
    if (d.estado === 'listo') { salida(`${d.nombre} is Ready`); return 0; }
    if (d.estado === 'necesita') { salida(`${d.nombre} needs you${d.mensaje ? `: ${d.mensaje}` : ''}`); return 2; }
    if (d.estado === 'timeout') { salida(`Timed out: ${d.nombre} is still ${ETIQ[d.actual] || d.actual}`); return 3; }
    salida(`${d.nombre} is ${ETIQ[d.estado] || d.estado}`); return 1;
  }
  return 0;
}

if (require.main === module) {
  ejecutar(process.argv.slice(2)).then((c) => process.exit(c), (e) => { process.stderr.write(`paddock: ${e && e.message || e}\n`); process.exit(1); });
}

module.exports = { ejecutar, parsear, pedir, limpiarAnsi, carpetaDatos, AYUDA };
