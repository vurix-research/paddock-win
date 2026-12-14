const test = require('node:test');
const assert = require('node:assert');
const P = require('../main/precios');

const cerca = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('precioDe matches the family by substring', () => {
  assert.strictEqual(P.precioDe('claude-opus-4-5').entrada, 5);
  assert.strictEqual(P.precioDe('claude-sonnet-5-5').salida, 15);
  assert.strictEqual(P.precioDe('claude-haiku-4-5-20251001').entrada, 1);
  assert.strictEqual(P.precioDe('gpt-5'), null);
  assert.strictEqual(P.precioDe(''), null);
});
test('cache write is 1.25x input and cache read 0.1x', () => {
  const p = P.precioDe('claude-sonnet-4-5');
  cerca(p.escritura, 3.75); cerca(p.lectura, 0.3);
});
test('costoFila sums the four token kinds per MTok', () => {
  // sonnet: 1M in = 3, 1M out = 15, 1M read = 0.3, 1M write = 3.75
  cerca(P.costoFila('sonnet', [1e6, 1e6, 1e6, 1e6]), 22.05);
  cerca(P.costoFila('claude-opus-4-5', [1000, 500, 0, 0]), 0.005 + 0.0125);
});
test('unknown model or bad data gives no cost', () => {
  assert.strictEqual(P.costoFila('mystery', [1, 1, 1, 1]), null);
  assert.strictEqual(P.costoFila('opus', null), null);
  assert.strictEqual(P.costoUso('opus', null), null);
  cerca(P.costoFila('opus', [NaN, -5, 'x', undefined]), 0);
});
test('costoUso reads Claude usage fields', () => {
  cerca(P.costoUso('haiku', { input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 1e6, cache_creation_input_tokens: 1e6 }), 1 + 5 + 0.1 + 1.25);
});
test('costoModelos adds known models and flags unknown ones', () => {
  const r = P.costoModelos({ 'claude-haiku-4-5': [1e6, 0, 0, 0], mystery: [10, 10, 0, 0] });
  cerca(r.usd, 1); assert.strictEqual(r.sinPrecio, true);
  assert.strictEqual(P.costoModelos({ opus: [0, 0, 0, 0], x: [0, 0, 0, 0] }).sinPrecio, false);
});

test('transcripto prices each message once and keeps the last repeat of an id', () => {
  const T = require('../main/transcripto');
  const t = T.nuevoTail();
  const linea = (id, out) => JSON.stringify({ type: 'assistant', message: { id, model: 'claude-sonnet-5-5', usage: { input_tokens: 1000, output_tokens: out }, content: [] } }) + '\n';
  T.aplicarTexto(t, linea('m1', 10) + linea('m1', 1000) + linea('m2', 0));
  // m1 final: 1000 in + 1000 out = 0.003 + 0.015; m2: 1000 in = 0.003
  cerca(t.costo, 0.021);
  assert.strictEqual(T.vista(t, null).costo, 0.021);
  const u = T.nuevoTail();
  T.aplicarTexto(u, JSON.stringify({ type: 'assistant', message: { id: 'x', model: 'mystery', usage: { input_tokens: 5 }, content: [] } }) + '\n');
  assert.strictEqual('costo' in T.vista(u, null), false);
});
test('tokens.resumir adds USD per day and for the month', () => {
  const TK = require('../main/tokens');
  const hoy = new Date(2026, 11, 12), dia = TK.claveDia(hoy);
  const r = TK.resumir([{ sesion: 's', cwd: '', dias: { [dia]: { 'claude-haiku-4-5': [1e6, 0, 0, 0], mystery: [5, 5, 0, 0] } } }], { hoy, dias: 3 });
  cerca(r.dias[2].costo, 1); assert.strictEqual(r.dias[2].costoParcial, true);
  cerca(r.mes.costo, 1);
});

test('precioDe: price by generation, most specific pattern first', () => {
  const par = (m) => { const p = P.precioDe(m); return p && [p.entrada, p.salida]; };
  for (const m of ['claude-opus-4-0', 'claude-opus-4-1', 'claude-opus-4-1-20250805', 'claude-opus-4-20250514', 'claude-opus-4', 'claude-3-opus-20240229']) assert.deepStrictEqual(par(m), [15, 75], m);
  for (const m of ['claude-opus-4-5', 'claude-opus-4-5-20251101', 'claude-opus-4-7', 'claude-opus-5', 'opus']) assert.deepStrictEqual(par(m), [5, 25], m);
  assert.deepStrictEqual(par('claude-3-haiku-20240307'), [0.25, 1.25]);
  assert.deepStrictEqual(par('claude-3-5-haiku-20241022'), [0.8, 4]);
  assert.deepStrictEqual(par('claude-haiku-4-5-20251001'), [1, 5]);
  assert.deepStrictEqual(par('claude-sonnet-4-5'), [3, 15]);
  cerca(P.precioDe('claude-opus-4-1').escritura, 15 * 1.25);
});
