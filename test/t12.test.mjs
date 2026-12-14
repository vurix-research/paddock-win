// T12: plain keys on the board: the dispatcher and its focus guards (no DOM), wiring, texts.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolver, contexto, ciclo } from '../renderer/js/teclas-tablero.js';
import { S } from '../renderer/js/strings.js';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
const { estilosCss } = (await import('node:module')).createRequire(import.meta.url)('./fuente-main.js');
const libre = { dialogo: false, enTerminal: false, escribiendo: false, enBoton: false, item: { tipo: 'consola' }, modoFoco: false };
const r = (e, ctx = {}) => resolver({ shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, ...e }, { ...libre, ...ctx });
// a tiny element: closest(sel) matches when any listed class/tag is among `en`
const el = (...en) => ({ closest: (sel) => (sel.split(',').map((x) => x.trim()).some((x) => en.includes(x)) ? {} : null), isContentEditable: false });

test('keys on the board: navigate, move, close, focus mode, jump / keyboard, Terminal and Agent panels, numbers, cycle', () => {
  assert.deepStrictEqual(r({ key: 'ArrowLeft' }), { accion: 'focus', dir: 'left' });
  for (const [k, d] of [['h', 'left'], ['j', 'down'], ['k', 'up'], ['l', 'right']]) assert.deepStrictEqual(r({ key: k }), { accion: 'focus', dir: d }, k);
  assert.deepStrictEqual(r({ key: 'ArrowDown', shiftKey: true }), { accion: 'move', dir: 'down' });
  assert.deepStrictEqual(r({ key: 'L', shiftKey: true }), { accion: 'move', dir: 'right' });
  assert.deepStrictEqual(r({ key: 'q' }), { accion: 'close' });
  assert.strictEqual(r({ key: 'd' }).accion, 'expandir'); assert.strictEqual(r({ key: 'f' }).accion, 'achicar');
  assert.deepStrictEqual(r({ key: 'F', shiftKey: true }), { accion: 'agrandar' }, 'the old F moved to Shift+F');
  assert.strictEqual(r({ key: 't' }).accion, 'panelTerminal');
  assert.strictEqual(r({ key: 'a' }).accion, 'panelAgente');
  assert.strictEqual(r({ key: 'Enter' }).accion, 'teclado', 'console: keyboard into its xterm');
  assert.strictEqual(r({ key: 'Enter' }, { item: { tipo: 'externa' } }).accion, 'jump');
  assert.strictEqual(r({ key: 'Enter' }, { item: null }), null);
  assert.deepStrictEqual(r({ key: '3', code: 'Digit3' }), { accion: 'numero', n: 3 });
  assert.deepStrictEqual(r({ key: '0', code: 'Digit0' }), { accion: 'atajo', id: 'encuadrar' }, '0 fits everything (a changeable shortcut)');
  assert.deepStrictEqual(r({ key: 'Tab' }), { accion: 'ciclo', delta: 1 }); assert.deepStrictEqual(r({ key: 'Tab', shiftKey: true }), { accion: 'ciclo', delta: -1 });
  assert.deepStrictEqual(r({ key: 'PageDown' }, { item: { tipo: 'externa' } }), { accion: 'scroll', como: 'pgdn' });
  assert.strictEqual(r({ key: 'PageDown' }), null, 'consoles have no live view to scroll');
});

test('changeable plain keys come back as { accion: atajo, id } (N O M ? / + -); Space, Esc and free keys are not claimed', () => {
  for (const [k, id] of [['n', 'siguiente'], ['o', 'externa'], ['m', 'mapa'], ['?', 'ayuda'], ['/', 'barraOrden'], ['+', 'zoomMas'], ['-', 'zoomMenos'], ['p', 'dibujar']]) assert.deepStrictEqual(r({ key: k }), { accion: 'atajo', id }, k);
  for (const k of [' ', 'Escape', 'x']) assert.strictEqual(r({ key: k }), null, JSON.stringify(k));
});

test('focus guards: nothing happens while typing, in a terminal, with a dialog, or with Ctrl / Alt / Meta', () => {
  for (const guard of [{ enTerminal: true }, { escribiendo: true }, { dialogo: true }]) for (const k of ['q', 'h', 'f', 't', 'Enter', 'Tab', 'ArrowLeft']) assert.strictEqual(r({ key: k, code: 'KeyX' }, guard), null, `${k} ${JSON.stringify(guard)}`);
  for (const m of ['ctrlKey', 'altKey', 'metaKey']) for (const k of ['q', 'h', 't', 'ArrowRight']) assert.strictEqual(r({ key: k, [m]: true }), null, `${m}+${k}`);
  assert.strictEqual(r({ key: 'Enter' }, { enBoton: true }), null, 'a focused button keeps Enter');
  assert.strictEqual(r({ key: 'Tab' }, { enBoton: true }), null);
  assert.strictEqual(resolver(null, libre), null);
});

test('contexto: reads where the keyboard is from the active element', () => {
  assert.deepStrictEqual(contexto(null), { dialogo: false, enTerminal: false, escribiendo: false, enBoton: false });
  assert.strictEqual(contexto(el('.xterm')).enTerminal, true);
  for (const t of ['input', 'textarea', 'select', '.panel', '.flotante']) assert.strictEqual(contexto(el(t)).escribiendo, true, t);
  assert.strictEqual(contexto({ closest: () => null, isContentEditable: true }).escribiendo, true);
  assert.strictEqual(contexto(el('.velo-dialogo')).dialogo, true); assert.strictEqual(contexto(null, { dialogo: true }).dialogo, true);
  assert.strictEqual(contexto(el('button')).enBoton, true);
  const art = el('.consola'); assert.deepStrictEqual(contexto(art), { dialogo: false, enTerminal: false, escribiendo: false, enBoton: false }, 'the card itself is the board');
});

test('ciclo: next / previous with wrap-around; with none focused the first (or last)', () => {
  const it = [{ c: 'a' }, { c: 'b' }, { c: 'c' }];
  assert.strictEqual(ciclo(it, it[0], 1), it[1]); assert.strictEqual(ciclo(it, it[2], 1), it[0]);
  assert.strictEqual(ciclo(it, it[0], -1), it[2]); assert.strictEqual(ciclo(it, null, 1), it[0]); assert.strictEqual(ciclo(it, null, -1), it[2]);
  assert.strictEqual(ciclo([], null, 1), null);
});

test('wiring, help, README, CSS', () => {
  const app = leer('renderer/js/app.js');
  assert.ok(app.includes("from './teclas-tablero.js'") && app.includes('teclaTablero(e);') && app.includes('alTablero();'));
  assert.ok(!/k === 'f'\) \{ if \(consolas\.enfocada\)/.test(app), 'plain F no longer enlarges');
  const t = leer('renderer/js/terminal.js'); assert.ok(t.includes("e.key === 'Escape') return false"), 'Ctrl+Shift+Esc is the app\'s, plain Esc is the program\'s');
  const ext = leer('renderer/js/externas.js'); const teclaExt = ext.slice(ext.indexOf('function tecla(c, e)'), ext.indexOf('function tecla(c, e)') + 600);
  assert.ok(teclaExt.length > 100 && !/ArrowUp/.test(teclaExt), 'arrows no longer scroll an outside card (Up/Down only walk the history of its write line)');
  assert.ok(leer('renderer/js/consolas.js').includes("tabindex: '-1'"));
  assert.match(estilosCss(), /\.consola\.foco \{ outline: 3px/);
  const hoja = JSON.stringify(S.ayuda.grupos);
  for (const k of ['Board keys', 'H J K L', 'Shift H J K L', 'Ctrl Shift Esc', 'Shift F', '1…9', 'Shift Tab']) assert.ok(hoja.includes(k), k);
  const rd = leer('docs/guide.md'); for (const k of ['Board keys (no Super, no Ctrl)', 'Ctrl Shift Esc', 'Shift F']) assert.ok(rd.includes(k), k);
});

test('Q: after closing, the keyboard stays on the board with the next card focused, never in an xterm', () => {
  const app = leer('renderer/js/app.js');
  const bloque = app.slice(app.indexOf("if (r.accion === 'close')"), app.indexOf("teclasHypr.ejecutar({ accion: r.accion"));
  assert.ok(/cerrarEnfocada\(\)/.test(bloque) && /cerrarVentana\(x\.c\)/.test(bloque), 'waits for the confirmation of both kinds of card');
  assert.ok(bloque.indexOf('enfocarAlgo()') > 0 && bloque.indexOf('alTablero()') > bloque.indexOf('enfocarAlgo()'), 'next card, then keyboard back on the board');
  assert.ok(app.includes('function enfocarAlgo()') && /enfocar\(p\.c, false\)/.test(app), 'fallback focus does not take the keyboard');
  assert.ok(/cerrarEnfocada: \(\) => \(enfocada \? cerrar\(enfocada\) : Promise\.resolve\(\)\)/.test(leer('renderer/js/consolas.js')), 'console close returns its promise');
  assert.ok(app.includes("if (a && a !== x.c.el && a.closest && a.closest('.xterm')) a.blur();"), 'alTablero blurs the xterm');
});
