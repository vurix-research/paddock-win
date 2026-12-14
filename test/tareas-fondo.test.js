const { test } = require('node:test');
const assert = require('node:assert/strict');
const T = require('../main/transcripto.js');

const ts = (min) => new Date(Date.UTC(2026, 11, 12, 20, min)).toISOString();
const usoBash = (id, desc) => ({ type: 'assistant', timestamp: ts(0), message: { content: [{ type: 'tool_use', id, name: 'Bash', input: { command: 'npm test', description: desc, run_in_background: true } }] } });
const resultado = (id, bg) => ({ type: 'user', timestamp: ts(0), toolUseResult: { backgroundTaskId: bg }, message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'Command running in background with ID: ' + bg }] } });
const aviso = (bg, estado, min) => ({ type: 'user', timestamp: ts(min), message: { content: `<task-notification>\n<task-id>${bg}</task-id>\n<status>${estado}</status>\n</task-notification>` } });

test('background tasks: born from backgroundTaskId, finished by a task-notification, shown 10 min after the end', () => {
  const t = T.nuevoTail();
  for (const e of [usoBash('tu1', 'Run the tests'), resultado('tu1', 'b4zfg24f9'), usoBash('tu2', 'Wait for CI'), resultado('tu2', 'bmyrxemce')]) T.aplicar(t, e);
  let l = T.tareasDe(t, Date.parse(ts(1)));
  assert.deepEqual(l.map((x) => [x.id, x.desc, x.fin]), [['b4zfg24f9', 'Run the tests', false], ['bmyrxemce', 'Wait for CI', false]]);
  T.aplicar(t, aviso('b4zfg24f9', 'completed', 2));
  T.aplicar(t, aviso('bmyrxemce', 'failed', 3));
  T.aplicar(t, aviso('a9cf822588240ae46', 'completed', 3));   // a sub-agent's notice: not a shell task, ignored
  l = T.tareasDe(t, Date.parse(ts(5)));
  assert.deepEqual(l.map((x) => [x.id, x.fin, x.mal]), [['b4zfg24f9', true, false], ['bmyrxemce', true, true]]);
  assert.deepEqual(T.tareasDe(t, Date.parse(ts(12))).map((x) => x.id), ['bmyrxemce']);   // the first ended 10 min ago: gone
  assert.deepEqual(T.tareasDe(t, Date.parse(ts(30))), []);
});
