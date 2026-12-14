// Unified diff parsing for the worktree review overlay (renderer/js/diff-core.js).
import test from 'node:test';
import assert from 'node:assert';


import { parsearUnificado, resumen } from '../renderer/js/diff-core.js';

test('hunks, line numbers and the no-newline marker', () => {
  const t = ['diff --git a/x b/x', 'index 1..2 100644', '--- a/x', '+++ b/x', '@@ -3,3 +3,4 @@ fn', ' uno', '-dos', '+DOS', '+tres', ' fin', '\\ No newline at end of file'].join('\n');
  const l = parsearUnificado(t);
  assert.deepStrictEqual(l.map((x) => x.tipo), ['cab', 'cab', 'cab', 'cab', 'hunk', 'ctx', 'menos', 'mas', 'mas', 'ctx', 'cab']);
  assert.deepStrictEqual([l[5].nViejo, l[5].nNuevo], [3, 3]);
  assert.deepStrictEqual([l[6].nViejo, l[6].nNuevo], [4, null]);
  assert.deepStrictEqual([l[7].nViejo, l[7].nNuevo], [null, 4]);
  assert.deepStrictEqual([l[9].nViejo, l[9].nNuevo], [5, 6]);
  assert.strictEqual(l[7].texto, 'DOS');
});

test('binary marker, empty input and summary', () => {
  assert.deepStrictEqual(parsearUnificado('Binary files a/x and b/x differ').map((x) => x.tipo), ['cab']);
  assert.deepStrictEqual(parsearUnificado(''), []);
  assert.deepStrictEqual(resumen([{ adds: 2, dels: 1 }, { adds: 3, dels: 0 }]), { archivos: 2, adds: 5, dels: 1 });
});
