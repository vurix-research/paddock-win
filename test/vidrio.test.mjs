// Liquid Glass: the displacement map and the lens numbers (renderer/js/vidrio-core.js), and the switches in the stylesheet.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { medida, canto, escala, clave, conLente, mapaSvg, mapaUri, sobrantes, CANTO_MAX, ESCALA_MAX } from '../renderer/js/vidrio-core.js';

test('lens: 18 px rim and scale 48 on a normal pane, both shrink on a small one', () => {
  assert.equal(canto(460, 52), CANTO_MAX);
  assert.equal(escala(460, 52), ESCALA_MAX);
  assert.equal(canto(44, 44), 44 / 2.5);
  assert.equal(escala(44, 44), ESCALA_MAX);
  assert.equal(escala(30, 30), 36);
});

test('lens: one filter per rounded size; tiny or huge panes get none', () => {
  assert.equal(medida(77.4), 78);
  assert.equal(clave(77.4, 509.6), 'lg-78x510');
  assert.equal(clave(78, 510), clave(77.2, 510.9));
  assert.equal(conLente(78, 510), true);
  assert.equal(conLente(10, 300), false);
  assert.equal(conLente(1600, 1000), false);
  assert.equal(conLente(NaN, 10), false);
});

test('map: red bends x, green bends y, the middle is neutral, and the rim stops match the pane size', () => {
  const s = mapaSvg(460, 52);
  assert.match(s, /^<svg xmlns='http:\/\/www\.w3\.org\/2000\/svg' width='460' height='52'>/);
  assert.match(s, /stop offset='0' stop-color='#f00'\/><stop offset='3\.9%' stop-color='#800000'\/><stop offset='96\.1%' stop-color='#800000'\/><stop offset='1' stop-color='#000'/);
  assert.match(s, /x2='0' y2='1'><stop offset='0' stop-color='#0f0'\/><stop offset='34\.6%' stop-color='#008000'\/><stop offset='65\.4%' stop-color='#008000'/);
  assert.match(s, /mix-blend-mode:screen/);
  const u = mapaUri(460, 52);
  assert.ok(u.startsWith('data:image/svg+xml,%3Csvg'));
  assert.ok(!/[<>#]/.test(u.slice(19)), 'markup characters are escaped');
  assert.equal(decodeURIComponent(u.slice('data:image/svg+xml,'.length)), s);
});

test('filters nobody uses are dropped first once there are too many', () => {
  const usos = new Map([['a', 0], ['b', 2], ['c', 0], ['d', 1], ['e', 0]]);
  assert.deepEqual(sobrantes(usos, 3), ['a', 'c']);
  assert.deepEqual(sobrantes(usos, 5), []);
  assert.deepEqual(sobrantes(new Map([['a', 1], ['b', 1]]), 1), []);
});

test('stylesheet: lens + blur 3 + saturate 1.7, solid in low-power mode, no backdrop work while the board moves; cards stay solid', () => {
  const css = fs.readFileSync(new URL('../renderer/css/31-liquid-glass.css', import.meta.url), 'utf8');
  assert.match(css, /--lg-fondo: blur\(3px\) saturate\(1\.7\);/);
  assert.match(css, /backdrop-filter: var\(--lente\) var\(--lg-fondo\);/);
  assert.match(css, /html\.sin-vidrio \.riel,[^{]*\{[^}]*backdrop-filter: none;/);
  assert.match(css, /prefers-reduced-transparency: reduce/);
  assert.match(css, /body\.moviendo-vista \.riel,[^{]*\{[^}]*backdrop-filter: none !important;/);
  assert.ok(!/(^|[\s,])\.consola[\s,{]/m.test(css.replace(/\/\*[\s\S]*?\*\//g, '')), 'no rule of the glass sheet touches the terminal cards');
  const html = fs.readFileSync(new URL('../renderer/index.html', import.meta.url), 'utf8');
  assert.match(html, /31-liquid-glass\.css/);
});
