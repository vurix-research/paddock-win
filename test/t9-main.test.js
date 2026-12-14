// T9: transcript tail (live view of outside sessions), session views from the poller, tablero.json positions, whiteboard setting.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('../main/transcripto');
const X = require('../main/externas');
const { limpiarTablero } = require('../main/tablero');
const { limpiar } = require('../main/ajustes');

const linea = (o) => JSON.stringify(o) + '\n';
const prompt = (t) => linea({ type: 'user', message: { role: 'user', content: t } });
const texto = (t) => linea({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: t }] } });
const herr = (id, name, input) => linea({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } });
const resultado = (id, error) => linea({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'x', ...(error ? { is_error: true } : {}) }] }, toolUseResult: {} });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-t9-'));

test('transcript: prompts, text, tool calls with their result; internal lines and thinking are left out', () => {
  const t = T.nuevoTail();
  T.aplicarTexto(t, [
    linea({ type: 'mode', mode: 'normal' }),
    linea({ type: 'user', isMeta: true, message: { role: 'user', content: 'caveat' } }),
    prompt('<command-name>/clear</command-name>'),
    prompt('Fix the login bug'),
    linea({ type: 'assistant', message: { content: [{ type: 'thinking', thinking: 'hmm' }, { type: 'text', text: 'Looking at it.' }] } }),
    herr('t1', 'Bash', { command: 'npm test', description: 'run' }),
    resultado('t1'),
    herr('t2', 'Edit', { file_path: '/srv/api/main/x.js', old_string: 'a', new_string: 'b' }),
    resultado('t2', true),
    herr('t3', 'Grep', { pattern: 'TODO' }),
    linea({ type: 'user', message: { content: [{ type: 'text', text: 'second prompt' }] } }),
  ].join(''));
  assert.deepStrictEqual(t.entradas.map((e) => [e.k, e.t]), [['u', 'Fix the login bug'], ['a', 'Looking at it.'], ['h', 'Bash(npm test)'], ['h', 'Edit(x.js)'], ['h', 'Grep(TODO)'], ['u', 'second prompt']]);
  assert.deepStrictEqual(t.entradas.filter((e) => e.k === 'h').map((e) => e.ok), [true, false, undefined], 'ok / error / still running');
  assert.strictEqual(t.pendientes.size, 1);
  assert.strictEqual(T.textoPrompt({ type: 'user', message: { content: [{ type: 'tool_result' }] } }), '');
});

test('transcript: the ring is capped and sidechain lines are ignored', () => {
  const t = T.nuevoTail();
  let s = ''; for (let i = 0; i < 300; i++) s += texto('line ' + i);
  s += linea({ type: 'assistant', isSidechain: true, message: { content: [{ type: 'text', text: 'sub-agent' }] } });
  T.aplicarTexto(t, s);
  assert.strictEqual(t.entradas.length, T.MAX_ENTRADAS);
  assert.strictEqual(t.entradas[t.entradas.length - 1].t, 'line 299');
});

test('tail: first read takes the end of the file, later reads only what was appended, a cut line waits for its end', () => {
  const d = tmp(), f = path.join(d, 's.jsonl');
  let grande = ''; for (let i = 0; i < 4000; i++) grande += texto('old message number ' + i + ' ' + 'x'.repeat(60));
  fs.writeFileSync(f, grande);
  assert.ok(fs.statSync(f).size > T.INICIO_BYTES);
  const t = T.nuevoTail();
  assert.ok(T.leerNuevo(t, f));
  assert.ok(t.entradas.length > 0 && t.pos === fs.statSync(f).size);
  assert.strictEqual(t.entradas[t.entradas.length - 1].t.slice(0, 22), 'old message number 399', 'ends at the last line');
  const rev = t.rev;
  assert.strictEqual(T.leerNuevo(t, f), false, 'unchanged file: nothing to do');
  const extra = prompt('new question');
  fs.appendFileSync(f, extra.slice(0, 20));                    // half a line
  assert.strictEqual(T.leerNuevo(t, f), false); assert.strictEqual(t.rev, rev);
  fs.appendFileSync(f, extra.slice(20) + herr('z1', 'Bash', { command: 'ls' }));
  assert.ok(T.leerNuevo(t, f));
  assert.deepStrictEqual(t.entradas.slice(-2).map((e) => e.t), ['new question', 'Bash(ls)']);
  // it did not re-read the whole file: only the appended bytes were parsed
  assert.strictEqual(t.pos, fs.statSync(f).size);
  fs.writeFileSync(f, prompt('after truncate'));              // the file got shorter: start over
  assert.ok(T.leerNuevo(t, f));
  assert.deepStrictEqual(t.entradas.map((e) => e.t), ['after truncate']);
  fs.rmSync(d, { recursive: true });
});

test('pending AskUserQuestion → "needs you" block with the question and its options', () => {
  const t = T.nuevoTail();
  T.aplicarTexto(t, herr('q1', 'AskUserQuestion', { questions: [{ question: 'Which database?', header: 'DB', options: [{ label: 'Postgres', description: 'robust' }, { label: 'SQLite', description: 'simple' }], multiSelect: false }] }));
  const p = T.pedido(t, { estado: 'necesita', necesita: 'pregunta', espera: 'a question' });
  assert.strictEqual(p.tipo, 'pregunta');
  assert.strictEqual(p.preguntas[0].pregunta, 'Which database?');
  assert.deepStrictEqual(p.preguntas[0].opciones.map((o) => o.label), ['Postgres', 'SQLite']);
  assert.strictEqual(T.pedido(t, { estado: 'trabajando', necesita: null }), null, 'only when the session is waiting');
  T.aplicarTexto(t, resultado('q1'));
  assert.strictEqual(T.pedido(t, { estado: 'necesita', necesita: 'pregunta', espera: 'a question' }).preguntas[0].pregunta, 'a question', 'answered: falls back to the waitingFor text');
});

test('waiting for a permission → the pending tool call (not an AskUserQuestion), with its command', () => {
  const t = T.nuevoTail();
  T.aplicarTexto(t, herr('a', 'Read', { file_path: '/x/y.js' }) + resultado('a') + herr('b', 'Bash', { command: 'npm run build -- --prod', description: 'Build' }));
  const p = T.pedido(t, { estado: 'necesita', necesita: 'permiso', espera: 'approve Bash(npm run build)' });
  assert.strictEqual(p.tipo, 'permiso');
  assert.strictEqual(p.texto, 'Bash(npm run build -- --prod)');
  assert.strictEqual(p.detalle, 'npm run build -- --prod');
  assert.strictEqual(T.pedido(T.nuevoTail(), { estado: 'necesita', necesita: 'permiso', espera: 'approve Bash(x)' }).texto, 'approve Bash(x)', 'no pending call known: the waitingFor text');
});

test('transcript path: the cwd slug first, then a search; a bad session id is refused', () => {
  const d = tmp();
  fs.mkdirSync(path.join(d, 'projects', '-srv-work-api'), { recursive: true }); fs.mkdirSync(path.join(d, 'projects', 'otro'), { recursive: true });
  fs.writeFileSync(path.join(d, 'projects', '-srv-work-api', 'abc.jsonl'), '');
  fs.writeFileSync(path.join(d, 'projects', 'otro', 'def.jsonl'), '');
  assert.strictEqual(T.rutaTranscripto(d, 'abc', '/srv/work/api'), path.join(d, 'projects', '-srv-work-api', 'abc.jsonl'));
  assert.strictEqual(T.rutaTranscripto(d, 'def', '/srv/work/api'), path.join(d, 'projects', 'otro', 'def.jsonl'));
  assert.strictEqual(T.rutaTranscripto(d, '../x', ''), ''); assert.strictEqual(T.rutaTranscripto(d, 'nope', ''), '');
  fs.rmSync(d, { recursive: true });
});

test('crearExternas: pushes a view when the transcript grows or the "needs you" block changes, and not otherwise', async () => {
  const claude = tmp(), ses = path.join(claude, 'sessions'); fs.mkdirSync(ses, { recursive: true });
  const proc = path.join(claude, 'proc'); fs.mkdirSync(path.join(proc, '900'), { recursive: true });
  const stat = (ppid) => `900 (claude) S ${ppid} 0 0 0 0 0 0 0 0 0 0 0 0 0 20 0 1 0 5000 0 0`;
  fs.writeFileSync(path.join(proc, '900', 'stat'), stat(1));
  const jsonl = path.join(claude, 'projects', '-srv-a'); fs.mkdirSync(jsonl, { recursive: true });
  const f = path.join(jsonl, 'sess-1.jsonl'); fs.writeFileSync(f, prompt('hello'));
  const escribirSes = (extra) => fs.writeFileSync(path.join(ses, '900.json'), JSON.stringify({ pid: 900, procStart: '5000', sessionId: 'sess-1', cwd: '/srv/a', kind: 'interactive', status: 'busy', ...extra }));
  escribirSes({});
  const vistas = [];
  const e = X.crearExternas({ dirClaude: claude, proc, alVista: (v) => vistas.push(v) });
  await e.tick();
  assert.strictEqual(vistas.length, 1); assert.deepStrictEqual(vistas[0].entradas.map((x) => x.t), ['hello']);
  await e.tick(); assert.strictEqual(vistas.length, 1, 'nothing changed: nothing sent');
  fs.appendFileSync(f, herr('b1', 'Bash', { command: 'npm test' }));
  await e.tick(); assert.strictEqual(vistas.length, 2); assert.strictEqual(vistas[1].entradas[1].t, 'Bash(npm test)');
  escribirSes({ status: 'waiting', waitingFor: 'approve Bash(npm test)', statusUpdatedAt: Date.now() });
  fs.utimesSync(path.join(ses, '900.json'), new Date(), new Date(Date.now() + 5000));
  await e.tick(); assert.strictEqual(vistas.length, 3); assert.strictEqual(vistas[2].pedido.tipo, 'permiso'); assert.strictEqual(vistas[2].pedido.texto, 'Bash(npm test)');
  assert.strictEqual(e.vistaDe('sess-1').pedido.tipo, 'permiso'); assert.strictEqual(e.vistaDe('nope'), null);
  fs.rmSync(claude, { recursive: true });
});

test('tablero.json keeps the positions of outside cards by session id (validated, capped)', () => {
  const t = limpiarTablero({ externas: [
    { id: 'sess-1', caja: { x: 10.4, y: -20, w: 700, h: 400 }, espacio: 1 },
    { id: 'sess-1', caja: { x: 0, y: 0, w: 600, h: 372 } },        // duplicate
    { id: '../evil', caja: { x: 0, y: 0 } }, { id: 5 }, null,
    { id: 'sess-2', caja: { x: 'a', y: 5, w: 10, h: 10 }, espacio: 99 },
  ] });
  assert.deepStrictEqual(t.externas.map((x) => x.id), ['sess-1', 'sess-2']);
  assert.deepStrictEqual(t.externas[0].caja, { x: 10, y: -20, w: 700, h: 400 });
  assert.deepStrictEqual(t.externas[1].caja, { x: 0, y: 5, w: 340, h: 200 }, 'bad numbers get safe values');
  assert.strictEqual(t.externas[1].espacio, t.espacios[0].id, 'unknown space → the first one');
  assert.deepStrictEqual(limpiarTablero({}).externas, []);
  const muchas = limpiarTablero({ externas: Array.from({ length: 300 }, (_, i) => ({ id: 's' + i, caja: {} })) });
  assert.strictEqual(muchas.externas.length, 100);
});

test('whiteboard tools setting: off by default, only booleans are taken', () => {
  assert.strictEqual(limpiar({}).pizarra, false);
  assert.strictEqual(limpiar({ pizarra: true }).pizarra, true);
  assert.strictEqual(limpiar({ pizarra: 'yes' }).pizarra, false);
});
