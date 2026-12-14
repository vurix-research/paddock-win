// T6 · what the main process does: validation of board nodes, the repo graph, memory paths in the vault, board images.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { limpiarNodos } = require('../main/nodos');
const T = require('../main/tablero');
const R = require('../main/repo-grafo');
const M = require('../main/memoria');
const I = require('../main/imagenes');
const { leerBoveda } = require('../main/boveda');
const A = require('../main/ajustes');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-t6-'));
const escribir = (raiz, rel, txt) => { const f = path.join(raiz, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, txt); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const dataPng = () => 'data:image/png;base64,' + PNG.toString('base64');

// ---------- nodes in tablero.json ----------
test('nodes: a note, a checklist, a kanban, a text, an image, a diagram and strokes survive a save and a read', () => {
  const dir = tmp();
  const nodos = [
    { id: 1, tipo: 'nota', espacio: 1, caja: { x: 10, y: -20, w: 220, h: 160 }, texto: '# Hi\n**bold**', color: 3 },
    { id: 2, tipo: 'lista', espacio: 1, caja: { x: 0, y: 0, w: 260, h: 230 }, titulo: 'Today', items: [{ t: 'one', hecho: true }, { t: 'two', hecho: false }] },
    { id: 3, tipo: 'kanban', espacio: 1, caja: { x: 5, y: 5, w: 760, h: 380 }, titulo: 'Board', columnas: [
      { id: 1, nombre: 'To do', tarjetas: [{ id: 4, titulo: 'Write tests', nota: 'all of them', prio: 'high', fecha: '2026-12-10' }] },
      { id: 2, nombre: 'Doing', tarjetas: [] }, { id: 3, nombre: 'Done', tarjetas: [] }] },
    { id: 5, tipo: 'texto', espacio: 1, caja: { x: 0, y: 0, w: 360, h: 56 }, texto: 'General Development' },
    { id: 6, tipo: 'imagen', espacio: 1, caja: { x: 0, y: 0, w: 300, h: 200 }, archivo: 'img-0123456789abcdef.png', base: { w: 300, h: 200 } },
    { id: 7, tipo: 'trazo', espacio: 1, color: 0, grosor: 2, pts: [[1.5, 2.5], [3, 4]], padre: null },
    { id: 8, tipo: 'trazo', espacio: 1, color: 4, grosor: 0, pts: [[10, 10], [20, 20], [30, 25]], padre: 6 },
    { id: 9, tipo: 'diagrama', espacio: 1, caja: { x: 0, y: 0, w: 400, h: 300 }, titulo: 'Map', base: { w: 300, h: 200 },
      grafo: { dir: 'LR', nodos: [{ id: 'a', t: 'A', forma: 'rect', x: 0, y: 0, w: 100, h: 44 }, { id: 'b', t: 'B', s: '3 files', forma: 'circle', x: 150, y: 0, w: 100, h: 60 }], aristas: [{ de: 'a', a: 'b', t: 'uses', n: 3 }] } },
  ];
  const guardado = T.guardarTablero(dir, { version: 2, espacios: [{ id: 1, nombre: 'Space 1' }], consolas: [], nodos, siguienteNodo: 3 });
  assert.deepStrictEqual(guardado.nodos, nodos, 'saved exactly as given');
  const leido = T.leerTablero(dir);
  assert.deepStrictEqual(leido.nodos, nodos, 'read back the same');
  assert.strictEqual(leido.siguienteNodo, 10, 'the next id is above every id in use');
  assert.strictEqual(JSON.parse(fs.readFileSync(T.rutaTablero(dir), 'utf8')).nodos.length, 8);
});

test('nodes: bad data is dropped or clamped, never trusted', () => {
  const ids = new Set([1, 2]);
  const r = limpiarNodos([
    null, 'x', { id: 0, tipo: 'nota' }, { id: 1, tipo: 'nota', espacio: 99, color: 77, texto: 5, caja: { x: 1e12, y: 'a', w: 1, h: 99999 } },
    { id: 1, tipo: 'nota', espacio: 1 },                                   // duplicate id
    { id: 2, tipo: 'raro', espacio: 1 },                                   // unknown kind
    { id: 3, tipo: 'imagen', espacio: 1, archivo: '../../etc/passwd' },    // not one of our image names
    { id: 4, tipo: 'trazo', espacio: 1, pts: [] },                         // empty stroke
    { id: 5, tipo: 'trazo', espacio: 1, pts: [[1, 2], ['x', 3], [4]], padre: 77 }, // belongs to an image that does not exist
    { id: 6, tipo: 'kanban', espacio: 2, columnas: [{ id: 1, nombre: ' A  B ', tarjetas: [{ id: 1, titulo: 'x', prio: 'urgent', fecha: 'tomorrow' }, { id: 1, titulo: 'dup id' }] }] },
    { id: 7, tipo: 'diagrama', espacio: 1, grafo: { nodos: [], aristas: [] } }, // empty diagram
  ], ids);
  assert.deepStrictEqual(r.map((n) => n.id), [1, 6]);
  const nota = r[0];
  assert.strictEqual(nota.espacio, 1, 'an unknown workspace falls back to the first one');
  assert.strictEqual(nota.color, 5); assert.strictEqual(nota.texto, ''); assert.ok(nota.caja.w >= 120 && nota.caja.h <= 6000 && Math.abs(nota.caja.x) <= 1e6);
  const k = r[1];
  assert.strictEqual(k.columnas[0].nombre, 'A B');
  const [t1, t2] = k.columnas[0].tarjetas;
  assert.strictEqual(t1.prio, ''); assert.strictEqual(t1.fecha, '');
  assert.notStrictEqual(t1.id, t2.id, 'card ids are made unique');
});

test('nodes: strokes are capped and strokes of a deleted image disappear with it', () => {
  const ids = new Set([1]);
  const pts = Array.from({ length: 4000 }, (_, i) => [i, i]);
  const r = limpiarNodos([
    { id: 1, tipo: 'imagen', espacio: 1, archivo: 'img-0123456789abcdef.png', caja: { x: 0, y: 0, w: 100, h: 100 } },
    { id: 2, tipo: 'trazo', espacio: 1, pts, padre: 1 }, { id: 3, tipo: 'trazo', espacio: 1, pts: [[0, 0]], padre: 1 },
  ], ids);
  assert.strictEqual(r.find((n) => n.id === 2).pts.length, 2500);
  const sinImagen = limpiarNodos(r.filter((n) => n.tipo !== 'imagen'), ids);
  assert.strictEqual(sinImagen.length, 0, 'the strokes that belonged to the image are gone');
});

test('tablero.json of T5 (no "nodos") still reads: an empty list', () => {
  const t = T.limpiarTablero({ version: 2, espacios: [{ id: 1, nombre: 'S' }], consolas: [] });
  assert.deepStrictEqual(t.nodos, []); assert.strictEqual(t.siguienteNodo, 1);
});

// ---------- repo graph ----------
test('imports: require, import, export from, dynamic import and Python', () => {
  const js = `// import fake from 'nope'
const a = require('./a');
const b = require("../lib/b.js");
import c from './c.mjs';
import { d,
  e } from './d';
import * as f from "./f";
import './side';
export * from './re';
export { x } from './re2';
const g = await import('./lazy');
/* require('./commented') */
const url = 'http://example.com/x'; require('fs');`;
  assert.deepStrictEqual(R.extraerImports(js, '.js').sort(), ['./a', '../lib/b.js', './c.mjs', './d', './f', './side', './re', './re2', './lazy', 'fs'].sort());
  const py = `import os, sys as s
import pkg.mod
from .sibling import thing
from ..up.mod import x
from . import alpha, beta as b
from pkg.sub import (y,
    z)
# import commented
`;
  assert.deepStrictEqual(R.extraerImports(py, '.py'), ['os', 'sys', 'pkg.mod', '.sibling', '..up.mod', '.alpha', '.beta', 'pkg.sub']);
});

test('imports: specifiers resolve to repo files (extensions, index, TypeScript .js → .ts, Python packages)', () => {
  const ex = new Set(['src/a.js', 'src/lib/index.js', 'src/b.ts', 'src/c.json', 'pkg/__init__.py', 'pkg/mod.py', 'pkg/sub/x.py', 'main.py']);
  assert.strictEqual(R.resolver('src/z.js', './a', ex), 'src/a.js');
  assert.strictEqual(R.resolver('src/z.js', './lib', ex), 'src/lib/index.js');
  assert.strictEqual(R.resolver('src/z.js', './b.js', ex), 'src/b.ts');
  assert.strictEqual(R.resolver('src/z.js', 'react', ex), null, 'packages are not part of the repo');
  assert.strictEqual(R.resolver('src/z.js', '../../outside', ex), null);
  assert.strictEqual(R.resolver('main.py', 'pkg.mod', ex), 'pkg/mod.py');
  assert.strictEqual(R.resolver('pkg/mod.py', '.sub.x', ex), 'pkg/sub/x.py', 'a relative import looks beside the file');
  assert.strictEqual(R.resolver('pkg/mod.py', '.', ex), 'pkg/__init__.py');
  assert.strictEqual(R.resolver('pkg/sub/x.py', '..mod', ex), 'pkg/mod.py');
});

test('repo graph: a small folder → one box per file, one arrow per import', async () => {
  const d = tmp();
  escribir(d, 'index.js', "const a = require('./lib/a'); const b = require('./lib/b'); require('express');");
  escribir(d, 'lib/a.js', "const b = require('./b');");
  escribir(d, 'lib/b.js', 'module.exports = 1;');
  escribir(d, 'node_modules/x/index.js', "require('../../index.js')");
  escribir(d, '.git/hooks/x.js', 'x');
  escribir(d, 'README.md', 'no code');
  const g = await R.grafoDeCarpeta(d);
  assert.strictEqual(g.archivos, 3); assert.strictEqual(g.agrupado, false);
  assert.deepStrictEqual(g.nodos.map((n) => n.ruta).sort(), ['index.js', 'lib/a.js', 'lib/b.js']);
  const id = (r) => g.nodos.find((n) => n.ruta === r).id;
  const flechas = g.aristas.map((e) => `${e.de}>${e.a}`).sort();
  assert.deepStrictEqual(flechas, [`${id('index.js')}>${id('lib/a.js')}`, `${id('index.js')}>${id('lib/b.js')}`, `${id('lib/a.js')}>${id('lib/b.js')}`].sort());
});

test('repo graph: more than 60 files are grouped by folder and the graph never passes 60 boxes', () => {
  const archivos = [];
  for (let c = 0; c < 12; c++) for (let f = 0; f < 15; f++) archivos.push({ r: `pkg${c}/sub/m${f}.js`, imports: f ? [`./m${f - 1}`] : (c ? [`../../pkg${c - 1}/sub/m0`] : []) });
  const g = R.armarGrafo(archivos, { max: 60 });
  assert.ok(g.nodos.length <= 60 && g.nodos.length >= 12, `nodes: ${g.nodos.length}`);
  assert.strictEqual(g.agrupado, true);
  assert.ok(g.nodos.some((n) => n.tipo === 'carpeta' && n.n >= 2), 'some boxes are whole folders');
  assert.ok(g.aristas.every((e) => e.de !== e.a), 'no arrow from a box to itself');
  assert.ok(g.aristas.some((e) => e.de !== e.a), 'folders depend on each other');
  const ids = new Set(g.nodos.map((n) => n.id));
  assert.ok(g.aristas.every((e) => ids.has(e.de) && ids.has(e.a)));
  // 200 top-level folders: still ≤ 60
  const muchos = Array.from({ length: 200 }, (_, i) => ({ r: `d${i}/x.js`, imports: [] }));
  assert.ok(R.armarGrafo(muchos, { max: 60 }).nodos.length <= 60);
});

// A clean clone (CI) has ~184 files in 19 boxes and ~13 arrows; a working copy also counts ignored folders, so the floor is the clean one.
test('repo graph of this very app: ≤ 60 boxes and real arrows', async () => {
  const g = await R.grafoDeCarpeta(path.join(__dirname, '..'));
  assert.ok(g.archivos > 60 && g.nodos.length <= 60 && g.aristas.length > 10, `${g.archivos} files, ${g.nodos.length} boxes, ${g.aristas.length} arrows`);
  assert.ok(g.nodos.some((n) => n.ruta === 'main/index.js' || n.ruta === 'main'), 'the main process is in the diagram');
});

// ---------- memory in the vault ----------
test('memory: the subfolder is always inside the vault', () => {
  assert.strictEqual(M.limpiarSub(undefined), 'Paddock/Memory');
  assert.strictEqual(M.limpiarSub('  Notes \\ Agents/ '), 'Notes/Agents');
  assert.strictEqual(M.limpiarSub('/abs/path'), 'abs/path', 'an absolute path becomes a folder inside the vault');
  for (const mala of ['../fuera', 'a/../../b', '.obsidian/x', 'a:b', 'C:\\x', '']) assert.strictEqual(M.limpiarSub(mala), 'Paddock/Memory', mala);
  assert.strictEqual(A.limpiar({ memoriaSub: '../x' }).memoriaSub, 'Paddock/Memory');
  assert.strictEqual(A.limpiar({}).memoriaSub, 'Paddock/Memory');
  assert.strictEqual(A.limpiar({ memoriaSub: 'Mem' }).memoriaSub, 'Mem');
});

test('memory: global and per-project notes are plain markdown files in the vault', () => {
  const v = tmp();
  assert.strictEqual(M.rutaGlobal(v, 'Paddock/Memory'), path.join(v, 'Paddock', 'Memory', 'Global memory.md'));
  assert.strictEqual(M.leerMemoria(v, 'Paddock/Memory', '').existe, false);
  const g = M.guardarMemoria(v, 'Paddock/Memory', '', '# Rules\nAlways write tests.');
  assert.strictEqual(fs.readFileSync(g.ruta, 'utf8'), '# Rules\nAlways write tests.');
  assert.strictEqual(g.rel, 'Paddock/Memory/Global memory.md');
  const p = M.guardarMemoria(v, 'Paddock/Memory', '/work/api', 'Use port 4000.');
  assert.strictEqual(p.rel, 'Paddock/Memory/Project - api.md');
  assert.match(fs.readFileSync(p.ruta, 'utf8'), /^---\nfolder: \/work\/api\n---\nUse port 4000\.$/);
  assert.strictEqual(M.leerMemoria(v, 'Paddock/Memory', '/work/api').texto, 'Use port 4000.', 'the folder line is not part of the text');
  // another folder with the same name gets its own note
  const q = M.guardarMemoria(v, 'Paddock/Memory', '/other/api', 'Different project.');
  assert.strictEqual(q.rel, 'Paddock/Memory/Project - api (2).md');
  assert.strictEqual(M.leerMemoria(v, 'Paddock/Memory', '/work/api').texto, 'Use port 4000.');
  assert.strictEqual(M.leerMemoria(v, 'Paddock/Memory', '/other/api').texto, 'Different project.');
  // a custom subfolder
  assert.strictEqual(M.guardarMemoria(v, 'Brain', '', 'x').rel, 'Brain/Global memory.md');
  assert.throws(() => M.guardarMemoria(v, 'Paddock/Memory', '', 'a\0b'));
});

test('memory: the notes show up in the cloud (they are .md files in the vault) with their relative path', async () => {
  const v = tmp();
  M.guardarMemoria(v, 'Paddock/Memory', '', 'Remember [[Plan]]');
  escribir(v, 'Plan.md', '# Plan');
  const b = await leerBoveda(v);
  const mem = b.notas.find((n) => n.t === 'Global memory');
  assert.ok(mem && mem.c === 'Paddock' && mem.r === 'Paddock/Memory/Global memory.md');
  assert.strictEqual(b.enlaces.length, 1, 'the [[link]] in the memory note links it to Plan');
});

test('vault notes: preview text and the Obsidian URL stay inside the vault', () => {
  const v = tmp();
  escribir(v, 'Carpeta/Idea.md', '---\nfolder: /x\n---\nHola **mundo**');
  escribir(path.dirname(v), 'fuera.md', 'secret');
  assert.strictEqual(M.leerNota(v, 'Carpeta/Idea.md').titulo, 'Idea');
  assert.strictEqual(M.leerNota(v, 'Carpeta/Idea.md').texto, 'Hola **mundo**');
  assert.throws(() => M.leerNota(v, '../fuera.md'), /not inside the vault/);
  assert.throws(() => M.leerNota(v, '/etc/passwd.md'), /not inside the vault/);
  assert.throws(() => M.leerNota(v, 'Carpeta/Idea.txt'), /not inside the vault/);
  const abs = M.rutaEnBoveda(v, 'Carpeta/Idea.md');
  assert.strictEqual(M.urlObsidian(abs), 'obsidian://open?path=' + encodeURIComponent(path.join(v, 'Carpeta', 'Idea.md')));
});

// ---------- images ----------
test('images: saved once by content, read back as a data URL, anything else is refused', () => {
  const d = tmp();
  const a = I.guardarImagen(d, dataPng()), b = I.guardarImagen(d, dataPng());
  assert.match(a.archivo, I.NOMBRE); assert.strictEqual(a.archivo, b.archivo, 'the same picture is stored once');
  assert.strictEqual(fs.readdirSync(path.join(d, 'imagenes')).length, 1);
  assert.strictEqual(I.leerImagen(d, a.archivo), dataPng());
  assert.throws(() => I.guardarImagen(d, 'data:image/png;base64,' + Buffer.from('not an image at all').toString('base64')), /not a real image/);
  assert.throws(() => I.guardarImagen(d, 'data:text/html;base64,PGI+'), /not a PNG/);
  assert.throws(() => I.guardarImagen(d, 'hello'));
  assert.throws(() => I.leerImagen(d, '../../etc/passwd'), /Invalid image name/);
});

test('images: the exported PNG goes to a temp folder and only those folders are deleted', () => {
  const base = tmp(), ex = I.crearExportador({ tmp: base });
  const ruta = ex.exportarPng(PNG.toString('base64'));
  assert.ok(ruta.startsWith(base) && /paddock-img-/.test(ruta) && ruta.endsWith('.png'));
  assert.ok(fs.readFileSync(ruta).equals(PNG));
  assert.throws(() => ex.exportarPng(Buffer.from('nope').toString('base64')), /not a PNG/);
  assert.strictEqual(ex.cantidad(), 1);
  ex.borrarTodo();
  assert.ok(!fs.existsSync(ruta) && fs.existsSync(base));
});

test('diagram export: a PNG or a JSON .excalidraw file, with a safe name', () => {
  assert.ok(I.contenidoExport('png', PNG.toString('base64')).equals(PNG));
  assert.throws(() => I.contenidoExport('png', Buffer.from('x').toString('base64')));
  assert.deepStrictEqual(JSON.parse(I.contenidoExport('excalidraw', '{"type":"excalidraw"}').toString()), { type: 'excalidraw' });
  assert.throws(() => I.contenidoExport('excalidraw', 'not json'));
  assert.throws(() => I.contenidoExport('exe', 'x'));
  assert.strictEqual(I.nombreExport('a/b:c', 'png'), 'a-b-c.png');
  assert.strictEqual(I.nombreExport('', 'excalidraw'), 'diagram.excalidraw');
  assert.strictEqual(I.nombreExport('map.png', 'png'), 'map.png');
});

test('the preload exposes images, memory, repo and export without any command to run', () => {
  const p = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  for (const k of ['imagenes:guardar', 'imagenes:exportar', 'memoria:leer', 'memoria:guardar', 'repo:grafo', 'exportar:guardar', 'boveda:nota', 'obsidian:abrir']) assert.ok(p.includes(`'${k}'`), k);
  const main = require('./fuente-main').fuenteMain();
  assert.match(main, /manejar\('obsidian:abrir'[\s\S]*?rutaEnBoveda[\s\S]*?openExternal/);
});
