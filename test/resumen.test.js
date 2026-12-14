const test = require('node:test');
const assert = require('node:assert');
const { crearResumen, armarTexto, leerSalida, ARGS } = require('../main/resumen');

test('resumen: the text has the title, the last three requests and the answer; nothing to send without a request', () => {
  const t = armarTexto({ titulo: 'Pit wall', pedidos: ['uno', 'dos', 'tres', 'cuatro'], respuesta: 'hecho' });
  assert.ok(!t.includes('uno'));
  assert.match(t, /SESSION TITLE: Pit wall/);
  assert.match(t, /EARLIER REQUEST: dos[\s\S]*LATEST REQUEST: cuatro[\s\S]*AGENT ANSWER: hecho/);
  assert.strictEqual(armarTexto({ titulo: 'x', pedidos: [] }), '');
});

test('resumen: reads "P:" / "R:" lines, "-" means no answer, anything else is null', () => {
  assert.deepStrictEqual(leerSalida('Warning: x\nP: Pide resumir el Pit wall.\nR: Lo resume con Haiku.\n'), { p: 'Pide resumir el Pit wall.', r: 'Lo resume con Haiku.' });
  assert.deepStrictEqual(leerSalida('P: Algo\nR: -'), { p: 'Algo', r: '' });
  assert.strictEqual(leerSalida('lo siento'), null);
});

test('resumen: no tools, hooks, MCP or saved session; text by stdin; same text asked once; a missing command stops asking', async () => {
  for (const a of ['-p', '--no-session-persistence', '--strict-mcp-config', '--disable-slash-commands']) assert.ok(ARGS.includes(a), a);
  assert.strictEqual(ARGS[ARGS.indexOf('--tools') + 1], '');
  assert.match(ARGS[ARGS.indexOf('--settings') + 1], /disableAllHooks/);
  let llamadas = 0, entrada = '', envVisto = null;
  const ejecutar = (cmd, args, op, cb) => {
    llamadas++; envVisto = op.env;
    return { stdin: { end: (t) => { entrada = t; setImmediate(() => cb(null, 'P: Pide algo.\nR: Hizo algo.')); } } };
  };
  const r = crearResumen({ ejecutar, env: () => ({ PATH: '/bin', CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'x' }) });
  const d = { titulo: 't', pedidos: ['hola'], respuesta: 'chau' };
  assert.deepStrictEqual(await r.pedir(d), { p: 'Pide algo.', r: 'Hizo algo.' });
  await r.pedir(d);
  assert.strictEqual(llamadas, 1);
  assert.match(entrada, /LATEST REQUEST: hola/);
  assert.ok(!('CLAUDECODE' in envVisto) && !('CLAUDE_CODE_ENTRYPOINT' in envVisto), 'a nested-session variable does not leak');

  let n2 = 0;
  const falta = crearResumen({ ejecutar: (c, a, o, cb) => { n2++; const e = new Error('no'); e.code = 'ENOENT'; setImmediate(() => cb(e)); return { stdin: { end() {} } }; } });
  assert.strictEqual(await falta.pedir(d), null);
  assert.strictEqual(await falta.pedir({ ...d, respuesta: 'otra' }), null);
  assert.strictEqual(n2, 1);
});
