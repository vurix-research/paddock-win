// T13 (pure parts of the page): grouping of new cards by project, saved places win, click vs drag, the answer rule of the order bar,
// pending → session rename, labels, dock helpers and the page wiring.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cajaParaTarjeta, esClic, UMBRAL_CLIC, renombrarPendientes, etiquetaEstado, esAgente, puedeRecibir } from '../renderer/js/externas-core.js';
import { cajaAgrupada, anclaGrupo, etiquetasGrupos } from '../renderer/js/grupos.js';
import { solapan, CENTRO, TAM, MARGEN } from '../renderer/js/geometria.js';
import { decidirEntrega, respuestaPara } from '../renderer/js/cola.js';
import { etiquetaInsignia, claseIcono, tituloIcono, partirDock, conteoVentanas } from '../renderer/js/apps-core.js';
import { S } from '../renderer/js/strings.js';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
const { estilosCss } = (await import('node:module')).createRequire(import.meta.url)('./fuente-main.js');

// Places cards one by one like the board does: every new card sees the ones already there.
function colocarTodas(proyectos, previas = []) {
  const miembros = [...previas];
  for (const p of proyectos) {
    const ocupadas = miembros.map((m) => m.caja);
    miembros.push({ proyecto: p, caja: cajaParaTarjeta(null, ocupadas, { x: 0, y: 0 }, { proyecto: p, miembros }) });
  }
  return miembros;
}
const centro = (c) => ({ x: c.x + c.w / 2, y: c.y + c.h / 2 });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

test('grouping: cards of one project sit next to each other, groups apart, nothing overlaps and the center cloud stays free', () => {
  const orden = ['A', 'B', 'A', 'C', 'B', 'A', 'D', 'C', 'A', 'B'];
  const m = colocarTodas(orden);
  for (let i = 0; i < m.length; i++) {
    assert.ok(!solapan(m[i].caja, CENTRO), `card ${i} stays out of the center cloud`);
    for (let j = i + 1; j < m.length; j++) assert.ok(!solapan(m[i].caja, m[j].caja), `cards ${i} and ${j} do not overlap`);
  }
  // for every card of a project with 2+ cards: its nearest neighbour is a card of its own project
  for (const [i, a] of m.entries()) {
    if (m.filter((x) => x.proyecto === a.proyecto).length < 2) continue;
    const otro = m.map((b, j) => ({ b, j })).filter(({ j }) => j !== i).sort((p, q) => dist(centro(a.caja), centro(p.b.caja)) - dist(centro(a.caja), centro(q.b.caja)))[0].b;
    assert.strictEqual(otro.proyecto, a.proyecto, `card ${i} (${a.proyecto}) is next to its own project`);
  }
  // the first card of each new project starts its own side of the center
  const primeras = ['A', 'B', 'C', 'D'].map((p) => centro(m.find((x) => x.proyecto === p).caja));
  assert.ok(primeras[0].x > 0 && primeras[1].x < 0, 'first group on the right, second on the left');
});

test('grouping: many groups of several cards keep working (no overlap, same project close)', () => {
  const orden = [];
  for (let r = 0; r < 4; r++) for (const p of ['p1', 'p2', 'p3', 'p4', 'p5']) orden.push(p);
  const m = colocarTodas(orden);
  for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) assert.ok(!solapan(m[i].caja, m[j].caja));
  const cen = (p) => { const l = m.filter((x) => x.proyecto === p).map((x) => centro(x.caja)); return { x: l.reduce((a, c) => a + c.x, 0) / l.length, y: l.reduce((a, c) => a + c.y, 0) / l.length }; };
  const prom = (p) => { const l = m.filter((x) => x.proyecto === p).map((x) => centro(x.caja)), c = cen(p); return l.reduce((a, x) => a + dist(x, c), 0) / l.length; };
  const entre = (a, b) => dist(cen(a), cen(b));
  for (const p of ['p1', 'p2', 'p3']) assert.ok(prom(p) < entre(p, p === 'p1' ? 'p2' : 'p1'), `${p} is tighter than the distance to another group`);
});

test('grouping: other boxes (consoles) are respected, a card with no project is a group of its own, anchors differ', () => {
  const consola = { x: anclaGrupo(0).x - 300, y: anclaGrupo(0).y - 186, w: TAM.w, h: TAM.h };
  const c = cajaAgrupada({ proyecto: 'A', miembros: [], ocupadas: [consola] });
  assert.ok(!solapan(c, consola, MARGEN) && !solapan(c, CENTRO));
  const m = colocarTodas(['', '', 'X']);
  for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) assert.ok(!solapan(m[i].caja, m[j].caja));
  const puntos = new Set(Array.from({ length: 24 }, (_, k) => JSON.stringify(anclaGrupo(k))));
  assert.strictEqual(puntos.size, 24, 'every group index has its own anchor');
});

test('saved positions win: a card with a saved box never goes through the grouping, whatever the project', () => {
  const guardada = { x: 5000, y: -3000, w: 600, h: 372 };
  const ocupadas = [{ x: 5000, y: -3000, w: 600, h: 372 }];   // even on top of something: the user put it there
  assert.deepStrictEqual(cajaParaTarjeta(guardada, ocupadas, { x: 0, y: 0 }, { proyecto: 'A', miembros: [{ proyecto: 'A', caja: { x: 700, y: 0, w: 600, h: 372 } }] }), guardada);
  // a broken saved box (too small) is not a saved place: the grouping decides
  const c = cajaParaTarjeta({ x: 0, y: 0, w: 10, h: 10 }, [], { x: 0, y: 0 }, { proyecto: 'A', miembros: [] });
  assert.ok(!solapan(c, CENTRO));
  // without a group the old behaviour is intact (nearest free spot)
  assert.ok(!solapan(cajaParaTarjeta(null, [], { x: 2000, y: 0 }), CENTRO));
  // the page keeps the user's drag: the saved place is written on every move and only pinned cards of shells are serialized
  const ext = leer('renderer/js/externas.js');
  assert.match(ext, /fija: !c\.tipo \|\| !!c\.fijada/);
  assert.match(ext, /serializar: \(\) => \[\.\.\.memoria\]\.filter\(guardable\)/);
  assert.match(ext, /cajaParaTarjeta\(guardada && guardada\.caja, \[\.\.\.ocupadas\(espacio\)\], tablero\.centroMundo\(\),/);
});

test('project labels: one per group of 2+ cards, centered over the group', () => {
  const et = etiquetasGrupos([{ proyecto: '/a', caja: { x: 0, y: 100, w: 600, h: 372 } }, { proyecto: '/a', caja: { x: 640, y: 60, w: 600, h: 372 } }, { proyecto: '/b', caja: { x: 0, y: 900, w: 600, h: 372 } }, { proyecto: '/a', fin: 1, caja: { x: 9000, y: 0, w: 600, h: 372 } }]);
  assert.deepStrictEqual(et, [{ proyecto: '/a', x: 620, y: 54 }]);
});

test('click vs drag: under 5 px is a click (jump), 5 px or more is a drag (moves the card)', () => {
  assert.strictEqual(UMBRAL_CLIC, 5);
  assert.ok(esClic({ x: 10, y: 10 }, { x: 10, y: 10 }));
  assert.ok(esClic({ x: 10, y: 10 }, { x: 13, y: 13 }), '4.2 px');
  assert.ok(!esClic({ x: 10, y: 10 }, { x: 15, y: 10 }), '5 px');
  assert.ok(!esClic({ x: 10, y: 10 }, { x: 10, y: -20 }));
  const ext = leer('renderer/js/externas.js');
  assert.match(ext, /function arrastre\(el, c, alMover, alClic = null\)/);
  assert.match(ext, /arrastre\(c\.cab, c, mover, \(\) => saltar\(c\)\)/, 'the header is a click target');
  assert.match(ext, /if \(tipo\) arrastre\(c\.vivo, c, mover, \(\) => saltar\(c\)\)/, 'the whole shell card');
  assert.match(ext, /saltaAlSoltar\(\{.*enNombre: !!e\.target\.closest\('\.nombre'\).*\}\)\) alClic\(\)/, 'the agent name (double click renames) is not a jump target');
  assert.doesNotMatch(ext, /dblclick', \(e\) => \{[^}]*saltar/, 'a double click never jumps by itself');
  assert.match(ext, /if \(!c \|\| c\.fin \|\| c\.yendo\) return/, 'two clicks are one jump');
  assert.match(ext, /Enter/, 'Enter still jumps');
});

test('Needs-you answers in the bar: the console rule (digit 1-9 / y / n is one key, other text goes with Enter) and no more queue for "Needs you"', () => {
  assert.strictEqual(decidirEntrega({ vivo: true, estado: 'necesita' }), 'responder');
  assert.strictEqual(decidirEntrega({ vivo: true, estado: 'trabajando' }), 'enviar');
  assert.strictEqual(decidirEntrega({ vivo: false, estado: 'detenida' }), 'rechazar');
  for (const t of ['1', '7', 'y', 'N']) assert.strictEqual(respuestaPara(t).tipo, 'tecla', t);
  for (const t of ['yes', '10', 'go on', '0']) assert.strictEqual(respuestaPara(t).tipo, 'texto', t);
  const barra = leer('renderer/js/barra.js');
  assert.match(barra, /pista-respuesta/); assert.match(barra, /S\.orden\.pistaRespuesta/);
  assert.match(S.orden.pistaRespuesta, /It is asking you something — your text goes as the answer/);
  assert.match(leer('renderer/js/consolas.js'), /if \(r === 'responder'\)/);
});

test('pending card becomes the session card in place; labels; shell and pending cards are not agents', () => {
  const tarjetas = [{ id: 'pend-911' }, { id: 'sh-0xb2' }];
  assert.deepStrictEqual(renombrarPendientes(tarjetas, [{ id: 'sid-911', pendId: 'pend-911' }, { id: 'sid-1', pendId: 'pend-5' }, { id: 'sh-0xb2' }]), [{ de: 'pend-911', a: 'sid-911' }]);
  assert.deepStrictEqual(renombrarPendientes([{ id: 'sid-911' }, { id: 'pend-911' }], [{ id: 'sid-911', pendId: 'pend-911' }]), [], 'the session already has its card');
  assert.strictEqual(etiquetaEstado({ tipo: 'shell', estado: 'listo' }), 'Shell');
  assert.strictEqual(etiquetaEstado({ tipo: 'pendiente', estado: 'trabajando' }), 'Starting…');
  assert.strictEqual(etiquetaEstado({ estado: 'trabajando' }), 'Working');
  assert.ok(esAgente({ estado: 'listo' }) && !esAgente({ tipo: 'shell' }));
  assert.ok(!puedeRecibir({ tipo: 'shell', puedeOrdenes: true }) && puedeRecibir({ puedeOrdenes: true }));
  const ext = leer('renderer/js/externas.js');
  assert.match(ext, /vivas: \(\) => tarjetas\.filter\(\(c\) => !c\.fin && !c\.tipo\)/, 'only agents can be mentioned in the bar');
  assert.match(ext, /if \(c && c\.tipo\) \{ quitar\(c\); continue; \}/, 'a shell card goes the moment its window closes');
});

test('dock helpers (automatic entries): two groups, window count only above one, tooltip', () => {
  const l = [{ id: 'a', nombre: 'A' }, { id: 'auto-b', auto: true, n: 2, nombre: 'B', estado: 'open' }, { id: 'auto-c', auto: true, n: 1, nombre: 'C', estado: 'hidden' }];
  const g = partirDock(l);
  assert.deepStrictEqual([g.favoritas.map((x) => x.id), g.automaticas.map((x) => x.id)], [['a'], ['auto-b', 'auto-c']]);
  assert.deepStrictEqual(partirDock(null), { favoritas: [], automaticas: [] });
  assert.deepStrictEqual([conteoVentanas(l[1]), conteoVentanas(l[2]), conteoVentanas(l[0])], ['2', '', '']);
  assert.match(tituloIcono(l[1]), /^B \(2 windows\) — click to bring it here · right-click for more$/);
  assert.match(tituloIcono(l[2]), /hidden in a scratchpad/);
});

test('dock helpers: badge (workspace number / "hidden" / nothing), lit vs dim, tooltips; Top Bar is a process, not a window', () => {
  assert.strictEqual(etiquetaInsignia({ estado: 'open', wsNum: 4 }), '4');
  assert.strictEqual(etiquetaInsignia({ estado: 'hidden', wsNum: null }), 'hidden');
  assert.strictEqual(etiquetaInsignia({ estado: 'closed', wsNum: null }), '');
  assert.strictEqual(etiquetaInsignia({ estado: 'open', tipo: 'proceso' }), '');
  assert.strictEqual(claseIcono({ estado: 'open' }), 'on'); assert.strictEqual(claseIcono({ estado: 'hidden' }), 'on'); assert.strictEqual(claseIcono({ estado: 'closed' }), 'off');
  assert.match(tituloIcono({ nombre: 'Spotify', estado: 'closed' }), /closed, click to open/);
  assert.match(tituloIcono({ nombre: 'Spotify', estado: 'hidden' }), /scratchpad/);
  assert.match(tituloIcono({ nombre: 'Top Bar', tipo: 'proceso', estado: 'open' }), /top bar \(running\), nothing to open/);
  const dock = leer('renderer/js/apps.js');
  assert.match(dock, /if \(x\.tipo === 'proceso'\) return;/, 'a click on the bar does nothing');
  assert.doesNotMatch(dock, /crearAppsTarjetas|app-cuerpo/, 'no app cards any more');
  assert.match(leer('renderer/js/app.js'), /crearDock\(\{ avisar: avisoT4,/);
  assert.match(S.apps.seccion, /^App icons$/);
  assert.match(estilosCss(), /\.dock-ico\.off \.dock-cara \{ opacity/);
});

test('click rules: an agent name never jumps, a Shell name does; a drag that comes back is not a click; the team answer rule; ephemeral ids are not saved', async () => {
  const { saltaAlSoltar, idEfimero } = await import('../renderer/js/externas-core.js');
  const a = { x: 0, y: 0 }, cerca = { x: 2, y: 1 }, lejos = { x: 30, y: 0 };
  assert.ok(saltaAlSoltar({ ini: a, fin: cerca }), 'plain click jumps');
  assert.ok(!saltaAlSoltar({ ini: a, fin: cerca, enNombre: true }), 'agent card: the name does not jump');
  assert.ok(saltaAlSoltar({ ini: a, fin: cerca, enNombre: true, esShell: true }), 'Shell card: the name jumps');
  assert.ok(!saltaAlSoltar({ ini: a, fin: lejos }), 'far release is a drag');
  assert.ok(!saltaAlSoltar({ ini: a, fin: cerca, arrastrado: true }), 'dragged past the threshold and back: no jump');
  assert.ok(!saltaAlSoltar({ ini: a, fin: cerca, tipoEvento: 'pointercancel' }));
  assert.ok(idEfimero('sh-12') && idEfimero('pend-3') && !idEfimero('abc-sh-1'));
  assert.strictEqual(decidirEntrega({ vivo: true, estado: 'necesita', deEquipo: true, texto: '1' }), 'encolar', 'a key to a team is queued');
  assert.strictEqual(decidirEntrega({ vivo: true, estado: 'necesita', deEquipo: true, texto: 'y' }), 'encolar');
  assert.strictEqual(decidirEntrega({ vivo: true, estado: 'necesita', deEquipo: true, texto: 'fix the bug' }), 'responder', 'text to a team is still an answer');
  assert.strictEqual(decidirEntrega({ vivo: true, estado: 'necesita', texto: '1' }), 'responder', 'one console: unchanged');
  assert.strictEqual(decidirEntrega({ vivo: false, estado: 'necesita', deEquipo: true, texto: '1' }), 'rechazar');
  const ext = leer('renderer/js/externas.js');
  assert.match(ext, /!idEfimero\(id\)/, 'serializar skips sh-/pend- ids');
  assert.match(leer('renderer/js/barra.js'), /deEquipo:/);
});
