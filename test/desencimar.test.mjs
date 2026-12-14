// No card on top of another: overlapping cards move to a free spot; the one that changed last stays.
import test from 'node:test';
import assert from 'node:assert';
import { desencimar } from '../renderer/js/desencimar-core.js';
import { solapan, lugarLibre } from '../renderer/js/geometria.js';

const libre = (o, tam, cerca, op) => lugarLibre(o, tam, cerca, { ...op, reservada: null });
const caja = (x, y, w = 600, h = 372) => ({ x, y, w, h });
const aplicar = (items, mov) => items.map((it) => { const m = mov.find((v) => v.key === it.key); return m ? { ...it.caja, x: m.x, y: m.y } : it.caja; });
const sinChoques = (cajas) => cajas.every((a, i) => cajas.every((b, j) => i >= j || !solapan(a, b, -4)));

test('cards apart stay where they are', () => {
  assert.deepStrictEqual(desencimar([{ key: 'a', caja: caja(0, 0) }, { key: 'b', caja: caja(700, 0) }], { libre }), []);
});

test('a new card on top of an old one is the one that moves, and ends up uncovered', () => {
  const items = [{ key: 'a', caja: caja(0, 0) }, { key: 'b', caja: caja(100, 50) }];
  const mov = desencimar(items, { libre, antes: new Map([['a', caja(0, 0)]]) });
  assert.deepStrictEqual(mov.map((m) => m.key), ['b']);
  assert.ok(sinChoques(aplicar(items, mov)));
});

test('the card you just dragged onto another keeps its spot; the other one moves', () => {
  const items = [{ key: 'a', caja: caja(0, 0) }, { key: 'b', caja: caja(100, 50) }];
  const antes = new Map([['a', caja(0, 0)], ['b', caja(900, 0)]]);
  const mov = desencimar(items, { libre, antes });
  assert.deepStrictEqual(mov.map((m) => m.key), ['a']);
});

test('a pile of six cards comes apart with no overlaps, and notes are never covered', () => {
  const items = Array.from({ length: 6 }, (_, i) => ({ key: 'k' + i, caja: caja(i * 30, i * 20) }));
  const nota = caja(-700, 0, 300, 300);
  const mov = desencimar(items, { libre, fijas: [nota] });
  const cajas = aplicar(items, mov);
  assert.ok(sinChoques([...cajas, nota]));
});
