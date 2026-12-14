// Reads the Obsidian vault (main process).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { leerBoveda, enlacesDe } = require('../main/boveda');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-test-'));
const escribir = (raiz, rel, texto) => { const f = path.join(raiz, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, texto); };

test('enlacesDe entiende alias, títulos, rutas y embebidos', () => {
  const e = enlacesDe('Ver [[Nota A]], [[Nota B|otro nombre]], [[carpeta/Nota C#Sección]], ![[Nota D]] y [[ ]].');
  assert.deepStrictEqual([...e].sort(), ['nota a', 'nota b', 'nota c', 'nota d']);
});

test('lee notas y enlaces, e ignora .obsidian y .trash', async () => {
  const r = tmp();
  escribir(r, 'Inicio.md', 'Hola [[Proyecto]] y [[proyecto|otra vez]] y [[No existe]] y [[Inicio]]');
  escribir(r, 'Trabajo/Proyecto.md', 'Vuelve a [[Inicio]]');
  escribir(r, 'Trabajo/Ideas/Idea suelta.md', 'sin enlaces');
  escribir(r, '.obsidian/workspace.md', '[[Inicio]]');
  escribir(r, '.trash/Borrada.md', '[[Inicio]]');
  escribir(r, 'imagen.png', 'no es nota');
  const b = await leerBoveda(r);
  assert.strictEqual(b.notas.length, 3);
  assert.deepStrictEqual(b.notas.map((n) => n.t).sort(), ['Idea suelta', 'Inicio', 'Proyecto']);
  const idea = b.notas.find((n) => n.t === 'Idea suelta');
  assert.strictEqual(idea.c, 'Trabajo'); // top-level folder
  assert.strictEqual(b.notas.find((n) => n.t === 'Inicio').c, '');
  // Inicio↔Proyecto once only (no duplicates, no self-links, no links to missing notes)
  assert.strictEqual(b.enlaces.length, 1);
  const [a, c] = b.enlaces[0];
  assert.deepStrictEqual([b.notas[a].t, b.notas[c].t].sort(), ['Inicio', 'Proyecto']);
});

test('sin carpeta o carpeta inexistente devuelve null', async () => {
  assert.strictEqual(await leerBoveda(''), null);
  assert.strictEqual(await leerBoveda(path.join(os.tmpdir(), 'no-existe-paddock-' + Date.now())), null);
});

test('bóveda de ejemplo (test/fixtures/boveda-ejemplo.js): todas sus notas y enlaces', async () => {
  const c = require('./fixtures/boveda-ejemplo');
  const r = tmp();
  c.escribirBoveda(r);
  const b = await leerBoveda(r);
  assert.strictEqual(b.notas.length, c.notas.length);
  // The example has repeated titles in different folders (as Obsidian allows): they are compared by title,
  // and a link between two notes with the same title does not count (the [[link]] resolves to only one).
  const clave = (t1, t2) => [t1.toLowerCase(), t2.toLowerCase()].sort().join('|');
  const pares = new Set(c.enlaces.filter(([x, y]) => c.notas[x].t.toLowerCase() !== c.notas[y].t.toLowerCase()).map(([x, y]) => clave(c.notas[x].t, c.notas[y].t)));
  const leidos = new Set(b.enlaces.map(([x, y]) => clave(b.notas[x].t, b.notas[y].t)));
  assert.ok(pares.size >= 10, 'el ejemplo tiene enlaces');
  assert.strictEqual(leidos.size, pares.size);
  for (const p of pares) assert.ok(leidos.has(p), 'falta el enlace ' + p);
});
