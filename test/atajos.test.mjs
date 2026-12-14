// Shortcuts the person can change: key names, factory keys = the old keys, change / move / reset, where each key may fire, settings.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as A from '../renderer/js/atajos.js';
import { resolver } from '../renderer/js/teclas-tablero.js';
import { FILAS_EDITABLES } from '../renderer/js/ayuda.js';
import { S } from '../renderer/js/strings.js';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
const { fuenteMain } = (await import('node:module')).createRequire(import.meta.url)('./fuente-main.js');
const ev = (o) => ({ ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, code: '', ...o });
const libre = { dialogo: false, enTerminal: false, escribiendo: false, enBoton: false };

test('combo: letters upper case, Shift only where it is not already in the character, digits by position, lone modifiers = null', () => {
  assert.strictEqual(A.combo(ev({ key: 't' })), 'T');
  assert.strictEqual(A.combo(ev({ key: 'T', shiftKey: true })), 'Shift+T');
  assert.strictEqual(A.combo(ev({ key: 'T', shiftKey: true, ctrlKey: true })), 'Ctrl+Shift+T');
  assert.strictEqual(A.combo(ev({ key: 't', metaKey: true })), 'Ctrl+T', 'Cmd counts as Ctrl');
  assert.strictEqual(A.combo(ev({ key: '?', shiftKey: true })), '?');
  assert.strictEqual(A.combo(ev({ key: '+', shiftKey: true })), '+');
  assert.strictEqual(A.combo(ev({ key: ',', ctrlKey: true })), 'Ctrl+,');
  assert.strictEqual(A.combo(ev({ key: '!', shiftKey: true, code: 'Digit1' })), 'Shift+1');
  assert.strictEqual(A.combo(ev({ key: 'F5' })), 'F5');
  for (const k of ['Shift', 'Control', 'Alt', 'Meta', 'Dead']) assert.strictEqual(A.combo(ev({ key: k })), null, k);
  assert.deepStrictEqual(A.teclas('Ctrl+Shift+T'), ['Ctrl', 'Shift', 'T']);
  assert.deepStrictEqual(A.teclas('Ctrl++'), ['Ctrl', '+']);
  assert.strictEqual(A.texto('Shift+F'), 'Shift F');
});

test('factory keys = the keys Paddock always had, no key on two actions, every action named', () => {
  const m = A.mapa({});
  const viejas = { T: 'panelTerminal', A: 'panelAgente', G: 'panelGrupo', 'Shift+T': 'shell', Q: 'cerrarTarjeta', D: 'expandir', F: 'achicar', 'Shift+F': 'agrandar', S: 'ordenar', P: 'dibujar',
    0: 'encuadrar', '+': 'zoomMas', '=': 'zoomMas', '-': 'zoomMenos', N: 'siguiente', M: 'mapa', O: 'externa', '/': 'barraOrden', '?': 'ayuda',
    'Ctrl+T': 'nuevaClaude', 'Ctrl+Shift+T': 'panelTerminal', 'Ctrl+Shift+A': 'panelAgente', 'Ctrl+W': 'cerrarConsola', 'Ctrl+Shift+W': 'cerrarConsola', 'Ctrl+Shift+F': 'modoFoco',
    'Ctrl+Shift+N': 'siguiente', 'Ctrl+Shift+O': 'externa', 'Ctrl+Shift+P': 'pausa', 'Ctrl+G': 'agrupar', 'Ctrl+Shift+G': 'agrupar', 'Ctrl+Shift+M': 'mapa', 'Ctrl+Shift+B': 'barraOrden',
    'Ctrl+K': 'paleta', 'Ctrl+Shift+E': 'paleta', 'Ctrl+,': 'ajustes' };
  for (const [c, id] of Object.entries(viejas)) assert.strictEqual(A.accionDe(c, m), id, c);
  const todas = A.ACCIONES.flatMap((a) => a.defecto);
  assert.strictEqual(new Set(todas).size, todas.length, 'no key twice');
  for (const c of todas) assert.strictEqual(A.motivoInvalida(c), '', c + ' is a valid key');
  for (const a of A.ACCIONES) { assert.ok(S.atajos.nombres[a.id], a.id); assert.ok(S.atajos.grupos[a.grupo], a.grupo); }
});

test('change, move, remove, reset one, reset all', () => {
  let p = A.asignar({}, 'ordenar', ['X']);
  assert.deepStrictEqual(p, { ordenar: ['X'] });
  assert.strictEqual(A.accionDe('X', A.mapa(p)), 'ordenar'); assert.strictEqual(A.accionDe('S', A.mapa(p)), null, 'S is free now');
  p = A.asignar(p, 'ordenar', ['X', 'T']);
  assert.deepStrictEqual(A.mapa(p).panelTerminal, ['Ctrl+Shift+T'], 'T left the Terminal panel');
  assert.deepStrictEqual(A.cambiadas(p).sort(), ['ordenar', 'panelTerminal']);
  p = A.asignar(p, 'ayuda', []);
  assert.deepStrictEqual(A.mapa(p).ayuda, [], 'an action can have no key');
  p = A.restablecer(p, 'ordenar');
  assert.deepStrictEqual(A.mapa(p).ordenar, ['S']);
  assert.deepStrictEqual(A.asignar({}, 'ordenar', ['S']), {}, 'back to the factory keys = not saved');
  assert.deepStrictEqual(A.mapa(A.limpiar({})), A.mapa({}), 'reset all = empty');
});

test('limpiar: unknown actions, fixed keys, Alt keys, junk and repeats are dropped; at most 3 keys', () => {
  assert.deepStrictEqual(A.limpiar({ nada: ['X'], ordenar: ['Escape', 'K', 'ArrowLeft', 'Ctrl+C', 'Alt+B', 7, 'X', 'X', 'Y', 'Z', 'W'] }), { ordenar: ['X', 'Y', 'Z'] });
  assert.deepStrictEqual(A.limpiar('x'), {}); assert.deepStrictEqual(A.limpiar([1]), {}); assert.deepStrictEqual(A.limpiar(null), {});
  for (const c of ['Tab', 'Enter', 'Escape', 'H', 'Shift+L', 'Ctrl+Shift+K', '1', 'Ctrl+3', 'Ctrl+Tab', 'Ctrl+V', 'Ctrl+Shift+Escape']) assert.strictEqual(A.motivoInvalida(c), 'reservada', c);
  assert.strictEqual(A.motivoInvalida('Alt+F'), 'alt');
});

test('where a key fires: plain keys on the board only; Ctrl+Shift also in a terminal; Ctrl alone outside it (Ctrl+T and Ctrl+, too); some while typing', () => {
  assert.ok(A.puedeAqui('ordenar', 'S', libre));
  assert.ok(!A.puedeAqui('ordenar', 'S', { ...libre, enTerminal: true }));
  assert.ok(!A.puedeAqui('ordenar', 'S', { ...libre, escribiendo: true }));
  assert.ok(!A.puedeAqui('ordenar', 'Ctrl+Shift+S', { ...libre, dialogo: true }));
  assert.ok(A.puedeAqui('ordenar', 'Ctrl+Shift+S', { ...libre, enTerminal: true }));
  assert.ok(!A.puedeAqui('ordenar', 'Ctrl+S', { ...libre, enTerminal: true }), 'Ctrl+letter stays with readline');
  assert.ok(A.puedeAqui('nuevaClaude', 'Ctrl+T', { ...libre, enTerminal: true }));
  assert.ok(A.puedeAqui('panelAgente', 'Ctrl+Shift+A', { ...libre, escribiendo: true }), 'marked siempre');
  assert.ok(!A.puedeAqui('cerrarConsola', 'Ctrl+W', { ...libre, escribiendo: true }));
  const m = A.mapa({});
  assert.ok(A.tomaEnTerminal(ev({ key: 'T', ctrlKey: true, shiftKey: true }), m));
  assert.ok(A.tomaEnTerminal(ev({ key: 't', ctrlKey: true }), m));
  assert.ok(!A.tomaEnTerminal(ev({ key: 'w', ctrlKey: true }), m), 'Ctrl+W is readline\'s inside a terminal');
  assert.ok(!A.tomaEnTerminal(ev({ key: 'r', ctrlKey: true }), m));
  const sinCtrlT = A.mapa(A.asignar({}, 'nuevaClaude', ['Ctrl+Shift+Y']));
  assert.ok(!A.tomaEnTerminal(ev({ key: 't', ctrlKey: true }), sinCtrlT), 'moved away: the program gets Ctrl+T back');
  assert.ok(A.tomaEnTerminal(ev({ key: 'Y', ctrlKey: true, shiftKey: true }), sinCtrlT));
});

test('the board follows the map in use (fijar / vigente)', () => {
  const ctx = { ...libre, item: { tipo: 'consola' } };
  A.fijar({ ordenar: ['X'], cerrarTarjeta: ['Shift+Q'] });
  try {
    assert.deepStrictEqual(resolver(ev({ key: 'x' }), ctx), { accion: 'ordenar' });
    assert.strictEqual(resolver(ev({ key: 's' }), ctx), null);
    assert.deepStrictEqual(resolver(ev({ key: 'Q', shiftKey: true }), ctx), { accion: 'close' });
    assert.strictEqual(resolver(ev({ key: 'q' }), ctx), null);
    assert.deepStrictEqual(resolver(ev({ key: 'h' }), ctx), { accion: 'focus', dir: 'left' }, 'fixed keys stay');
  } finally { A.fijar({}); }
});

test('settings keep the shortcuts; the editor has Reset and an always-there Reset all; the help shows no stale fixed key', () => {
  const require = createRequire(import.meta.url);
  const aj = leer('main/ajustes.js');
  assert.ok(aj.includes('atajos: {},') && aj.includes('a.atajos = limpiarAtajos(o.atajos)'));
  assert.ok(fuenteMain().includes("'rielWidgets', 'atajos',"), 'the page may save them');
  const ay = leer('renderer/js/ayuda.js');
  assert.ok(ay.includes("id: 'at-reset-todo'") && !/at-reset-todo[^\n]*hidden/.test(ay), 'Reset all is always shown');
  assert.ok(ay.includes('A.restablecer(personal, a.id)'));
  const filas = new Set(S.ayuda.grupos.flatMap(([, f]) => f.map(([k]) => k)));
  for (const k of FILAS_EDITABLES) assert.ok(filas.has(k), 'help row exists: ' + k);
  assert.ok(!leer('renderer/js/nodos.js').includes("e.key.toLowerCase() === 'p') { e.preventDefault(); usar('lapiz')"), 'P moved to the map');
  void require;
});
