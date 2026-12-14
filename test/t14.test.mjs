// T14: pure parts of the "Now playing" card, the new-card pill and the dock monogram.
import test from 'node:test';
import assert from 'node:assert';
import { tiempo, avance, crearSonando } from '../renderer/js/sonando.js';
import { aPantalla, seVe, lugarPastilla } from '../renderer/js/aviso-nuevas.js';
import { monograma } from '../renderer/js/apps-core.js';

test('tiempo and avance', () => {
  assert.strictEqual(tiempo(0), '0:00');
  assert.strictEqual(tiempo(61.9), '1:01');
  assert.strictEqual(tiempo(4123.4), '1:08:43');
  assert.strictEqual(tiempo(NaN), '0:00');
  assert.strictEqual(avance(50, 100), 0.5);
  assert.strictEqual(avance(150, 100), 1);
  assert.strictEqual(avance(10, 0), 0);                       // a stream: no length
  assert.deepStrictEqual(crearSonando(3, 1, 0, 0).caja, { x: -230, y: -16, w: 460, h: 180 });
});

test('monograma: first and last word, whole characters', () => {
  assert.strictEqual(monograma('Chat App'), 'CA');
  assert.strictEqual(monograma('🎵 Música en casa'), 'MC');
  assert.strictEqual(monograma('Jo'), 'J');
  assert.strictEqual(monograma('微信'), '微');
  assert.strictEqual(monograma(''), '?');
  assert.strictEqual(monograma('𝒜lpha beta'), '𝒜B');
});

test('new-card pill: visible boxes, off-screen boxes and the spot on the edge', () => {
  const u = { izq: 60, der: 60, arr: 56, aba: 80 }, W = 1600, H = 1000;
  const vista = { x: 0, y: 0, z: 1 };
  assert.ok(seVe(aPantalla({ x: -100, y: -100, w: 200, h: 200 }, vista, W, H), u, W, H));
  const lejos = aPantalla({ x: 3000, y: 0, w: 600, h: 400 }, vista, W, H);
  assert.ok(!seVe(lejos, u, W, H));
  const l = lugarPastilla(lejos, u, W, H, 200, 34);
  assert.ok(l.x + 200 <= W - u.der && l.x > W / 2, 'pill on the right edge');
  assert.ok(Math.abs(l.angulo) < 10, 'arrow points right');
  const arriba = lugarPastilla(aPantalla({ x: 0, y: -5000, w: 600, h: 400 }, vista, W, H), u, W, H, 200, 34);
  assert.ok(arriba.y >= u.arr && arriba.y < H / 2 && arriba.angulo < -80, 'pill at the top, arrow up');
  // a sliver of 10 px peeking in does not count as seen
  assert.ok(!seVe({ x: W - u.der - 10, y: 300, w: 600, h: 300 }, u, W, H));
});
