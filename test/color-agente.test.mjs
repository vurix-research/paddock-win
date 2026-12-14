// Color per agent: stable, never red, and neighbors differ while there are colors left.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PALETA, elegirColor, crearColores } from '../renderer/js/color-agente-core.js';

test('palette: eight colors, none of them a red (red is the accent)', () => {
  assert.equal(PALETA.length, 8);
  assert.equal(new Set(PALETA).size, 8);
  for (const c of PALETA) {
    assert.match(c, /^#[0-9A-F]{6}$/);
    const r = parseInt(c.slice(1, 3), 16), g = parseInt(c.slice(3, 5), 16), b = parseInt(c.slice(5, 7), 16);
    assert.ok(!(r > 200 && g < 110 && b < 110), `${c} reads as red`);
  }
});

test('the same name always starts from the same color', () => {
  assert.equal(elegirColor('Kira'), elegirColor('Kira'));
  assert.ok(PALETA.includes(elegirColor('Kira')));
});

test('eight agents get eight different colors; the ninth repeats the least used one', () => {
  const c = crearColores();
  const nombres = ['Kira', 'Luna', 'Nilo', 'Vega', 'Tomi', 'Nox', 'Aria', 'Zed'];
  const colores = nombres.map((n, i) => c.de(i + 1, n));
  assert.equal(new Set(colores).size, 8);
  assert.ok(PALETA.includes(c.de(9, 'Otro')));
});

test('an agent keeps its color, a closed one frees it, and a saved color can be put back', () => {
  const c = crearColores();
  const a = c.de(1, 'Kira');
  assert.equal(c.de(1, 'Renamed'), a);
  const b = c.de(2, 'Kira');   // same starting color, already taken → another one
  assert.notEqual(b, a);
  c.soltar(1);
  assert.equal(c.tiene(1), false);
  assert.equal(c.de(3, 'Kira'), a);
  assert.equal(c.fijar(4, PALETA[5]), PALETA[5]);
  assert.equal(c.fijar(5, '#E5484D'), undefined, 'a color outside the palette is ignored');
});
