// Hook event parser → state; --settings JSON generation; hooks socket; tablero.json.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const { spawnSync } = require('child_process');
const { leerEvento, leerLinea } = require('../main/estado');
const H = require('../main/hooks');
const { crearServidor } = require('../main/servidor-hooks');
const T = require('../main/tablero');
const G = require('../main/agentes');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-test-'));

test('hooks: cada evento de Claude Code da su estado', () => {
  const est = (ev, extra = {}) => leerEvento({ hook_event_name: ev, session_id: 'abc-123', ...extra }).estado;
  assert.strictEqual(est('UserPromptSubmit'), 'trabajando');
  assert.strictEqual(est('PreToolUse', { tool_name: 'Bash' }), 'trabajando');
  assert.strictEqual(est('Notification', { message: 'Claude needs your permission to use Bash' }), 'necesita');
  assert.strictEqual(est('Stop'), 'listo');
  assert.strictEqual(est('SessionStart'), 'listo');
  assert.strictEqual(est('SessionEnd'), null);
});

test('hooks: StopFailure vuelve a Listo; SessionStart por compact no cambia el estado', () => {
  const est = (ev, extra = {}) => leerEvento({ hook_event_name: ev, session_id: 'abc', ...extra }).estado;
  assert.strictEqual(est('StopFailure', { error: 'rate_limit' }), 'listo');
  for (const source of ['startup', 'resume', 'clear']) assert.strictEqual(est('SessionStart', { source }), 'listo', source);
  assert.strictEqual(est('SessionStart', { source: 'compact' }), null);
  assert.strictEqual(est('SessionStart'), 'listo');   // no source (older Claude Code)
  assert.ok(H.generarSettings({ exe: 'x', script: 'y', plataforma: 'linux' }).hooks.StopFailure);
});

test('hooks: Notification guarda el texto del mensaje y el session_id', () => {
  const e = leerEvento({ hook_event_name: 'Notification', message: '  Claude needs\nyour permission  ', session_id: 'sesion-1' });
  assert.strictEqual(e.mensaje, 'Claude needs your permission');
  assert.strictEqual(e.sessionId, 'sesion-1');
  assert.strictEqual(leerEvento({ hook_event_name: 'Notification', notification_type: 'idle_prompt', message: 'esperando' }).estado, 'listo');
  assert.strictEqual(leerEvento({ hook_event_name: 'Notification', notification_type: 'auth_success' }).estado, null);
});

test('hooks: lo raro se descarta (evento desconocido, session_id con basura, líneas rotas)', () => {
  assert.strictEqual(leerEvento(null), null);
  assert.strictEqual(leerEvento({ hook_event_name: 'Otro' }), null);
  assert.strictEqual(leerEvento({ hook_event_name: 'toString' }), null);
  assert.strictEqual(leerEvento({ hook_event_name: 'Stop', session_id: '../../etc' }).sessionId, null);
  assert.strictEqual(leerLinea('esto no es json'), null);
  assert.strictEqual(leerLinea(JSON.stringify({ c: 'x', p: { hook_event_name: 'Stop' } })), null);
  assert.strictEqual(leerLinea(JSON.stringify({ c: 0, p: { hook_event_name: 'Stop' } })), null);
  const ok = leerLinea(JSON.stringify({ c: 7, p: { hook_event_name: 'Stop', session_id: 's' } }));
  assert.deepStrictEqual([ok.consola, ok.estado, ok.sessionId], [7, 'listo', 's']);
});

test('--settings: el JSON cubre los eventos pedidos y corre hook.js con el node de Electron', () => {
  const j = H.generarSettings({ exe: '/opt/App Paddock/paddock', script: '/app/main/hook.js', plataforma: 'linux' });
  for (const ev of ['UserPromptSubmit', 'PreToolUse', 'Notification', 'Stop', 'SessionStart', 'SessionEnd']) {
    assert.ok(j.hooks[ev], `falta ${ev}`);
    const h = j.hooks[ev][0].hooks[0];
    assert.strictEqual(h.type, 'command');
    assert.match(h.command, /^ELECTRON_RUN_AS_NODE=1 '\/opt\/App Paddock\/paddock' '\/app\/main\/hook\.js'$/);
  }
  assert.strictEqual(j.hooks.PreToolUse[0].matcher, '*');
  assert.ok(!('settings' in j) && Object.keys(j).join() === 'hooks,sandbox' && !('permissions' in j) && !('enabled' in j.sandbox), 'solo hooks + paddock fuera del sandbox: no toca permisos ni prende el sandbox');
  const w = H.comandoHook({ exe: 'C:\\App\\paddock.exe', script: 'C:\\App\\hook.js', plataforma: 'win32' });
  assert.strictEqual(w, "$env:ELECTRON_RUN_AS_NODE='1'; & 'C:\\App\\paddock.exe' 'C:\\App\\hook.js'");
  const jw = H.generarSettings({ exe: 'C:\\App\\paddock.exe', script: 'C:\\App\\hook.js', plataforma: 'win32', statusline: 'C:\\App\\statusline.js' });
  assert.strictEqual(jw.hooks.Stop[0].hooks[0].shell, 'powershell');
  assert.deepStrictEqual(jw.statusLine, { type: 'command', command: 'paddock-statusline', padding: 0 }, 'Windows: bare name, works in Git Bash and PowerShell');
  for (const f of ['paddock-statusline', 'paddock-statusline.cmd']) assert.ok(fs.existsSync(path.join(__dirname, '..', 'bin', f)), f);
});

test('--settings: se escribe en userData y no toca otros archivos; el socket cabe en el límite del sistema', () => {
  const d = tmp();
  const f = H.escribirSettings(d, { exe: process.execPath, script: path.join(__dirname, '../main/hook.js') });
  assert.strictEqual(f, path.join(d, 'hooks-claude.json'));
  assert.ok(JSON.parse(fs.readFileSync(f, 'utf8')).hooks.Stop);
  assert.strictEqual(H.rutaSocket(d), path.join(d, 'paddock.sock'));
  const largo = path.join(d, 'x'.repeat(120));
  const s = H.rutaSocket(largo, { tmp: '/tmp', uid: 1000, runtime: '' });
  assert.ok(Buffer.byteLength(s) <= 100 && s.startsWith('/tmp/paddock-1000/'));
});

test('agentes: Claude trae estado hooks-claude y resume; un agentes.json viejo se completa', () => {
  const d = tmp();
  const l = G.leerAgentes(d);
  const por = Object.fromEntries(l.map((a) => [a.id, a]));
  assert.strictEqual(por.claude.estado, 'hooks-claude');
  assert.deepStrictEqual(por.claude.resume, ['--resume', '{id}']);
  for (const id of ['codex', 'gemini', 'shell']) { assert.strictEqual(por[id].estado, 'salida'); assert.strictEqual(por[id].resume, undefined); }
  fs.writeFileSync(path.join(d, 'agentes.json'), JSON.stringify([{ id: 'claude', nombre: 'Claude Code', comando: 'claude', args: [] }, { nombre: 'Propio', comando: 'mi', args: [], resume: ['--continue'] }]));
  const v = G.leerAgentes(d);
  assert.strictEqual(v[0].estado, 'hooks-claude'); assert.deepStrictEqual(v[0].resume, ['--resume', '{id}']);
  assert.strictEqual(v[1].estado, 'salida'); assert.deepStrictEqual(v[1].resume, ['--continue']);
});

test('socket: hook.js a mano con un JSON de ejemplo llega a la app con consola, estado y session_id', async () => {
  const d = tmp();
  const ruta = H.rutaSocket(d);
  const recibidos = [];
  const srv = await crearServidor({ ruta, alEvento: (e) => recibidos.push(e) });
  assert.ok(srv);
  const ejec = (payload, consola = '3') => spawnSync(process.execPath, [path.join(__dirname, '../main/hook.js')], { input: JSON.stringify(payload), env: { ...process.env, PADDOCK_SOCKET: ruta, PADDOCK_CONSOLA_ID: consola }, timeout: 8000 });
  assert.strictEqual(ejec({ hook_event_name: 'Notification', message: 'Permiso para Bash', session_id: 'sid-9' }).status, 0);
  assert.strictEqual(ejec({ hook_event_name: 'Stop', session_id: 'sid-9' }, '4').status, 0);
  await new Promise((ok) => setTimeout(ok, 200));
  assert.deepStrictEqual(recibidos.map((e) => [e.consola, e.estado, e.sessionId, e.mensaje]), [[3, 'necesita', 'sid-9', 'Permiso para Bash'], [4, 'listo', 'sid-9', '']]);
  // no socket (app closed): the hook neither fails nor hangs Claude
  srv.cerrar();
  const r = ejec({ hook_event_name: 'Stop' });
  assert.strictEqual(r.status, 0); assert.strictEqual(String(r.stdout), '');
  // junk on the socket: ignored
  const srv2 = await crearServidor({ ruta, alEvento: (e) => recibidos.push(e) });
  await new Promise((ok) => { const s = net.connect(ruta, () => s.end('basura\n{"c":1}\n', ok)); });
  await new Promise((ok) => setTimeout(ok, 100));
  assert.strictEqual(recibidos.length, 2);
  srv2.cerrar();
});

test('tablero.json: guardar y cargar (consolas, posición, tamaño, session_id, vista)', () => {
  const d = tmp();
  assert.deepStrictEqual(T.leerTablero(d).consolas, []);
  const t = { version: 2, siguienteId: 5, siguienteEspacio: 2, siguienteEquipo: 1, activo: 1, espacios: [{ id: 1, nombre: 'Space 1', cwd: '', vista: { x: -40.4, y: 12, z: 0.8 }, equipos: [] }], consolas: [
    { id: 1, agente: 'claude', cwd: '/tmp', nombre: 'Kira', caja: { x: 10, y: -20, w: 600, h: 372 }, sessionId: 'sid-1' },
    { id: 4, agente: 'shell', cwd: '/home', nombre: 'Vex', caja: { x: 700, y: 0, w: 500, h: 300 } },
  ] };
  T.guardarTablero(d, t);
  const r = T.leerTablero(d);
  assert.strictEqual(r.consolas.length, 2);
  assert.deepStrictEqual(r.consolas[0], { id: 1, agente: 'claude', cwd: '/tmp', nombre: 'Kira', caja: { x: 10, y: -20, w: 600, h: 372 }, sessionId: 'sid-1', espacio: 1, equipo: null, rol: '' });
  assert.strictEqual(r.consolas[1].sessionId, null);
  assert.deepStrictEqual(r.espacios[0].vista, { x: -40, y: 12, z: 0.8 });
  assert.strictEqual(r.siguienteId, 5);
});

test('tablero.json: lo corrupto o raro no rompe la carga', () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, 'tablero.json'), '{ esto no es json');
  assert.deepStrictEqual(T.leerTablero(d).consolas, []);
  const r = T.limpiarTablero({ consolas: [
    { id: 1, agente: 'claude', caja: { x: 1, y: 2, w: 1, h: 1 }, sessionId: '../x' },
    { id: 1, agente: 'shell' }, { id: 'a', agente: 'shell' }, { id: 2, agente: 'No Valido!' }, null,
  ], vista: { x: 'a', y: 0, z: 1 } });
  assert.strictEqual(r.consolas.length, 1);
  assert.strictEqual(r.consolas[0].sessionId, null);
  assert.deepStrictEqual([r.consolas[0].caja.w, r.consolas[0].caja.h], [340, 200]); // minimums
  assert.strictEqual(r.espacios[0].vista, null);
  assert.strictEqual(r.siguienteId, 2);
});
