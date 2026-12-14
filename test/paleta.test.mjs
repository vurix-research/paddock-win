// Command palette: fuzzy matching, ranking, grouping, recently used, and the single action registry.
import test from 'node:test';
import assert from 'node:assert';
import { puntuar, puntuarItem, ordenar, plano, anotarReciente, GRUPOS } from '../renderer/js/paleta-core.js';
import { ACCIONES, accionesPaleta } from '../renderer/js/paleta-acciones.js';
import { S } from '../renderer/js/strings.js';

test('puntuar: no match, substring, prefix and word start', () => {
  assert.strictEqual(puntuar('xyz', 'Terminal'), -1);
  assert.strictEqual(puntuar('', 'Terminal'), 0);
  assert.ok(puntuar('term', 'Terminal') > puntuar('term', 'New terminal'), 'prefix beats a later word');
  assert.ok(puntuar('term', 'New terminal') > puntuar('erm', 'New terminal'), 'word start beats the middle of a word');
  assert.ok(puntuar('prev', 'Preview') > 1000);
  assert.ok(puntuar('PREV', 'preview') > 1000, 'case does not matter');
});

test('puntuar: subsequence matches, tighter and at word starts score higher', () => {
  assert.ok(puntuar('pw', 'Pit wall') > 0);
  assert.ok(puntuar('pw', 'Pit wall') > puntuar('pw', 'Preview'), 'word starts beat scattered letters');
  assert.ok(puntuar('stgs', 'Settings') > 0);
  assert.strictEqual(puntuar('sx', 'Settings'), -1);
  assert.ok(puntuar('term', 'Terminal') > puntuar('tmnl', 'Terminal'), 'a substring beats any subsequence');
});

test('puntuarItem: keywords and subtitle count, less than the name', () => {
  const it = { txt: 'Layouts', claves: 'presets arrange', sub: 'Ready-made arrangements' };
  assert.ok(puntuarItem('presets', it) > 0);
  assert.ok(puntuarItem('layo', it) > puntuarItem('presets', it));
  assert.strictEqual(puntuarItem('zzz', it), -1);
  assert.strictEqual(puntuarItem('prev', { txt: 'System', sub: 'CPU and memory of every terminal' }), -1, 'a subtitle needs the plain substring');
  assert.ok(puntuarItem('every', { txt: 'System', sub: 'CPU and memory of every terminal' }) > 0);
});

const items = [
  { id: 'accion:terminal', grupo: 'acciones', txt: 'Terminal', claves: 'shell console' },
  { id: 'accion:vista', grupo: 'acciones', txt: 'Preview', claves: 'browser localhost' },
  { id: 'accion:ajustes', grupo: 'acciones', txt: 'Settings' },
  { id: 'consola:1', grupo: 'consolas', txt: 'Kira' },
  { id: 'consola:2', grupo: 'consolas', txt: 'Terminator' },
  { id: 'espacio:a', grupo: 'espacios', txt: 'Main' },
  { id: 'nota:x.md', grupo: 'notas', txt: 'Preview ideas' },
  { id: 'sin-id', grupo: 'acciones' },   // invalid items are dropped
];

test('ordenar: empty query lists recent first, then every group in order', () => {
  const g = ordenar(items, '', ['consola:1', 'accion:ajustes', 'nada']);
  assert.deepStrictEqual(g.map((x) => x.grupo), ['recientes', 'acciones', 'consolas', 'espacios', 'notas']);
  assert.deepStrictEqual(g[0].items.map((i) => i.id), ['consola:1', 'accion:ajustes']);
  assert.ok(!g[1].items.some((i) => i.id === 'accion:ajustes'), 'a recent item is not repeated');
  assert.strictEqual(plano(g).length, 7);
  assert.deepStrictEqual(ordenar(items, '').map((x) => x.grupo)[0], 'acciones', 'no recents: no Recent group');
});

test('ordenar: a query keeps matches only, best group and best item first', () => {
  const g = ordenar(items, 'prev');
  assert.strictEqual(plano(g)[0].id, 'accion:vista');
  assert.ok(plano(g).some((i) => i.id === 'nota:x.md'));
  assert.ok(!plano(g).some((i) => i.id === 'accion:terminal'));
  assert.strictEqual(plano(ordenar(items, 'term'))[0].id, 'accion:terminal');
  assert.strictEqual(plano(ordenar(items, 'kira'))[0].id, 'consola:1');
  assert.deepStrictEqual(ordenar(items, 'qqqq'), []);
});

test('ordenar: recently used breaks ties and caps each group', () => {
  const dos = [{ id: 'a', grupo: 'consolas', txt: 'Alpha one' }, { id: 'b', grupo: 'consolas', txt: 'Alpha two' }];
  assert.strictEqual(plano(ordenar(dos, 'alpha'))[0].id, 'a');
  assert.strictEqual(plano(ordenar(dos, 'alpha', ['b']))[0].id, 'b');
  const muchos = Array.from({ length: 30 }, (_, i) => ({ id: 'c' + i, grupo: 'consolas', txt: 'Console ' + i }));
  assert.strictEqual(plano(ordenar(muchos, 'cons', [], { maxPorGrupo: 5 })).length, 5);
});

test('anotarReciente puts the id first, without repeats, capped', () => {
  assert.deepStrictEqual(anotarReciente(['a', 'b', 'c'], 'b'), ['b', 'a', 'c']);
  assert.deepStrictEqual(anotarReciente(null, 'x'), ['x']);
  assert.strictEqual(anotarReciente(Array.from({ length: 30 }, (_, i) => 'i' + i), 'n', 20).length, 20);
});

// A fake ctx: every function records its call.
function ctxFalso(extra = {}) {
  const llamadas = [];
  const ctx = new Proxy({ hayPausa: () => false, worktreeEnfocado: () => false, hayParalelo: () => false, ...extra }, { get: (o, k) => (k in o ? o[k] : (typeof k === 'string' && k !== 'ordenar' ? (...a) => llamadas.push([k, ...a]) : undefined)), has: (o, k) => k in o });
  return { ctx, llamadas };
}

test('registry: unique ids, a name, a group, an icon and an action for every entry', () => {
  const ids = ACCIONES.map((a) => a.id);
  assert.strictEqual(new Set(ids).size, ids.length, 'ids are unique');
  for (const a of ACCIONES) { assert.ok(a.txt, a.id); assert.ok(a.ic, a.id); assert.strictEqual(typeof a.hacer, 'function', a.id); }
  const { ctx } = ctxFalso();
  for (const it of accionesPaleta(ctx)) { assert.strictEqual(it.grupo, 'acciones'); assert.ok(it.id.startsWith('accion:')); assert.strictEqual(typeof it.txt, 'string'); assert.ok(it.txt.length); }
  assert.ok(GRUPOS.includes('acciones'));
});

test('registry: covers the create tools, the panels and every Settings tab', () => {
  const { ctx } = ctxFalso();
  const txt = accionesPaleta(ctx).map((i) => i.txt);
  for (const t of [S.riel.terminal, S.riel.agente, S.riel.grupo, S.riel.nota, S.riel.lista, S.riel.dibujar, S.riel.imagen, S.riel.vista, S.riel.app,
    S.riel.ordenar, S.interfaz.titulo, S.riel.memoria, S.riel.mapa, S.riel.uso, S.riel.rendimiento, S.ayuda.titulo, S.paleta.guia, S.pausa.pausar]) assert.ok(txt.includes(t), t);
  for (const [, nombre] of S.ajustes.pestanas) assert.ok(txt.some((x) => x.endsWith(nombre)), nombre);
});

test('registry: actions call the shared functions; conditional and state-dependent entries', () => {
  const { ctx, llamadas } = ctxFalso();
  const porId = (l, id) => l.find((i) => i.id === 'accion:' + id);
  const l = accionesPaleta(ctx);
  porId(l, 'vista').fn(); porId(l, 'terminal').fn(); porId(l, 'ajustes-voz').fn(); porId(l, 'guia').fn(); porId(l, 'nota').fn();
  assert.deepStrictEqual(llamadas, [['vista'], ['abrirTerminal'], ['ajustes', 'voz'], ['ayuda', 'guia'], ['nodo', 'nota']]);
  assert.strictEqual(porId(l, 'ordenar'), undefined, 'Sort only when the app has it');
  const con = accionesPaleta(ctxFalso({ ordenar: () => {}, hayPausa: () => true }).ctx);
  assert.ok(porId(con, 'ordenar'));
  assert.strictEqual(porId(l, 'revisar-worktree'), undefined, 'Review worktree diff only for a focused worktree console');
  assert.ok(porId(accionesPaleta(ctxFalso({ worktreeEnfocado: () => true }).ctx), 'revisar-worktree'));
  assert.ok(!porId(accionesPaleta(ctxFalso().ctx), 'comparar-paralelo') && porId(accionesPaleta(ctxFalso({ hayParalelo: () => true }).ctx), 'comparar-paralelo'), 'Compare parallel run only with an active run');
  assert.strictEqual(porId(con, 'pausa').txt, S.pausa.reanudar);
  assert.strictEqual(porId(l, 'pausa').atajo, 'Ctrl Shift P');
  assert.strictEqual(porId(l, 'terminal').atajo, 'T');
});
