// What is urgent first: the "needs you" queue order, N, Sort (grid placement, team blocks), calm cards, wiring and texts.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { colaEspera, siguienteEnCola, claveItem, desdeEstado, calma, CALMA_MS, rango, ordenarUnidades, colocarEnGrilla, envolvente } from '../renderer/js/prioridad-core.js';
import { resolver } from '../renderer/js/teclas-tablero.js';
import { marcoEquipo } from '../renderer/js/teams-core.js';
import { S } from '../renderer/js/strings.js';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
const { estilosCss } = (await import('node:module')).createRequire(import.meta.url)('./fuente-main.js');
const AHORA = 10_000_000;

test('queue: only "needs you", the one waiting longest first, consoles and outside cards mixed', () => {
  const items = [
    { id: 1, nombre: 'Kai', estado: 'trabajando', desde: AHORA - 900000 },
    { id: 2, nombre: 'Ana', estado: 'necesita', desde: AHORA - 60000 },
    { id: 1000003, nombre: 'Out', estado: 'necesita', desde: AHORA - 300000, externa: true },
    { id: 4, nombre: 'Bo', estado: 'necesita', desde: AHORA - 120000 },
    { id: 5, nombre: 'Done', estado: 'listo', desde: AHORA - 999999 },
  ];
  const q = colaEspera(items, AHORA);
  assert.deepStrictEqual(q.map((i) => i.nombre), ['Out', 'Bo', 'Ana']);
  assert.deepStrictEqual(q.map((i) => i.espera), [300000, 120000, 60000]);
  assert.deepStrictEqual(colaEspera([], AHORA), []);
  // same wait: console before outside card, then lower id; a missing time counts as "now"
  const t = colaEspera([{ id: 9, estado: 'necesita', desde: AHORA, externa: true }, { id: 7, estado: 'necesita', desde: AHORA }, { id: 3, estado: 'necesita', desde: AHORA }, { id: 8, estado: 'necesita', desde: null }], AHORA);
  assert.deepStrictEqual(t.map(claveItem), ['c3', 'c7', 'c8', 'e9']);
  assert.strictEqual(t[2].espera, 0);
});

test('N follows the queue: head first, then the next, wrapping; an answered one sends N back to the head', () => {
  const q = colaEspera([{ id: 1, estado: 'necesita', desde: AHORA - 10 }, { id: 2, estado: 'necesita', desde: AHORA - 50 }, { id: 3, estado: 'necesita', desde: AHORA - 30, externa: true }], AHORA);
  assert.strictEqual(claveItem(siguienteEnCola(q, null)), 'c2');
  assert.strictEqual(claveItem(siguienteEnCola(q, 'c2')), 'e3');
  assert.strictEqual(claveItem(siguienteEnCola(q, 'e3')), 'c1');
  assert.strictEqual(claveItem(siguienteEnCola(q, 'c1')), 'c2');
  assert.strictEqual(claveItem(siguienteEnCola(q, 'c99')), 'c2');
  assert.strictEqual(siguienteEnCola([], 'c1'), null);
});

test('outside sessions: since-when keeps the earliest time while the state does not change', () => {
  assert.strictEqual(desdeEstado(null, { estado: 'necesita', desde: 500 }, 900), 500);
  assert.strictEqual(desdeEstado(null, { estado: 'necesita', desde: null }, 900), 900);
  assert.strictEqual(desdeEstado({ estado: 'necesita', desde: 500 }, { estado: 'necesita', desde: 700 }, 900), 500);   // rewritten file, same state
  assert.strictEqual(desdeEstado({ estado: 'necesita', desde: 500 }, { estado: 'necesita', desde: null }, 900), 500);
  assert.strictEqual(desdeEstado({ estado: 'trabajando', desde: 500 }, { estado: 'necesita', desde: 800 }, 900), 800);   // new state with its time
  assert.strictEqual(desdeEstado({ estado: 'trabajando', desde: 500 }, { estado: 'necesita', desde: 400 }, 900), 900);   // stale time → now
  assert.strictEqual(desdeEstado({ estado: 'trabajando', desde: 500 }, { estado: 'necesita', desde: null }, 900), 900);
});

test('calm cards: done or stopped for 2 minutes dim; needs you, error, working, paused, apps, shells and ended cards never', () => {
  const viejo = AHORA - CALMA_MS;
  assert.strictEqual(calma({ estado: 'listo', desde: viejo }, AHORA), true);
  assert.strictEqual(calma({ estado: 'detenida', desde: viejo - 1 }, AHORA), true);
  assert.strictEqual(calma({ estado: 'listo', desde: viejo + 1 }, AHORA), false);
  for (const estado of ['necesita', 'error', 'trabajando', 'pausada']) assert.strictEqual(calma({ estado, desde: 0 }, AHORA), false, estado);
  assert.strictEqual(calma({ estado: 'listo', desde: 0, tipo: 'app' }, AHORA), false);
  assert.strictEqual(calma({ estado: 'listo', desde: 0, tipo: 'shell' }, AHORA), false);
  assert.strictEqual(calma({ estado: 'listo', desde: 0, fin: 5 }, AHORA), false);
  assert.strictEqual(calma({ estado: 'listo', desde: null }, AHORA), false);
  assert.strictEqual(calma(null, AHORA), false);
});

const caja = (x, y, w = 400, h = 300) => ({ x, y, w, h });
const sola = (clave, estado, desde, c) => ({ clave, estados: [estado], desdes: [desde], piezas: [{ id: clave, caja: c }], marco: null });

test('Sort order: needs you, error, working (paused too), then done; longest in the state first', () => {
  assert.deepStrictEqual(['necesita', 'error', 'trabajando', 'pausada', 'listo', 'detenida', 'raro'].map(rango), [0, 1, 2, 2, 3, 3, 3]);
  const us = [sola('a', 'listo', 1, caja(0, 0)), sola('b', 'trabajando', 5, caja(0, 0)), sola('c', 'necesita', 9, caja(0, 0)), sola('d', 'error', 1, caja(0, 0)), sola('e', 'necesita', 3, caja(0, 0)), sola('f', 'pausada', 1, caja(0, 0))];
  assert.deepStrictEqual(ordenarUnidades(us).map((u) => u.clave), ['e', 'c', 'd', 'f', 'b', 'a']);
  // a team ranks by its most urgent member and the time of that member
  const eq = { clave: 't1', estados: ['listo', 'necesita'], desdes: [0, 8], piezas: [], marco: null };
  assert.deepStrictEqual(ordenarUnidades([sola('x', 'necesita', 9, caja(0, 0)), eq, sola('y', 'error', 0, caja(0, 0))]).map((u) => u.clave), ['t1', 'x', 'y']);
});

test('Sort grid: left to right from the origin, wrapping at the width, rows as tall as their tallest card', () => {
  const us = [sola('a', 'necesita', 0, caja(900, 900)), sola('b', 'error', 0, caja(-50, 40, 400, 500)), sola('c', 'listo', 0, caja(7, 7))];
  const p = colocarEnGrilla(us, { x: 100, y: 200 }, 900, 20);
  assert.deepStrictEqual(p.get('a'), { x: 100, y: 200 });
  assert.deepStrictEqual(p.get('b'), { x: 520, y: 200 });
  assert.deepStrictEqual(p.get('c'), { x: 100, y: 720 });   // 400 + 20 + 400 + 20 + 400 > 900 → new row under the 500 px card
  // a card wider than the width still gets its own row instead of looping
  const q = colocarEnGrilla([sola('w', 'listo', 0, caja(0, 0, 2000, 300)), sola('v', 'listo', 0, caja(0, 0))], { x: 0, y: 0 }, 900, 20);
  assert.deepStrictEqual([q.get('w'), q.get('v')], [{ x: 0, y: 0 }, { x: 0, y: 320 }]);
});

test('Sort grid: cards that stay (notes, app blocks, the cloud) are never covered; the grid skips past or below them', () => {
  const us = ['a', 'b', 'c'].map((k) => sola(k, 'listo', 0, caja(5000, 5000)));
  const nota = { x: 450, y: 0, w: 200, h: 200 };   // between the first and second slot
  const p = colocarEnGrilla(us, { x: 0, y: 0 }, 1400, 20, [nota]);
  assert.deepStrictEqual([p.get('a'), p.get('b'), p.get('c')], [{ x: 0, y: 0 }, { x: 840, y: 0 }, { x: 0, y: 320 }]);   // b skips the note to the next column
  // an obstacle as wide as the row: the first card goes below it
  const q = colocarEnGrilla([sola('a', 'listo', 0, caja(0, 0))], { x: 0, y: 0 }, 900, 20, [{ x: -100, y: 50, w: 2000, h: 100 }]);
  assert.deepStrictEqual(q.get('a'), { x: 0, y: 170 });
  for (const [k, v] of p) for (const o of [nota]) assert.ok(v.x + 400 + 20 <= o.x || o.x + o.w + 20 <= v.x || v.y + 300 + 20 <= o.y || o.y + o.h + 20 <= v.y, k);
});

test('Sort grid: a team moves as one block (members keep their offsets, the frame with its label lands on the grid)', () => {
  const m1 = caja(1000, 1000), m2 = caja(1420, 1000), app = caja(1000, 1320, 400, 200);
  const marco = marcoEquipo([m1, m2, app]);
  const eq = { clave: 't1', estados: ['necesita', 'listo'], desdes: [0, 0], piezas: [{ id: 'm1', caja: m1 }, { id: 'm2', caja: m2 }, { id: 'app', caja: app }], marco };
  const p = colocarEnGrilla([eq, sola('s', 'listo', 0, caja(0, 0))], { x: 0, y: 0 }, 3000, 28);
  const d = { x: p.get('m1').x - m1.x, y: p.get('m1').y - m1.y };
  for (const [id, c] of [['m2', m2], ['app', app]]) assert.deepStrictEqual(p.get(id), { x: c.x + d.x, y: c.y + d.y }, id);
  assert.deepStrictEqual({ x: marco.x + d.x, y: marco.y + d.y }, { x: 0, y: 0 });   // the frame (label strip included) starts at the origin
  assert.deepStrictEqual(p.get('s'), { x: Math.ceil((marco.w + 28) / 428) * 428, y: 0 });   // the next unit starts after the whole frame, on a column
  assert.deepStrictEqual(envolvente([m1, app]), { x: 1000, y: 1000, w: 400, h: 520 });
});

test('S is the board key for Sort, only without modifiers and outside text fields', () => {
  const libre = { dialogo: false, enTerminal: false, escribiendo: false, enBoton: false, item: null, modoFoco: false };
  const r = (e, ctx = {}) => resolver({ shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, ...e }, { ...libre, ...ctx });
  assert.deepStrictEqual(r({ key: 's' }), { accion: 'ordenar' });
  assert.deepStrictEqual(r({ key: 'S' }), { accion: 'ordenar' });
  assert.strictEqual(r({ key: 's', ctrlKey: true }), null);
  assert.strictEqual(r({ key: 'S', shiftKey: true }), null);
  assert.strictEqual(r({ key: 's' }, { escribiendo: true }), null);
  assert.strictEqual(r({ key: 's' }, { enTerminal: true }), null);
});

test('texts: wait times, Sort, the setting and the Shortcuts list', () => {
  const t = S.prioridad.tiempo;
  assert.deepStrictEqual([t(0), t(59999), t(60000), t(3 * 60000 + 5000), t(60 * 60000), t(65 * 60000), t(25 * 3600000)], ['now', 'now', '1 min', '3 min', '1 h', '1 h 5 min', '1 d']);
  assert.strictEqual(S.prioridad.ordenadas(1), 'Sorted 1 card by state');
  assert.strictEqual(S.prioridad.ordenadas(4), 'Sorted 4 cards by state');
  assert.ok(S.ajustes.atenuar && S.ajustes.atenuarAyuda);
  const atajos = S.ayuda.grupos.flatMap(([, filas]) => filas.map(([k]) => k));
  assert.ok(atajos.includes('S'));
});

test('wiring: one source of truth (the Pit wall list), N follows the strip, Sort in the board menu and the Pit wall, the setting saved', () => {
  const app = leer('renderer/js/app.js'), pr = leer('renderer/js/prioridad.js'), aj = leer('main/ajustes.js'), css = estilosCss();
  assert.match(app, /items: \(\) => mapa\.items\(\{ mensajes: false \}\)/);
  assert.match(app, /const saltarSiguiente = \(\) => \(prioridad \? prioridad\.siguiente\(\) : false\)/);
  assert.match(app, /alOrdenar: \(\) => ordenarTablero\(\)/);
  assert.match(app, /S\.prioridad\.ordenar, sub: S\.prioridad\.ordenarSub/);
  assert.match(app, /r\.accion === 'ordenar'/);
  assert.match(pr, /S\.prioridad\.deshacer/);
  assert.match(aj, /atenuar: true,/);
  assert.match(aj, /typeof o\.atenuar === 'boolean'/);
  assert.match(css, /\.cola-espera \{[^}]*z-index: 29;/);   // under the order bar (35) and the top bar (30)
  assert.match(css, /\.consola\.calma:not\(:hover\):not\(:focus-within\):not\(\.foco\) \{ opacity: 0\.6; \}/);
});
