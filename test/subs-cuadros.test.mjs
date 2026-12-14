import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cajasSubs, SUB } from '../renderer/js/geometria.js';

test('cajasSubs: squares sit right of the card, in rows that fit its height, then a new column', () => {
  const r = cajasSubs(400, 300, 5);
  assert.equal(r.length, 5);
  for (const c of r) { assert.ok(c.x >= 400 + SUB.sep); assert.ok(c.d.startsWith('M400.0 150.0')); }
  const filas = Math.floor((300 + SUB.hueco) / (SUB.lado + SUB.hueco));   // 3
  assert.equal(r[0].x, r[filas - 1].x);
  assert.ok(r[filas].x > r[0].x);
  assert.equal(cajasSubs(400, 60, 1)[0].x, 400 + SUB.sep);              // a short card still gets one row
  assert.deepEqual(cajasSubs(400, 300, 0), []);
});
