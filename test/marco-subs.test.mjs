import test from 'node:test';
import assert from 'node:assert';
import { cajaReal, nSubs, SUB } from '../renderer/js/geometria.js';
import { marcoEquipo, PAD_EQUIPO } from '../renderer/js/teams-core.js';

test('cajaReal: an outside Claude card with sub-agents takes its squares too; shells and plain cards do not grow', () => {
  const caja = { x: 100, y: 50, w: 400, h: 300 };
  assert.deepStrictEqual(cajaReal({ caja }), caja);
  assert.deepStrictEqual(cajaReal({ caja, tipo: 'shell', subagentes: [{}] }), caja);
  const c = { caja, subagentes: [{ id: 'a' }], tareas: [{ id: 't' }] };
  assert.strictEqual(nSubs(c), 2);
  const r = cajaReal(c);
  assert.ok(r.x === caja.x && r.w >= caja.w + SUB.sep + SUB.lado, 'squares on the right are inside the footprint');
  assert.ok(r.y <= caja.y && r.y + r.h >= caja.y + caja.h);
});

test('team frame wraps the sub-agent squares of its members', () => {
  const a = { caja: { x: 0, y: 0, w: 400, h: 300 } }, b = { caja: { x: 0, y: 400, w: 400, h: 300 }, subagentes: [{ id: 's' }] };
  const m = marcoEquipo([a, b].map(cajaReal));
  const rb = cajaReal(b);
  assert.ok(m.x + m.w >= rb.x + rb.w + PAD_EQUIPO.lado - 0.5, 'right edge covers the squares');
  assert.ok(m.y + m.h >= rb.y + rb.h);
});
