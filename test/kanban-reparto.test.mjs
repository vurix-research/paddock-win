// Kanban auto-assign: free agent rules, Doing / Done / back to To do, one task per agent, amber mark.
import test from 'node:test';
import assert from 'node:assert';
import { crearKanban, nuevaTarjeta } from '../renderer/js/nodos-core.js';
import { esLibre, elegirAgente, asignar, seguir, ronda, deshacerAsignacion, columnasDe, puedeRepartir } from '../renderer/js/kanban-reparto-core.js';

const ag = (clave, estado = 'listo', o = {}) => ({ clave, nombre: clave.toUpperCase(), estado, espacio: 1, fin: false, puedeOrdenes: true, ocupado: false, ...o });
const tablero = (titulos = ['A'], o = {}) => { const k = { ...crearKanban(1, 1, 0, 0), autoasignar: true, ...o }; for (const t of titulos) nuevaTarjeta(k, 1, t); return k; };
const nombres = (k, i) => k.columnas[i].tarjetas.map((t) => t.titulo);

test('esLibre: only Ready agents that take orders and hold nothing', () => {
  assert.ok(esLibre(ag('c:1')));
  for (const e of ['trabajando', 'necesita', 'error', 'pausada', 'detenida']) assert.ok(!esLibre(ag('c:1', e)), e);
  assert.ok(!esLibre(ag('x:1', 'listo', { puedeOrdenes: false })));
  assert.ok(!esLibre(ag('c:1', 'listo', { fin: true })));
  assert.ok(!esLibre(ag('c:1', 'listo', { ocupado: true })));
  assert.ok(!esLibre(ag('c:1'), new Set(['c:1'])));
});

test('elegirAgente: same workspace first, then any', () => {
  const l = [ag('c:1', 'listo', { espacio: 2 }), ag('c:2', 'listo', { espacio: 1 })];
  assert.equal(elegirAgente(l, new Set(), 1).clave, 'c:2');
  assert.equal(elegirAgente(l, new Set(['c:2']), 1).clave, 'c:1');
  assert.equal(elegirAgente([ag('c:1', 'trabajando')], new Set(), 1), null);
});

test('needs 3 columns; columns by position', () => {
  const k = tablero();
  const c = columnasDe(k); assert.equal(c.pendiente, k.columnas[0]); assert.equal(c.curso, k.columnas[1]); assert.equal(c.hecha, k.columnas[2]);
  k.columnas.pop(); assert.ok(!puedeRepartir(k)); assert.deepEqual(asignar(k, [ag('c:1')], new Set()), []);
});

test('asignar: off does nothing; on moves the card to Doing with the agent and builds the order', () => {
  const off = tablero(['A'], { autoasignar: false });
  assert.deepEqual(asignar(off, [ag('c:1')], new Set()), []);
  const k = tablero(['Fix login']);
  const r = asignar(k, [ag('c:1')], new Set());
  assert.equal(r.length, 1); assert.equal(r[0].agente.clave, 'c:1');
  assert.match(r[0].texto, /Fix login/);
  assert.deepEqual(nombres(k, 0), []); assert.deepEqual(nombres(k, 1), ['Fix login']);
  assert.deepEqual(k.columnas[1].tarjetas[0].reparto, { clave: 'c:1', nombre: 'C:1', vio: false, necesita: false });
});

test('one task per agent; never to busy agents; empty cards skipped', () => {
  const k = tablero(['A', 'B', '']);
  const r = asignar(k, [ag('c:1'), ag('c:2', 'trabajando'), ag('c:3', 'necesita')], new Set());
  assert.equal(r.length, 1); assert.deepEqual(nombres(k, 0), ['B', '']);
  const k2 = tablero(['A', 'B']);
  assert.equal(asignar(k2, [ag('c:1'), ag('c:2')], new Set()).length, 2);
});

test('one task per agent across boards (ronda)', () => {
  const k1 = tablero(['A']), k2 = tablero(['B'], { id: 2 });
  const r = ronda([k1, k2], [ag('c:1')]);
  assert.equal(r.tareas.length, 1);
  assert.equal(nombres(k2, 0).length + nombres(k1, 0).length, 1);
  // next round: the agent holds a card, so nobody else is sent
  assert.equal(ronda([k1, k2], [ag('c:1')]).tareas.length, 0);
});

test('Done only after the agent worked and is Ready again', () => {
  const k = tablero(['A']); asignar(k, [ag('c:1')], new Set());
  assert.deepEqual(seguir(k, [ag('c:1', 'listo')]), []);            // still Ready, never seen working: stays in Doing
  assert.deepEqual(nombres(k, 1), ['A']);
  seguir(k, [ag('c:1', 'trabajando')]);
  assert.equal(k.columnas[1].tarjetas[0].reparto.vio, true);
  assert.deepEqual(nombres(k, 1), ['A']);
  const c = seguir(k, [ag('c:1', 'listo')]);
  assert.equal(c[0].tipo, 'hecha'); assert.deepEqual(nombres(k, 2), ['A']); assert.equal(k.columnas[2].tarjetas[0].reparto, undefined);
  // the agent is free again for the next card
  nuevaTarjeta(k, 1, 'B');
  assert.equal(asignar(k, [ag('c:1')], new Set()).length, 1);
});

test('necesita: amber mark, the card does not move; clears when it works again', () => {
  const k = tablero(['A']); asignar(k, [ag('c:1')], new Set());
  seguir(k, [ag('c:1', 'trabajando')]);
  const c = seguir(k, [ag('c:1', 'necesita')]);
  assert.equal(c[0].tipo, 'necesita'); assert.equal(k.columnas[1].tarjetas[0].reparto.necesita, true);
  assert.deepEqual(seguir(k, [ag('c:1', 'necesita')]), []);
  seguir(k, [ag('c:1', 'trabajando')]);
  assert.equal(k.columnas[1].tarjetas[0].reparto.necesita, false);
  assert.deepEqual(nombres(k, 1), ['A']);
  assert.ok(!esLibre(ag('c:1', 'necesita')));
});

test('agent gone: the card goes back to To do (top), unassigned', () => {
  const k = tablero(['A', 'B']); asignar(k, [ag('c:1')], new Set());
  assert.deepEqual(nombres(k, 1), ['A']);
  const c = seguir(k, []);
  assert.equal(c[0].tipo, 'devuelta'); assert.deepEqual(nombres(k, 0), ['A', 'B']); assert.deepEqual(nombres(k, 1), []);
  assert.equal(k.columnas[0].tarjetas[0].reparto, undefined);
  const k2 = tablero(['A']); asignar(k2, [ag('x:1')], new Set());
  seguir(k2, [ag('x:1', 'trabajando', { fin: true })]);
  assert.deepEqual(nombres(k2, 0), ['A']);
});

test('a card moved by hand to To do / Done releases its agent', () => {
  const k = tablero(['A']); asignar(k, [ag('c:1')], new Set());
  const t = k.columnas[1].tarjetas[0]; k.columnas[1].tarjetas.pop(); k.columnas[2].tarjetas.push(t);
  assert.equal(seguir(k, [ag('c:1')])[0].tipo, 'soltada'); assert.equal(t.reparto, undefined);
});

test('deshacerAsignacion: a refused order puts the card back', () => {
  const k = tablero(['A']); const [x] = asignar(k, [ag('c:1')], new Set());
  assert.ok(deshacerAsignacion(k, x.t)); assert.deepEqual(nombres(k, 0), ['A']); assert.equal(x.t.reparto, undefined);
});

test('main sanitizer keeps autoasignar and the card assignment', async () => {
  const { createRequire } = await import('node:module');
  const { limpiarNodos } = createRequire(import.meta.url)('../main/nodos.js');
  const k = tablero(['A']); asignar(k, [ag('c:1')], new Set());
  const [r] = limpiarNodos([JSON.parse(JSON.stringify(k))], new Set([1]));
  assert.equal(r.autoasignar, true);
  assert.deepEqual(r.columnas[1].tarjetas[0].reparto, { clave: 'c:1', nombre: 'C:1', vio: false, necesita: false });
  const [off] = limpiarNodos([JSON.parse(JSON.stringify(tablero(['A'], { autoasignar: false })))], new Set([1]));
  assert.equal('autoasignar' in off, false);
});
