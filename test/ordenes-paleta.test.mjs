// Order bar as a palette (M4): the pieces the design asks for are in the bar, the strings and the stylesheet.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { S } from '../renderer/js/strings.js';

const leer = (r) => fs.readFileSync(new URL('../' + r, import.meta.url), 'utf8');

test('strings: groups, footer keys and the Relay actions', () => {
  assert.equal(S.orden.grupoAgentes, 'Agents');
  assert.equal(S.orden.grupoAcciones, 'Actions');
  assert.deepEqual(Object.keys(S.orden.pie).sort(), ['cerrar', 'destino', 'elegir', 'mencionar']);
  assert.equal(S.orden.relay('Kira', 'Vex'), 'Relay: pass the context of Kira to Vex');
  assert.equal(S.orden.varios(3), '3 agents');
});

test('bar: target chip, grouped panel, keys per row, Tab for one/all, Ctrl 1-9, history kept on Alt arrows', () => {
  const b = leer('renderer/js/barra.js');
  assert.match(b, /class: 'orden-chip'/);
  assert.match(b, /class: 'orden-enviar'/);
  assert.match(b, /S\.orden\.grupoAgentes/); assert.match(b, /S\.orden\.grupoAcciones/);
  assert.match(b, /teclas\('Ctrl', String\(i \+ 1\)\)/);
  assert.match(b, /e\.key === 'Tab' && !e\.shiftKey\) \{ e\.preventDefault\(\); alternarTodos\(\)/);
  assert.match(b, /e\.altKey && \(e\.key === 'ArrowUp' \|\| e\.key === 'ArrowDown'\)/);
  assert.match(b, /class: 'orden-pie'/);
  // an order never goes to an agent nobody chose: with no mention, no pick and no focused console it is refused
  assert.match(b, /else if \(!consolas\.enfocada\) return mostrarAviso\(S\.orden\.aQuien, 'mal'\);/);
});

test('stylesheet: capsule 44 px with the glass radius, rows of 36, spring open and a 120 ms close', () => {
  const css = leer('renderer/css/33-ordenes.css'), tokens = leer('renderer/css/00-tokens.css');
  assert.match(tokens, /--alto-barra: 44px;/); assert.match(tokens, /--radio-vidrio: 22px;/);
  assert.match(tokens, /--t-abrir: 260ms; --t-cerrar: 120ms;/);
  assert.match(css, /\.orden-pildora \{ height: var\(--alto-barra\); border-radius: var\(--radio-vidrio\);/);
  assert.match(css, /\.barra-orden \{ width: min\(560px, calc\(100vw - 340px\)\); \}/);
  assert.match(css, /\.mencion \{ height: 36px;/);
  assert.match(css, /transition: opacity var\(--t-cerrar\) ease-out/);
  assert.match(leer('renderer/css/31-liquid-glass.css'), /\.menciones:not\(\[hidden\]\)[^{]*\{ animation: vidrio-abrir var\(--t-abrir\) var\(--resorte\)/);
});
