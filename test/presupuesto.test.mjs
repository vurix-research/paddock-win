import test from 'node:test';
import assert from 'node:assert';
import { cruzoPlan, cruzoUsd, umbralPlan, limiteUsd } from '../renderer/js/presupuesto-core.js';

test('plan alert: off, below and above the threshold', () => {
  const av = new Map();
  assert.strictEqual(cruzoPlan(av, '', { pct: 99, reinicia: 1 }, 0), false);
  assert.strictEqual(cruzoPlan(av, '', { pct: 49, reinicia: 1 }, 50), false);
  assert.strictEqual(cruzoPlan(av, '', null, 50), false);
  assert.strictEqual(cruzoPlan(av, '', { pct: 50, reinicia: 1 }, 50), true);
});
test('plan alert fires once per window and again in the next one', () => {
  const av = new Map();
  assert.strictEqual(cruzoPlan(av, '', { pct: 80, reinicia: 100 }, 75), true);
  assert.strictEqual(cruzoPlan(av, '', { pct: 90, reinicia: 100 }, 75), false);
  assert.strictEqual(cruzoPlan(av, '', { pct: 76, reinicia: 200 }, 75), true);
});
test('plan alert is per profile', () => {
  const av = new Map();
  assert.strictEqual(cruzoPlan(av, 'a', { pct: 80, reinicia: 100 }, 75), true);
  assert.strictEqual(cruzoPlan(av, 'b', { pct: 80, reinicia: 100 }, 75), true);
});
test('usd alert fires once per day', () => {
  const st = {};
  assert.strictEqual(cruzoUsd(st, '2026-12-12', 4.99, 5), false);
  assert.strictEqual(cruzoUsd(st, '2026-12-12', 5, 0), false);
  assert.strictEqual(cruzoUsd(st, '2026-12-12', 5, 5), true);
  assert.strictEqual(cruzoUsd(st, '2026-12-12', 9, 5), false);
  assert.strictEqual(cruzoUsd(st, '2026-12-13', 6, 5), true);
});
test('settings values are sanitised', () => {
  assert.strictEqual(umbralPlan('75'), 75); assert.strictEqual(umbralPlan(60), 0); assert.strictEqual(umbralPlan(null), 0);
  assert.strictEqual(limiteUsd('12.345'), 12.35); assert.strictEqual(limiteUsd(-1), 0); assert.strictEqual(limiteUsd('x'), 0); assert.strictEqual(limiteUsd(1e9), 100000);
});
