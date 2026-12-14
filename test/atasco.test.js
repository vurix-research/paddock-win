const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../main/atasco-core');
const { crearRevisor } = require('../main/atasco');

const MIN = 60000;
const obs = (ahora, o = {}) => ({ trabajando: true, tam: 100, herramientaLarga: false, ahora, ...o });

test('limpiarMinutos: only off / 5 / 10 / 20, default 10', () => {
  assert.deepStrictEqual([0, 5, 10, 20].map(C.limpiarMinutos), [0, 5, 10, 20]);
  for (const v of [undefined, null, '', 7, -1, 'x', NaN, 99]) assert.strictEqual(C.limpiarMinutos(v), 10);
});
test('stuck after the threshold without growth, notified once', () => {
  let r = C.paso(null, obs(0), 10);
  assert.strictEqual(r.atascado, false);
  r = C.paso(r.est, obs(9 * MIN), 10); assert.strictEqual(r.atascado, false);
  r = C.paso(r.est, obs(10 * MIN), 10); assert.deepStrictEqual([r.atascado, r.nuevo], [true, true]);
  r = C.paso(r.est, obs(11 * MIN), 10); assert.deepStrictEqual([r.atascado, r.nuevo], [true, false]);
});
test('growth or a state change clears it and starts a new episode', () => {
  let r = C.paso(null, obs(0), 5); r = C.paso(r.est, obs(6 * MIN), 5); assert.strictEqual(r.atascado, true);
  const g = C.paso(r.est, obs(7 * MIN, { tam: 200 }), 5); assert.strictEqual(g.atascado, false);
  const s = C.paso(r.est, obs(7 * MIN, { trabajando: false }), 5); assert.deepStrictEqual([s.atascado, s.est], [false, null]);
  const n = C.paso(g.est, obs(13 * MIN, { tam: 200 }), 5); assert.deepStrictEqual([n.atascado, n.nuevo], [true, true]);
});
test('a running Bash tool counts double; off never flags; unknown size never flags', () => {
  let r = C.paso(null, obs(0, { herramientaLarga: true }), 5);
  r = C.paso(r.est, obs(9 * MIN, { herramientaLarga: true }), 5); assert.strictEqual(r.atascado, false);
  r = C.paso(r.est, obs(10 * MIN, { herramientaLarga: true }), 5); assert.strictEqual(r.atascado, true);
  assert.strictEqual(C.paso({ tam: 100, desde: 0, atascado: false, avisado: false }, obs(99 * MIN), 0).atascado, false);
  assert.strictEqual(C.paso(null, obs(0, { tam: null }), 5).est, null);
});
test('obsDeTail: size and pending Bash', () => {
  const t = { pos: 50, lecturas: 1, pendientes: new Map([['a', { nombre: 'Bash' }]]) };
  assert.deepStrictEqual(C.obsDeTail(t), { tam: 50, herramientaLarga: true });
  assert.strictEqual(C.obsDeTail({ pos: 0, lecturas: 0, pendientes: new Map() }).tam, null);
});
test('vigia keeps one record per key and forgets the gone ones', () => {
  const v = C.crearVigia();
  v.evaluar('a', obs(0), 5); v.evaluar('b', obs(0), 5);
  assert.strictEqual(v.evaluar('a', obs(6 * MIN), 5).nuevo, true);
  v.limpiar(new Set(['a'])); assert.strictEqual(v.tamano, 1);
});
test('revisor: finds the transcript, flags a quiet console, validates input', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atasco-'));
  const cwd = '/tmp/proy x', slug = cwd.replace(/[^A-Za-z0-9]/g, '-'), sid = 'abc-123';
  fs.mkdirSync(path.join(dir, 'projects', slug), { recursive: true });
  const f = path.join(dir, 'projects', slug, sid + '.jsonl');
  fs.writeFileSync(f, JSON.stringify({ type: 'user', message: { content: 'hi' } }) + '\n');
  let ahora = 0;
  const r = crearRevisor({ raices: () => [path.join(dir, 'projects')], ahora: () => ahora });
  const items = JSON.stringify([{ id: 1, sessionId: sid, cwd }, { id: 2, sessionId: '../x', cwd }, { id: 'z' }]);
  assert.deepStrictEqual(r.revisar(items, 5), []);
  ahora = 6 * MIN; assert.deepStrictEqual(r.revisar(items, 5), [1]);
  fs.appendFileSync(f, JSON.stringify({ type: 'assistant', message: { content: 'ok' } }) + '\n');
  assert.deepStrictEqual(r.revisar(items, 5), []);
  assert.deepStrictEqual(r.revisar('not json', 5), []);
  assert.deepStrictEqual(r.revisar('{}', 5), []);
  fs.rmSync(dir, { recursive: true, force: true });
});
