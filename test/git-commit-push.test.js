// "Commit & push": one commit, then the same native push confirmation. A failed commit pushes nothing; a declined or failed push keeps
// the commit; a branch with no upstream (as in a worktree) is pushed with -u only after the confirmation.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const GIT = require('../main/git');

const ENV = { env: { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@t' } };

// A work repo on main, pushed with upstream to a local bare remote.
function preparar() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-cp-'));
  const remoto = path.join(base, 'remoto.git'), d = path.join(base, 'trabajo');
  const g = (...a) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', ...a], { cwd: d, stdio: 'pipe' }).toString().trim();
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remoto]);
  execFileSync('git', ['init', '-q', '-b', 'main', d]);
  fs.writeFileSync(path.join(d, 'a.txt'), 'uno\n'); g('add', '-A'); g('commit', '-q', '-m', 'uno');
  g('remote', 'add', 'origin', remoto); g('push', '-q', '-u', 'origin', 'main');
  const enRemoto = (rama = 'main') => { try { return execFileSync('git', ['rev-parse', '--verify', '--quiet', rama], { cwd: remoto, stdio: 'pipe' }).toString().trim(); } catch { return ''; } };
  return { base, remoto, d, g, enRemoto, fin: () => fs.rmSync(base, { recursive: true, force: true }) };
}

test('commit & push: commits, asks the native confirmation, then the remote has the commit', async () => {
  const r = preparar();
  fs.writeFileSync(path.join(r.d, 'a.txt'), 'dos\n'); fs.writeFileSync(path.join(r.d, 'b.txt'), 'nuevo\n');
  let visto = null;
  const x = await GIT.accionGit(r.d, 'commit-push', 'dos', { ...ENV, confirmar: async (t) => { visto = t; return true; } });
  assert.strictEqual(x.ok, true, x.salida); assert.strictEqual(x.commitHecho, true);
  assert.match(visto.mensaje, /Push 1 commit from main\?/);
  assert.strictEqual(r.g('log', '-1', '--pretty=%s'), 'dos');
  assert.strictEqual(r.enRemoto(), r.g('rev-parse', 'HEAD'), 'the remote has the new commit');
  assert.strictEqual((await GIT.estadoGit(r.d)).cambiados, 0);
  r.fin();
});

test('commit & push: a failed commit pushes nothing and never asks', async () => {
  const r = preparar();
  const antes = r.enRemoto();
  let preguntado = false;
  const nada = await GIT.accionGit(r.d, 'commit-push', 'vacio', { ...ENV, confirmar: async () => { preguntado = true; return true; } });
  assert.strictEqual(nada.ok, false); assert.ok(!nada.commitHecho); assert.match(nada.salida, /Nothing was committed or pushed/);
  fs.writeFileSync(path.join(r.d, 'a.txt'), 'tres\n');
  const sinMsj = await GIT.accionGit(r.d, 'commit-push', '   ', { ...ENV, confirmar: async () => { preguntado = true; return true; } });
  assert.strictEqual(sinMsj.ok, false);
  assert.strictEqual(preguntado, false, 'no push confirmation after a failed commit');
  assert.strictEqual(r.enRemoto(), antes);
  r.fin();
});

test('commit & push: declining the push keeps the commit local', async () => {
  const r = preparar();
  const antes = r.enRemoto();
  fs.writeFileSync(path.join(r.d, 'a.txt'), 'cuatro\n');
  const x = await GIT.accionGit(r.d, 'commit-push', 'cuatro', { ...ENV, confirmar: async () => false });
  assert.strictEqual(x.ok, false); assert.strictEqual(x.cancelado, true); assert.strictEqual(x.commitHecho, true);
  assert.match(x.salida, /The commit stays on this computer/);
  assert.strictEqual(r.g('log', '-1', '--pretty=%s'), 'cuatro');
  assert.strictEqual(r.enRemoto(), antes, 'nothing reached the remote');
  assert.strictEqual((await GIT.estadoGit(r.d)).ahead, 1);
  r.fin();
});

test('commit & push: a branch with no upstream is pushed with -u only after the confirmation', async () => {
  const r = preparar();
  r.g('switch', '-q', '-c', 'tarea');
  fs.writeFileSync(path.join(r.d, 'c.txt'), 'c\n');
  const textos = [];
  const no = await GIT.accionGit(r.d, 'commit-push', 'tarea uno', { ...ENV, confirmar: async (t) => { textos.push(t); return false; } });
  assert.strictEqual(no.cancelado, true); assert.strictEqual(no.commitHecho, true);
  assert.strictEqual(r.enRemoto('tarea'), '', 'declined: no branch on the remote');
  assert.match(textos[0].mensaje, /Push tarea to origin and set it as its upstream\?/);
  assert.match(textos[0].detalle, /no upstream yet/);
  // Plain Push (same confirmation) then sets the upstream.
  const si = await GIT.accionGit(r.d, 'push', '', { ...ENV, confirmar: async () => true });
  assert.strictEqual(si.ok, true, si.salida);
  assert.strictEqual(r.enRemoto('tarea'), r.g('rev-parse', 'HEAD'));
  assert.strictEqual((await GIT.estadoGit(r.d)).upstream, 'origin/tarea');
  r.fin();
});

test('commit & push in a linked worktree pushes only its branch', async () => {
  const r = preparar();
  const wt = path.join(r.base, 'wt');
  r.g('worktree', 'add', '-q', '-b', 'agente', wt);
  fs.writeFileSync(path.join(wt, 'w.txt'), 'w\n');
  const x = await GIT.accionGit(wt, 'commit-push', 'desde worktree', { ...ENV, confirmar: async () => true });
  assert.strictEqual(x.ok, true, x.salida);
  assert.strictEqual(r.enRemoto('agente'), execFileSync('git', ['rev-parse', 'HEAD'], { cwd: wt }).toString().trim());
  assert.strictEqual(r.enRemoto('main'), r.g('rev-parse', 'main'), 'main is untouched');
  r.fin();
});

test('a rejected push keeps the commit and says what to do', async () => {
  const r = preparar();
  // Someone else pushes first.
  const otro = path.join(r.base, 'otro');
  execFileSync('git', ['clone', '-q', r.remoto, otro]);
  fs.writeFileSync(path.join(otro, 'z.txt'), 'z\n');
  execFileSync('git', ['add', '-A'], { cwd: otro }); execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'z'], { cwd: otro });
  execFileSync('git', ['push', '-q'], { cwd: otro });
  fs.writeFileSync(path.join(r.d, 'a.txt'), 'local\n');
  const x = await GIT.accionGit(r.d, 'commit-push', 'local', { ...ENV, confirmar: async () => true });
  assert.strictEqual(x.ok, false); assert.strictEqual(x.commitHecho, true);
  assert.match(x.salida, /Pull, then push again/);
  assert.strictEqual(r.g('log', '-1', '--pretty=%s'), 'local');
  r.fin();
});

test('consejoPush reads git\'s message', () => {
  assert.match(GIT.consejoPush('! [rejected] main -> main (fetch first)'), /Pull/);
  assert.match(GIT.consejoPush('fatal: Authentication failed for'), /credentials/);
  assert.match(GIT.consejoPush('something else'), /Fix the problem/);
});
