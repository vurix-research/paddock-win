// T11 · `paddock key …` (Hyprland binds): CLI exit codes (0 handled / 1 not handled / 2 Paddock not running), the bridge to the page,
// and closing the REAL terminal window of an outside card (Hyprland is fake: nothing real is ever closed or moved).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const { ejecutar } = require('../main/paddock-cli');
const { crearPuente } = require('../main/puente');
const X = require('../main/externas');
const { crearManejador } = require('../main/externas-cli');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-t11-'));

// A fake Paddock: a socket that answers every request with `responder(msg)` and remembers the requests.
async function falso(responder) {
  const dir = tmp(), ruta = path.join(dir, 's.sock'), pedidos = [];
  const srv = net.createServer((s) => {
    let b = ''; s.setEncoding('utf8');
    s.on('data', (d) => { b += d; const i = b.indexOf('\n'); if (i < 0) return; const m = JSON.parse(b.slice(0, i)); b = ''; pedidos.push(m); Promise.resolve(responder(m)).then((r) => s.end(JSON.stringify(r) + '\n')); });
  });
  await new Promise((ok) => srv.listen(ruta, ok));
  return { ruta, pedidos, cerrar: () => { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}
async function correr(argv, env) {
  const sal = [], err = [];
  const codigo = await ejecutar(argv, { env, salida: (t) => sal.push(t), error: (t) => err.push(t) });
  return { codigo, sal: sal.join('\n'), err: err.join('\n') };
}

test('paddock key: every command sends its action to the running app and exits 0 when handled (no console id needed)', async () => {
  const srv = await falso(() => ({ ok: true, datos: {} }));
  try {
    const casos = [
      [['key', 'focus', 'left'], { accion: 'focus', dir: 'left' }], [['key', 'focus', 'right'], { accion: 'focus', dir: 'right' }],
      [['key', 'focus', 'up'], { accion: 'focus', dir: 'up' }], [['key', 'focus', 'down'], { accion: 'focus', dir: 'down' }],
      [['key', 'move', 'left'], { accion: 'move', dir: 'left' }], [['key', 'move', 'down'], { accion: 'move', dir: 'down' }],
      [['key', 'close'], { accion: 'close' }], [['key', 'full'], { accion: 'full' }], [['key', 'new'], { accion: 'new' }], [['key', 'jump'], { accion: 'jump' }],
    ];
    for (const [argv, args] of casos) {
      const r = await correr(argv, { PADDOCK_SOCKET: srv.ruta });          // no PADDOCK_CONSOLA_ID: works from any terminal
      assert.strictEqual(r.codigo, 0, argv.join(' '));
      const m = srv.pedidos[srv.pedidos.length - 1];
      assert.strictEqual(m.cmd, 'tecla'); assert.deepStrictEqual(m.args, args); assert.strictEqual(m.c, 0);
    }
    assert.strictEqual(srv.pedidos.length, casos.length);
  } finally { srv.cerrar(); }
});

test('paddock key: exit 1 when the app did not handle it (nothing focused, no card there, not an outside card)', async () => {
  const srv = await falso(() => ({ ok: false, error: 'No card is focused.' }));
  try {
    for (const argv of [['key', 'close'], ['key', 'move', 'up'], ['key', 'focus', 'left'], ['key', 'full'], ['key', 'jump']]) {
      const r = await correr(argv, { PADDOCK_SOCKET: srv.ruta });
      assert.strictEqual(r.codigo, 1, argv.join(' ')); assert.match(r.err, /No card is focused/);
    }
  } finally { srv.cerrar(); }
});

test('paddock key: exit 2 when Paddock is not running (no socket in the data folder, or a dead socket), exit 1 on wrong usage', async () => {
  let r = await correr(['key', 'close'], { PADDOCK_DATOS: tmp() });
  assert.strictEqual(r.codigo, 2); assert.match(r.err, /not running/);
  r = await correr(['key', 'focus', 'left'], { PADDOCK_SOCKET: path.join(tmp(), 'muerto.sock') });
  assert.strictEqual(r.codigo, 2);
  for (const argv of [['key'], ['key', 'dance'], ['key', 'focus'], ['key', 'focus', 'sideways'], ['key', 'move'], ['key', 'close', 'now'], ['key', 'focus', 'left', 'x']]) {
    r = await correr(argv, { PADDOCK_SOCKET: '/x' });
    assert.strictEqual(r.codigo, 1, argv.join(' ')); assert.match(r.err, /paddock key/);
  }
});

test('paddock key: help documents the commands and the exit codes', async () => {
  const r = await correr(['--help'], {});
  for (const t of ['paddock key focus', 'paddock key move', 'paddock key close', 'paddock key full', 'paddock key new', 'paddock key jump', '1 NOT handled', '2 Paddock is not running']) assert.ok(r.sal.includes(t), t);
});

test('bridge: `tecla` is forwarded to the page without a console id and the page answer comes back as is', async () => {
  const visto = [];
  const puente = crearPuente({ enviarAPagina: (canal, id, req) => { visto.push([canal, req]); setImmediate(() => puente.responder(id, req.args.accion === 'close' ? { ok: false, error: 'No card is focused.' } : { ok: true, datos: {} })); return true; } });
  assert.deepStrictEqual(await puente.pedir({ paddock: 1, c: 0, cmd: 'tecla', args: { accion: 'full' } }), { ok: true, datos: {} });
  assert.strictEqual((await puente.pedir({ paddock: 1, c: 0, cmd: 'tecla', args: { accion: 'close' } })).ok, false);
  assert.strictEqual(visto[0][0], 'paddock:peticion'); assert.strictEqual(visto[0][1].cmd, 'tecla');
  assert.match((await crearPuente({ enviarAPagina: () => false }).pedir({ paddock: 1, cmd: 'tecla', args: { accion: 'new' } })).error, /not available/);
});

// ---------------------------------------------------------------- closing the real terminal window
function armarProc(procs) {
  const dir = tmp();
  for (const p of procs) {
    fs.mkdirSync(path.join(dir, String(p.pid)));
    const campos = ['S', p.ppid, ...Array(17).fill(0), p.inicio, 0];
    fs.writeFileSync(path.join(dir, String(p.pid), 'stat'), `${p.pid} (x) ${campos.join(' ')}\n`);
  }
  return dir;
}
function montar({ clientes, disponible = true } = {}) {
  const proc = armarProc([{ pid: 100, ppid: 1, inicio: 1000 }, { pid: 110, ppid: 100, inicio: 1010 }, { pid: 111, ppid: 110, inicio: 1110 }, { pid: 200, ppid: 1, inicio: 2000 }, { pid: 211, ppid: 200, inicio: 2110 }]);
  const claude = tmp(); fs.mkdirSync(path.join(claude, 'sessions'));
  for (const pid of [111, 211]) fs.writeFileSync(path.join(claude, 'sessions', `${pid}.json`), JSON.stringify({ pid, procStart: String(pid * 10), sessionId: `sid-${pid}`, cwd: `/w/p${pid}`, name: `s${pid}`, kind: 'interactive', status: 'idle' }));
  const e = { clientes: clientes || [
    { address: '0xaaa1', pid: 100, class: 'Alacritty', workspace: { id: 1, name: '1' }, fullscreen: 0 },
    { address: '0xbbb2', pid: 200, class: 'Alacritty', workspace: { id: 1, name: '1' }, fullscreen: 0 }], log: [], disponible };
  e.run = async (a) => { e.log.push(a.join(' ')); if (a[0] === 'clients') return JSON.stringify(e.clientes); if (a[0] === 'dispatch') return 'ok'; return ''; };
  const externas = X.crearExternas({ dirClaude: claude, hypr: e, proc });
  return { e, externas, manejador: crearManejador({ externas, zoom: {}, hypr: e, proc }) };
}
const cierres = (e) => e.log.filter((l) => /window\.close/.test(l));

test('close outside window: Hyprland gets hl.dsp.window.close for the window that holds the session pid chain, by session id', async () => {
  const { e, externas, manejador } = montar();
  await externas.tick();
  const r = await manejador.cerrarPorId('sid-211');
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(cierres(e), ['dispatch hl.dsp.window.close({ window = "address:0xbbb2" })']);
  assert.strictEqual(cierres(e).length, 1, 'only that window');
});

test('close outside window: refuses an address, an unknown or gone session, a window that is not there, and a missing Hyprland', async () => {
  const m = montar();
  await m.externas.tick();
  assert.strictEqual((await m.manejador.cerrarPorId('0xaaa1')).ok, false, 'an address from the page is not an id');
  assert.match((await m.manejador.cerrarPorId('nope')).error, /gone/);
  assert.strictEqual((await m.manejador.cerrarPorId(42)).ok, false);
  m.e.clientes = m.e.clientes.filter((c) => c.pid !== 200);                    // its window disappeared before the click
  assert.match((await m.manejador.cerrarPorId('sid-211')).error, /Could not find the terminal window/);
  assert.strictEqual(cierres(m.e).length, 0, 'nothing was closed');
  const sin = montar({ disponible: false }); await sin.externas.tick();
  assert.match((await sin.manejador.cerrarPorId('sid-111')).error, /needs window control/); assert.strictEqual(cierres(sin.e).length, 0);
});

test('close outside window: a window that does not hold the session (pid reused / chain broken) is never closed', async () => {
  const m = montar();
  await m.externas.tick();
  m.e.clientes = [{ address: '0xzzz9', pid: 999, class: 'Alacritty', workspace: { id: 1, name: '1' }, fullscreen: 0 }];   // other window
  assert.strictEqual((await m.manejador.cerrarPorId('sid-111')).ok, false);
  assert.strictEqual(cierres(m.e).length, 0);
});
