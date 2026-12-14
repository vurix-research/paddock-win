// Free spot for new consoles and cables (pure board geometry).
import test from 'node:test';
import assert from 'node:assert';
import { lugarLibre, solapan, CENTRO, TAM, MARGEN, cableNube, encuadre, nombreLibre } from '../renderer/js/geometria.js';

test('la primera consola no tapa la nube y queda cerca del centro', () => {
  const c = lugarLibre([], TAM, { x: 0, y: 0 });
  assert.ok(!solapan(c, CENTRO, MARGEN - 1));
  const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
  assert.ok(Math.hypot(cx, cy) < CENTRO.w / 2 + TAM.w / 2 + MARGEN + 40, 'quedó demasiado lejos');
});

test('doce consolas seguidas: ninguna se encima con otra ni con la nube', () => {
  const cajas = [];
  for (let i = 0; i < 12; i++) cajas.push(lugarLibre(cajas, TAM, { x: 0, y: 0 }));
  for (const [i, a] of cajas.entries()) {
    assert.ok(!solapan(a, CENTRO, MARGEN - 1), `la ${i} tapa la nube`);
    for (const b of cajas.slice(i + 1)) assert.ok(!solapan(a, b, MARGEN - 1), 'dos consolas encimadas');
  }
  // spread to both sides
  assert.ok(cajas.some((c) => c.x + c.w / 2 < 0) && cajas.some((c) => c.x + c.w / 2 > 0));
});

test('si el lugar pedido está libre, lo usa tal cual', () => {
  const c = lugarLibre([], TAM, { x: 2000, y: 1500 });
  assert.deepStrictEqual(c, { x: 2000 - TAM.w / 2, y: 1500 - TAM.h / 2, w: TAM.w, h: TAM.h });
});

test('al lado de una consola existente busca el hueco más cercano', () => {
  const a = { x: 1000, y: 0, w: 600, h: 372 };
  const c = lugarLibre([a], TAM, { x: 1300, y: 186 });
  assert.ok(!solapan(c, a, MARGEN - 1));
  assert.ok(Math.hypot(c.x - a.x, c.y - a.y) < 800);
});

test('cables y encuadre', () => {
  assert.match(cableNube({ x: 600, y: -100, w: 600, h: 372 }), /^M[-\d.]+ [-\d.]+ C/);
  assert.match(cableNube({ x: -100, y: 900, w: 600, h: 372 }), /^M0\.0 /); // below the cloud: leaves vertically
  const e = encuadre([CENTRO], 1000, 800, 40);
  assert.ok(e.z > 0 && e.z <= 1);
});

test('nombres cortos sin repetir', () => {
  assert.strictEqual(nombreLibre([]), 'Kira');
  assert.strictEqual(nombreLibre(['Kira', 'Vex']), 'Nox');
  assert.strictEqual(nombreLibre(['Kira'], 'Kira'), 'Kira 2');
});
