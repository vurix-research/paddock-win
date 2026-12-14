// T8 · outside Claude sessions (parsing, liveness, Paddock-own exclusion, ppid → window with a fake hyprctl), the Hyprland jump
// (zoom.js against a fake Hyprland that keeps its own state) and the `paddock jump / back / outside` commands end to end.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const X = require('../main/externas');
const { crearZoom, DIRECCION } = require('../main/zoom');
const { crearManejador } = require('../main/externas-cli');
const { ejecutar, parsear } = require('../main/paddock-cli');
const { crearServidor } = require('../main/servidor-hooks');
const { rutaSocket } = require('../main/hooks');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-t8-'));

// ---------------------------------------------------------------- fake /proc and fake sessions
// procs = [{ pid, ppid, inicio, comm }] → a /proc directory with one stat file each (field 22 = start time, field 4 = ppid).
function armarProc(procs) {
  const dir = tmp();
  for (const p of procs) {
    fs.mkdirSync(path.join(dir, String(p.pid)));
    const campos = ['S', p.ppid, ...Array(17).fill(0), p.inicio, 0];
    fs.writeFileSync(path.join(dir, String(p.pid), 'stat'), `${p.pid} (${p.comm || 'claude'}) ${campos.join(' ')}\n`);
  }
  return dir;
}
function escribirSesion(dir, s) {
  fs.mkdirSync(path.join(dir, 'sessions'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'sessions', `${s.pid}.json`), JSON.stringify(s));
}
const sesion = (pid, extra = {}) => ({ pid, procStart: String(pid * 10), sessionId: `sid-${pid}`, cwd: `/home/user/work/proj${pid}`, name: '', kind: 'interactive', status: 'idle', statusUpdatedAt: 1000, ...extra });

// Tree: 100 Alacritty (window A) → 110 zsh → 111 claude · 200 Alacritty (window B) → 210 zsh → 211 claude · 300 Paddock → 310 pty shell → 311 claude (inside Paddock)
// · 400 claude whose terminal has no window · 500 "claude" of another process with the same pid number but a different start time.
const PROCS = [
  { pid: 100, ppid: 1, inicio: 1000, comm: 'alacritty' }, { pid: 110, ppid: 100, inicio: 1010, comm: 'zsh' }, { pid: 111, ppid: 110, inicio: 1110 },
  { pid: 200, ppid: 1, inicio: 2000, comm: 'alacritty' }, { pid: 210, ppid: 200, inicio: 2010, comm: 'fish' }, { pid: 211, ppid: 210, inicio: 2110 },
  { pid: 300, ppid: 1, inicio: 3000, comm: 'electron' }, { pid: 310, ppid: 300, inicio: 3010, comm: 'zsh' }, { pid: 311, ppid: 310, inicio: 3110 },
  { pid: 400, ppid: 1, inicio: 4000 }, { pid: 500, ppid: 1, inicio: 5000 },
];
const CLIENTES = [
  { address: '0xaaa1', pid: 100, class: 'Alacritty', initialClass: 'Alacritty', workspace: { id: 1, name: '1' }, fullscreen: 0 },
  { address: '0xbbb2', pid: 200, class: 'Alacritty', initialClass: 'Alacritty', workspace: { id: 1, name: '1' }, fullscreen: 0 },
  { address: '0xccc3', pid: 300, class: 'paddock-terminal-dashboard', initialClass: 'paddock-terminal-dashboard', workspace: { id: 2, name: '2' }, fullscreen: 0 },
];

test('estadoSesion: waiting = needs you (permission or question), busy = working, shell = working in the background, anything else = ready', () => {
  assert.deepStrictEqual(X.estadoSesion({ status: 'busy', statusUpdatedAt: 5 }), { estado: 'trabajando', fondo: false, necesita: null, desde: 5 });
  assert.deepStrictEqual(X.estadoSesion({ status: 'idle' }), { estado: 'listo', fondo: false, necesita: null, desde: null });
  assert.deepStrictEqual(X.estadoSesion({ status: 'shell' }), { estado: 'trabajando', fondo: true, necesita: null, desde: null });   // turn ended, a background shell still runs: not Ready
  assert.strictEqual(X.estadoSesion({ status: 'waiting', waitingFor: 'approve Bash(npm test)' }).necesita, 'permiso');
  assert.strictEqual(X.estadoSesion({ status: 'waiting', waitingFor: 'a question' }).necesita, 'pregunta');
  assert.strictEqual(X.estadoSesion({ status: 'waiting', waitingFor: 'question: allow it?' }).necesita, 'permiso'); // both words → permission
  assert.strictEqual(X.estadoSesion({ status: 'waiting' }).necesita, 'permiso');
  assert.strictEqual(X.estadoSesion(null).estado, 'listo');
});

test('leerStat: the command name may hold spaces and parentheses', () => {
  const proc = armarProc([{ pid: 7, ppid: 3, inicio: 77, comm: 'weird) (name' }]);
  assert.deepStrictEqual(X.leerStat(7, proc), { ppid: 3, inicio: '77' });
  assert.strictEqual(X.leerStat(8, proc), null);
});

test('leerSesiones: only live interactive and background sessions (same pid AND same start time), broken files are skipped', () => {
  const proc = armarProc(PROCS), claude = tmp();
  escribirSesion(claude, sesion(111));
  escribirSesion(claude, sesion(211, { kind: 'bg' }));                       // background session (kept: it can ask for a permission)
  escribirSesion(claude, sesion(212, { kind: 'daemon' }));                   // any other kind is skipped
  escribirSesion(claude, sesion(400, { kind: undefined }));                  // no kind = interactive
  escribirSesion(claude, sesion(500, { procStart: '999' }));                 // pid reused by another process
  escribirSesion(claude, sesion(999));                                       // no such process
  escribirSesion(claude, sesion(311, { sessionId: '../etc' }));              // bad session id
  fs.writeFileSync(path.join(claude, 'sessions', '12.json'), '{ broken');
  fs.writeFileSync(path.join(claude, 'sessions', 'notes.txt'), 'x');
  const cache = new Map();
  const l = X.leerSesiones(path.join(claude, 'sessions'), { proc, cache });
  assert.deepStrictEqual(l.map((s) => s.pid).sort(), [111, 211, 400]);
  assert.ok(cache.size >= 6, 'parsed files are cached');
  // a file that changes is read again; a deleted one leaves the cache
  escribirSesion(claude, sesion(111, { status: 'busy' }));
  const futuro = new Date(Date.now() + 5000); fs.utimesSync(path.join(claude, 'sessions', '111.json'), futuro, futuro);   // same-millisecond rewrite on fast disks
  fs.unlinkSync(path.join(claude, 'sessions', '400.json'));
  const l2 = X.leerSesiones(path.join(claude, 'sessions'), { proc, cache });
  assert.deepStrictEqual(l2.map((s) => [s.pid, s.status]), [[111, 'busy'], [211, 'idle']]);
  assert.strictEqual(X.leerSesiones(path.join(claude, 'nada'), { proc }).length, 0);
});

test('ppid chain → window: the closest ancestor that owns a client wins; no client = null', () => {
  const proc = armarProc(PROCS);
  assert.deepStrictEqual(X.cadena(111, proc), [111, 110, 100]);
  assert.strictEqual(X.ventanaDe(111, CLIENTES, proc).address, '0xaaa1');
  assert.strictEqual(X.ventanaDe(211, CLIENTES, proc).address, '0xbbb2');
  assert.strictEqual(X.ventanaDe(400, CLIENTES, proc), null);
  assert.strictEqual(X.ventanaDe(111, [], proc), null);
  assert.strictEqual(X.ventanaDe(111, 'nope', proc), null);
  assert.deepStrictEqual(X.infoVentana(CLIENTES[0]), { address: '0xaaa1', ws: 1, wsNombre: '1', clase: 'Alacritty', maximizada: false });
  assert.strictEqual(X.infoVentana({ address: 'rm -rf', workspace: { id: 1 } }), null);
  // a loop in the ppid chain does not hang
  const loop = armarProc([{ pid: 20, ppid: 21, inicio: 1 }, { pid: 21, ppid: 20, inicio: 2 }]);
  assert.deepStrictEqual(X.cadena(20, loop), [20, 21]);
});

test('armarLista: sessions inside a Paddock pty (or Paddock itself) are not outside; window info and numbering', () => {
  const proc = armarProc(PROCS);
  const ses = [sesion(111, { name: 'api' }), sesion(211, { status: 'waiting', waitingFor: 'permission', statusUpdatedAt: 77 }), sesion(311), sesion(400, { cwd: '/srv/x/deploy', status: 'busy' })];
  const l = X.armarLista(ses, { propios: new Set([310]), clientes: CLIENTES, proc });
  assert.deepStrictEqual(l.map((x) => [x.n, x.pid, x.nombre, x.estado]), [[1, 111, 'api', 'listo'], [2, 211, 'proj211', 'necesita'], [3, 400, 'deploy', 'trabajando']]);
  assert.strictEqual(l[1].necesita, 'permiso'); assert.strictEqual(l[1].desde, 77);
  assert.strictEqual(l[0].ventana.address, '0xaaa1'); assert.strictEqual(l[1].ventana.ws, 1); assert.strictEqual(l[2].ventana, null);
  // Paddock itself (pid 300) as a root excludes everything under it too
  assert.ok(!X.armarLista([sesion(311)], { propios: new Set([300]), clientes: CLIENTES, proc }).length);
  // without hyprctl: still listed, jump info missing
  assert.ok(X.armarLista(ses, { propios: new Set([310]), clientes: null, proc }).every((x) => x.ventana === null));
  assert.strictEqual(X.proximaQueNecesita(l, 0).pid, 211);
  assert.strictEqual(X.proximaQueNecesita(l, 2).pid, 211, 'wraps around');
  assert.strictEqual(X.proximaQueNecesita([l[0]], 0), null);
});

test('crearExternas: polls, tells only about changes, asks hyprctl rarely, works without Hyprland', async () => {
  const proc = armarProc(PROCS), claude = tmp();
  escribirSesion(claude, sesion(111)); escribirSesion(claude, sesion(311));
  let t = 1e6, llamadas = 0; const avisos = [];
  const hypr = { disponible: true, run: async (a) => { llamadas++; assert.deepStrictEqual(a, ['clients', '-j']); return JSON.stringify(CLIENTES); } };
  const e = X.crearExternas({ dirClaude: claude, propios: () => [310], hypr, alCambiar: (l) => avisos.push(l), proc, ahora: () => t });
  const ag = (l) => l.filter((x) => !x.tipo);   // plain terminal windows are listed too (tipo 'shell')
  let l = ag(await e.tick());
  assert.deepStrictEqual(l.map((x) => x.pid), [111]); assert.strictEqual(l[0].ventana.address, '0xaaa1');
  assert.strictEqual(avisos.length, 1); assert.strictEqual(llamadas, 1);
  assert.deepStrictEqual((await e.tick()).filter((x) => x.tipo === 'shell').map((x) => x.pid), [200], 'the Alacritty window with no session is a Shell card');
  t += 1000; await e.tick(); await e.tick();
  assert.strictEqual(avisos.length, 1, 'nothing changed: no notice'); assert.strictEqual(llamadas, 1, 'window list still fresh');
  t += 4000; await e.tick();
  assert.strictEqual(llamadas, 2, 'window list refreshed after a few seconds');
  escribirSesion(claude, sesion(111, { status: 'waiting', waitingFor: 'question', statusUpdatedAt: 4242 }));
  l = ag(await e.tick());
  assert.strictEqual(avisos.length, 2); assert.strictEqual(l[0].estado, 'necesita'); assert.strictEqual(l[0].necesita, 'pregunta');
  escribirSesion(claude, sesion(211));                     // a new session → new list and a fresh window list
  l = ag(await e.tick()); assert.deepStrictEqual(l.map((x) => x.pid), [111, 211]); assert.strictEqual(llamadas, 3);
  assert.strictEqual(e.porNumero(2).pid, 211); assert.strictEqual(e.porId('sid-111').n, 1); assert.strictEqual(e.porId('x'), null);
  // hyprctl that fails or is absent: the sessions are still listed, only the jump is off
  const sin = X.crearExternas({ dirClaude: claude, propios: () => [], hypr: { disponible: false, run: async () => { throw new Error('no'); } }, proc });
  assert.strictEqual(ag(await sin.tick()).length, 3);
  assert.ok((await sin.tick()).every((x) => x.ventana === null));
  const roto = X.crearExternas({ dirClaude: claude, propios: () => [], hypr: { disponible: true, run: async () => { throw new Error('boom'); } }, proc });
  assert.ok((await roto.tick()).every((x) => x.ventana === null));
});

// ---------------------------------------------------------------- fake Hyprland with its own state
function hyprFalso({ clientes, activa = null, ws = '2' }) {
  const e = { clientes: clientes.map((c) => ({ ...c })), activa, ws, log: [] };
  const buscar = (a) => e.clientes.find((c) => c.address === a);
  e.run = async (args) => {
    e.log.push(args.join(' '));
    if (args[0] === 'clients') return JSON.stringify(e.clientes);
    if (args[0] === 'activewindow') return JSON.stringify(e.activa ? { address: e.activa } : {});
    if (args[0] === 'activeworkspace') return JSON.stringify({ name: e.ws });
    if (args[0] === 'dispatch') {
      let m;
      if ((m = /^hl\.dsp\.focus\(\{ window = "address:(0x[0-9a-f]+)" \}\)$/.exec(args[1]))) { const c = buscar(m[1]); if (!c) return 'error'; e.activa = c.address; e.ws = c.workspace.name; return 'ok'; }
      if ((m = /^hl\.dsp\.window\.fullscreen\(\{ window = "address:(0x[0-9a-f]+)", mode = "maximized", action = "(set|unset)" \}\)$/.exec(args[1]))) { const c = buscar(m[1]); if (!c) return 'error'; c.fullscreen = m[2] === 'set' ? 1 : 0; return 'ok'; }
      if ((m = /^hl\.dsp\.focus\(\{ workspace = (\d+) \}\)$/.exec(args[1]))) { e.ws = m[1]; return 'ok'; }
      return 'error: unknown dispatcher';
    }
    throw new Error('unexpected hyprctl call ' + args.join(' '));
  };
  e.disponible = true;
  return e;
}
const zoomDe = (h, dir = tmp()) => ({ zoom: crearZoom({ hypr: h, archivoEstado: path.join(dir, 'paddock-zoom.json') }), archivo: path.join(dir, 'paddock-zoom.json') });

test('zoom: jump focuses and maximizes with the exact Lua dispatcher syntax, and remembers what it did', async () => {
  const h = hyprFalso({ clientes: CLIENTES, activa: '0xccc3', ws: '2' });
  const { zoom, archivo } = zoomDe(h);
  await zoom.ir('0xaaa1');
  assert.ok(h.log.includes('dispatch hl.dsp.focus({ window = "address:0xaaa1" })'));
  assert.ok(h.log.includes('dispatch hl.dsp.window.fullscreen({ window = "address:0xaaa1", mode = "maximized", action = "set" })'));
  assert.strictEqual(h.clientes[0].fullscreen, 1); assert.strictEqual(h.activa, '0xaaa1');
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(archivo, 'utf8')), { address: '0xaaa1', ws: '1', vuelta: '2', puse: true, pid: 100, clase: 'Alacritty' });
  await zoom.ir('0xaaa1');                                  // same terminal again: nothing changes
  assert.strictEqual(h.clientes[0].fullscreen, 1);
  assert.strictEqual(h.log.filter((x) => /action = "set"/.test(x)).length, 1);
});

test('zoom: jumping to another terminal un-maximizes the previous one and keeps the original place to return to', async () => {
  const h = hyprFalso({ clientes: CLIENTES, activa: '0xccc3', ws: '2' });
  const { zoom, archivo } = zoomDe(h);
  await zoom.ir('0xaaa1');
  await zoom.ir('0xbbb2');
  assert.strictEqual(h.clientes[0].fullscreen, 0, 'the first one is back to its tile');
  assert.strictEqual(h.clientes[1].fullscreen, 1); assert.strictEqual(h.activa, '0xbbb2');
  const z = JSON.parse(fs.readFileSync(archivo, 'utf8'));
  assert.strictEqual(z.address, '0xbbb2'); assert.strictEqual(z.vuelta, '2', 'still returns to the Paddock workspace, not to workspace 1');
});

test('zoom: back undoes only what Paddock set, focuses the Paddock window and clears the state', async () => {
  const h = hyprFalso({ clientes: CLIENTES, activa: '0xccc3', ws: '2' });
  const { zoom, archivo } = zoomDe(h);
  await zoom.ir('0xaaa1');
  await zoom.volver();
  assert.strictEqual(h.clientes[0].fullscreen, 0); assert.strictEqual(h.activa, '0xccc3'); assert.ok(!fs.existsSync(archivo));
  // a terminal that was ALREADY maximized stays maximized
  h.clientes[1].fullscreen = 1;
  await zoom.ir('0xbbb2');
  assert.strictEqual(JSON.parse(fs.readFileSync(archivo, 'utf8')).puse, false);
  await zoom.volver();
  assert.strictEqual(h.clientes[1].fullscreen, 1, 'not touched'); assert.strictEqual(h.activa, '0xccc3');
  assert.ok(!h.log.some((x) => /address:0xbbb2", mode = "maximized", action = "unset"/.test(x)));
  // the user un-maximized it by hand meanwhile: back does not dispatch anything on it
  h.clientes[1].fullscreen = 0; await zoom.ir('0xbbb2'); h.clientes[1].fullscreen = 0; h.log.length = 0;
  await zoom.volver();
  assert.ok(!h.log.some((x) => /fullscreen/.test(x)));
  // back with nothing stored still focuses Paddock
  h.activa = '0xaaa1'; await zoom.volver(); assert.strictEqual(h.activa, '0xccc3');
});

test('zoom: back without the Paddock window falls back to the workspace; bad addresses and missing windows are refused', async () => {
  const h = hyprFalso({ clientes: CLIENTES.slice(0, 2), activa: '0xbbb2', ws: '2' });
  const { zoom } = zoomDe(h);
  await zoom.ir('0xaaa1'); await zoom.volver();
  assert.ok(h.log.includes('dispatch hl.dsp.focus({ workspace = 2 })'));
  for (const mal of ['0xaaa1"; evil', 'address:0x1', '', 'abc', '0XAAA1', undefined]) await assert.rejects(() => zoom.ir(mal), /Could not find that terminal/);
  await assert.rejects(() => zoom.ir('0xdead'), /Could not find that terminal/);
  assert.ok(DIRECCION.test('0x5581ab') && !DIRECCION.test('0x'));
  // Hyprland refuses to focus: no state left behind
  const h2 = hyprFalso({ clientes: CLIENTES }); const r = h2.run; h2.run = async (a) => (a[0] === 'dispatch' && /focus/.test(a[1]) ? 'error' : r(a));
  const z2 = zoomDe(h2); await assert.rejects(() => z2.zoom.ir('0xaaa1'), /did not change/); assert.ok(!fs.existsSync(z2.archivo));
});

// ---------------------------------------------------------------- the manager and the CLI
function montar({ hyprDisponible = true } = {}) {
  const proc = armarProc(PROCS), claude = tmp();
  escribirSesion(claude, sesion(111, { name: 'api' })); escribirSesion(claude, sesion(211, { status: 'waiting', waitingFor: 'permission' })); escribirSesion(claude, sesion(400, { status: 'waiting', waitingFor: 'a question' }));
  const h = hyprFalso({ clientes: CLIENTES, activa: '0xccc3', ws: '2' }); h.disponible = hyprDisponible;
  const externas = X.crearExternas({ dirClaude: claude, propios: () => [310], hypr: h, proc });
  const { zoom } = zoomDe(h);
  return { h, externas, manejador: crearManejador({ externas, zoom, hypr: h }) };
}

test('manager: jump by number, jump to the next that needs you (cycling), errors that explain themselves', async () => {
  const { h, externas, manejador } = montar();
  await externas.tick();
  let r = await manejador.peticion({ paddock: 1, cmd: 'externas', args: {} });
  assert.deepStrictEqual(r.datos.sesiones.map((x) => [x.n, x.nombre, x.estado, x.ws, x.ventana]), [[1, 'api', 'listo', 1, true], [2, 'proj211', 'necesita', 1, true], [3, 'proj400', 'necesita', null, false]]);
  r = await manejador.peticion({ paddock: 1, cmd: 'saltar', args: { n: 1 } });
  assert.strictEqual(r.ok, true); assert.strictEqual(h.activa, '0xaaa1'); assert.strictEqual(h.clientes[0].fullscreen, 1);
  r = await manejador.peticion({ paddock: 1, cmd: 'saltar', args: {} });               // no number: next that needs you (#2; #3 has no window)
  assert.strictEqual(r.datos.n, 2); assert.strictEqual(h.activa, '0xbbb2'); assert.strictEqual(h.clientes[0].fullscreen, 0);
  r = await manejador.peticion({ paddock: 1, cmd: 'saltar', args: {} });               // next is #3: no window
  assert.strictEqual(r.ok, false); assert.match(r.error, /Could not find the terminal window of "proj400"/);
  assert.match((await manejador.peticion({ paddock: 1, cmd: 'saltar', args: { n: 9 } })).error, /no outside session with that number/);
  assert.match((await manejador.peticion({ paddock: 1, cmd: 'saltar', args: { n: 0 } })).error, /whole number/);
  r = await manejador.peticion({ paddock: 1, cmd: 'volver', args: {} });
  assert.strictEqual(r.ok, true); assert.strictEqual(h.activa, '0xccc3'); assert.strictEqual(h.clientes[1].fullscreen, 0);
  assert.strictEqual((await manejador.saltarPorId('sid-111')).ok, true);               // click on a card (by session id)
  assert.strictEqual((await manejador.saltarPorId('0xaaa1')).ok, false);               // an address from the page is not an id
  assert.strictEqual(manejador.peticion({ paddock: 1, cmd: 'lista' }), null, 'other commands are not its business');
});

test('manager: without Hyprland the list works and jump / back say why they cannot', async () => {
  const { externas, manejador } = montar({ hyprDisponible: false });
  await externas.tick();
  const l = await manejador.peticion({ paddock: 1, cmd: 'externas' });
  assert.strictEqual(l.datos.hyprland, false); assert.strictEqual(l.datos.sesiones.length, 3); assert.ok(l.datos.sesiones.every((x) => !x.ventana));
  assert.match((await manejador.peticion({ paddock: 1, cmd: 'saltar', args: { n: 1 } })).error, /needs window control/);
  assert.match((await manejador.peticion({ paddock: 1, cmd: 'volver' })).error, /needs window control/);
});

test('paddock CLI: jump / back / outside parse and work from any terminal (no PADDOCK_SOCKET), over the default socket', async () => {
  assert.strictEqual(parsear(['jump', '2']).cmd, 'saltar'); assert.strictEqual(parsear(['back']).cmd, 'volver'); assert.strictEqual(parsear(['outside']).cmd, 'externas');
  const { h, externas, manejador } = montar();
  await externas.tick();
  const datos = tmp();
  const srv = await crearServidor({ ruta: rutaSocket(datos), alEvento: () => {}, alPeticion: (m) => manejador.peticion(m) });
  assert.ok(srv, 'socket server listening');
  const env = { PADDOCK_DATOS: datos };              // no PADDOCK_SOCKET, no PADDOCK_CONSOLA_ID: like a Hyprland key bind
  const correr = async (...argv) => { const o = [], er = []; const code = await ejecutar(argv, { env, salida: (t) => o.push(t), error: (t) => er.push(t) }); return { code, out: o.join('\n'), err: er.join('\n') }; };
  try {
    let r = await correr('outside');
    assert.strictEqual(r.code, 0); assert.match(r.out, /api\s+Ready\s+1/); assert.match(r.out, /Needs you · permission/); assert.match(r.out, /Needs you · question/);
    r = await correr('jump', '1'); assert.strictEqual(r.code, 0); assert.match(r.out, /Jumped to #1 api \(workspace 1\)/); assert.strictEqual(h.clientes[0].fullscreen, 1);
    r = await correr('jump'); assert.strictEqual(r.code, 0); assert.match(r.out, /#2/);
    r = await correr('jump', '3'); assert.strictEqual(r.code, 1); assert.match(r.err, /Could not find the terminal window/);
    r = await correr('jump', 'abc'); assert.strictEqual(r.code, 1); assert.match(r.err, /whole number/);
    r = await correr('back'); assert.strictEqual(r.code, 0); assert.match(r.out, /Back to Paddock/); assert.strictEqual(h.activa, '0xccc3');
    r = await correr('jump', '1', '--json'); assert.strictEqual(JSON.parse(r.out).nombre, 'api');
  } finally { srv.cerrar(); }
  // Paddock not running: a clear message, not a hang
  const sin = []; const code = await ejecutar(['back'], { env: { PADDOCK_DATOS: tmp() }, salida: () => {}, error: (t) => sin.push(t) });
  assert.strictEqual(code, 1); assert.match(sin.join(''), /not running/);
});

test('the other commands still need a Paddock console', async () => {
  const er = []; const code = await ejecutar(['list'], { env: { PADDOCK_DATOS: tmp() }, salida: () => {}, error: (t) => er.push(t) });
  assert.strictEqual(code, 1); assert.match(er.join(''), /not a Paddock console/);
});

test('armarLista: a session sent to the background is ONE card: the bg state, the window and place of the terminal it came from', () => {
  const proc = armarProc(PROCS);
  const inter = sesion(111, { name: 'Nox', parkedJobId: 'job1', status: 'idle' });
  const bg = sesion(400, { name: 'Nox', kind: 'bg', jobId: 'job1', status: 'waiting', waitingFor: 'permission' });
  const l = X.armarLista([inter, bg, sesion(211)], { propios: new Set([310]), clientes: CLIENTES, proc });
  assert.deepStrictEqual(l.map((x) => [x.id, x.estado]), [['sid-400', 'necesita'], ['sid-211', 'listo']]);   // ordered by the terminal's start
  assert.strictEqual(l[0].ventana.address, '0xaaa1');   // jumping goes to the terminal
  assert.strictEqual(l[0].pendId, 'sid-111');           // the board renames the old card in place
  // the bg session gone (or another job): the interactive card stays as it is
  assert.deepStrictEqual(X.armarLista([inter, sesion(211)], { propios: new Set([310]), clientes: CLIENTES, proc }).map((x) => x.id), ['sid-111', 'sid-211']);
  assert.deepStrictEqual(X.armarLista([inter, { ...bg, jobId: 'job2' }], { propios: new Set([310]), clientes: CLIENTES, proc }).map((x) => x.id), ['sid-111', 'sid-400']);
});
