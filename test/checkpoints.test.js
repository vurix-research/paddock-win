// Checkpoints per turn: pure naming / pruning / parsing, and the real git flow in a temporary repo.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const C = require('../main/checkpoints-core');
const CP = require('../main/checkpoints');

const SHA = 'a'.repeat(40), SHA2 = 'b'.repeat(40);

test('idCorto keeps only safe characters', () => {
  assert.strictEqual(C.idCorto(12), '12');
  assert.strictEqual(C.idCorto('../../Ab c!'), 'abc');
  assert.strictEqual(C.idCorto(''), 'x');
  assert.strictEqual(C.idCorto('abcdefghijklmnopqrstuvwxyz').length, 12);
});
test('nombreRef is sortable and unique per millisecond', () => {
  assert.strictEqual(C.nombreRef(7, 1700000000000), 'refs/paddock/checkpoints/7/1700000000000');
  assert.strictEqual(C.nombreRef(7, 5), 'refs/paddock/checkpoints/7/0000000000005');
  assert.strictEqual(C.nombreRef(7, 5, 2), 'refs/paddock/checkpoints/7/0000000000005-2');
});
test('parsearRefs keeps our refs, newest first, and drops junk', () => {
  const t = [`${C.nombreRef(3, 10)} ${SHA}`, `${C.nombreRef(3, 30)} ${SHA2}`, `${C.nombreRef(4, 20)} ${SHA}`, `${C.nombreRef(3, 20)} nothex`, 'refs/heads/main ' + SHA, `${C.nombreRef(3, 30, 1)} ${SHA}`].join('\n');
  const l = C.parsearRefs(t, 3);
  assert.deepStrictEqual(l.map((x) => [x.ms, x.seq]), [[30, 1], [30, 0], [10, 0]]);
});
test('aPodar returns only what exceeds the limit (the oldest)', () => {
  const l = Array.from({ length: 23 }, (_, i) => ({ ref: 'r' + i, sha: SHA, ms: 100 - i }));
  const p = C.aPodar(l, 20);
  assert.deepStrictEqual(p.map((x) => x.ref), ['r20', 'r21', 'r22']);
  assert.deepStrictEqual(C.aPodar(l.slice(0, 5), 20), []);
});
test('parsearShortstat and parsearPadres', () => {
  assert.deepStrictEqual(C.parsearShortstat(' 3 files changed, 10 insertions(+), 2 deletions(-)'), { archivos: 3, mas: 10, menos: 2 });
  assert.deepStrictEqual(C.parsearShortstat(' 1 file changed, 1 deletion(-)'), { archivos: 1, mas: 0, menos: 1 });
  assert.deepStrictEqual(C.parsearShortstat(''), { archivos: 0, mas: 0, menos: 0 });
  const p = C.parsearPadres(`${SHA} ${SHA2} ${SHA2}`);
  assert.strictEqual(C.headDeCheckpoint(p), SHA2);
  assert.strictEqual(C.headDeCheckpoint(C.parsearPadres(`${SHA} ${SHA2}`)), SHA);
});
test('decidir: no changes → nothing, changed HEAD → a HEAD reference, same snapshot → nothing', () => {
  assert.strictEqual(C.decidir({ stash: '', head: SHA, ultimo: null, arbol: '' }).guardar, false);
  assert.strictEqual(C.decidir({ stash: '', head: SHA, ultimo: { tree: 't', head: SHA }, arbol: '' }).guardar, false);
  const d = C.decidir({ stash: '', head: SHA, ultimo: { tree: 't', head: SHA2 }, arbol: '' });
  assert.deepStrictEqual([d.guardar, d.sha, d.motivo], [true, SHA, 'head']);
  assert.strictEqual(C.decidir({ stash: SHA2, head: SHA, ultimo: { tree: 't', head: SHA }, arbol: 't' }).guardar, false);
  assert.strictEqual(C.decidir({ stash: SHA2, head: SHA, ultimo: { tree: 't', head: SHA }, arbol: 'u' }).guardar, true);
});

test('real repo: snapshot without touching files, prune at 20, show diff, restore with safety checkpoint', async () => {
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'paddock-cp-'));
  const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@t' };
  const g = (...a) => execFileSync('git', a, { cwd: d, stdio: 'pipe', env }).toString();
  const f = (n, t) => fs.writeFileSync(path.join(d, n), t);
  const leer = (n) => fs.readFileSync(path.join(d, n), 'utf8');
  const opc = { env };
  try {
    g('init', '-q', '-b', 'main'); f('a.txt', 'uno\n'); g('add', '-A'); g('commit', '-q', '-m', 'uno');

    assert.strictEqual((await CP.guardar(d, 'ag1', opc)).guardado, false, 'clean tree saves nothing');
    assert.deepStrictEqual((await CP.guardar('/no/existe', 'ag1', opc)).ok, false);

    f('a.txt', 'dos\n'); f('nuevo.txt', 'sin seguimiento\n');
    const antes = g('status', '--porcelain'), stashes = g('stash', 'list');
    const r1 = await CP.guardar(d, 'ag1', { ...opc, ahora: 1000 });
    assert.strictEqual(r1.guardado, true);
    assert.strictEqual(g('status', '--porcelain'), antes, 'the working tree is untouched');
    assert.strictEqual(g('stash', 'list'), stashes, 'no stash entry is created');
    assert.strictEqual(leer('a.txt'), 'dos\n');
    assert.match(g('for-each-ref', 'refs/paddock/checkpoints/ag1'), /refs\/paddock\/checkpoints\/ag1\/0000000001000/);
    assert.strictEqual(g('show', `${r1.sha}:a.txt`), 'dos\n');
    assert.throws(() => g('cat-file', '-e', `${r1.sha}:nuevo.txt`), 'untracked files are not in the snapshot');

    assert.strictEqual((await CP.guardar(d, 'ag1', { ...opc, ahora: 2000 })).guardado, false, 'same state is not saved twice');

    // a new commit with a clean tree → a HEAD reference
    g('add', '-A'); g('commit', '-q', '-m', 'dos');
    const r2 = await CP.guardar(d, 'ag1', { ...opc, ahora: 3000 });
    assert.deepStrictEqual([r2.guardado, r2.motivo, r2.sha], [true, 'head', g('rev-parse', 'HEAD').trim()]);

    // restore the first checkpoint over a different working tree: a safety checkpoint comes first
    f('a.txt', 'tres\n');
    const lista = await CP.listar(d, 'ag1', opc);
    assert.strictEqual(lista.items.length, 2);
    assert.strictEqual(lista.items[0].ms, 3000);
    const it = lista.items.find((x) => x.sha === r1.sha);
    assert.strictEqual(it.archivos, 2, 'a.txt changed and nuevo.txt was added after the snapshot');
    const df = await CP.diff(d, 'ag1', r1.sha, opc);
    assert.deepStrictEqual(df.archivos.map((x) => x.ruta).sort(), ['a.txt', 'nuevo.txt']);
    assert.match((await CP.diffArchivo(d, 'ag1', r1.sha, 'a.txt', opc)).texto, /-dos\n\+tres/);
    assert.strictEqual((await CP.diffArchivo(d, 'ag1', r1.sha, '../x', opc)).ok, false);

    assert.strictEqual((await CP.restaurar(d, 'ag1', 'x'.repeat(40), opc)).ok, false, 'invalid sha');
    assert.strictEqual((await CP.restaurar(d, 'otro', r1.sha, opc)).ok, false, 'another agent\'s namespace');
    const rr = await CP.restaurar(d, 'ag1', r1.sha, { ...opc, ahora: 4000 });
    assert.strictEqual(rr.ok, true, rr.salida);
    assert.strictEqual(rr.respaldo, true);
    assert.strictEqual(leer('a.txt'), 'dos\n');
    assert.strictEqual(leer('nuevo.txt'), 'sin seguimiento\n', 'files that are not in the snapshot are left alone');
    const despues = await CP.listar(d, 'ag1', opc);
    assert.strictEqual(despues.items.length, 3);
    assert.strictEqual(g('show', `${despues.items[0].sha}:a.txt`), 'tres\n', 'the safety checkpoint holds the state before restoring');

    // prune: never more than 20
    for (let i = 0; i < 25; i++) { f('a.txt', `v${i}\n`); await CP.guardar(d, 'ag1', { ...opc, ahora: 10000 + i }); }
    const fin = await CP.listar(d, 'ag1', opc);
    assert.strictEqual(fin.items.length, 20);
    assert.strictEqual(fin.items[0].ms, 10024);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
