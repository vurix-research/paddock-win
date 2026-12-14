// T3 · tablero.json v2 (workspaces, teams, roles) with migration from the v1 format, and presets.json.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('../main/tablero');
const P = require('../main/presets');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-t3-'));

test('tablero.json v1 (old format) migrates into a single workspace that keeps the view', () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, 'tablero.json'), JSON.stringify({ version: 1, siguienteId: 4, vista: { x: 10, y: -5, z: 0.6 }, consolas: [
    { id: 1, agente: 'claude', cwd: '/tmp', nombre: 'Kira', caja: { x: 0, y: 0, w: 600, h: 372 }, sessionId: 'sid-1' },
    { id: 3, agente: 'shell', cwd: '/home', nombre: 'Vex', caja: { x: 700, y: 0, w: 500, h: 300 } },
  ] }));
  const t = T.leerTablero(d);
  assert.strictEqual(t.version, 2);
  assert.strictEqual(t.espacios.length, 1);
  assert.deepStrictEqual(t.espacios[0], { id: 1, nombre: 'Space 1', cwd: '', vista: { x: 10, y: -5, z: 0.6 }, equipos: [] });
  assert.strictEqual(t.activo, 1);
  assert.deepStrictEqual(t.consolas.map((c) => [c.id, c.espacio, c.equipo, c.rol]), [[1, 1, null, ''], [3, 1, null, '']]);
  assert.strictEqual(t.consolas[0].sessionId, 'sid-1');
  assert.strictEqual(t.siguienteId, 4); assert.strictEqual(t.siguienteEspacio, 2); assert.strictEqual(t.siguienteEquipo, 1);
});

test('tablero.json v2 round trip: three workspaces, a team, roles, folder and active tab', () => {
  const d = tmp();
  const t = { version: 2, activo: 3, siguienteId: 9, siguienteEspacio: 4, siguienteEquipo: 2, espacios: [
    { id: 1, nombre: 'Backend', cwd: '/srv/api', vista: { x: 1, y: 2, z: 1 }, equipos: [{ id: 1, nombre: 'Review', color: 3 }] },
    { id: 2, nombre: 'Docs', cwd: '', vista: null, equipos: [] },
    { id: 3, nombre: 'Scratch', cwd: '/tmp', vista: { x: 0, y: 0, z: 0.5 }, equipos: [] },
  ], consolas: [
    { id: 1, agente: 'claude', cwd: '/srv/api', nombre: 'Kira', caja: { x: 0, y: 0, w: 600, h: 372 }, espacio: 1, equipo: 1, rol: 'reviewer' },
    { id: 2, agente: 'claude', cwd: '/srv/api', nombre: 'Vex', caja: { x: 700, y: 0, w: 600, h: 372 }, espacio: 1, equipo: 1, rol: 'frontend' },
    { id: 5, agente: 'shell', cwd: '/tmp', nombre: 'Nox', caja: { x: 0, y: 0, w: 600, h: 372 }, espacio: 3 },
  ] };
  const r = T.guardarTablero(d, t);
  assert.deepStrictEqual(T.leerTablero(d), r);
  assert.deepStrictEqual(r.espacios.map((e) => e.nombre), ['Backend', 'Docs', 'Scratch']);
  assert.strictEqual(r.activo, 3);
  assert.deepStrictEqual(r.espacios[0].equipos, [{ id: 1, nombre: 'Review', color: 3 }]);
  assert.deepStrictEqual(r.consolas.map((c) => [c.espacio, c.equipo, c.rol]), [[1, 1, 'reviewer'], [1, 1, 'frontend'], [3, null, '']]);
  assert.strictEqual(r.siguienteEquipo, 2);
});

test('tablero.json v2: bad references are repaired (unknown workspace, unknown team, empty team, long role, bad color)', () => {
  const r = T.limpiarTablero({ activo: 77, espacios: [{ id: 1, nombre: 'A', equipos: [{ id: 1, nombre: 'T', color: 99 }, { id: 2, nombre: 'Empty', color: 0 }] }, { id: 1, nombre: 'dup' }], consolas: [
    { id: 1, agente: 'shell', espacio: 42, equipo: 1, rol: 'x'.repeat(50) },
    { id: 2, agente: 'shell', espacio: 1, equipo: 1 },
    { id: 3, agente: 'shell', espacio: 1, equipo: 55 },
  ] });
  assert.strictEqual(r.espacios.length, 1); assert.strictEqual(r.activo, 1);
  assert.deepStrictEqual(r.consolas.map((c) => c.espacio), [1, 1, 1]);
  assert.deepStrictEqual(r.consolas.map((c) => c.equipo), [1, 1, null]);
  assert.strictEqual(r.consolas[0].rol.length, 16);
  assert.deepStrictEqual(r.espacios[0].equipos.map((q) => [q.id, q.color]), [[1, 5]], 'bad color clamps; the empty team is dropped');
});

test('tablero.json v2: at most 12 workspaces and unnamed ones get "Space N"', () => {
  const r = T.limpiarTablero({ espacios: Array.from({ length: 20 }, (_, i) => ({ id: i + 1 })) });
  assert.strictEqual(r.espacios.length, T.MAX_ESPACIOS);
  assert.strictEqual(r.espacios[4].nombre, 'Space 5');
  assert.strictEqual(T.limpiarTablero(null).espacios.length, 1);
  assert.strictEqual(T.limpiarTablero({ consolas: [{ id: 1, agente: 'shell' }] }).consolas[0].nombre, 'Console 1');
});

test('presets.json: save, load, validate', () => {
  const d = tmp();
  assert.deepStrictEqual(P.leerPresets(d), []);
  const g = P.guardarPresets(d, [
    { id: 'mine', nombre: ' My layout ', huecos: [{ x: 1.4, y: 2, w: 600, h: 372, rol: 'a' }, { x: 700, y: 0, w: 10, h: 10 }], equipo: 'Crew' },
    { nombre: '', huecos: [{ x: 0, y: 0, w: 600, h: 372 }] },                      // no name: dropped
    { nombre: 'Empty', huecos: [] },                                                // no boxes: dropped
    { nombre: 'Auto id', huecos: [{ x: 0, y: 0, w: 600, h: 372 }] },
  ]);
  assert.deepStrictEqual(g.map((p) => p.nombre), ['My layout', 'Auto id']);
  assert.strictEqual(g[0].id, 'mine'); assert.ok(/^[a-z0-9-]+$/.test(g[1].id));
  assert.deepStrictEqual(g[0].huecos, [{ x: 1, y: 2, w: 600, h: 372, rol: 'a' }, { x: 700, y: 0, w: 340, h: 200 }]);
  assert.strictEqual(g[0].equipo, 'Crew');
  assert.deepStrictEqual(P.leerPresets(d), g);
  fs.writeFileSync(path.join(d, 'presets.json'), 'not json');
  assert.deepStrictEqual(P.leerPresets(d), []);
});
