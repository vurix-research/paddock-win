// T3 · workspaces, presets, teams and the mission map (pure logic; the UI is covered by prueba/captura.js).
import test from 'node:test';
import assert from 'node:assert';
import { crearEspacios, MAX_ESPACIOS } from '../renderer/js/workspaces-core.js';
import { presetsIntegrados, acomodar, huecosDeConsolas, hayChoque, tocaLaNube } from '../renderer/js/presets-core.js';
import { marcoEquipo, contarEstados, moverCajas, idsEnRect, agruparEn, desagrupar, podarEquipos, nombreEquipoLibre, nombreUnico, colorLibre, COLORES_EQUIPO } from '../renderer/js/teams-core.js';
import { agruparMapa, agruparPorCarpeta, cuentaPorCarpeta, marcarSinVer, coincide, ultimaLinea } from '../renderer/js/missionmap-core.js';
import { parsearOrden, filtrarNombres } from '../renderer/js/menciones.js';
import { CENTRO, TAM, solapan } from '../renderer/js/geometria.js';
import { duracion, S } from '../renderer/js/strings.js';

// ---------- workspaces ----------
test('workspaces: create, rename, activate, close (never the last one) and the active one moves to a neighbour', () => {
  const e = crearEspacios();
  assert.deepStrictEqual(e.lista.map((x) => x.nombre), ['Space 1']);
  const b = e.crear(), c = e.crear('  Docs  ');
  assert.deepStrictEqual(e.lista.map((x) => x.nombre), ['Space 1', 'Space 2', 'Docs']);
  assert.strictEqual(b.id, 2); assert.strictEqual(c.id, 3);
  assert.ok(e.activar(2)); assert.strictEqual(e.activo, 2);
  assert.ok(e.renombrar(2, 'Backend')); assert.strictEqual(e.porId(2).nombre, 'Backend');
  assert.ok(!e.renombrar(2, '   '));
  assert.ok(e.cerrar(2)); assert.strictEqual(e.activo, 3, 'the neighbour becomes active');
  assert.ok(e.cerrar(3)); assert.strictEqual(e.activo, 1);
  assert.ok(!e.cerrar(1), 'the last workspace cannot be closed');
  assert.strictEqual(e.lista.length, 1);
  assert.ok(!e.activar(99));
});
test('workspaces: names are never repeated after closing and creating again', () => {
  const e = crearEspacios();
  e.crear(); e.cerrar(1);
  assert.strictEqual(e.crear().nombre, 'Space 1');
});
test('workspaces: reorder and Ctrl+Tab neighbour (wraps around)', () => {
  const e = crearEspacios(); e.crear('B'); e.crear('C');
  assert.ok(e.mover(3, 0)); assert.deepStrictEqual(e.lista.map((x) => x.nombre), ['C', 'Space 1', 'B']);
  assert.ok(e.mover(3, 99)); assert.deepStrictEqual(e.lista.map((x) => x.nombre), ['Space 1', 'B', 'C']);
  assert.ok(!e.mover(42, 0));
  e.activar(e.lista[0].id);
  assert.strictEqual(e.vecino(-1), e.lista[2].id); assert.strictEqual(e.vecino(1), e.lista[1].id);
});
test('workspaces: there is a maximum', () => {
  const e = crearEspacios();
  while (e.puedeCrear()) e.crear();
  assert.strictEqual(e.lista.length, MAX_ESPACIOS); assert.strictEqual(e.crear(), null);
});
test('workspaces: serialize and load back (teams and views included)', () => {
  const e = crearEspacios(); e.crear('Two'); e.activar(2);
  e.porId(1).vista = { x: 5, y: 6, z: 0.5 }; e.porId(1).cwd = '/tmp';
  e.porId(2).equipos.push({ id: e.nuevoEquipoId(), nombre: 'Team 1', color: 2 });
  const otra = crearEspacios(e.serializar());
  assert.deepStrictEqual(otra.serializar(), e.serializar());
  assert.strictEqual(otra.activo, 2); assert.strictEqual(otra.nuevoEquipoId(), 2);
  assert.strictEqual(otra.todosLosEquipos()[0].espacio, 2);
});

// ---------- presets ----------
const ocupar = (...c) => c.map(([x, y, w, h]) => ({ x, y, w, h }));
test('presets: the five built-in layouts have the right number of consoles', () => {
  const n = Object.fromEntries(presetsIntegrados().map((p) => [p.id, p.huecos.length]));
  assert.deepStrictEqual(n, { two: 2, four: 4, 'one-two': 3, six: 6, review: 4 });
  assert.deepStrictEqual(presetsIntegrados().map((p) => p.nombre), ['2 side by side', '4 in a grid', '1 big + 2', '6 in a grid', 'Review team (1 + 3)']);
});
test('presets: positions never overlap each other nor cover the cloud', () => {
  for (const p of presetsIntegrados()) {
    assert.ok(!hayChoque(p.huecos), `${p.id} overlaps itself`);
    assert.ok(!tocaLaNube(p.huecos), `${p.id} covers the cloud`);
    const libre = acomodar(p.huecos, []);
    assert.deepStrictEqual(libre.map(({ x, y, w, h }) => ({ x, y, w, h })), p.huecos.map(({ x, y, w, h }) => ({ x, y, w, h })), `${p.id} should stay as designed on an empty board`);
  }
});
test('presets: with consoles already on the board nothing overlaps and the cloud stays free', () => {
  const ya = ocupar([-900, -200, 600, 372], [300, -300, 600, 372], [-300, 520, 600, 372]);
  for (const p of presetsIntegrados()) {
    const nuevas = acomodar(p.huecos, ya);
    assert.strictEqual(nuevas.length, p.huecos.length);
    assert.ok(!hayChoque([...ya, ...nuevas]), `${p.id}: overlap with existing consoles`);
    assert.ok(!tocaLaNube(nuevas), `${p.id}: covers the cloud`);
  }
});
test('presets: a saved preset that lands on the cloud or on itself is repaired; roles survive', () => {
  const malo = [{ x: -100, y: -100, w: 600, h: 372, rol: 'author' }, { x: -100, y: -100, w: 600, h: 372 }];
  const r = acomodar(malo, []);
  assert.ok(!hayChoque(r) && !tocaLaNube(r));
  assert.strictEqual(r[0].rol, 'author');
});
test('presets: the review layout is a team with an author and three reviewers', () => {
  const r = presetsIntegrados().find((p) => p.id === 'review');
  assert.strictEqual(r.equipo, 'Review');
  assert.deepStrictEqual(r.huecos.map((b) => b.rol), ['author', 'reviewer', 'reviewer', 'reviewer']);
});
test('presets: boxes from the open consoles keep size and role', () => {
  const h = huecosDeConsolas([{ caja: { x: 1.4, y: 2, w: 600, h: 372 }, rol: 'frontend' }, { caja: { x: 700, y: 0, w: 500, h: 300 } }]);
  assert.deepStrictEqual(h, [{ x: 1, y: 2, w: 600, h: 372, rol: 'frontend' }, { x: 700, y: 0, w: 500, h: 300 }]);
});

// ---------- teams ----------
test('teams: there are six colors with a name', () => {
  assert.strictEqual(COLORES_EQUIPO.length, 6);
  assert.ok(COLORES_EQUIPO.every(([c, n]) => /^#[0-9A-F]{6}$/i.test(c) && n));
});
test('teams: the frame wraps the consoles with room for the label', () => {
  const m = marcoEquipo([{ x: 0, y: 0, w: 600, h: 372 }, { x: 700, y: 100, w: 600, h: 372 }]);
  assert.deepStrictEqual(m, { x: -14, y: -42, w: 1328, h: 472 + 42 + 14 });
  assert.strictEqual(marcoEquipo([]), null);
});
test('teams: counter per state', () => {
  assert.deepStrictEqual(contarEstados(['listo', 'listo', 'necesita', 'trabajando', 'xx']), { trabajando: 1, necesita: 1, listo: 2, error: 0, detenida: 0, pausada: 0 });
});
test('teams: moving in block shifts every box by the same amount and keeps their distances', () => {
  const a = [{ x: 0, y: 0, w: 600, h: 372 }, { x: 700, y: 100, w: 600, h: 372 }];
  const b = moverCajas(a, 50.4, -30);
  assert.deepStrictEqual(b.map((c) => [c.x, c.y]), [[50, -30], [750, 70]]);
  assert.strictEqual(b[1].x - b[0].x, a[1].x - a[0].x);
});
test('teams: the lasso picks the consoles it touches (any drag direction)', () => {
  const items = [{ id: 1, caja: { x: 0, y: 0, w: 100, h: 100 } }, { id: 2, caja: { x: 500, y: 0, w: 100, h: 100 } }, { id: 3, caja: { x: 0, y: 500, w: 100, h: 100 } }];
  assert.deepStrictEqual(idsEnRect(items, { x0: -10, y0: -10, x1: 550, y1: 50 }), [1, 2]);
  assert.deepStrictEqual(idsEnRect(items, { x0: 550, y0: 550, x1: -10, y1: -10 }), [1, 2, 3]);
  assert.deepStrictEqual(idsEnRect(items, { x0: 200, y0: 200, x1: 300, y1: 300 }), []);
});
test('teams: grouping, leaving a team, ungrouping and empty teams disappear', () => {
  const cs = [{ id: 1, equipo: null }, { id: 2, equipo: null }, { id: 3, equipo: null }, { id: 4, equipo: null }];
  const eqs = [];
  const t1 = agruparEn({ consolas: cs, equipos: eqs, ids: [1, 2], nuevoId: 1, nombre: 'Team 1', color: 0 });
  assert.deepStrictEqual(cs.map((c) => c.equipo), [1, 1, null, null]);
  assert.strictEqual(agruparEn({ consolas: cs, equipos: eqs, ids: [], nuevoId: 9, nombre: 'x', color: 0 }), null);
  agruparEn({ consolas: cs, equipos: eqs, ids: [1, 2, 3], nuevoId: 2, nombre: 'Team 2', color: 1 });
  assert.deepStrictEqual(eqs.map((e) => e.id), [2], 'team 1 was left empty and disappears');
  agruparEn({ consolas: cs, equipos: eqs, ids: [3, 4], nuevoId: 3, nombre: 'Team 3', color: 2 });
  assert.deepStrictEqual(cs.map((c) => c.equipo), [2, 2, 3, 3]);
  desagrupar(cs, eqs, 2);
  assert.deepStrictEqual(cs.map((c) => c.equipo), [null, null, 3, 3]); assert.deepStrictEqual(eqs.map((e) => e.id), [3]);
  cs.pop(); cs.pop(); podarEquipos(cs, eqs); assert.deepStrictEqual(eqs, []);
  assert.ok(t1);
});
test('teams: names and colors', () => {
  assert.strictEqual(nombreEquipoLibre(['Team 1', 'team 2', 'Kira']), 'Team 3');
  assert.strictEqual(nombreUnico(['Kira', 'Kira 2'], 'kira'), 'kira 3');
  assert.strictEqual(colorLibre([{ color: 0 }, { color: 0 }, { color: 1 }]), 2);
});
test('@team: a team name is mentioned like a console and the text after it is the order', () => {
  const nombres = ['Kira', 'Vex', 'Review'];
  assert.deepStrictEqual(parsearOrden('@Review run the tests', nombres), { destinos: ['Review'], texto: 'run the tests', desconocidas: [] });
  assert.deepStrictEqual(parsearOrden('@Kira @Review hi', nombres).destinos, ['Kira', 'Review']);
  assert.deepStrictEqual(parsearOrden('@Nope hi', nombres).desconocidas, ['Nope']);
  assert.deepStrictEqual(filtrarNombres(nombres, 'rev'), ['Review']);
});

// ---------- mission map ----------
const item = (id, nombre, estado, desde, extra = {}) => ({ id, nombre, agente: 'Claude Code', carpeta: '/home/a/web', equipo: '', espacio: 'Space 1', mensaje: '', estado, desde, ...extra });
test('mission map: groups by state in a fixed order, error goes with stopped, empty groups are left out', () => {
  const g = agruparMapa([item(1, 'Kira', 'listo', 5), item(2, 'Vex', 'detenida', 1), item(3, 'Nox', 'necesita', 9), item(4, 'Ivo', 'error', 0), item(5, 'Rax', 'trabajando', 3), item(6, 'Tali', 'necesita', 2)]);
  assert.deepStrictEqual(g.map((x) => x.clave), ['necesita', 'trabajando', 'listo', 'detenida']);
  assert.deepStrictEqual(g.map((x) => x.titulo), ['Needs you', 'Working', 'Ready', 'Stopped']);
  assert.deepStrictEqual(g[0].items.map((i) => i.nombre), ['Tali', 'Nox'], 'the one waiting longest comes first');
  assert.deepStrictEqual(g[3].items.map((i) => i.nombre), ['Ivo', 'Vex']);
  assert.deepStrictEqual(agruparMapa([item(1, 'Kira', 'listo', 0)]).map((x) => x.clave), ['listo']);
  assert.deepStrictEqual(agruparMapa([]), []);
});
test('mission map: the text filter looks at name, agent, folder, team, space and message (all words)', () => {
  const todos = [item(1, 'Kira', 'listo', 0, { equipo: 'Review', mensaje: 'Tests passed' }), item(2, 'Vex', 'listo', 0, { agente: 'Codex', espacio: 'Docs' })];
  const n = (f) => agruparMapa(todos, f).flatMap((g) => g.items.map((i) => i.nombre));
  assert.deepStrictEqual(n('review'), ['Kira']); assert.deepStrictEqual(n('codex'), ['Vex']); assert.deepStrictEqual(n('docs'), ['Vex']);
  assert.deepStrictEqual(n('tests passed'), ['Kira']); assert.deepStrictEqual(n('web'), ['Kira', 'Vex']); assert.deepStrictEqual(n('kira codex'), []);
  assert.deepStrictEqual(n('ready'), ['Kira', 'Vex']); assert.ok(coincide(todos[0], ''));
});
test('mission map: last line and elapsed time', () => {
  assert.strictEqual(ultimaLinea('one\n\n  two  \n\n'), 'two'); assert.strictEqual(ultimaLinea(''), '');
  assert.deepStrictEqual([0, 4000, 42000, 7 * 60000, 125 * 60000, 120 * 60000, 3 * 86400000].map(duracion), ['now', 'now', '42s', '7m', '2h 5m', '2h', '3d']);
  assert.ok(S.mapa.vacio);
});
test('geometry sanity: the cloud zone does not overlap a standard console next to it', () => {
  assert.ok(!solapan({ x: CENTRO.x - 28 - TAM.w, y: -186, w: TAM.w, h: TAM.h }, CENTRO));
});

test('mission map: finished-unread mark, sessions sharing a folder, grouping by project', () => {
  const it = (id, estado, carpeta, desde = 0) => ({ id, nombre: 'S' + id, agente: 'Claude', carpeta, estado, desde });
  const previo = new Map(), sinVer = new Set();
  marcarSinVer([it(1, 'trabajando', '/p/a'), it(2, 'listo', '/p/a')], previo, sinVer);
  assert.deepStrictEqual([...sinVer], [], 'nothing is marked on the first look');
  marcarSinVer([it(1, 'listo', '/p/a'), it(2, 'listo', '/p/a')], previo, sinVer);
  assert.deepStrictEqual([...sinVer], [1], 'working → ready is marked; ready all along is not');
  marcarSinVer([it(1, 'trabajando', '/p/a')], previo, sinVer);
  assert.deepStrictEqual([...sinVer], [], 'working again clears it');
  marcarSinVer([it(1, 'listo', '/p/a')], previo, sinVer);
  marcarSinVer([], previo, sinVer);
  assert.strictEqual(sinVer.size + previo.size, 0, 'a closed session is forgotten');

  const n = cuentaPorCarpeta([it(1, 'listo', '/p/a'), it(2, 'listo', '/p/a/'), it(3, 'listo', '/casa/u'), it(4, 'listo', '/casa/u'), it(5, 'listo', '')], '/casa/u');
  assert.strictEqual(n.get('/p/a'), 2); assert.strictEqual(n.has('/casa/u'), false); assert.strictEqual(n.size, 1);

  const g = agruparPorCarpeta([it(1, 'listo', '/p/b'), it(2, 'listo', '/p/a'), it(3, 'trabajando', '/p/a', 5), it(4, 'necesita', '/p/a', 9)]);
  assert.deepStrictEqual(g.map((x) => [x.titulo, x.items.map((i) => i.id)]), [['a', [4, 3, 2]], ['b', [1]]]);
  assert.deepStrictEqual(agruparPorCarpeta([it(1, 'listo', '/p/b'), it(2, 'listo', '/p/a')], 'b').map((x) => x.titulo), ['b']);
});
