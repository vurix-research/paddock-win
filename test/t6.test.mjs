// T6 · pure logic of the page: stroke smoothing, kanban moves, markdown, Mermaid parser, diagram layout, .excalidraw export, strings.
import test from 'node:test';
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { suavizar, espaciar, simplificar, trazoD, cercaDeTrazo, crearHistorial } from '../renderer/js/dibujo-core.js';
import * as N from '../renderer/js/nodos-core.js';
import { bloques, inline, textoPlano } from '../renderer/js/md-core.js';
import { parsearMermaid, disponer, armarDiagrama, aExcalidraw, aSvg, figurasTinta, medirNodo, segmentoFlecha } from '../renderer/js/diagrama-core.js';
import { S } from '../renderer/js/strings.js';

const require = createRequire(import.meta.url);
const { limpiarNodos } = require('../main/nodos.js');
const R = require('../main/repo-grafo.js');

// ---------- pencil ----------
const ruido = (n, amp) => { let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; return Array.from({ length: n }, (_, i) => [i * 2, 50 + (r() - 0.5) * amp]); };
const aspereza = (p) => { let t = 0; for (let i = 1; i < p.length - 1; i++) t += Math.abs(p[i - 1][1] - 2 * p[i][1] + p[i + 1][1]); return t / Math.max(1, p.length - 2); };

test('pencil: smoothing keeps the ends, takes the jitter out and uses fewer points', () => {
  const crudo = ruido(200, 6);
  const liso = suavizar(crudo);
  assert.deepStrictEqual(liso[0], [0, crudo[0][1]].map((v, i) => (i ? Math.round(v * 10) / 10 : v)));
  assert.strictEqual(liso[liso.length - 1][0], 398);
  assert.ok(liso.length < crudo.length, `${liso.length} < ${crudo.length}`);
  // roughness measured on the same points: resample the smooth curve at the original x
  const y = (x) => { for (let i = 1; i < liso.length; i++) if (liso[i][0] >= x) { const [a, b] = [liso[i - 1], liso[i]]; return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1); } return liso[liso.length - 1][1]; };
  const remuestreo = crudo.map(([x]) => [x, y(x)]);
  assert.ok(aspereza(remuestreo) < aspereza(crudo) / 3, 'much smoother than the raw stroke');
  assert.ok(liso.every(([x, yy]) => Math.abs(yy - 50) < 4), 'it stays near the real line');
});
test('pencil: points closer than the minimum are dropped, a dot stays a dot, simplify keeps corners', () => {
  assert.strictEqual(espaciar([[0, 0], [0.1, 0], [0.2, 0], [5, 0], [5.1, 0]], 1).length, 3);
  assert.deepStrictEqual(suavizar([[5, 5]]), [[5, 5]]);
  assert.deepStrictEqual(suavizar([[0, 0], [10, 10]]), [[0, 0], [10, 10]]);
  assert.deepStrictEqual(simplificar([[0, 0], [5, 0.01], [10, 0], [10, 10]], 0.5), [[0, 0], [10, 0], [10, 10]]);
});
test('pencil: SVG path (dot, line, curve through midpoints)', () => {
  assert.match(trazoD([[3, 4]]), /^M3 4l0\.01 0$/);
  assert.strictEqual(trazoD([[0, 0], [10, 0]]), 'M0 0L10 0');
  assert.strictEqual(trazoD([[0, 0], [10, 0], [10, 10]]), 'M0 0Q10 0 10 5L10 10');
  assert.strictEqual(trazoD([]), '');
});
test('pencil: the eraser reaches a stroke by distance to its segments', () => {
  const t = [[0, 0], [100, 0]];
  assert.ok(cercaDeTrazo(t, 50, 4, 5)); assert.ok(!cercaDeTrazo(t, 50, 9, 5)); assert.ok(cercaDeTrazo(t, 104, 0, 5)); assert.ok(!cercaDeTrazo(t, 110, 0, 5));
  assert.ok(cercaDeTrazo([[10, 10]], 12, 10, 3)); assert.ok(!cercaDeTrazo([[10, 10]], 20, 10, 3));
});
test('pencil: undo and redo (a new stroke after an undo drops the redo list)', () => {
  const h = crearHistorial(3), a = { tipo: 'agregar', trazos: [{ id: 1 }] }, b = { tipo: 'borrar', trazos: [{ id: 1 }] };
  assert.strictEqual(h.deshacer(), null); assert.strictEqual(h.rehacer(), null);
  h.registrar(a); h.registrar(b);
  assert.deepStrictEqual(h.deshacer(), { tipo: 'agregar', trazos: [{ id: 1 }] }, 'undoing a delete adds the strokes back');
  assert.ok(h.puedeRehacer);
  assert.deepStrictEqual(h.rehacer(), b);
  h.deshacer(); h.registrar({ tipo: 'agregar', trazos: [{ id: 2 }] });
  assert.ok(!h.puedeRehacer, 'redo list cleared');
  for (let i = 0; i < 10; i++) h.registrar(a);
  let n = 0; while (h.deshacer()) n++;
  assert.strictEqual(n, 3, 'the history is capped');
});

// ---------- nodes ----------
test('nodes: factories make valid nodes and what main/nodos.js reads back is identical (nothing is lost on save)', () => {
  const k = N.crearKanban(3, 1, 100, 100); N.nuevaTarjeta(k, 1, 'Do it'); k.columnas[0].tarjetas[0].prio = 'high'; k.columnas[0].tarjetas[0].fecha = '2026-12-10'; k.columnas[0].tarjetas[0].nota = 'with **notes**';
  const lista = N.crearLista(2, 1, 0, 0); lista.items.push({ t: 'x', hecho: true });
  const img = N.crearImagen(6, 1, 0, 0, 'img-0123456789abcdef.png', 320, 200);
  const todos = [N.crearNota(1, 1, 5, 5, 2), lista, k, N.crearTexto(4, 1, 0, 0), img, N.crearTrazo(7, 1, 0, 2, [[1, 2], [3, 4]]), N.crearTrazo(8, 1, 3, 1, [[1, 2]], 6),
    N.crearDiagrama(9, 1, 0, 0, { dir: 'TD', nodos: [{ id: 'a', t: 'A', forma: 'rect', x: 0, y: 0, w: 100, h: 44 }], aristas: [] }, { w: 100, h: 44 }, 300, 120, 'Map')];
  todos[3].texto = 'Big';
  const guardado = JSON.parse(JSON.stringify(N.serializarNodos(todos)));
  assert.deepStrictEqual(limpiarNodos(guardado, new Set([1])), guardado);
  assert.strictEqual(N.siguienteIdNodo(todos, 1), 10);
});
test('nodes: a note is created centered on the click', () => {
  const n = N.crearNota(1, 1, 500, 300); assert.strictEqual(n.caja.x, 500 - 160); assert.strictEqual(n.caja.w, 320);
  assert.deepStrictEqual(N.crearKanban(1, 1, 0, 0).columnas.map((c) => c.nombre), ['To do', 'Doing', 'Done']);
});
test('kanban: cards move inside a column and between columns', () => {
  const k = N.crearKanban(1, 1, 0, 0);
  const [a, b, c] = ['A', 'B', 'C'].map((t) => N.nuevaTarjeta(k, 1, t));
  assert.deepStrictEqual(k.columnas[0].tarjetas.map((t) => t.titulo), ['A', 'B', 'C']);
  assert.ok(N.moverTarjeta(k, a.id, 1, 3), 'A to the end');
  assert.deepStrictEqual(k.columnas[0].tarjetas.map((t) => t.titulo), ['B', 'C', 'A']);
  assert.ok(N.moverTarjeta(k, c.id, 2, 0));
  assert.deepStrictEqual(k.columnas.map((col) => col.tarjetas.map((t) => t.titulo)), [['B', 'A'], ['C'], []]);
  assert.strictEqual(N.moverTarjeta(k, b.id, 1, 0), false, 'dropping a card where it already is changes nothing');
  assert.strictEqual(N.moverTarjeta(k, 999, 1, 0), false); assert.strictEqual(N.moverTarjeta(k, b.id, 99, 0), false);
  assert.ok(N.moverTarjeta(k, b.id, 3));
  assert.strictEqual(k.columnas[2].tarjetas[0].titulo, 'B');
  assert.ok(N.borrarTarjeta(k, b.id) && !N.buscarTarjeta(k, b.id));
});
test('kanban: columns are added (up to 8), renamed and deleted (never the last one); ids never repeat', () => {
  const k = N.crearKanban(1, 1, 0, 0);
  const ids = new Set(k.columnas.map((c) => c.id));
  for (let i = 0; i < 5; i++) { const c = N.nuevaColumna(k, 'X' + i); assert.ok(c && !ids.has(c.id)); ids.add(c.id); }
  assert.strictEqual(N.nuevaColumna(k), null, 'the 9th column is refused');
  assert.ok(N.borrarColumna(k, k.columnas[0].id));
  const solo = N.crearKanban(2, 1, 0, 0, ['Only']); assert.strictEqual(N.borrarColumna(solo, 1), false);
  assert.strictEqual(N.indiceDeSoltado([10, 30, 50], 5), 0); assert.strictEqual(N.indiceDeSoltado([10, 30, 50], 35), 2); assert.strictEqual(N.indiceDeSoltado([10, 30, 50], 99), 3); assert.strictEqual(N.indiceDeSoltado([], 5), 0);
});
test('kanban: a card becomes a one-line order for a console', () => {
  const t = { id: 1, titulo: 'Fix login', nota: 'The **token** expires.\n\n- check the clock', prio: 'med', fecha: '2026-12-10' };
  const o = N.ordenDeTarjeta(t, 'Sprint');
  assert.strictEqual(o, 'Please work on this task (from the board "Sprint"): Fix login. Details: The token expires. check the clock (priority medium, due 2026-12-10)');
  assert.ok(!o.includes('\n'));
  assert.strictEqual(N.ordenDeTarjeta({ titulo: 'Just this', nota: '', prio: '', fecha: '' }), 'Please work on this task: Just this.');
  assert.deepStrictEqual(N.progresoLista({ items: [{ hecho: true }, { hecho: false }, { hecho: true }] }), { hechos: 2, total: 3 });
});
test('pen colors: the accent first, six colors, three widths', () => {
  assert.strictEqual(N.COLORES_LAPIZ.length, 6); assert.strictEqual(N.COLORES_LAPIZ[0], null); assert.strictEqual(N.colorLapiz(0, '#E5484D'), '#E5484D'); assert.strictEqual(N.colorLapiz(2, '#E5484D'), '#F5A524');
  assert.strictEqual(N.GROSORES.length, 3); assert.strictEqual(N.COLORES_NOTA.length, 6);
});

// ---------- markdown ----------
test('markdown: headings, lists, tasks, quotes, code, and inline marks', () => {
  const b = bloques('# Title\n\nSome **bold** and *it* with `code` and [[Wiki|alias]] and [site](http://x.y).\n\n- one\n- [x] done\n- [ ] todo\n\n1. first\n2. second\n\n> quoted\n\n```\ncode block\n```\n\n---');
  assert.deepStrictEqual(b.map((x) => x.t), ['h', 'p', 'ul', 'ol', 'quote', 'code', 'hr']);
  assert.strictEqual(b[0].n, 1);
  assert.deepStrictEqual(b[2].items.map((i) => i.check), [null, true, false]);
  assert.strictEqual(b[5].texto, 'code block');
  const i = inline('a **b *c*** `d` [[W|alias]] [t](u)');
  assert.deepStrictEqual(i.map((x) => x.t), ['txt', 'b', 'txt', 'code', 'txt', 'wiki', 'txt', 'link']);
  assert.strictEqual(i[5].v, 'alias');
  assert.strictEqual(textoPlano(bloques('# T\ntext **here**')), 'T text here');
  assert.deepStrictEqual(bloques(''), []);
  assert.strictEqual(bloques('<script>alert(1)</script>')[0].c[0].v, '<script>alert(1)</script>', 'HTML stays text');
});

// ---------- Mermaid ----------
const nodoDe = (g, id) => g.nodos.find((n) => n.id === id);
test('mermaid: graph with shapes, labels and the three line styles', () => {
  const g = parsearMermaid(`graph LR
  A[Start] --> B{Is it?}
  B -->|Yes| C(Round)
  B -- No --> D((Circle))
  C -.-> E([Stadium])
  D ==> F[(Database)]
  E --- G[[Sub]]
  H{{Hex}} --> A`);
  assert.strictEqual(g.error, undefined); assert.strictEqual(g.dir, 'LR');
  assert.deepStrictEqual(g.nodos.map((n) => [n.id, n.t, n.forma]), [['A', 'Start', 'rect'], ['B', 'Is it?', 'rhombus'], ['C', 'Round', 'round'], ['D', 'Circle', 'circle'], ['E', 'Stadium', 'stadium'], ['F', 'Database', 'cylinder'], ['G', 'Sub', 'subroutine'], ['H', 'Hex', 'hexagon']]);
  assert.deepStrictEqual(g.aristas.map((e) => `${e.de}>${e.a}${e.t ? ':' + e.t : ''}`), ['A>B', 'B>C:Yes', 'B>D:No', 'C>E', 'D>F', 'E>G', 'H>A']);
});
test('mermaid: chains, "A & B", semicolons, comments, fences, quotes, <br/>, styles and subgraphs', () => {
  const g = parsearMermaid('```mermaid\nflowchart TD;\n  %% a comment\n  A --> B --> C;  C --> A\n  X & Y --> Z\n  P["Label (with parens)<br/>two lines"] --> Q\n  classDef x fill:#f00\n  style A fill:#fff\n  class A x\n  subgraph Group One\n    S1 --> S2\n  end\n  click A callback\n```');
  assert.strictEqual(g.error, undefined); assert.strictEqual(g.dir, 'TD');
  const par = g.aristas.map((e) => `${e.de}>${e.a}`);
  assert.deepStrictEqual(par, ['A>B', 'B>C', 'C>A', 'X>Z', 'Y>Z', 'P>Q', 'S1>S2']);
  assert.strictEqual(nodoDe(g, 'P').t, 'Label (with parens) two lines');
  assert.ok(!g.nodos.some((n) => ['classDef', 'style', 'click', 'end', 'subgraph'].includes(n.id)), 'no keyword became a node');
});
test('mermaid: a node defined twice keeps its last label; lines without spaces; text on the line itself', () => {
  const g = parsearMermaid('graph TD\nA-->B\nA[First]\nA[Second] -- calls --> B\nB-.->C\nC-->|x|D');
  assert.strictEqual(nodoDe(g, 'A').t, 'Second');
  assert.deepStrictEqual(g.aristas.map((e) => `${e.de}>${e.a}${e.t ? ':' + e.t : ''}`), ['A>B', 'A>B:calls', 'B>C', 'C>D:x']);
});
test('mermaid: other diagram kinds and empty text are refused with a clear message; huge graphs are cut at 120 nodes', () => {
  assert.match(parsearMermaid('sequenceDiagram\nA->>B: hi').error, /graph.*flowchart/);
  assert.match(parsearMermaid('').error, /graph/);
  assert.match(parsearMermaid('graph TD\n%% nothing').error, /no nodes/);
  const grande = parsearMermaid('graph TD\n' + Array.from({ length: 300 }, (_, i) => `n${i} --> n${i + 1}`).join('\n'));
  assert.strictEqual(grande.nodos.length, 120); assert.ok(grande.truncado);
  assert.ok(grande.aristas.every((e) => grande.nodos.some((n) => n.id === e.de) && grande.nodos.some((n) => n.id === e.a)));
  assert.strictEqual(parsearMermaid('graph BT\nA-->B').dir, 'BT'); assert.strictEqual(parsearMermaid('graph\nA-->B').dir, 'TD'); assert.strictEqual(parsearMermaid('graph TB\nA-->B').dir, 'TD');
});

// ---------- layout ----------
const solapan = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
test('layout: boxes never overlap, parents sit before children, cycles do not hang', () => {
  const g = parsearMermaid('graph TD\nA-->B\nA-->C\nB-->D\nC-->D\nD-->A\nD-->E');
  const { nodos, base } = disponer(g);
  for (let i = 0; i < nodos.length; i++) for (let j = i + 1; j < nodos.length; j++) assert.ok(!solapan(nodos[i], nodos[j]), `${nodos[i].id} / ${nodos[j].id}`);
  const y = Object.fromEntries(nodos.map((n) => [n.id, n.y]));
  assert.ok(y.A < y.B && y.A < y.C && y.B < y.D && y.D < y.E);
  assert.ok(base.w > 0 && base.h > 0 && nodos.every((n) => n.x >= 0 && n.y >= 0 && n.x + n.w <= base.w + 1 && n.y + n.h <= base.h + 1));
});
test('layout: LR flows left to right, BT and RL go the other way, and wide levels wrap into rows', () => {
  const lr = disponer(parsearMermaid('graph LR\nA-->B-->C')).nodos; assert.ok(lr[0].x < lr[1].x && lr[1].x < lr[2].x);
  const bt = disponer(parsearMermaid('graph BT\nA-->B')).nodos; assert.ok(bt[0].y > bt[1].y);
  const rl = disponer(parsearMermaid('graph RL\nA-->B')).nodos; assert.ok(rl[0].x > rl[1].x);
  const ancho = disponer({ dir: 'TD', nodos: Array.from({ length: 30 }, (_, i) => ({ id: 'n' + i, t: 'N' + i })), aristas: [] }, { maxFila: 8 });
  assert.ok(new Set(ancho.nodos.map((n) => n.y)).size >= 4, '30 boxes with no links wrap into several rows');
  assert.ok(ancho.nodos.every((n) => n.w > 0));
  assert.ok(medirNodo({ t: 'a very long label that keeps going and going and going' }).w <= 240);
});
test('layout of a real repo graph: ≤ 60 boxes, no overlaps', async () => {
  const g = await R.grafoDeCarpeta(process.cwd());
  const d = armarDiagrama({ dir: 'TD', nodos: g.nodos.map((n) => ({ id: n.id, t: n.t, s: n.s, forma: 'rect' })), aristas: g.aristas }, { maxFila: 9 });
  const ns = d.grafo.nodos; assert.ok(ns.length <= 60 && ns.length > 10);
  for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) assert.ok(!solapan(ns[i], ns[j]));
  assert.deepStrictEqual(limpiarNodos([{ id: 1, tipo: 'diagrama', espacio: 1, caja: { x: 0, y: 0, w: 900, h: 700 }, base: d.base, grafo: d.grafo }], new Set([1]))[0].grafo.nodos.length, ns.length, 'main accepts the stored diagram whole');
});

// ---------- ink, SVG and .excalidraw ----------
const grafoEjemplo = () => armarDiagrama(parsearMermaid('graph LR\nA[Browser] --> B{Server ok?}\nB -->|yes| C((Done))\nB -- no --> A\nC --> D[[Store]]')).grafo;
test('ink: the hand-drawn figures are deterministic and cover every box and arrow', () => {
  const g = grafoEjemplo(), a = figurasTinta(g), b = figurasTinta(g);
  assert.deepStrictEqual(a, b);
  assert.strictEqual(a.filter((f) => f.k === 'texto' && !f.tenue).length, g.nodos.length);
  assert.ok(a.filter((f) => f.k === 'path').length >= g.nodos.length + 2 * g.aristas.length);
  assert.ok(a.some((f) => f.k === 'texto' && f.t === 'yes'), 'arrow labels are drawn');
  const s = segmentoFlecha(g, g.aristas[0]); assert.ok(s.p[0] >= s.A.x - 1 && s.q[0] <= s.B.x + s.B.w + 1);
});
test('png export: a complete SVG document', () => {
  const { svg, w, h } = aSvg(grafoEjemplo(), { titulo: 'My <map> & more' });
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="\d+" height="\d+" viewBox="[^"]+">/); assert.match(svg, /<\/svg>$/);
  assert.ok(svg.includes('My &lt;map&gt; &amp; more') && !svg.includes('<map>'), 'text is escaped');
  assert.ok(w > 100 && h > 50);
  assert.strictEqual((svg.match(/<text /g) || []).length, (svg.match(/<\/text>/g) || []).length);
});
test('excalidraw export: the JSON an Excalidraw file needs (type, version, elements with every field, bound text and arrows)', () => {
  const g = grafoEjemplo(), doc = JSON.parse(JSON.stringify(aExcalidraw(g, { titulo: 'Map' })));
  assert.strictEqual(doc.type, 'excalidraw'); assert.strictEqual(doc.version, 2); assert.ok(typeof doc.source === 'string' && doc.source);
  assert.deepStrictEqual(doc.files, {}); assert.ok(doc.appState && 'viewBackgroundColor' in doc.appState);
  const campos = ['id', 'type', 'x', 'y', 'width', 'height', 'angle', 'strokeColor', 'backgroundColor', 'fillStyle', 'strokeWidth', 'strokeStyle', 'roughness', 'opacity', 'groupIds', 'frameId', 'roundness', 'seed', 'version', 'versionNonce', 'isDeleted', 'boundElements', 'updated', 'link', 'locked'];
  const ids = new Set(doc.elements.map((e) => e.id));
  assert.strictEqual(ids.size, doc.elements.length, 'unique ids');
  for (const e of doc.elements) {
    for (const c of campos) assert.ok(c in e, `${e.type} ${e.id} lacks ${c}`);
    assert.ok(['rectangle', 'ellipse', 'diamond', 'text', 'arrow'].includes(e.type));
    assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y) && e.width >= 0 && e.height >= 0);
    if (e.type === 'text') { for (const c of ['text', 'fontSize', 'fontFamily', 'textAlign', 'verticalAlign', 'containerId', 'originalText', 'lineHeight']) assert.ok(c in e, `text lacks ${c}`); if (e.containerId) assert.ok(ids.has(e.containerId), 'text container exists'); }
    if (e.type === 'arrow') { assert.ok(Array.isArray(e.points) && e.points.length >= 2 && e.points[0][0] === 0 && e.points[0][1] === 0); assert.ok(ids.has(e.startBinding.elementId) && ids.has(e.endBinding.elementId)); assert.strictEqual(e.endArrowhead, 'arrow'); }
    for (const b of e.boundElements || []) assert.ok(ids.has(b.id), 'bound element exists');
  }
  assert.strictEqual(doc.elements.filter((e) => e.type === 'arrow').length, g.aristas.length);
  assert.strictEqual(doc.elements.filter((e) => ['rectangle', 'ellipse', 'diamond'].includes(e.type)).length, g.nodos.length);
  assert.deepStrictEqual(doc.elements.filter((e) => e.type === 'ellipse').length, 1);
  assert.ok(doc.elements.some((e) => e.type === 'text' && e.text === 'Map'), 'the title');
  const flecha = doc.elements.find((e) => e.type === 'arrow'), caja = doc.elements.find((e) => e.id === flecha.startBinding.elementId);
  assert.ok(caja.boundElements.some((b) => b.id === flecha.id), 'a box lists the arrows tied to it');
});

// ---------- texts ----------
test('strings: every new visible text of T6 is English (no Spanish accents or words)', () => {
  // only the VALUES are visible text (the keys are code names)
  const valores = (x) => (typeof x === 'function' ? valores(x(1, 2, 3)) : x && typeof x === 'object' ? Object.values(x).flatMap(valores) : [String(x)]);
  const blob = valores([S.nodos, S.dibujo, S.imagen, S.diagrama, S.memoria, S.nota_boveda, S.menuCab, S.ayuda.grupos.find((g) => g[0] === 'Notes and drawing')]).join('\n').replaceAll('Lex/Memoria', '');
  assert.doesNotMatch(blob, /[áéíóúñ¿¡]/i);
  assert.doesNotMatch(blob, /\b(nota|tarjeta|dibujo|borrar|guardar|carpeta|memoria|consola|hecho|elegir)\b/i);
  assert.match(S.nodos.tarjeta.prio.high, /High/); assert.match(S.diagrama.orden('/tmp/x.mmd', 'repo'), /Mermaid/);
});
