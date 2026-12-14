// New widgets (Agents, Git, Focus, Countdown) and the Clock options: what is saved, and the pure helpers.
import test from 'node:test';
import assert from 'node:assert';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { limpiarNodos } = require('../main/nodos');
globalThis.document = globalThis.document || { createElementNS: () => ({}) };
const { faltan, zonaValida, ciudad, ordenAgentes, crearWidget, CLASES, TAMANO, ICONO } = await import('../renderer/js/widgets.js');

const caja = { x: 0, y: 0, w: 300, h: 200 };
const limpiar = (n) => limpiarNodos([{ id: 1, tipo: 'widget', espacio: 1, caja, ...n }], new Set([1]))[0];

test('every widget kind has a size, an icon and survives a save', () => {
  for (const c of CLASES) {
    assert.ok(TAMANO[c] && ICONO[c], c);
    assert.strictEqual(limpiar(crearWidget(1, 1, c, 0, 0)).clase, c);
  }
});

test('saved options are cleaned: clock zone and name, focus text, countdown date, git folder, agents scope', () => {
  const r = limpiar({ clase: 'reloj', h12: true, seg: false, zona: 'America/New_York', etiqueta: '  NY  ' });
  assert.deepStrictEqual([r.h12, r.seg, r.zona, r.etiqueta], [true, false, 'America/New_York', 'NY']);
  assert.strictEqual(limpiar({ clase: 'reloj', zona: '../../etc' }).zona, undefined, 'a broken zone is dropped');
  assert.strictEqual(limpiar({ clase: 'reloj' }).seg, true, 'seconds on by default');
  assert.strictEqual(limpiar({ clase: 'foco', texto: 'x'.repeat(500) }).texto.length, 200);
  assert.strictEqual(limpiar({ clase: 'cuenta', titulo: 'Exam', fecha: '2027-03-01' }).fecha, '2027-03-01');
  assert.strictEqual(limpiar({ clase: 'cuenta', fecha: 'tomorrow' }).fecha, '');
  assert.strictEqual(limpiar({ clase: 'git', carpeta: '/home/x/repo' }).carpeta, '/home/x/repo');
  assert.strictEqual(limpiar({ clase: 'git', carpeta: 'relative/path' }).carpeta, undefined, 'only absolute folders');
  assert.strictEqual(limpiar({ clase: 'agentes', todos: 'yes' }).todos, false);
});

test('countdown: days, the last day in hours, today, and days ago', () => {
  const ahora = new Date(2026, 11, 7, 10, 0).getTime();
  assert.deepStrictEqual(faltan('2026-12-10', ahora), { dias: 3, horas: 0, pasado: false, hoy: false }, 'calendar days');
  assert.deepStrictEqual(faltan('2026-12-07T18:30', ahora), { dias: 0, horas: 8, pasado: false, hoy: true });
  assert.strictEqual(faltan('2026-12-07', ahora).hoy, true, 'a date-only countdown on its own day says Today');
  assert.deepStrictEqual(faltan('2026-12-01', ahora), { dias: 6, horas: 0, pasado: true, hoy: false });
  assert.strictEqual(faltan('', ahora), null); assert.strictEqual(faltan('2026-13-45x', ahora), null);
});

test('time zones and agents order', () => {
  assert.ok(zonaValida('Europe/Madrid')); assert.ok(!zonaValida('Mars/Olympus')); assert.ok(!zonaValida(''));
  assert.strictEqual(ciudad('America/New_York'), 'New York');
  const l = [{ id: 3, estado: 'listo' }, { id: 1, estado: 'trabajando' }, { id: 4, estado: 'necesita' }, { id: 2, estado: 'necesita' }];
  assert.deepStrictEqual(ordenAgentes(l).map((c) => c.id), [2, 4, 1, 3]);
});

test('Customize free move: places are kept as fractions and never land on another block', async () => {
  const { limpiarPosiciones, aFraccion, deFraccion, sinChoque, LIBRES } = await import('../renderer/js/interfaz.js');
  const A = require('../main/ajustes');
  assert.deepStrictEqual(limpiarPosiciones({ dock: { x: 2, y: -1 }, raro: { x: 0, y: 0 }, zoom: { x: 'a', y: 0 } }), { dock: { x: 1, y: 0 } });
  assert.deepStrictEqual(A.limpiar({ posiciones: { espacios: { x: 0.25, y: 0 }, nada: { x: 1, y: 1 } } }).posiciones, { espacios: { x: 0.25, y: 0 } });
  assert.deepStrictEqual(A.limpiar({}).posiciones, {});
  const v = { w: 1600, h: 1000 }, r = { l: 400, t: 300, w: 200, h: 40 };
  const ida = deFraccion(aFraccion(r, v), 200, 40, v);
  assert.deepStrictEqual([ida.l, ida.t], [400, 300], 'fraction round trip');
  const chico = deFraccion(aFraccion(r, v), 200, 40, { w: 800, h: 500 });
  assert.ok(chico.l + 200 <= 800 && chico.t + 40 <= 500, 'still on screen in a smaller window');
  const otro = { l: 380, t: 290, w: 260, h: 60 };
  const f = sinChoque(r, [otro], v);
  assert.ok(f.l >= otro.l + otro.w || f.l + f.w <= otro.l || f.t >= otro.t + otro.h || f.t + f.h <= otro.t, 'moved off the other block');
  assert.ok(Math.hypot(f.l - r.l, f.t - r.t) < 120, 'to a near spot');
  const borde = sinChoque({ l: 1580, t: 990, w: 200, h: 40 }, [], v);
  assert.deepStrictEqual([borde.l, borde.t], [1600 - 200 - 8, 1000 - 40 - 8], 'kept inside the window');
  assert.deepStrictEqual(LIBRES, ['espacios', 'dock', 'orden', 'zoom']);
});

test('screen profiles: names are unique and short, at most 8, each keeps hidden/order/places; the one in use must exist', () => {
  const A = require('../main/ajustes');
  const a = A.limpiar({ pantallas: [{ nombre: '  Code\n', oculto: ['dock', 'BAD'], orden: ['zoom'], posiciones: { dock: { x: 0.5, y: 3 } } }, { nombre: 'code' }, { nombre: '' }, ...Array.from({ length: 10 }, (_, i) => ({ nombre: 'P' + i }))], pantalla: 'Code' });
  assert.strictEqual(a.pantallas.length, 8);
  assert.deepStrictEqual(a.pantallas[0], { nombre: 'Code', oculto: ['dock'], orden: ['zoom'], posiciones: { dock: { x: 0.5, y: 1 } } });
  assert.strictEqual(a.pantalla, 'Code');
  assert.strictEqual(A.limpiar({ pantallas: [], pantalla: 'Ghost' }).pantalla, '');
  assert.strictEqual(A.limpiar({ pantallas: [{ nombre: 'x'.repeat(40) }] }).pantallas[0].nombre.length, 24);
});

test('guided tour: the card goes on the side with room and stays inside the window', async () => {
  const { ladoTarjeta } = await import('../renderer/js/recorrido.js');
  const v = { w: 1600, h: 1000 };
  assert.strictEqual(ladoTarjeta({ l: 10, t: 300, w: 80, h: 400 }, v, 300, 150).lado, 'derecha', 'left rail → card on its right');
  const abajo = ladoTarjeta({ l: 500, t: 900, w: 600, h: 60 }, v, 300, 150);
  assert.strictEqual(abajo.lado, 'arriba', 'bottom bar → card above');
  const borde = ladoTarjeta({ l: 1560, t: 0, w: 40, h: 40 }, v, 300, 150);
  assert.ok(borde.l >= 12 && borde.l + 300 <= 1588 && borde.t >= 12, 'clamped inside');
});

test('review fixes: countdown counts calendar days across a DST change, and a time already gone today is not "Today"', () => {
  const tz = process.env.TZ; process.env.TZ = 'Europe/Madrid';   // 2027-03-28 has 23 hours there
  try {
    const f = faltan('2027-03-29', new Date(2027, 2, 27, 0, 30).getTime());
    assert.strictEqual(f.dias, 2);
  } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
  const ahora = new Date(2026, 11, 7, 12, 0).getTime();
  assert.strictEqual(faltan('2026-12-07T09:00', ahora).hoy, false);
  assert.strictEqual(faltan('2026-12-07T09:00', ahora).pasado, true);
});
