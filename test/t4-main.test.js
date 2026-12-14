// T4 · `paddock` CLI against a fake socket, the bridge to the page, the socket server, the orchestrator briefing, loop goals,
// handoff temp files and the new tablero.json fields.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const { spawnSync } = require('child_process');
const { ejecutar, parsear, limpiarAnsi } = require('../main/paddock-cli');
const { crearPuente } = require('../main/puente');
const { crearServidor } = require('../main/servidor-hooks');
const { promptOrquestador } = require('../main/orquestador');
const { correrObjetivo } = require('../main/objetivo');
const { crearTraspasos } = require('../main/traspaso');
const T = require('../main/tablero');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-t4-'));

// A fake Paddock: a socket that answers every request with whatever `responder(msg)` says, and remembers the requests.
async function falso(responder) {
  const dir = tmp(), ruta = path.join(dir, 's.sock'), pedidos = [];
  const srv = net.createServer((s) => {
    let b = ''; s.setEncoding('utf8');
    s.on('data', (d) => { b += d; const i = b.indexOf('\n'); if (i < 0) return; const m = JSON.parse(b.slice(0, i)); b = ''; pedidos.push(m); Promise.resolve(responder(m)).then((r) => s.end(JSON.stringify(r) + '\n')); });
  });
  await new Promise((ok) => srv.listen(ruta, ok));
  return { ruta, pedidos, cerrar: () => { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}
async function correr(argv, srv, extra = {}) {
  const sal = [], err = [];
  const codigo = await ejecutar(argv, { env: { PADDOCK_SOCKET: srv ? srv.ruta : '/no/existe.sock', PADDOCK_CONSOLA_ID: '7', ...extra.env }, salida: (t) => sal.push(t), error: (t) => err.push(t), cwd: extra.cwd });
  return { codigo, salida: sal.join('\n'), error: err.join('\n') };
}

test('paddock: parser accepts English and Spanish names, options and "--" for text starting with a dash', () => {
  assert.strictEqual(parsear(['lista']).cmd, 'lista');
  assert.strictEqual(parsear(['list']).cmd, 'lista');
  const p = parsear(['read', '@Kira', '--lines', '30']);
  assert.deepStrictEqual([p.cmd, p.pos, p.opc.lineas], ['leer', ['@Kira'], '30']);
  assert.strictEqual(parsear(['leer', '@Kira', '--lineas=12']).opc.lineas, '12');
  assert.deepStrictEqual(parsear(['send', '@Kira', '--', '-fix', 'it']).pos, ['@Kira', '-fix', 'it']);
  assert.match(parsear(['read', '--bogus']).error, /Unknown option/);
  assert.match(parsear(['read', '--lines']).error, /needs a value/);
  assert.strictEqual(parsear(['nope']).cmd, null);
});

test('paddock: limpiarAnsi removes colors, cursor moves, titles and carriage returns', () => {
  assert.strictEqual(limpiarAnsi('\x1b[31mred\x1b[0m \x1b[2K\x1b[1;5Hok\x1b]0;title\x07 end\r'), 'red ok end');
});

test('paddock list: asks the app as the caller console and prints a table (or JSON)', async () => {
  const f = await falso(() => ({ ok: true, datos: { consolas: [
    { nombre: 'Kira', estado: 'trabajando', agente: 'Claude Code', carpeta: '/home/x/web', equipo: 'Frontend' },
    { nombre: 'Vex', estado: 'necesita', agente: 'Shell', carpeta: '/tmp', equipo: '' }] } }));
  try {
    const r = await correr(['list'], f);
    assert.strictEqual(r.codigo, 0);
    assert.deepStrictEqual(f.pedidos[0], { paddock: 1, c: 7, cmd: 'lista', args: {} });
    const l = r.salida.split('\n');
    assert.match(l[0], /^NAME\s+STATE\s+AGENT\s+FOLDER\s+TEAM$/);
    assert.match(l[1], /^Kira\s+Working\s+Claude Code\s+\/home\/x\/web\s+Frontend$/);
    assert.match(l[2], /^Vex\s+Needs you\s+Shell\s+\/tmp\s+-$/);
    const j = await correr(['lista', '--json'], f);
    assert.strictEqual(JSON.parse(j.salida).consolas.length, 2);
  } finally { f.cerrar(); }
});

test('paddock list: nothing connected explains what to do', async () => {
  const f = await falso(() => ({ ok: true, datos: { consolas: [] } }));
  try { assert.match((await correr(['lista'], f)).salida, /No consoles are connected.*Connect/); } finally { f.cerrar(); }
});

test('paddock send: joins the words, reports each result, and fails with a clear permission error', async () => {
  const f = await falso((m) => (m.args.destino === '@Zed'
    ? { ok: false, error: 'Permission denied: Atlas is not connected to Zed. Press Connect on the header of Atlas and pick Zed.' }
    : { ok: true, datos: { resultados: [{ nombre: 'Kira', resultado: 'enviada' }, { nombre: 'Vex', resultado: 'en cola' }, { nombre: 'Nox', resultado: 'sin permiso' }] } }));
  try {
    const ok = await correr(['send', '@Frontend', 'run', 'the tests'], f);
    assert.strictEqual(ok.codigo, 0);
    assert.deepStrictEqual(f.pedidos[0].args, { destino: '@Frontend', texto: 'run the tests' });
    assert.match(ok.salida, /Sent to Kira/); assert.match(ok.salida, /Queued .* for Vex/); assert.match(ok.salida, /Not connected, skipped: Nox/);
    const mal = await correr(['enviar', '@Zed', 'hola'], f);
    assert.strictEqual(mal.codigo, 1);
    assert.match(mal.error, /^paddock: Permission denied: Atlas is not connected to Zed/);
    assert.match((await correr(['send', '@Kira'], f)).error, /usage: paddock send/);
  } finally { f.cerrar(); }
});

test('paddock read: passes --lines, prints clean text without ANSI and validates the number', async () => {
  const f = await falso(() => ({ ok: true, datos: { nombre: 'Kira', estado: 'listo', lineas: ['\x1b[32m$ npm test\x1b[0m', 'ok  3 passed\r', '', ''] } }));
  try {
    const r = await correr(['read', '@Kira', '--lines', '30'], f);
    assert.strictEqual(f.pedidos[0].args.lineas, 30);
    assert.strictEqual(r.salida, '$ npm test\nok  3 passed');
    await correr(['leer', '@Kira'], f);
    assert.strictEqual(f.pedidos[1].args.lineas, undefined);          // the app applies its default (60)
    assert.match((await correr(['read', '@Kira', '--lines', '9999'], f)).error, /between 1 and 500/);
  } finally { f.cerrar(); }
});

test('paddock create: resolves the folder against the caller cwd and prints the new console', async () => {
  const f = await falso((m) => ({ ok: true, datos: { nombre: m.args.nombre || 'Ivo', agente: 'Claude Code', carpeta: m.args.carpeta } }));
  try {
    const r = await correr(['create', 'claude', '--folder', 'sub/dir', '--name', 'Tester'], f, { cwd: '/work/proj' });
    assert.deepStrictEqual(f.pedidos[0].args, { agente: 'claude', carpeta: '/work/proj/sub/dir', nombre: 'Tester' });
    assert.match(r.salida, /Created Tester \(Claude Code\) in \/work\/proj\/sub\/dir/);
    await correr(['crear', 'shell'], f, { cwd: '/work/proj' });
    assert.strictEqual(f.pedidos[1].args.carpeta, '/work/proj');
  } finally { f.cerrar(); }
});

test('paddock wait: exit code 0 Ready, 2 Needs you, 3 timeout; the timeout is passed on', async () => {
  const estados = { A: { estado: 'listo' }, B: { estado: 'necesita', mensaje: 'Allow Bash?' }, C: { estado: 'timeout', actual: 'trabajando' } };
  const f = await falso((m) => ({ ok: true, datos: { nombre: m.args.destino.slice(1), ...estados[m.args.destino.slice(1)] } }));
  try {
    const a = await correr(['wait', '@A', '--timeout', '30'], f);
    assert.strictEqual(a.codigo, 0); assert.strictEqual(f.pedidos[0].args.timeout, 30); assert.match(a.salida, /A is Ready/);
    const b = await correr(['esperar', '@B'], f); assert.strictEqual(b.codigo, 2); assert.match(b.salida, /B needs you: Allow Bash\?/);
    assert.strictEqual(f.pedidos[1].args.timeout, 600);
    const c = await correr(['wait', '@C'], f); assert.strictEqual(c.codigo, 3); assert.match(c.salida, /Timed out: C is still Working/);
    assert.match((await correr(['wait', '@A', '--timeout', '0'], f)).error, /between 1 and 3600/);
  } finally { f.cerrar(); }
});

test('paddock: outside a Paddock console, or with the app closed, the error is clear', async () => {
  const msgs = [];
  assert.strictEqual(await ejecutar(['list'], { env: {}, salida: () => {}, error: (t) => msgs.push(t) }), 1);
  assert.match(msgs[0], /not a Paddock console/);
  const r = await correr(['list'], null);
  assert.strictEqual(r.codigo, 1); assert.match(r.error, /Paddock is not running/);
  assert.strictEqual((await correr(['bogus'], null)).codigo, 1);
  assert.match((await correr(['--help'], null)).salida, /paddock send @name\|@team/);
});

test('bin/paddock launcher runs the CLI with PADDOCK_EXE (the Electron node in the real app)', async () => {
  const f = await falso(() => ({ ok: true, datos: { consolas: [{ nombre: 'Kira', estado: 'listo', agente: 'Shell', carpeta: '/x', equipo: '' }] } }));
  try {
    const r = await new Promise((ok) => require('child_process').execFile('sh', [path.join(__dirname, '..', 'bin', 'paddock'), 'list'],
      { env: { PATH: process.env.PATH, PADDOCK_EXE: process.execPath, PADDOCK_SOCKET: f.ruta, PADDOCK_CONSOLA_ID: '3' } }, (e, so, se) => ok({ code: e ? e.code : 0, so, se })));
    assert.strictEqual(r.code, 0, r.se); assert.match(r.so, /Kira\s+Ready/);
    assert.strictEqual(f.pedidos[0].c, 3);
  } finally { f.cerrar(); }
});

// ---------- bridge + socket server ----------
test('puente: validates requests, delivers them to the page and returns its answer', async () => {
  const enviados = [];
  const p = crearPuente({ enviarAPagina: (canal, id, req) => { enviados.push({ canal, id, req }); return true; }, esCarpeta: (c) => c === '/ok' });
  assert.match((await p.pedir({ c: 'x', cmd: 'lista' })).error, /Missing console id/);
  assert.match((await p.pedir({ c: 1, cmd: 'rm -rf' })).error, /Unknown command/);
  assert.match((await p.pedir({ c: 1, cmd: 'enviar', args: { texto: 'x'.repeat(30000) } })).error, /too long/);
  assert.match((await p.pedir({ c: 1, cmd: 'crear', args: { agente: 'shell', carpeta: '/nope' } })).error, /Folder not found/);
  const espera = p.pedir({ c: 4, cmd: 'enviar', args: { destino: '@A', texto: 'hola' } });
  assert.strictEqual(enviados.length, 1);
  assert.deepStrictEqual(enviados[0].req, { c: 4, cmd: 'enviar', args: { destino: '@A', texto: 'hola' } });
  assert.strictEqual(p.responder(enviados[0].id, { ok: true, datos: { resultados: [] } }), true);
  assert.deepStrictEqual(await espera, { ok: true, datos: { resultados: [] } });
  assert.strictEqual(p.responder(999, { ok: true }), false);
  // no window → clear error; reload → pending requests fail
  const sin = crearPuente({ enviarAPagina: () => false });
  assert.match((await sin.pedir({ c: 1, cmd: 'lista' })).error, /window is not available/);
  const q = p.pedir({ c: 1, cmd: 'lista' }); p.cancelarTodo('reloaded');
  assert.deepStrictEqual(await q, { ok: false, error: 'reloaded' });
});

test('puente: dictate --send without a console id needs the user once per target and session; consoles keep the Connect rules', async () => {
  const preguntas = []; let responde = true;
  const p = crearPuente({ enviarAPagina: (canal, id, req) => { setImmediate(() => p.responder(id, { ok: true, datos: {} })); return true; }, confirmarExterno: async (d) => { preguntas.push(d); return responde; } });
  const dic = (args, c = 0) => p.pedir({ paddock: 1, c, cmd: 'dictar', args });
  assert.strictEqual((await dic({ texto: 'hi' })).ok, true);                         // order bar only: no question
  assert.strictEqual((await dic({ texto: 'hi', destino: '@Kira' }, 4)).ok, true);   // from a console: the page applies Connect
  assert.deepStrictEqual(preguntas, []);
  assert.strictEqual((await dic({ texto: 'hi', destino: '@Kira' })).ok, true);
  assert.strictEqual((await dic({ texto: 'again', destino: 'kira' })).ok, true);     // remembered (case and @ do not matter)
  assert.deepStrictEqual(preguntas, ['Kira']);
  assert.strictEqual((await dic({ texto: 'hi', destino: '@Other' })).ok, true);
  assert.strictEqual((await dic({ texto: 'hi', enfocada: true })).ok, true);
  assert.deepStrictEqual(preguntas, ['Kira', 'Other', '']);
  responde = false;
  const no = await dic({ texto: 'hi', destino: '@Third' });
  assert.strictEqual(no.ok, false); assert.match(no.error, /did not approve/);
  assert.strictEqual(preguntas.length, 4);                                            // a denial is not remembered
  assert.strictEqual((await p.pedir({ paddock: 1, c: 0, cmd: 'tecla', args: { accion: 'new' } })).ok, true);
});

test('puente: a request the page never answers times out', async () => {
  let disparo = null;
  const p = crearPuente({ enviarAPagina: () => true, setT: (fn) => { disparo = fn; return 1; }, clearT: () => {} });
  const r = p.pedir({ c: 1, cmd: 'lista' }); disparo();
  assert.match((await r).error, /did not answer in time/);
});

test('socket server: hook lines keep working and paddock requests get one JSON answer on the same connection', async () => {
  const dir = tmp(), ruta = path.join(dir, 'l.sock'), eventos = [];
  const srv = await crearServidor({ ruta, alEvento: (e) => eventos.push(e), alPeticion: async (m) => ({ ok: true, datos: { eco: m.cmd, c: m.c } }) });
  try {
    await new Promise((ok) => { const s = net.connect(ruta, () => s.end(JSON.stringify({ c: 2, p: { hook_event_name: 'Stop', session_id: 's-1' } }) + '\n', ok)); });
    await new Promise((ok) => setTimeout(ok, 80));
    assert.strictEqual(eventos.length, 1); assert.strictEqual(eventos[0].estado, 'listo');
    const r = await require('../main/paddock-cli').pedir(ruta, { c: 5, cmd: 'lista', args: {} });
    assert.deepStrictEqual(r, { ok: true, datos: { eco: 'lista', c: 5 } });
    assert.strictEqual(eventos.length, 1);                             // a request is not an event
  } finally { srv.cerrar(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('orchestrator briefing names the paddock commands and the connected consoles (and cleans odd names)', () => {
  const t = promptOrquestador({ nombre: 'Atlas', conectadas: [{ nombre: 'Kira', agente: 'Claude Code' }, { nombre: 'Bru\nno', agente: 'Shell' }] });
  for (const c of ['paddock list', 'paddock send', 'paddock read', 'paddock create', 'paddock wait']) assert.ok(t.includes(c), c);
  assert.match(t, /- @Kira \(Claude Code\)/); assert.match(t, /- @Bru no \(Shell\)/);
  assert.match(promptOrquestador({ nombre: 'Atlas', conectadas: [] }), /No console is connected yet/);
  assert.doesNotThrow(() => promptOrquestador({ conectadas: 'mal' }));
});

test('loop goal: runs a shell command in the folder; exit 0 / non-zero / invalid / time limit', async () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, 'marca.txt'), 'x');
  assert.strictEqual((await correrObjetivo({ cwd: d, comando: 'test -f marca.txt' })).codigo, 0);
  assert.strictEqual((await correrObjetivo({ cwd: d, comando: 'test -f otra.txt' })).codigo, 1);
  const s = await correrObjetivo({ cwd: d, comando: 'echo hola; exit 3' });
  assert.strictEqual(s.codigo, 3); assert.match(s.salida, /hola/);
  assert.strictEqual((await correrObjetivo({ cwd: d, comando: '   ' })).codigo, -1);
  const t0 = Date.now();
  assert.strictEqual((await correrObjetivo({ cwd: d, comando: 'sleep 20', timeoutMs: 150 })).codigo, -2);
  assert.ok(Date.now() - t0 < 3000);
  fs.rmSync(d, { recursive: true, force: true });
});

test('handoff files: only paths the app issued can be read or deleted', () => {
  const base = tmp(), t = crearTraspasos({ tmp: base });
  const r = t.nuevo();
  assert.ok(r.startsWith(base) && r.endsWith('handoff.md'));
  assert.strictEqual(t.existe(r), false);                              // not written yet
  fs.writeFileSync(r, '# Goal\nship it');
  assert.strictEqual(t.existe(r), true);
  assert.strictEqual(t.leer(r), '# Goal\nship it');
  assert.throws(() => t.leer('/etc/passwd'), /Unknown handoff file/);
  assert.strictEqual(t.existe('/etc/passwd'), false);
  assert.strictEqual(t.borrar('/etc/passwd'), false);
  assert.strictEqual(t.borrar(r), true); assert.ok(!fs.existsSync(r));
  assert.strictEqual(t.cantidad(), 0);
  fs.rmSync(base, { recursive: true, force: true });
});

test('tablero.json: orchestrator connections and loops are validated and loops are capped', () => {
  const t = T.limpiarTablero({
    consolas: [{ id: 1, agente: 'claude', orq: true, conectadas: [2, 3, 1, 99, 2] }, { id: 2, agente: 'shell', conectadas: [1] }, { id: 3, agente: 'shell' }],
    loops: [
      { id: 1, consola: 2, instruccion: ' run tests ', disparador: { tipo: 'cada', minutos: 5 }, tope: 999, vueltas: 3, objetivo: ' npm test ' },
      { id: 2, consola: 3, instruccion: 'x', disparador: { tipo: 'salida', patron: 'a' } },          // pattern too short
      { id: 3, consola: 77, instruccion: 'x', disparador: { tipo: 'idle' } },                          // console does not exist
      { id: 4, consola: 3, instruccion: 'go', disparador: { tipo: 'idle' } },                          // no cap given → default 5
    ] });
  assert.deepStrictEqual(t.consolas[0].conectadas, [2, 3]);
  assert.strictEqual(t.consolas[1].orq, undefined); assert.strictEqual(t.consolas[1].conectadas, undefined);
  assert.deepStrictEqual(t.loops.map((l) => [l.id, l.tope, l.vueltas]), [[1, 50, 3], [4, 5, 0]]);
  assert.strictEqual(t.loops[0].instruccion, 'run tests'); assert.strictEqual(t.loops[0].objetivo, 'npm test');
  const d = tmp(); T.guardarTablero(d, t);
  assert.deepStrictEqual(T.leerTablero(d).loops, t.loops);
  fs.rmSync(d, { recursive: true, force: true });
});
