// T5 · statusline → plan usage, token aggregation, profiles, git parsers and the real git commands, settings and tablero fields.
process.env.TZ = 'UTC';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const { spawnSync, execFileSync } = require('child_process');
const U = require('../main/uso-plan');
const TK = require('../main/tokens');
const PF = require('../main/perfiles');
const GIT = require('../main/git');
const G = require('../main/agentes');
const H = require('../main/hooks');
const T = require('../main/tablero');
const { crearServidor } = require('../main/servidor-hooks');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-t5-'));
const RAIZ = path.join(__dirname, '..');
const FIX = path.join(__dirname, 'fixtures', 'claude', 'projects');

// ---------- statusline → usage ----------
const ENTRADA = { session_id: 's1', model: { display_name: 'Opus 4.5' }, context_window: { used_percentage: 34.4 },
  rate_limits: { five_hour: { used_percentage: 62, resets_at: 1790000000 }, seven_day: { used_percentage: 18.5, resets_at: 1790400000 } } };

test('statusline parser: rate limits, context and model (resets_at seconds → ms)', () => {
  const u = U.extraerUso(ENTRADA);
  assert.deepStrictEqual(u, { modelo: 'Opus 4.5', contexto: 34.4, cinco: { pct: 62, reinicia: 1790000000000 }, semana: { pct: 18.5, reinicia: 1790400000000 } });
  assert.strictEqual(U.lineaStatusline(u), 'Opus 4.5 · ctx 34 %');
});
test('statusline parser: missing or odd data is never invented', () => {
  assert.deepStrictEqual(U.extraerUso({}), {});
  assert.deepStrictEqual(U.extraerUso(null), {});
  assert.deepStrictEqual(U.extraerUso({ rate_limits: { five_hour: { used_percentage: 'x' } }, context_window: { used_percentage: null } }), {});
  assert.strictEqual(U.extraerUso({ context_window: { used_percentage: 250 } }).contexto, 100);
  assert.deepStrictEqual(U.extraerUso({ rate_limits: { five_hour: { used_percentage: 10 } } }).cinco, { pct: 10, reinicia: null });
  assert.strictEqual(U.lineaStatusline({}), '');
});
test('socket messages with usage are re-validated', () => {
  assert.strictEqual(U.leerMensajeUso({ c: 0, u: {} }), null);
  assert.strictEqual(U.leerMensajeUso({ c: 3 }), null);
  assert.deepStrictEqual(U.leerMensajeUso({ c: 3, u: { contexto: 12, cinco: { pct: 5, reinicia: 99 }, basura: 1, semana: { pct: 'no' } } }), { consola: 3, uso: { contexto: 12, cinco: { pct: 5, reinicia: 99 } } });
});

test('statusline.js: prints the short line and sends the usage to the socket', async () => {
  const dir = tmp(), ruta = path.join(dir, 's.sock'), recibidos = [];
  const srv = net.createServer((s) => { let b = ''; s.setEncoding('utf8'); s.on('data', (d) => { b += d; }); s.on('end', () => recibidos.push(JSON.parse(b))); });
  await new Promise((ok) => srv.listen(ruta, ok));
  const r = spawnSync(process.execPath, [path.join(RAIZ, 'main/statusline.js')], { input: JSON.stringify(ENTRADA), env: { ...process.env, PADDOCK_SOCKET: ruta, PADDOCK_CONSOLA_ID: '4' }, encoding: 'utf8', timeout: 8000 });
  await new Promise((ok) => setTimeout(ok, 150));
  srv.close();
  assert.strictEqual(r.status, 0);
  assert.strictEqual(r.stdout.trim(), 'Opus 4.5 · ctx 34 %');
  assert.deepStrictEqual(recibidos, [{ c: 4, u: U.extraerUso(ENTRADA) }]);
  fs.rmSync(dir, { recursive: true, force: true });
});
test('statusline.js never breaks Claude: no socket, bad JSON, dead socket → exit 0', () => {
  const corre = (input, env) => spawnSync(process.execPath, [path.join(RAIZ, 'main/statusline.js')], { input, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 8000 });
  let r = corre(JSON.stringify(ENTRADA), { PADDOCK_SOCKET: '', PADDOCK_CONSOLA_ID: '' });
  assert.deepStrictEqual([r.status, r.stdout.trim()], [0, 'Opus 4.5 · ctx 34 %']);
  r = corre('{ roto', { PADDOCK_SOCKET: '/no/existe.sock', PADDOCK_CONSOLA_ID: '1' });
  assert.deepStrictEqual([r.status, r.stdout], [0, '']);
  r = corre(JSON.stringify(ENTRADA), { PADDOCK_SOCKET: '/no/existe.sock', PADDOCK_CONSOLA_ID: '1' });
  assert.strictEqual(r.status, 0);
});

test('--settings adds a statusLine (app script, Electron node) and nothing else; without it, hooks only', () => {
  const j = H.generarSettings({ exe: '/opt/App Paddock/paddock', script: '/app/main/hook.js', statusline: '/app/main/statusline.js', plataforma: 'linux' });
  assert.deepStrictEqual(Object.keys(j), ['hooks', 'statusLine', 'sandbox']);
  // only the paddock verbs leave the sandbox (never a bare `paddock *`), and every one of them is a verb the CLI really knows
  const { parsear } = require('../main/paddock-cli');
  const excl = j.sandbox.excludedCommands;
  assert.ok(!excl.includes('paddock *') && !excl.includes('paddock') && excl.length > 0);
  for (const e of excl) {
    const m = /^paddock (?:--json )?(\S+)( \*)?$/.exec(e);
    assert.ok(m, `pattern "${e}" is a paddock verb pattern`);
    assert.ok(parsear([m[1]]).cmd, `"${m[1]}" is a verb of paddock-cli`);
  }
  assert.ok(excl.includes('paddock send') && excl.includes('paddock send *') && excl.includes('paddock key *'));
  assert.strictEqual(j.statusLine.type, 'command');
  assert.strictEqual(j.statusLine.command, `ELECTRON_RUN_AS_NODE=1 '/opt/App Paddock/paddock' '/app/main/statusline.js'`);
  assert.deepStrictEqual(Object.keys(H.generarSettings({ exe: 'x', script: 'y', plataforma: 'linux' })), ['hooks', 'sandbox']);
  const d = tmp(), f = H.escribirSettings(d, { exe: process.execPath, script: '/a/hook.js', statusline: '/a/statusline.js' });
  assert.ok(JSON.parse(fs.readFileSync(f, 'utf8')).statusLine);
  fs.rmSync(d, { recursive: true, force: true });
});

test('the socket server hands statusline usage to alUso and keeps delivering hook events', async () => {
  const d = tmp(), ruta = path.join(d, 'x.sock'), usos = [], eventos = [];
  const srv = await crearServidor({ ruta, alEvento: (e) => eventos.push(e), alUso: (u) => usos.push(u) });
  const mandar = (m) => new Promise((ok) => { const s = net.connect(ruta, () => s.end(JSON.stringify(m) + '\n', ok)); });
  await mandar({ c: 2, u: { contexto: 40, cinco: { pct: 70, reinicia: 5 } } });
  await mandar({ c: 2, u: 'basura' });
  await mandar({ c: 2, p: { hook_event_name: 'Stop', session_id: 'abc' } });
  await new Promise((ok) => setTimeout(ok, 150));
  srv.cerrar();
  assert.deepStrictEqual(usos, [{ consola: 2, uso: { contexto: 40, cinco: { pct: 70, reinicia: 5 } } }]);
  assert.deepStrictEqual(eventos.map((e) => [e.consola, e.estado]), [[2, 'listo']]);
  fs.rmSync(d, { recursive: true, force: true });
});

// ---------- tokens ----------
const HOY = new Date(2026, 11, 5);
test('tokens: one file → per day and per model, duplicates and synthetic lines dropped, session from the file name', async () => {
  const web = path.join(FIX, '-home-ana-web', 'aaaa1111.jsonl');
  const d = await TK.resumirArchivo(web);
  assert.strictEqual(d.sesion, 'aaaa1111'); assert.strictEqual(d.cwd, '/home/ana/web');
  assert.deepStrictEqual(d.dias, { '2026-12-03': { 'claude-opus-4-5': [100, 50, 1000, 200] }, '2026-12-04': { 'claude-sonnet-4-5': [10, 20, 0, 5] } });
  assert.strictEqual(TK.sesionDe(path.join(FIX, 'p', 'aaaa1111', 'subagents', 'agent-x.jsonl')), 'aaaa1111');
});
test('tokens: aggregation by day for the last 30 days, by console and by model, month total and top folders', async () => {
  const { archivos } = await TK.escanear({ raices: [{ ruta: FIX, perfil: '' }] });
  assert.strictEqual(archivos.length, 3);
  const r = TK.resumir(archivos, { hoy: HOY, sesiones: { aaaa1111: 'Atlas' } });
  assert.strictEqual(r.dias.length, 30);
  assert.strictEqual(r.dias[29].dia, '2026-12-05'); assert.strictEqual(r.dias[0].dia, '2026-11-06');
  const d3 = r.dias.find((x) => x.dia === '2026-12-03'), d4 = r.dias.find((x) => x.dia === '2026-12-04');
  assert.deepStrictEqual(d3.porConsola, { Atlas: [100, 50, 1000, 200] });
  assert.deepStrictEqual(d4.porConsola, { Atlas: [11, 22, 0, 5], 'Other sessions': [1000, 500, 0, 0] });
  assert.deepStrictEqual(d4.porModelo, { 'claude-sonnet-4-5': [11, 22, 0, 5], 'claude-opus-4-5': [1000, 500, 0, 0] });
  assert.strictEqual(r.dias.find((x) => x.dia === '2026-12-05').porConsola['Atlas'], undefined);
  assert.deepStrictEqual({ etiqueta: r.mes.etiqueta, total: r.mes.total }, { etiqueta: '2026-12', total: [1111, 572, 1000, 205] });
  assert.ok(r.mes.costo > 0 && r.mes.costoParcial === false);
  assert.deepStrictEqual(r.carpetas.map((c) => [c.ruta, c.total.reduce((a, b) => a + b, 0)]), [['/home/ana/api', 1500], ['/home/ana/web', 1388]]);
  assert.deepStrictEqual(r.consolas, ['Other sessions', 'Atlas']); // biggest first
  assert.ok(!JSON.stringify(r).includes('7000'), 'October is outside the 30 days and the month');
});
test('tokens: cache by size + mtime (second pass reads nothing; a changed file is read again)', async () => {
  const d = tmp(), proy = path.join(d, 'projects', 'p'), cache = path.join(d, 'cache.json');
  fs.mkdirSync(proy, { recursive: true });
  const f = path.join(proy, 'ssss.jsonl');
  const linea = (n) => JSON.stringify({ cwd: '/x', timestamp: '2026-12-04T12:00:00Z', message: { id: 'm' + n, model: 'm', usage: { input_tokens: n, output_tokens: 0 } } }) + '\n';
  fs.writeFileSync(f, linea(1));
  const raices = [{ ruta: path.join(d, 'projects'), perfil: '' }];
  let r = await TK.escanear({ raices, cache });
  assert.deepStrictEqual([r.leidos, r.delCache], [1, 0]);
  r = await TK.escanear({ raices, cache });
  assert.deepStrictEqual([r.leidos, r.delCache], [0, 1]);
  assert.strictEqual(r.archivos[0].dias['2026-12-04'].m[0], 1);
  fs.appendFileSync(f, linea(5));
  r = await TK.escanear({ raices, cache });
  assert.deepStrictEqual([r.leidos, r.delCache], [1, 0]);
  assert.strictEqual(r.archivos[0].dias['2026-12-04'].m[0], 6);
  assert.strictEqual(fs.statSync(cache).mode & 0o077, 0, 'cache is private');
  fs.rmSync(d, { recursive: true, force: true });
});
test('tokens: a missing folder is not an error', async () => {
  const r = await TK.escanear({ raices: [{ ruta: '/no/existe/projects', perfil: '' }] });
  assert.deepStrictEqual(r.archivos, []);
  assert.strictEqual(TK.resumir([], { hoy: HOY }).mes.total.join(), '0,0,0,0');
});
test('tokens: the worker thread returns the same files as the direct scan', async () => {
  const { Worker } = require('worker_threads');
  const r = await new Promise((ok, mal) => { const w = new Worker(path.join(RAIZ, 'main/tokens-worker.js'), { workerData: { raices: [{ ruta: FIX, perfil: '' }] } }); w.once('message', ok); w.once('error', mal); });
  assert.strictEqual(r.ok, true); assert.strictEqual(r.archivos.length, 3);
});

// ---------- profiles ----------
const AG = G.AGENTES_DEFECTO;
test('agents: Claude and Codex define perfilEnv; custom ones can; dangerous variable names are refused', () => {
  const l = G.limpiarLista([...AG, { nombre: 'Mine', comando: 'mine', perfilEnv: 'MINE_HOME' }, { nombre: 'Bad', comando: 'bad', perfilEnv: 'PATH' }, { nombre: 'Bad2', comando: 'b', perfilEnv: 'ld_preload' }, { nombre: 'Bad3', comando: 'b', perfilEnv: 'LD_PRELOAD' }]);
  const por = Object.fromEntries(l.map((a) => [a.id, a.perfilEnv]));
  assert.strictEqual(por.claude, 'CLAUDE_CONFIG_DIR'); assert.strictEqual(por.codex, 'CODEX_HOME');
  assert.strictEqual(por.gemini, undefined); assert.strictEqual(por.mine, 'MINE_HOME');
  assert.strictEqual(por.bad, undefined); assert.strictEqual(por.bad2, undefined); assert.strictEqual(por.bad3, undefined);
  assert.strictEqual(G.limpiarLista([{ id: 'claude', nombre: 'Claude Code', comando: 'claude', perfilEnv: '' }])[0].perfilEnv, undefined, 'an empty value turns profiles off');
});
test('profiles: validation, ids and folder under userData', () => {
  const d = tmp(), ags = G.limpiarLista(AG);
  const l = PF.guardarPerfiles(d, [{ nombre: 'Work', agente: 'claude', color: '#3e63dd' }, { nombre: 'Work', agente: 'codex' }, { nombre: 'Shell one', agente: 'shell' }, { nombre: '', agente: 'claude' }, 'x'], ags);
  assert.deepStrictEqual(l.map((p) => [p.id, p.agente, p.color]), [['work', 'claude', '#3E63DD'], ['work-2', 'codex', PF.COLORES[1]]]);
  assert.deepStrictEqual(PF.leerPerfiles(d, ags), l);
  assert.strictEqual(PF.carpetaPerfil(d, 'work'), path.join(d, 'perfiles', 'work'));
  fs.rmSync(d, { recursive: true, force: true });
});
test('profiles: environment per agent (CLAUDE_CONFIG_DIR / CODEX_HOME), creates the private folder; a profile of another agent adds nothing', () => {
  const d = tmp(), ags = G.limpiarLista(AG), por = Object.fromEntries(ags.map((a) => [a.id, a]));
  const [w, c] = PF.guardarPerfiles(d, [{ nombre: 'Work', agente: 'claude' }, { nombre: 'Home', agente: 'codex' }], ags);
  assert.deepStrictEqual(PF.entornoPerfil(d, w, por.claude), { CLAUDE_CONFIG_DIR: path.join(d, 'perfiles', 'work') });
  assert.deepStrictEqual(PF.entornoPerfil(d, c, por.codex), { CODEX_HOME: path.join(d, 'perfiles', 'home') });
  assert.ok(fs.statSync(path.join(d, 'perfiles', 'work')).isDirectory());
  assert.strictEqual(fs.statSync(path.join(d, 'perfiles', 'work')).mode & 0o077, 0);
  assert.deepStrictEqual(PF.entornoPerfil(d, w, por.codex), {});
  assert.deepStrictEqual(PF.entornoPerfil(d, w, por.shell), {});
  assert.deepStrictEqual(PF.entornoPerfil(d, null, por.claude), {});
  fs.rmSync(d, { recursive: true, force: true });
});
test('profiles: first use is reported once; Claude profile transcripts are scanned for tokens', () => {
  const d = tmp(), ags = G.limpiarLista(AG);
  const l = PF.guardarPerfiles(d, [{ nombre: 'Work', agente: 'claude' }, { nombre: 'Home', agente: 'codex' }], ags);
  assert.strictEqual(PF.primerUso(d, l[0]), true);
  assert.strictEqual(PF.primerUso(d, l[0]), false);
  assert.deepStrictEqual(PF.raicesPerfiles(d, l, ags), [{ ruta: path.join(d, 'perfiles', 'work', 'projects'), perfil: 'work' }]);
  fs.rmSync(d, { recursive: true, force: true });
});
test('tablero.json keeps the console profile (and nothing when there is none)', () => {
  const d = tmp();
  const r = T.guardarTablero(d, { consolas: [{ id: 1, agente: 'claude', cwd: '/x', perfil: 'work' }, { id: 2, agente: 'claude', cwd: '/x', perfil: '../../etc' }, { id: 3, agente: 'codex', cwd: '/x' }] });
  assert.deepStrictEqual(r.consolas.map((c) => c.perfil), ['work', undefined, undefined]);
  assert.ok(!('perfil' in r.consolas[2]));
  fs.rmSync(d, { recursive: true, force: true });
});

// ---------- git ----------
test('git: parser of `status --porcelain=v2 --branch`', () => {
  const s = ['# branch.oid 1234567890abcdef', '# branch.head main', '# branch.upstream origin/main', '# branch.ab +2 -1',
    '1 .M N... 100644 100644 100644 aaa bbb src/app.js', '1 A. N... 000000 100644 100644 000 ccc new file.txt', '1 .D N... 100644 100644 000000 ddd eee gone.md',
    '2 R. N... 100644 100644 100644 fff ggg R100 renamed.js\told.js', 'u UU N... 100644 100644 100644 100644 h1 h2 h3 clash.txt', '? untracked.txt'].join('\n');
  const r = GIT.parsearStatus(s);
  assert.deepStrictEqual([r.rama, r.upstream, r.ahead, r.behind], ['main', 'origin/main', 2, 1]);
  assert.deepStrictEqual(r.archivos.map((a) => [a.ruta, a.tipo]), [['src/app.js', 'modified'], ['new file.txt', 'added'], ['gone.md', 'deleted'], ['renamed.js', 'renamed'], ['clash.txt', 'conflict'], ['untracked.txt', 'untracked']]);
  const sin = GIT.parsearStatus('# branch.oid abcdef1234\n# branch.head (detached)\n');
  assert.deepStrictEqual([sin.rama, sin.upstream, sin.archivos.length], ['abcdef1', '', 0]);
  assert.deepStrictEqual(GIT.parsearStatus('').archivos, []);
});
test('git: shortstat and log parsers', () => {
  assert.deepStrictEqual(GIT.parsearShortstat(' 3 files changed, 10 insertions(+), 2 deletions(-)\n'), { archivos: 3, mas: 10, menos: 2 });
  assert.deepStrictEqual(GIT.parsearShortstat(' 1 file changed, 1 insertion(+)\n'), { archivos: 1, mas: 1, menos: 0 });
  assert.deepStrictEqual(GIT.parsearShortstat(' 1 file changed, 4 deletions(-)\n'), { archivos: 1, mas: 0, menos: 4 });
  assert.deepStrictEqual(GIT.parsearShortstat(''), { archivos: 0, mas: 0, menos: 0 });
  assert.deepStrictEqual(GIT.parsearLog('abc1234\x1ffix bug\x1fAna\x1f2 hours ago\ndef5678\x1fadd x\x1fBo\x1f3 days ago'), [{ hash: 'abc1234', asunto: 'fix bug', autor: 'Ana', cuando: '2 hours ago' }, { hash: 'def5678', asunto: 'add x', autor: 'Bo', cuando: '3 days ago' }]);
});
const hayGit = (() => { try { execFileSync('git', ['--version']); return true; } catch { return false; } })();
test('git: real repo — state, log, commit and a folder that is not a repo', { skip: !hayGit }, async () => {
  const d = tmp(), g = (...a) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=t@t', ...a], { cwd: d, stdio: 'pipe' });
  execFileSync('git', ['init', '-q', '-b', 'main', d]);
  fs.writeFileSync(path.join(d, 'a.txt'), 'one\ntwo\n'); g('add', '-A'); g('commit', '-q', '-m', 'first');
  assert.deepStrictEqual(await GIT.estadoGit(d), { rama: 'main', oid: (await GIT.estadoGit(d)).oid, upstream: '', ahead: 0, behind: 0, archivos: [], mas: 0, menos: 0, cambiados: 0, worktree: null });
  fs.writeFileSync(path.join(d, 'a.txt'), 'one\nTWO\nthree\n'); fs.writeFileSync(path.join(d, 'b.txt'), 'new\n');
  const e = await GIT.estadoGit(d);
  assert.deepStrictEqual([e.rama, e.cambiados, e.mas, e.menos], ['main', 2, 2, 1]);
  assert.deepStrictEqual(e.archivos.map((a) => [a.ruta, a.tipo]).sort(), [['a.txt', 'modified'], ['b.txt', 'untracked']]);
  assert.strictEqual((await GIT.accionGit(d, 'commit', '   ')).ok, false, 'empty message is refused');
  const c = await GIT.accionGit(d, 'commit', 'second commit', { env: { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@t' } });
  assert.strictEqual(c.ok, true, c.salida);
  assert.strictEqual((await GIT.estadoGit(d)).cambiados, 0);
  assert.deepStrictEqual((await GIT.logGit(d, 5)).map((l) => l.asunto), ['second commit', 'first']);
  const push = await GIT.accionGit(d, 'push');
  assert.strictEqual(push.ok, false); assert.ok(push.salida.length > 0, 'push without a remote shows git\'s message');
  assert.strictEqual((await GIT.accionGit(d, 'borrar-todo')).ok, false, 'only pull / commit / push exist');
  const fuera = tmp();
  assert.strictEqual(await GIT.estadoGit(fuera), null);
  assert.strictEqual(await GIT.estadoGit('/no/existe'), null);
  fs.rmSync(d, { recursive: true, force: true }); fs.rmSync(fuera, { recursive: true, force: true });
});
