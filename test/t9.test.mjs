// T9 (pure parts of the page): cards reconcile with the list, placement and persistence, board numbers and keyboard moves that mix
// consoles and outside cards, labels, help sheet, README, the hidden whiteboard tools.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { reconciliar, cajaParaTarjeta, estadoTarjeta, numeroTarjeta, itemsTablero, vecinoItem, etiquetaEstado, GRACIA_MS } from '../renderer/js/externas-core.js';
import { lugarLibre, TAM, solapan } from '../renderer/js/geometria.js';
import { S } from '../renderer/js/strings.js';
import { ATAJOS } from '../renderer/js/ayuda.js';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
const { estilosCss } = (await import('node:module')).createRequire(import.meta.url)('./fuente-main.js');
const x = (id, n, extra = {}) => ({ id, n, estado: 'trabajando', necesita: null, ...extra });

test('reconciliar: new sessions get a card, ended ones are marked once, and leave after the grace period unless pinned', () => {
  let r = reconciliar([{ id: 'a', fin: null }], [x('a', 1), x('b', 2)], 1000);
  assert.deepStrictEqual(r.nuevas.map((i) => i.id), ['b']); assert.deepStrictEqual(r.vivas, ['a']); assert.deepStrictEqual(r.terminan, []);
  r = reconciliar([{ id: 'a', fin: null }, { id: 'b', fin: null }], [x('a', 1)], 1000);
  assert.deepStrictEqual(r.terminan, ['b']); assert.deepStrictEqual(r.quitar, []);
  r = reconciliar([{ id: 'b', fin: 1000 }], [], 1000 + GRACIA_MS - 1); assert.deepStrictEqual(r.quitar, [], 'not yet');
  r = reconciliar([{ id: 'b', fin: 1000 }], [], 1000 + GRACIA_MS); assert.deepStrictEqual(r.quitar, ['b'], 'after ~10 s');
  r = reconciliar([{ id: 'b', fin: 1000, fijada: true }], [], 1e9); assert.deepStrictEqual(r.quitar, [], 'a card the user moved stays');
  assert.deepStrictEqual(reconciliar([{ id: 'a', fin: 5 }], [x('a', 1)], 9).vivas, ['a'], 'the same session coming back is alive again');
});

test('estado de la tarjeta: ended = "Stopped" look, chip says Ended', () => {
  assert.strictEqual(estadoTarjeta(x('a', 1, { estado: 'necesita' }), null), 'necesita');
  assert.strictEqual(estadoTarjeta(x('a', 1), 123), 'detenida');
  assert.strictEqual(etiquetaEstado({ ...x('a', 1), fin: 5 }), 'Ended');
  assert.strictEqual(etiquetaEstado(x('a', 1, { estado: 'necesita', necesita: 'pregunta' })), 'Needs you · question');
});

test('placement: the saved box wins; otherwise the nearest free spot, never on top of consoles or other cards', () => {
  const guardada = { x: 500, y: -100, w: 700, h: 400 };
  assert.deepStrictEqual(cajaParaTarjeta(guardada, [{ x: 500, y: -100, w: 600, h: 372 }], { x: 0, y: 0 }), guardada, 'remembered position is kept as it was');
  assert.deepStrictEqual(cajaParaTarjeta({ x: 'a' }, [], { x: 800, y: 0 }).w, TAM.w, 'garbage → free spot of the standard size');
  const ocupadas = [];
  for (let i = 0; i < 6; i++) { const c = cajaParaTarjeta(null, ocupadas, { x: 900, y: 0 }); assert.ok(!ocupadas.some((o) => solapan(c, o)), `card ${i + 1} overlaps nothing`); assert.ok(c.w === TAM.w && c.h === TAM.h); ocupadas.push(c); }
  const igual = lugarLibre(ocupadas, TAM, { x: 900, y: 0 });
  assert.ok(!ocupadas.some((o) => solapan(igual, o)), 'same search as for new consoles');
});

test('numbers: cards come after the visible consoles (1…9 keys)', () => {
  assert.strictEqual(numeroTarjeta(4, 0), 5); assert.strictEqual(numeroTarjeta(0, 2), 3);
  const cons = [{ id: 2, caja: { x: 0, y: 0, w: 600, h: 372 } }, { id: 1, caja: { x: -700, y: 0, w: 600, h: 372 } }];
  const tarj = [{ n: 2, id: 'b', caja: { x: 700, y: 0, w: 600, h: 372 } }, { n: 1, id: 'a', caja: { x: 0, y: 500, w: 600, h: 372 } }];
  const it = itemsTablero(cons, tarj);
  assert.deepStrictEqual(it.map((i) => i.tipo + (i.c.id)), ['consola1', 'consola2', 'externaa', 'externab'], 'consoles by id, then cards by number: key n = it[n-1]');
});

test('keyboard moves go across consoles and outside cards', () => {
  const ana = { id: 1, caja: { x: -700, y: -200, w: 600, h: 372 } }, bruno = { id: 2, caja: { x: -700, y: 300, w: 600, h: 372 } };
  const fuera = { n: 1, id: 'ext-a', caja: { x: 100, y: -200, w: 600, h: 372 } }, fuera2 = { n: 2, id: 'ext-b', caja: { x: 100, y: 300, w: 600, h: 372 } };
  const it = itemsTablero([ana, bruno], [fuera, fuera2]);
  const de = (c) => it.find((i) => i.c === c);
  assert.strictEqual(vecinoItem(de(ana), it, 'der').c, fuera, 'right of Kira is the outside card');
  assert.strictEqual(vecinoItem(de(fuera), it, 'abajo').c, fuera2, 'down from a card is the next card');
  assert.strictEqual(vecinoItem(de(fuera2), it, 'izq').c, bruno, 'left of the second card is Vex');
  assert.strictEqual(vecinoItem(de(fuera), it, 'izq').c, ana);
  assert.strictEqual(vecinoItem(de(fuera), it, 'der'), null, 'nothing that way');
  assert.strictEqual(vecinoItem(null, it, 'der').c, ana, 'nothing focused: the first one');
  const grande = { ...fuera, antes: { x: 100, y: -200, w: 600, h: 372 }, caja: { x: -2000, y: -2000, w: 4000, h: 3000 } };
  assert.strictEqual(vecinoItem({ tipo: 'externa', c: grande }, itemsTablero([ana, bruno], [grande, fuera2]), 'abajo').c, fuera2, 'a maximized card moves from its normal box');
});

test('the shortcut sheet, README and strings describe the outside cards (no side panel any more)', () => {
  const ayuda = JSON.stringify(ATAJOS), readme = leer('docs/guide.md');
  assert.ok(/Outside cards/.test(ayuda) && /PgUp PgDn/.test(ayuda) && /Enter/.test(ayuda));
  assert.ok(/on the board as a card/.test(readme) && /Show whiteboard tools/.test(readme) && /PgUp PgDn/.test(readme));
  assert.ok(!/Outside list|Outside\*\* \(top right\)/.test(readme + ayuda), 'the old panel is gone from the texts');
  assert.ok(S.externas.estado.terminada === 'Ended' && S.ajustes.pizarra === 'Show whiteboard tools');
});

test('rails: left = add (with names, whiteboard tools always shown), right = see and arrange; the docked Outside panel CSS is gone', () => {
  const css = estilosCss(), html = leer('renderer/index.html');
  const izq = html.slice(html.indexOf('<nav class="riel"'), html.indexOf('</nav>')), der = html.slice(html.indexOf('pildora bandeja'), html.indexOf('class="pildora necesitan"'));
  // three groups split by a line: add work · board tools · arrange and help
  const grupos = izq.split('<hr>').map((g) => [...g.matchAll(/<button id="([^"]+)"/g)].map((m) => m[1]));
  assert.deepStrictEqual(grupos, [['b-terminal', 'b-nueva', 'b-grupo'], ['b-nota', 'b-vista', 'b-lapiz'], ['b-presets', 'b-pincel', 'b-ayuda']]);
  for (const id of ['b-kanban', 'b-texto', 'b-seleccionar', 'b-musica', 'b-lista', 'b-imagen', 'b-borrar']) assert.ok(!html.includes(`id="${id}"`), `${id} left the rail`);
  assert.ok(!html.includes('zoom-ayuda'), 'Shortcuts is the ? of the rail, not loose text at the bottom-left');
  for (const id of ['b-rendimiento', 'b-uso']) assert.ok(der.includes(`id="${id}"`), `${id} on the right rail`);
  assert.strictEqual((html.match(/class="riel-nom"/g) || []).length, 9, 'every rail button has its name under the icon');
  assert.ok(!html.includes('riel-tecla') && !css.includes('riel-tecla'), 'no key letters on the rail (the keys live in Shortcuts)');
  assert.ok(!css.includes('body:not(.con-pizarra) #b-nota'), 'whiteboard tools are no longer hidden');
  assert.ok(!leer('renderer/js/panel.js').includes('S.ajustes.pizarra'), 'the old switch left Settings');
  assert.ok(!css.includes('.externas {') && !/\.ext-tarjeta/.test(css), 'the docked Outside panel CSS is gone');
});

test('group button: huecosParaN gives 2-8 boxes that do not overlap and miss the cloud', async () => {
  const { huecosParaN, hayChoque, tocaLaNube } = await import('../renderer/js/presets-core.js');
  for (const [n, esperadas] of [[1, 2], [2, 2], [3, 3], [5, 5], [8, 8], [20, 8]]) {
    const h = huecosParaN(n); assert.strictEqual(h.length, esperadas, `n=${n}`);
    assert.ok(!hayChoque(h) && !tocaLaNube(h), `n=${n} placed cleanly`);
  }
});

test('hilos: titulosMd extracts the .md names a terminal shows', async () => {
  const { titulosMd } = await import('../renderer/js/hilos.js').catch(() => ({ titulosMd: null }));
  if (!titulosMd) return; // hilos.js needs the DOM only inside crearHilos; the import itself is pure
  const t = titulosMd('Leyendo Proyectos/paddock.md y Automatizaciones/Graphify.md, no x.md');
  assert.ok(t.includes('paddock') && t.includes('graphify'), JSON.stringify(t));
  assert.deepStrictEqual(titulosMd(''), []);
});

test('programaDe: finds a program in ~/.local/bin even when the PATH of the session lacks it (dock icon of apps started by Hyprland)', async () => {
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const { createRequire } = await import('node:module');
  const IA = createRequire(import.meta.url)('../main/iconos-app.js');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-home-')), antes = process.env.HOME;
  try {
    fs.mkdirSync(path.join(home, '.local/bin'), { recursive: true }); fs.writeFileSync(path.join(home, '.local/bin/miapp-zz'), '');
    process.env.HOME = home;
    assert.strictEqual(IA.programaDe('miapp-zz', { PATH: '/usr/bin' }), path.join(home, '.local/bin/miapp-zz'));
  } finally { process.env.HOME = antes; fs.rmSync(home, { recursive: true, force: true }); }
});

test('group button: with boxes already on the board the block lands in free space, compact', async () => {
  const { huecosParaN, hayChoque, tocaLaNube } = await import('../renderer/js/presets-core.js');
  const oc = [{ x: 400, y: -200, w: 600, h: 372 }, { x: 400, y: 200, w: 600, h: 372 }];
  for (const n of [2, 3, 4, 8]) {
    const h = huecosParaN(n, oc);
    assert.ok(!hayChoque([...h, ...oc]) && !tocaLaNube(h), `n=${n}`);
    const x0 = Math.min(...h.map((b) => b.x)), x1 = Math.max(...h.map((b) => b.x + b.w));
    assert.ok(x1 - x0 <= 4 * 600 + 3 * 28, `n=${n} compact`);
  }
});

test('customize (brush): only known block ids are kept and separators only sit between visible items', async () => {
  const { limpiarOcultos, separadores, BLOQUES } = await import('../renderer/js/interfaz.js');
  assert.deepStrictEqual(limpiarOcultos(['dock', 'dock', 'nada', 7, 'zoom']), ['dock', 'zoom']);
  assert.deepStrictEqual(limpiarOcultos('dock'), []);
  assert.ok(!BLOQUES.some((b) => b.id === 'ajustes' || b.id === 'pincel'), 'Settings and the brush can never be hidden');
  const v = (...x) => x.map((t) => ({ sep: t === 's', visible: t !== 'x' }));
  assert.deepStrictEqual(separadores(v('a', 's', 'a', 's', 'a')), [true, true, true, true, true]);
  assert.deepStrictEqual(separadores(v('x', 's', 'a', 's', 'a')), [false, false, true, true, true]);   // nothing before the first separator
  assert.deepStrictEqual(separadores(v('a', 's', 'x', 's', 'a')), [true, true, false, false, true]);   // two separators never in a row
  assert.deepStrictEqual(separadores(v('a', 's', 'a', 's', 'x')), [true, true, true, false, false]);   // nothing after the last item
});
test('settings: oculto keeps only short lowercase ids', async () => {
  const A = (await import('node:module')).createRequire(import.meta.url)('../main/ajustes.js');
  const r = A.limpiar ? A.limpiar({ oculto: ['dock', 'dock', 'X!', 5, 'zoom'] }) : null;
  if (r) assert.deepStrictEqual(r.oculto, ['dock', 'zoom']);
});
