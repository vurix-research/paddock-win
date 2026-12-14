// Fuel in the page: levels, the 80% line, the rows of the breakdown.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AVISO, REARME, nivel, pctDe, fmtTokens, cruce, filasDesglose, ordenar } from '../renderer/js/combustible-core.js';
import { S } from '../renderer/js/strings.js';

test('red from 80%; the page and the main process agree on the line', async () => {
  assert.equal(AVISO, 80); assert.equal(nivel(79), ''); assert.equal(nivel(80), 'rojo'); assert.equal(nivel(100), 'rojo');
  const main = fs.readFileSync(new URL('../main/combustible.js', import.meta.url), 'utf8');
  assert.match(main, /const AVISO = 80;/);
  assert.equal(pctDe(160000, 200000), 80); assert.equal(pctDe(0, 200000), 0); assert.equal(pctDe(5, 0), 0); assert.equal(pctDe(999999, 200000), 100);
});

test('the warning fires once when a tank passes 80%, and again only after it went below 70%', () => {
  let a = false; const pasos = [];
  for (const p of [50, 79, 80, 85, 78, 82, 60, 81]) { const r = cruce(p, a); a = r.avisado; pasos.push(r.avisar); }
  assert.deepEqual(pasos, [false, false, true, false, false, false, false, true]);
  assert.equal(REARME, 70);
});

test('tokens are short: 950 · 128k · 1.0M', () => {
  assert.equal(fmtTokens(950), '950'); assert.equal(fmtTokens(128400), '128k'); assert.equal(fmtTokens(200000), '200k'); assert.equal(fmtTokens(1000000), '1.0M'); assert.equal(fmtTokens(-3), '0'); assert.equal(fmtTokens('x'), '0');
});

test('breakdown rows: three parts, largest first, each with its share of the window', () => {
  const f = filasDesglose({ ventana: 200000, partes: { conversacion: 20000, archivos: 90000, sistema: 30000 } });
  assert.deepEqual(f, [{ id: 'archivos', tokens: 90000, pct: 45 }, { id: 'sistema', tokens: 30000, pct: 15 }, { id: 'conversacion', tokens: 20000, pct: 10 }]);
  assert.deepEqual(filasDesglose(null), []); assert.deepEqual(filasDesglose({ partes: {}, ventana: 0 }), []);
  for (const r of f) assert.ok(S.combustible.partes[r.id]);
});

test('the panel lists the fullest agent first and leaves out those with no reading', () => {
  assert.deepEqual(ordenar([{ nombre: 'Kira', pct: 40 }, { nombre: 'Vex', pct: 91 }, { nombre: 'Nox', pct: 0 }, { nombre: 'Ivo', pct: 91 }]).map((i) => i.nombre), ['Ivo', 'Vex', 'Kira']);
  assert.equal(S.combustible.vueltas(0), 'No laps left'); assert.equal(S.combustible.vueltas(1), 'About 1 lap left'); assert.equal(S.combustible.vueltas(6), 'About 6 laps left');
});
