const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const A = require('../main/ajustes');
const T = require('../main/tablero');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-rob-'));

test('leerJsonEstricto: missing is fine, unreadable is a failure', () => {
  const d = tmp(), f = path.join(d, 'x.json');
  assert.deepEqual(A.leerJsonEstricto(f), { datos: null, fallo: null });
  fs.writeFileSync(f, '{"a":1}');
  assert.deepEqual(A.leerJsonEstricto(f), { datos: { a: 1 }, fallo: null });
  fs.mkdirSync(path.join(d, 'dir.json'));   // a directory: reading it fails with EISDIR, not ENOENT
  assert.ok(A.leerJsonEstricto(path.join(d, 'dir.json')).fallo);
});

test('tablero: refuses to save when the file existed but could not be read', () => {
  const d = tmp();
  fs.mkdirSync(T.rutaTablero(d));   // tablero.json is unreadable (a directory)
  const t = T.leerTablero(d);
  assert.ok(t.falloCarga);
  assert.throws(() => T.guardarTablero(d, t), /not overwriting/);
  fs.rmdirSync(T.rutaTablero(d));
  assert.equal(T.leerTablero(d).falloCarga, undefined);   // a clean read lifts the block
  T.guardarTablero(d, { consolas: [] });
  assert.ok(fs.existsSync(T.rutaTablero(d)));
});

test('escribirJson: writes atomically and leaves no temp file', () => {
  const d = tmp(), f = path.join(d, 'y.json');
  A.escribirJson(f, { a: 2 });
  assert.deepEqual(JSON.parse(fs.readFileSync(f, 'utf8')), { a: 2 });
  assert.deepEqual(fs.readdirSync(d), ['y.json']);
});

test('limpiarTablero: reports consoles over the limit', () => {
  const consolas = Array.from({ length: T.MAX_CONSOLAS + 3 }, (_, i) => ({ id: i + 1, agente: 'claude' }));
  const t = T.limpiarTablero({ consolas });
  assert.equal(t.consolas.length, T.MAX_CONSOLAS);
  assert.equal(t.perdidas, 3);
  assert.equal(T.limpiarTablero({ consolas: consolas.slice(0, 2) }).perdidas, undefined);
});

test('limpiarFilas: unknown ids, wrong types, caps; always paused', () => {
  const ids = new Set([1, 2]), ex = new Set(['abc-1']);
  const it = (id, texto) => ({ id, texto });
  const lista = [
    { destino: { tipo: 'consola', id: 1 }, pausada: false, items: [it(1, '  hi  '), it(2, '   '), it(3, 5), it(1, 'dup id'), it(4, 'x'.repeat(5000))] },
    { destino: { tipo: 'consola', id: 99 }, items: [it(1, 'gone console')] },
    { destino: { tipo: 'consola', id: '2' }, items: [it(1, 'string id')] },
    { destino: { tipo: 'externa', id: 'abc-1' }, items: [it(1, 'ok')] },
    { destino: { tipo: 'externa', id: 'zzz' }, items: [it(1, 'unknown outside')] },
    { destino: { tipo: 'externa', id: '../x' }, items: [it(1, 'bad id')] },
    { destino: { tipo: 'consola', id: 1 }, items: [it(1, 'duplicate target')] },
    { destino: { tipo: 'consola', id: 2 }, items: [] },
    { destino: { tipo: 'otro', id: 1 }, items: [it(1, 'bad type')] },
    null, 7, 'x',
  ];
  const r = T.limpiarFilas(lista, ids, ex);
  assert.equal(r.length, 2);
  assert.ok(r.every((f) => f.pausada === true));
  assert.deepEqual(r[0].items.map((i) => i.id), [1, 4]);
  assert.equal(r[0].items[0].texto, 'hi');
  assert.equal(r[0].items[1].texto.length, 4000);
  assert.deepEqual(r[1].destino, { tipo: 'externa', id: 'abc-1' });
  assert.deepEqual(T.limpiarFilas('nope', ids, ex), []);
});

test('limpiarFilas: caps of 50 items and 100 targets', () => {
  const items = Array.from({ length: 80 }, (_, i) => ({ id: i + 1, texto: 'p' + i }));
  const ids = new Set(Array.from({ length: 150 }, (_, i) => i + 1));
  assert.equal(T.limpiarFilas([{ destino: { tipo: 'consola', id: 1 }, items }], ids, new Set())[0].items.length, 50);
  const muchas = Array.from({ length: 150 }, (_, i) => ({ destino: { tipo: 'consola', id: i + 1 }, items: [{ id: 1, texto: 'x' }] }));
  assert.equal(T.limpiarFilas(muchas, ids, new Set()).length, 100);
});

test('tablero: queues load paused and only for existing targets', () => {
  const d = tmp();
  T.guardarTablero(d, {
    consolas: [{ id: 1, agente: 'claude' }], externas: [{ id: 'abc-1' }],
    filas: [{ destino: { tipo: 'consola', id: 1 }, pausada: false, items: [{ id: 1, texto: 'go' }] },
      { destino: { tipo: 'externa', id: 'abc-1' }, items: [{ id: 2, texto: 'ext' }] },
      { destino: { tipo: 'consola', id: 7 }, items: [{ id: 3, texto: 'stale' }] }],
  });
  const t = T.leerTablero(d);
  assert.equal(t.filas.length, 2);
  assert.ok(t.filas.every((f) => f.pausada === true));
  assert.deepEqual(T.limpiarTablero({}).filas, []);
});

test('limpiarParalelos: drops members of missing consoles, empty groups and bad data; caps', () => {
  const ids = new Set([1, 2, 3]), eq = new Set([7]);
  const m = (consola, rama = 'par-a-1') => ({ consola, rama, carpeta: '/r.worktrees/' + rama });
  const g = (id, extra = {}) => ({ id, tarea: '  do it  ', repo: '/r', base: 'main', equipo: 7, estado: 'activo', miembros: [m(1), m(2, 'par-a-2'), m(99, 'par-a-3')], ...extra });
  const r = T.limpiarParalelos([g(1), g(2, { miembros: [m(99)] }), g(1), g(3, { repo: 'relativo' }), g(4, { tarea: '   ' }), g(5, { equipo: 8, estado: 'raro' }), null, 7,
    g(6, { miembros: [m(1), m(1), { consola: 2, rama: '', carpeta: '/x' }, { consola: 3, rama: 'ok', carpeta: 'rel' }, m(3, 'par-a-4')] })], ids, eq);
  assert.deepEqual(r.map((x) => x.id), [1, 5, 6]);
  assert.deepEqual(r[0].miembros.map((x) => x.consola), [1, 2]);
  assert.equal(r[0].tarea, 'do it');
  assert.equal(r[1].equipo, null, 'unknown team'); assert.equal(r[1].estado, 'activo');
  assert.deepEqual(r[2].miembros.map((x) => x.consola), [1, 3]);
  assert.deepEqual(T.limpiarParalelos('nope', ids, eq), []);
  const muchos = Array.from({ length: 15 }, (_, i) => g(i + 1, { miembros: [m(1)] }));
  assert.equal(T.limpiarParalelos(muchos, ids, eq).length, 10);
  assert.equal(T.limpiarParalelos([g(1, { miembros: [m(1), m(2, 'b'), m(3, 'c'), m(1, 'd'), m(2, 'e')] })], ids, eq)[0].miembros.length, 3);
});

test('tablero: parallel runs load only with existing consoles', () => {
  const d = tmp();
  T.guardarTablero(d, { consolas: [{ id: 1, agente: 'claude' }], paralelos: [{ id: 1, tarea: 't', repo: '/r', base: 'main', equipo: null, miembros: [{ consola: 1, rama: 'b', carpeta: '/r.worktrees/b' }, { consola: 5, rama: 'c', carpeta: '/r.worktrees/c' }], estado: 'activo' }] });
  const t = T.leerTablero(d);
  assert.equal(t.paralelos.length, 1); assert.deepEqual(t.paralelos[0].miembros.map((x) => x.consola), [1]);
});
