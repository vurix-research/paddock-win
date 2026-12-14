import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cajasSubs, cajaConSubs, SUB } from '../renderer/js/geometria.js';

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

test('cajaConSubs: the footprint covers the card and its squares; no squares = the card itself', () => {
  const caja = { x: 100, y: 50, w: 400, h: 300 };
  assert.equal(cajaConSubs(caja, 0), caja);
  const f = cajaConSubs(caja, 1);
  assert.equal(f.x, 100); assert.equal(f.w, 400 + SUB.sep + SUB.lado);
  assert.ok(f.y <= 50 && f.y + f.h >= 350);
  const corta = cajaConSubs({ x: 0, y: 0, w: 400, h: 100 }, 1);   // a short card: the square sticks out above and below
  assert.ok(corta.y < 0 && corta.h >= SUB.lado);
});
