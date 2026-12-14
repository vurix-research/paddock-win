// What the git panel shows after the merge check (renderer/js/git-core.js), and the worktree chip data.
import test from 'node:test';
import assert from 'node:assert';
import { resultadoFusion, datosChip } from '../renderer/js/git-core.js';

test('merge check → panel text: conflicts listed, clean offers Merge, a dirty main checkout blocks it', () => {
  assert.deepStrictEqual(resultadoFusion({ ok: false, error: 'needs git 2.38' }), { ok: false, salida: 'needs git 2.38' });
  const c = resultadoFusion({ ok: true, limpio: false, conflictos: ['a.txt', 'b/c.js'], commits: 2, rama: 'feat', base: 'main' });
  assert.strictEqual(c.ok, false); assert.ok(!c.fusionable); assert.match(c.salida, /conflict in 2 files[\s\S]*a\.txt[\s\S]*b\/c\.js/);
  const v = resultadoFusion({ ok: true, limpio: true, conflictos: [], commits: 0, rama: 'feat', base: 'main' });
  assert.ok(!v.fusionable); assert.match(v.salida, /Nothing to merge/);
  const l = resultadoFusion({ ok: true, limpio: true, conflictos: [], commits: 3, rama: 'feat', base: 'main', pendientes: 1 });
  assert.strictEqual(l.fusionable, true); assert.match(l.salida, /No conflicts\. 3 commits of feat can be merged into main\.\nNot included: 1 uncommitted change/);
  const s = resultadoFusion({ ok: true, limpio: true, conflictos: [], commits: 1, rama: 'feat', base: 'main', principalSucio: true });
  assert.strictEqual(s.fusionable, false); assert.match(s.salida, /main checkout has uncommitted changes/);
});

test('the chip marks a worktree and keeps its base', () => {
  const d = datosChip({ rama: 'claude-code', mas: 0, menos: 0, cambiados: 0, worktree: { base: 'main', principal: '/r' } });
  assert.deepStrictEqual([d.worktree, d.base, d.rama], [true, 'main', 'claude-code']);
  assert.strictEqual(datosChip({ rama: 'main', cambiados: 0 }).worktree, false);
});
