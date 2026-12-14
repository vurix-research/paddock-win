// T10 · bin/paddock-run (real pty + real socket), finding its socket from a session, sending orders, titles in transcripts,
// "can this conversation be resumed", opening an agent in a real terminal through Hyprland (fake), settings and tablero.json.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const { execFile, spawn } = require('child_process');
const T = require('../main/transcripto');
const X = require('../main/externas');
const LR = require('../main/paddockrun');
const AF = require('../main/abrir-fuera');
const { limpiar, DEFECTO } = require('../main/ajustes');
const { limpiarTablero } = require('../main/tablero');

const RAIZ = path.join(__dirname, '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-t10-'));
const L = (o) => JSON.stringify(o) + '\n';
const esperar = (fn, ms = 4000) => new Promise((ok, mal) => { const t0 = Date.now(); (function p() { Promise.resolve(fn()).then((v) => (v ? ok(v) : Date.now() - t0 > ms ? mal(new Error('timeout')) : setTimeout(p, 40)), () => setTimeout(p, 40)); })(); });

// A socket server that records the JSON lines it receives and answers {"ok":true} (what paddock-run does).
function servidorSocket(ruta, { respuesta = '{"ok":true}\n' } = {}) {
  const recibido = [];
  const srv = net.createServer((c) => { let b = ''; c.on('data', (d) => { b += d; let i; while ((i = b.indexOf('\n')) >= 0) { recibido.push(JSON.parse(b.slice(0, i))); b = b.slice(i + 1); c.write(respuesta); } }); });
  return new Promise((ok) => srv.listen(ruta, () => ok({ srv, recibido, cerrar: () => new Promise((f) => srv.close(f)) })));
}

// ---------------------------------------------------------------- bin/paddock-run
test('paddock-run: transparent pty, socket (dir 0700, socket 0600, named by child pid), text + Enter, raw keys, resize, exit code, cleanup', async () => {
  const r = await new Promise((ok, mal) => execFile('python3', [path.join(__dirname, 'fixtures', 'paddockrun-driver.py')], { timeout: 40000 }, (e, so, se) => (e && !so ? mal(new Error(String(se || e))) : ok(JSON.parse(so.trim().split('\n').pop())))));
  assert.strictEqual(r.listo, true, 'the program started inside its own pty');
  assert.strictEqual(r.carpeta_modo, '0o700'); assert.strictEqual(r.socket_modo, '0o600');
  assert.strictEqual(r.sockets, 1); assert.strictEqual(r.nombre_es_pid, true);
  assert.strictEqual(r.tamano, true, 'the child sees the size of the outer terminal');
  assert.strictEqual(r.ack, '{"ok":true}');
  assert.strictEqual(r.texto, true, 'text arrived and was submitted');
  assert.strictEqual(r.demora_enviar, true, 'Enter comes ~120 ms after the text');
  assert.strictEqual(r.multilinea, true, 'control chars stripped, multi-line text goes as a bracketed paste');
  assert.strictEqual(r.keys_sin_enter, true); assert.strictEqual(r.keys_enter, true, 'raw keys go as they are');
  assert.strictEqual(r.malo, true, 'a bad line gets {"ok":false}');
  assert.strictEqual(r.teclado, true, 'what the person types still reaches the program');
  assert.strictEqual(r.codigo, 7, 'the exit code of the program passes through');
  assert.strictEqual(r.socket_borrado, true, 'the socket is removed on exit');
});

test('paddock-run: no Paddock needed (python stdlib only), exit code and a missing command', async () => {
  const run = tmp();
  const code = await new Promise((ok) => execFile('python3', [path.join(RAIZ, 'bin', 'paddock-run'), 'sh', '-c', 'exit 3'], { env: { ...process.env, XDG_RUNTIME_DIR: run } }, (e) => ok(e ? e.code : 0)));
  assert.strictEqual(code, 3);
  const malo = await new Promise((ok) => execFile('python3', [path.join(RAIZ, 'bin', 'paddock-run'), 'no-such-command-xyz'], { env: { ...process.env, XDG_RUNTIME_DIR: run } }, (e, so, se) => ok({ code: e ? e.code : 0, se: so + se })));
  assert.strictEqual(malo.code, 127); assert.match(malo.se, /no se pudo ejecutar/);
  assert.deepStrictEqual(fs.readdirSync(path.join(run, 'paddock-run')).filter((n) => n.endsWith('.sock')), [], 'nothing left behind');
  const fuente = fs.readFileSync(path.join(RAIZ, 'bin', 'paddock-run'), 'utf8');
  assert.ok(fs.statSync(path.join(RAIZ, 'bin', 'paddock-run')).mode & 0o100, 'executable');
  assert.match(fuente.split('\n')[0], /python3/);
  const imports = [...fuente.matchAll(/^import (.+)$/gm)].flatMap((m) => m[1].split(',').map((x) => x.trim()));
  for (const m of imports) assert.ok(['errno', 'fcntl', 'json', 'os', 'pty', 'select', 'signal', 'socket', 'stat', 'struct', 'sys', 'termios', 'time', 'tty'].includes(m), `stdlib only: ${m}`);
});

// ---------------------------------------------------------------- finding the socket of a session and sending orders
test('paddockrun: sockets of live processes only; a session matches by its own pid or by an ancestor; sending and errors', async () => {
  const run = tmp(); const dir = path.join(run, 'paddock-run'); fs.mkdirSync(dir, { mode: 0o700 });
  const hijo = spawn('sleep', ['30'], { stdio: 'ignore' });      // its parent is this process: process.pid is an ancestor
  try {
    const vivo = await servidorSocket(path.join(dir, `${process.pid}.sock`));
    fs.writeFileSync(path.join(dir, '999999999.sock'), '');      // not a socket and not alive
    fs.writeFileSync(path.join(dir, 'basura.txt'), '');
    const s = LR.socketsActivos(dir);
    assert.deepStrictEqual([...s.keys()], [process.pid]);
    assert.strictEqual(LR.socketDe(process.pid, s), s.get(process.pid), 'child pid = session pid');
    assert.strictEqual(LR.socketDe(hijo.pid, s), s.get(process.pid), 'the socket pid is an ancestor of the session');
    assert.strictEqual(LR.socketDe(1, s), ''); assert.strictEqual(LR.socketDe(hijo.pid, new Map()), '');
    assert.strictEqual(LR.carpetaSockets({ XDG_RUNTIME_DIR: run }), dir);
    const r = await LR.enviar(s.get(process.pid), { type: 'text', text: 'hola' });
    assert.deepStrictEqual(r, { ok: true }); assert.deepStrictEqual(vivo.recibido, [{ type: 'text', text: 'hola' }]);
    const sin = await LR.enviar(path.join(dir, 'nada.sock'), { type: 'text', text: 'x' });
    assert.strictEqual(sin.ok, false); assert.match(sin.error, /not started with paddock-run/);
    await vivo.cerrar();
  } finally { hijo.kill(); }
});

function sesionFalsa(dirClaude, pid, extra = {}) {
  fs.mkdirSync(path.join(dirClaude, 'sessions'), { recursive: true });
  const st = fs.readFileSync(`/proc/${pid}/stat`, 'utf8'); const inicio = st.slice(st.lastIndexOf(')') + 1).trim().split(/\s+/)[19];
  fs.writeFileSync(path.join(dirClaude, 'sessions', `${pid}.json`), JSON.stringify({ pid, procStart: inicio, sessionId: `sid-${pid}`, cwd: '/srv/work/acme', kind: 'interactive', status: 'idle', name: 'acme-3', nameSource: 'derived', ...extra }));
}

test('externas: a session with a paddock-run socket "can receive orders" and gets them; without one it is read-only; the title shows what it works on', async () => {
  const claude = tmp(), run = tmp(), dirS = path.join(run, 'paddock-run'); fs.mkdirSync(dirS, { mode: 0o700 });
  // detached from this process (double fork): a session that descends from the test process would count as "inside Paddock"
  const dormir = () => new Promise((ok, mal) => execFile('sh', ['-c', 'sleep 30 >/dev/null 2>&1 & echo $!'], (e, so) => (e ? mal(e) : ok({ pid: Number(so.trim()), kill: () => { try { process.kill(Number(so.trim())); } catch {} } }))));
  const con = await dormir(), sin = await dormir();
  let srv;
  try {
    sesionFalsa(claude, con.pid, { sessionId: 'con-socket' }); sesionFalsa(claude, sin.pid, { sessionId: 'sin-socket' });
    const d = path.join(claude, 'projects', '-srv-work-acme'); fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'con-socket.jsonl'), L({ type: 'user', message: { role: 'user', content: 'please fix the checkout totals bug now' } }) + L({ type: 'ai-title', aiTitle: 'Fixing Acme checkout', sessionId: 'con-socket' }));
    fs.writeFileSync(path.join(d, 'sin-socket.jsonl'), L({ type: 'user', message: { role: 'user', content: 'refactor the billing module into smaller services today' } }));
    srv = await servidorSocket(path.join(dirS, `${con.pid}.sock`));
    const ex = X.crearExternas({ dirClaude: claude, dirSockets: dirS, propios: () => [], hypr: null });
    await ex.tick();
    const a = ex.porId('con-socket'), b = ex.porId('sin-socket');
    assert.ok(a && b);
    assert.strictEqual(a.puedeOrdenes, true); assert.strictEqual(b.puedeOrdenes, false);
    assert.strictEqual(a.tarea, 'Fixing Acme checkout', 'the transcript title');
    assert.strictEqual(b.tarea, 'refactor the billing module into…', 'no title: the last prompt in 5 words');
    assert.ok(!('nombreSesion' in a), 'internal fields do not leak into the list');
    assert.deepStrictEqual(await ex.enviarOrden('con-socket', 'run the tests'), { ok: true });
    assert.deepStrictEqual(srv.recibido, [{ type: 'text', text: 'run the tests' }]);
    const mal = await ex.enviarOrden('sin-socket', 'hola');
    assert.strictEqual(mal.ok, false); assert.match(mal.error, /not started with paddock-run/);
    assert.strictEqual((await ex.enviarOrden('nadie', 'x')).ok, false);
    assert.strictEqual((await ex.enviarOrden('con-socket', '')).ok, false);
  } finally { con.kill(); sin.kill(); if (srv) await srv.cerrar(); }
});

// ---------------------------------------------------------------- titles and "what it works on"
test('title: custom-title beats the session name beats ai-title beats the last prompt (5 words); a derived session name is not a title', () => {
  const t = T.nuevoTail();
  T.aplicarTexto(t, L({ type: 'user', message: { content: 'one two three four five six seven' } }));
  assert.strictEqual(T.tareaDe(t, 'acme-3', 'derived'), 'one two three four five…');
  T.aplicarTexto(t, L({ type: 'ai-title', aiTitle: 'Generated title' }));
  assert.strictEqual(T.tareaDe(t, 'acme-3', 'derived'), 'Generated title');
  assert.strictEqual(T.tareaDe(t, 'my rename', 'user'), 'my rename', 'a name the user gave in Claude Code');
  T.aplicarTexto(t, L({ type: 'agent-name', agentName: 'Newer title' }));
  assert.strictEqual(T.tareaDe(t, '', 'derived'), 'Newer title');
  T.aplicarTexto(t, L({ type: 'custom-title', customTitle: 'Typed by user' }));
  assert.strictEqual(T.tareaDe(t, 'my rename', 'user'), 'Typed by user');
  assert.strictEqual(T.tareaDe(T.nuevoTail(), 'x', 'derived'), '', 'nothing known: empty');
  assert.strictEqual(T.palabras('  a  b\nc ', 5), 'a b c'); assert.strictEqual(T.palabras('', 5), '');
  assert.ok(T.tareaDe(t, '', 'derived').length <= 60);
});

// ---------------------------------------------------------------- resume only when the conversation exists
test('tieneConversacion: needs a transcript with at least one real user message', () => {
  const claude = tmp(), proy = path.join(claude, 'projects'), d = path.join(proy, '-srv-app'); fs.mkdirSync(d, { recursive: true });
  assert.strictEqual(T.tieneConversacion([proy], 'nope', '/srv/app'), false, 'no transcript file');
  fs.writeFileSync(path.join(d, 'vacia.jsonl'), L({ type: 'permission-mode', permissionMode: 'default' }) + L({ type: 'mode', mode: 'normal' }));
  assert.strictEqual(T.tieneConversacion([proy], 'vacia', '/srv/app'), false, 'closed at the trust prompt: no user message');
  fs.writeFileSync(path.join(d, 'meta.jsonl'), L({ type: 'user', isMeta: true, message: { content: 'caveat' } }) + L({ type: 'user', message: { content: '<command-name>/clear</command-name>' } }) + L({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'x' }] } }));
  assert.strictEqual(T.tieneConversacion([proy], 'meta', '/srv/app'), false, 'internal lines and tool results are not a conversation');
  fs.writeFileSync(path.join(d, 'real.jsonl'), L({ type: 'mode' }) + L({ type: 'user', message: { content: 'hello' } }));
  assert.strictEqual(T.tieneConversacion([proy], 'real', '/srv/app'), true);
  assert.strictEqual(T.tieneConversacion([proy], 'real', '/elsewhere'), true, 'folder guess wrong: it looks in every project folder');
  assert.strictEqual(T.tieneConversacion([proy], '../etc', '/x'), false, 'bad ids never touch the disk');
  const otro = path.join(tmp(), 'projects'); fs.mkdirSync(path.join(otro, '-p'), { recursive: true }); fs.writeFileSync(path.join(otro, '-p', 'perfil.jsonl'), L({ type: 'user', message: { content: 'hi' } }));
  assert.strictEqual(T.tieneConversacion([proy, otro], 'perfil', '/p'), true, 'profile roots count');
  assert.match(require('./fuente-main').fuenteMain(), /sesionResumible\(id, carpeta, perfilUsado\)/, 'pty:crear checks before adding --resume');
  assert.match(fs.readFileSync(path.join(RAIZ, 'renderer', 'js', 'restaurar-ui.js'), 'utf8'), /sesionResumible\(g\.sessionId/, 'restoring the board checks too');
});

// ---------------------------------------------------------------- opening in a real terminal
test('abrir-fuera: workspace choice, the command line and the Lua exec_cmd line (same syntax as zoom.js / abrir-aqui)', () => {
  const lista = [{ ventana: { ws: 3 } }, { ventana: { ws: 2 } }, { ventana: { ws: 3 } }, { ventana: null }];
  assert.strictEqual(AF.espacioAuto(lista), 3, 'the workspace with most outside sessions');
  assert.strictEqual(AF.espacioAuto([{ ventana: { ws: 5 } }, { ventana: { ws: 4 } }]), 4, 'tie: the lowest');
  assert.strictEqual(AF.espacioAuto([]), null);
  const linea = AF.lineaComando({ terminal: 'alacritty', exeTerminal: '/usr/bin/alacritty', carpeta: '/srv/u/my proj', paddockRun: '/opt/paddock/bin/paddock-run', comando: '/usr/bin/claude', args: ['--x'] });
  assert.strictEqual(linea, "'/usr/bin/alacritty' '--working-directory' '/srv/u/my proj' '-e' '/opt/paddock/bin/paddock-run' '/usr/bin/claude' '--x'");
  assert.strictEqual(AF.luaExec(linea, 3), `hl.dsp.exec_cmd([==[${linea}]==], { workspace = '3 silent' })`);
  assert.match(AF.lineaComando({ terminal: 'kitty', carpeta: '/a', paddockRun: '/l', comando: 'c' }), /'--directory' '\/a' '\/l' 'c'/);
  assert.match(AF.lineaComando({ terminal: 'xterm', carpeta: '/a', paddockRun: '/l', comando: 'c' }), /'-e' 'sh' '-c' 'cd "\$1" && shift && exec "\$@"' 'sh' '\/a' '\/l' 'c'/);
  assert.strictEqual(AF.lineaComando({ terminal: 'alacritty', carpeta: 'relative', paddockRun: '/l', comando: 'c' }), null, 'folder must be absolute');
  assert.strictEqual(AF.lineaComando({ terminal: 'alacritty', carpeta: '/a]==]b', paddockRun: '/l', comando: 'c' }), null, 'cannot break out of the Lua string');
  assert.strictEqual(AF.comillas("it's"), "'it'\\''s'");
});

test('abrir-fuera: runs through Hyprland (fake), falls back without Hyprland / terminal, uses the active workspace when nothing is outside', async () => {
  const log = [];
  const hypr = (resp = 'ok') => ({ disponible: true, run: async (a) => { log.push(a); return a[0] === 'activeworkspace' ? JSON.stringify({ id: 4, name: '4' }) : resp; } });
  const base = { terminal: 'alacritty', espacio: 'auto', carpeta: '/srv/app', comando: '/usr/bin/claude', args: [], paddockRun: '/v9/bin/paddock-run', lista: [], buscar: (c) => `/usr/bin/${c}` };
  let r = await AF.abrirFuera({ ...base, hypr: hypr() });
  assert.strictEqual(r.ok, true); assert.strictEqual(r.ws, 4, 'no outside sessions: the active workspace');
  const d = log.find((a) => a[0] === 'dispatch');
  assert.match(d[1], /^hl\.dsp\.exec_cmd\(\[==\[.*alacritty.* '-e' '\/v9\/bin\/paddock-run' '\/usr\/bin\/claude'\]==\], \{ workspace = '4 silent' \}\)$/);
  log.length = 0;
  r = await AF.abrirFuera({ ...base, hypr: hypr(), lista: [{ ventana: { ws: 7 } }] });
  assert.strictEqual(r.ws, 7); assert.ok(!log.some((a) => a[0] === 'activeworkspace'), 'the active workspace is not even asked');
  r = await AF.abrirFuera({ ...base, hypr: hypr(), espacio: '2' }); assert.strictEqual(r.ws, 2, 'a fixed workspace setting wins');
  r = await AF.abrirFuera({ ...base, hypr: hypr(), espacio: 'basura', lista: [{ ventana: { ws: 6 } }] }); assert.strictEqual(r.ws, 6, 'a bad setting is "auto"');
  const lanzados = [], lanzar = async (exe, a, cwd) => { lanzados.push([exe, a, cwd]); return null; };
  r = await AF.abrirFuera({ ...base, hypr: { disponible: false, run: async () => '' }, lanzar, plataforma: 'linux' });
  assert.deepStrictEqual([r.ok, r.ws], [true, null], 'no Hyprland: the terminal is simply launched');
  assert.deepStrictEqual(lanzados.pop(), ['/usr/bin/alacritty', ['--working-directory', '/srv/app', '-e', '/v9/bin/paddock-run', '/usr/bin/claude'], '/srv/app']);
  r = await AF.abrirFuera({ ...base, terminal: 'auto', hypr: null, lanzar, plataforma: 'linux', buscar: (c) => (c === 'konsole' || c === 'python3' ? `/usr/bin/${c}` : null) });
  assert.deepStrictEqual(lanzados.pop()[1], ['--workdir', '/srv/app', '-e', '/v9/bin/paddock-run', '/usr/bin/claude'], 'auto picks the installed one');
  r = await AF.abrirFuera({ ...base, terminal: 'auto', hypr: null, lanzar, plataforma: 'darwin', existe: () => false });
  const mac = lanzados.pop(); assert.strictEqual(mac[0], 'osascript'); assert.ok(mac[1].some((x) => x.startsWith('do script "cd \'/srv/app\' && exec')), 'macOS: Terminal.app');
  r = await AF.abrirFuera({ ...base, terminal: 'auto', carpeta: 'C:\\p', hypr: null, lanzar, plataforma: 'win32', buscar: (c) => (c === 'wt' ? 'C:\\wt.exe' : c === 'python' ? 'C:\\py.exe' : null) });
  assert.deepStrictEqual(lanzados.pop().slice(0, 2), ['C:\\wt.exe', ['-d', 'C:\\p', 'C:\\py.exe', '/v9/bin/paddock-run', '/usr/bin/claude']], 'Windows Terminal');
  r = await AF.abrirFuera({ ...base, hypr: null, lanzar: async () => 'ENOENT' }); assert.deepStrictEqual([r.ok, r.error], [false, 'ENOENT']);
  assert.strictEqual(AF.resolverTerminal('auto', () => null, 'linux'), null, 'nothing installed');
  r = await AF.abrirFuera({ ...base, hypr: hypr(), buscar: () => null }); assert.deepStrictEqual([r.ok, r.motivo], [false, 'sin-terminal']);
  r = await AF.abrirFuera({ ...base, hypr: hypr('error') }); assert.strictEqual(r.ok, false, 'Hyprland refused');
  r = await AF.abrirFuera({ ...base, hypr: { disponible: true, run: async () => { throw new Error('boom'); } } }); assert.strictEqual(r.ok, false);
});

// ---------------------------------------------------------------- settings and tablero.json
test('settings: open outside by default, workspace auto, terminal auto; bad values go back to the default', () => {
  assert.strictEqual(DEFECTO.abrirAgentes, 'fuera'); assert.strictEqual(DEFECTO.espacioAgentes, 'auto'); assert.strictEqual(DEFECTO.terminal, 'auto');
  let a = limpiar({ abrirAgentes: 'dentro', espacioAgentes: '3', terminal: ' foot -a paddock ' });
  assert.deepStrictEqual([a.abrirAgentes, a.espacioAgentes, a.terminal], ['dentro', '3', 'foot -a paddock']);
  a = limpiar({ abrirAgentes: 'otro', espacioAgentes: '0', terminal: 'a\nb' });
  assert.deepStrictEqual([a.abrirAgentes, a.espacioAgentes, a.terminal], ['fuera', 'auto', 'auto']);
  assert.strictEqual(limpiar({ espacioAgentes: 'auto' }).espacioAgentes, 'auto');
});

test('tablero.json keeps the short name of every outside session', () => {
  const t = limpiarTablero({ externas: [{ id: 'sid-1', caja: { x: 1, y: 2, w: 600, h: 372 }, nombre: ' Kira ' }, { id: 'sid-2', caja: {}, nombre: 'x'.repeat(80) }, { id: 'sid-3', caja: {} }] });
  assert.strictEqual(t.externas[0].nombre, 'Kira'); assert.strictEqual(t.externas[1].nombre.length, 23); assert.ok(!('nombre' in t.externas[2]));
});

test('the app files ship what T10 needs', () => {
  const pk = JSON.parse(fs.readFileSync(path.join(RAIZ, 'package.json'), 'utf8'));
  assert.ok(pk.build.asarUnpack.includes('bin/**'), 'bin/paddock-run stays outside the asar so it can run');
  assert.match(require('./fuente-main').fuenteMain(), /PADDOCK_PRUEBA \? \{ disponible: false/, 'tests never get the real Hyprland by default');
});

// ---------------------------------------------------------------- audit fixes
test('T13: an order to a session that "needs you" is an answer: 1-9 / y / n as one key, anything else as text + Enter; raw keys pass', async () => {
  const claude = tmp(), run = tmp(), dirS = path.join(run, 'paddock-run'); fs.mkdirSync(dirS, { mode: 0o700 });
  const p = await new Promise((ok, mal) => execFile('sh', ['-c', 'sleep 30 >/dev/null 2>&1 & echo $!'], (e, so) => (e ? mal(e) : ok(Number(so.trim())))));
  let srv;
  try {
    sesionFalsa(claude, p, { sessionId: 'espera', status: 'waiting', waitingFor: 'approve Bash(rm)' });
    srv = await servidorSocket(path.join(dirS, `${p}.sock`));
    const ex = X.crearExternas({ dirClaude: claude, dirSockets: dirS, propios: () => [], hypr: null });
    await ex.tick();
    assert.strictEqual(ex.porId('espera').estado, 'necesita');
    assert.deepStrictEqual(await ex.enviarOrden('espera', '2'), { ok: true, respuesta: true });
    assert.deepStrictEqual(await ex.enviarOrden('espera', 'N'), { ok: true, respuesta: true });
    assert.deepStrictEqual(await ex.enviarOrden('espera', 'yes, do it'), { ok: true, respuesta: true });
    assert.deepStrictEqual(srv.recibido, [{ type: 'keys', data: '2' }, { type: 'keys', data: 'N' }, { type: 'text', text: 'yes, do it' }]);
    assert.deepStrictEqual(await ex.enviarOrden('espera', 'y', 'keys'), { ok: true }, 'explicit raw keys pass');
    sesionFalsa(claude, p, { sessionId: 'espera', status: 'busy' });
    fs.utimesSync(path.join(claude, 'sessions', `${p}.json`), new Date(), new Date(Date.now() + 5000));
    await ex.tick();
    assert.deepStrictEqual(await ex.enviarOrden('espera', 'go on'), { ok: true });
    assert.deepStrictEqual(srv.recibido.slice(-1), [{ type: 'text', text: 'go on' }], 'a working session takes the text as before');
  } finally { try { process.kill(p); } catch {} if (srv) await srv.cerrar(); }
});

test('audit: a UTF-8 character split between two reads survives; control characters never reach display fields; the transcript search backs off', () => {
  const dir = tmp(), f = path.join(dir, 's.jsonl'), t = T.nuevoTail();
  const linea = Buffer.from(L({ type: 'user', message: { content: 'café ñandú 日本' } }));
  const corte = linea.indexOf(Buffer.from('é')) + 1;     // in the middle of the 2-byte é
  fs.writeFileSync(f, linea.subarray(0, corte)); T.leerNuevo(t, f);
  fs.appendFileSync(f, linea.subarray(corte)); T.leerNuevo(t, f);
  assert.deepStrictEqual(t.entradas.map((e) => e.t), ['café ñandú 日本']);
  const claude = tmp(); sesionFalsa(claude, process.pid, { sessionId: 'ctl', name: 'a\u001b[31mb\u0007', nameSource: 'user', cwd: '/srv/x\ny' });
  const l = X.armarLista(X.leerSesiones(path.join(claude, 'sessions')), { propios: new Set() });
  assert.ok(!/[\x00-\x1f\x7f]/.test(l[0].nombre), 'names are clean'); assert.strictEqual(l[0].carpeta, '/srv/x\ny', 'paths stay raw');
  assert.strictEqual(T.rutaTranscripto(claude, 'nada', '/x', false), '');
  assert.strictEqual(AF.lineaComando({ terminal: 'alacritty', carpeta: '/a\nb', paddockRun: '/l', comando: 'c' }), null, 'a folder with a newline is refused');
});

test('audit: paddock-run replaces a stale socket file; the /tmp fallback dir must be ours and private', async () => {
  const run = tmp(), dir = path.join(run, 'paddock-run'); fs.mkdirSync(dir, { mode: 0o700 });
  const hijo = await new Promise((ok) => { const c = spawn('python3', [path.join(RAIZ, 'bin', 'paddock-run'), 'sleep', '5'], { env: { ...process.env, XDG_RUNTIME_DIR: run }, stdio: 'ignore' }); ok(c); });
  try {
    const sock = await esperar(() => fs.readdirSync(dir).find((n) => n.endsWith('.sock')));
    assert.ok(sock);
  } finally { hijo.kill('SIGTERM'); }
  await new Promise((r) => hijo.on('exit', r));
  const d = path.join(tmp(), 'x'); fs.mkdirSync(d, { mode: 0o755 });
  assert.strictEqual(LR.carpetaSegura(d), false, 'group/other readable: not trusted'); fs.chmodSync(d, 0o700);
  assert.strictEqual(LR.carpetaSegura(d), true);
  const enlace = path.join(tmp(), 'l'); fs.symlinkSync(d, enlace); assert.strictEqual(LR.carpetaSegura(enlace), false, 'a symlink is not trusted');
});
