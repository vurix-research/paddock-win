// "Same repo": parsing the claude-coord files (main/coord.js), the pairs and badges (renderer/js/repos-core.js) and the placement of new consoles by project.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { analizar, nombreRepo } from '../renderer/js/repos-core.js';
import { cajaAgrupada, claveProyecto } from '../renderer/js/grupos.js';
import { solapan, CENTRO, TAM } from '../renderer/js/geometria.js';
const { reposActivos, leerEstados, crearVigia } = createRequire(import.meta.url)('../main/coord.js');

const ahora = 10000;
const arch = (nombre, datos) => ({ archivo: nombre, datos });

test('reposActivos: needs two active sessions and one console; old ones do not count', () => {
  const ses = new Map([['a', 1], ['b', 2], ['c', 3]]);
  const r = reposActivos([
    arch('home_u_x.json', { a: { t: ahora - 10 }, b: { t: ahora - 599 }, z: { t: ahora - 5 } }),    // 2 consoles + 1 outside
    arch('home_u_y.json', { a: { t: ahora - 10 } }),                                              // alone
    arch('home_u_z.json', { a: { t: ahora - 10 }, b: { t: ahora - 601 } }),                         // the other one expired
    arch('home_u_w.json', { q: { t: ahora - 1 }, r: { t: ahora - 1 } }),                            // no console of ours
  ], ses, ahora);
  assert.deepStrictEqual(r, [{ repo: 'home_u_x', consolas: [1, 2], fuera: 1 }]);
});

test('reposActivos: bad data is skipped', () => {
  const ses = new Map([['a', 1], ['b', 2]]);
  assert.deepStrictEqual(reposActivos(null, ses, ahora), []);
  assert.deepStrictEqual(reposActivos([arch('x.json', null), arch('y.json', []), arch('z.txt', { a: { t: ahora } }), arch('w.json', { a: 5, b: { t: 'x' } })], ses, ahora), []);
});

test('leerEstados and the watcher tolerate a missing dir and bad JSON', () => {
  assert.deepStrictEqual(leerEstados('/no/existe/claude-coord'), []);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coord-'));
  fs.writeFileSync(path.join(dir, 'a_b.json'), JSON.stringify({ s1: { t: 100 }, s2: { t: 101 } }));
  fs.writeFileSync(path.join(dir, 'roto.json'), '{ no es json');
  fs.writeFileSync(path.join(dir, 'a_b.json.123'), 'tmp');
  assert.strictEqual(leerEstados(dir).length, 1);
  const vistos = [];
  const v = crearVigia({ dir, alCambiar: (l) => vistos.push(l), ahora: () => 150, cadaMs: 100000 });
  v.nota('s1', 4); v.nota('s2', 5);
  v.revisar();
  assert.deepStrictEqual(v.actual(), [{ repo: 'a_b', consolas: [4, 5], fuera: 0 }]);
  v.revisar(); assert.strictEqual(vistos.length, 1);   // unchanged → no new event
  v.parar();
  const sin = crearVigia({ dir: '/no/existe', alCambiar: () => {} }); sin.iniciar(); assert.deepStrictEqual(sin.actual(), []); sin.parar();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('analizar: pairs between consoles, badge data with outside sessions', () => {
  assert.strictEqual(nombreRepo('home_u_proyectos_mando-estudio.json'), 'mando-estudio');
  const { pares, por } = analizar([{ repo: 'home_u_p', consolas: [3, 1, 2], fuera: 1 }, { repo: 'home_u_q', consolas: [7], fuera: 1 }], (id) => id !== 2);
  assert.deepStrictEqual(pares, [[1, 3]]);
  assert.deepStrictEqual(por.get(1), { repo: 'home_u_p', nombre: 'p', otras: [3], fuera: 2, total: 4 });   // console 2 is gone → counted as outside
  assert.deepStrictEqual(por.get(7), { repo: 'home_u_q', nombre: 'q', otras: [], fuera: 1, total: 2 });
  assert.strictEqual(por.has(2), false);
  assert.deepStrictEqual(analizar(null).pares, []);
  assert.strictEqual(analizar([{ repo: 'r', consolas: [1], fuera: 0 }]).por.size, 0);
});

test('claveProyecto: a known root that contains the folder wins', () => {
  assert.strictEqual(claveProyecto('/h/u/repo/sub/dir', ['/h/u/repo', '/h/u/otro']), '/h/u/repo');
  assert.strictEqual(claveProyecto('/h/u/repo2', ['/h/u/repo']), '/h/u/repo2');
  assert.strictEqual(claveProyecto('/h/u/repo/', []), '/h/u/repo');
  assert.strictEqual(claveProyecto('', ['/h']), '');
});

test('new consoles group by project: next to their own, a new side for a new project, never overlapping', () => {
  const miembros = [], cajas = [];
  const poner = (proyecto) => { const caja = cajaAgrupada({ proyecto, miembros, ocupadas: cajas }); miembros.push({ proyecto, caja }); cajas.push(caja); return caja; };
  const a1 = poner('/r/a'), b1 = poner('/r/b'), a2 = poner('/r/a'), b2 = poner('/r/b'), a3 = poner('/r/a');
  const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
  assert.ok(dist(a2, a1) < dist(a2, b1) && dist(a3, a1) < dist(a3, b1) && dist(b2, b1) < dist(b2, a1));
  assert.ok(cajas.every((a, i) => cajas.every((b, j) => i === j || !solapan(a, b))));
  assert.ok(cajas.every((c) => !solapan(c, CENTRO)));
  assert.strictEqual(a1.w, TAM.w);
});
