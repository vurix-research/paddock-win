// Same task in N agents (renderer/js/paralelo-core.js): plan validation, branch names, ordering of the comparison.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validarPlan, ramasPara, ordenarComparacion, MAX_TAREA } from '../renderer/js/paralelo-core.js';

const A = (id, instalado = true) => ({ id, nombre: id, instalado });

test('validarPlan: folder, 2-4 installed agents, task of 1-4000 characters', () => {
  const ok = { carpeta: '/r', n: 2, agentes: [A('claude'), A('codex')], tarea: 'do it' };
  assert.equal(validarPlan(ok).ok, true);
  assert.equal(validarPlan({ ...ok, carpeta: '  ' }).ok, false);
  assert.equal(validarPlan({ ...ok, n: 1, agentes: [A('claude')] }).ok, false);
  assert.equal(validarPlan({ ...ok, n: 5, agentes: Array(5).fill(A('claude')) }).ok, false);
  assert.equal(validarPlan({ ...ok, n: 3 }).ok, false, 'rows must match n');
  assert.equal(validarPlan({ ...ok, agentes: [A('claude'), A('codex', false)] }).ok, false, 'not installed');
  assert.equal(validarPlan({ ...ok, tarea: '   ' }).ok, false);
  assert.equal(validarPlan({ ...ok, tarea: 'x'.repeat(MAX_TAREA) }).ok, true);
  assert.equal(validarPlan({ ...ok, tarea: 'x'.repeat(MAX_TAREA + 1) }).ok, false);
  assert.equal(validarPlan({}).ok, false);
  assert.equal(validarPlan().ok, false);
});

test('ramasPara: par-<first 4 words>-<agent>-<i>, safe and short', () => {
  assert.deepEqual(ramasPara('Add a login page with OAuth please', [A('claude'), A('codex')]), ['par-add-a-login-page-claude-1', 'par-add-a-login-page-codex-2']);
  const largas = ramasPara('Ünïcode/Tâsk with ../ weird *chars* and more', [A('claude-code'), A('a'.repeat(40))]);
  for (const r of largas) { assert.match(r, /^par-[a-z0-9-]+-\d$/); assert.ok(r.length <= 40, r); assert.ok(!r.includes('..') && !r.includes('/')); }
  assert.equal(new Set(largas).size, 2);
  assert.match(ramasPara('!!!', [A('x')])[0], /^par-task-x-1$/);
  assert.deepEqual(ramasPara('t', []), []);
});

test('ordenarComparacion: clean merges with commits first, failures last, stable ties', () => {
  const s = (commits, limpio = true, adds = 1, dels = 0) => ({ ok: true, commits, limpio, adds, dels });
  const x = (id, stats) => ({ id, stats });
  const orden = ordenarComparacion([x('sin-commits', s(0)), x('fallo', { ok: false }), x('choca', s(5, false)), x('poco', s(1)), x('mucho', s(3)), x('desconocido', undefined), x('mucho-corto', s(3, true, 0, 0))]);
  assert.deepEqual(orden.map((o) => o.id), ['mucho-corto', 'mucho', 'poco', 'choca', 'sin-commits', 'fallo', 'desconocido']);
  assert.deepEqual(ordenarComparacion([x('a', s(1)), x('b', s(1))]).map((o) => o.id), ['a', 'b']);
  assert.deepEqual(ordenarComparacion(null), []);
});
