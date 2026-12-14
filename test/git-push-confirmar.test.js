// git push asks a native confirmation in the main process: Cancel pushes nothing, Push pushes.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const GIT = require('../main/git');

test('push only happens after the native confirmation says yes', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-push-'));
  const remoto = path.join(base, 'remoto.git'), d = path.join(base, 'trabajo');
  const g = (...a) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', ...a], { cwd: d, stdio: 'pipe' }).toString();
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remoto]);
  execFileSync('git', ['init', '-q', '-b', 'main', d]);
  fs.writeFileSync(path.join(d, 'a.txt'), 'uno\n'); g('add', '-A'); g('commit', '-q', '-m', 'uno');
  g('remote', 'add', 'origin', remoto); g('push', '-q', '-u', 'origin', 'main');
  fs.writeFileSync(path.join(d, 'a.txt'), 'dos\n'); g('commit', '-q', '-am', 'dos');
  const remotoHead = () => execFileSync('git', ['rev-parse', 'main'], { cwd: remoto }).toString().trim();
  const antes = remotoHead();

  let visto = null;
  const no = await GIT.accionGit(d, 'push', '', { confirmar: async (t) => { visto = t; return false; } });
  assert.strictEqual(no.ok, false); assert.strictEqual(no.cancelado, true);
  assert.strictEqual(remotoHead(), antes, 'nothing reached the remote');
  assert.match(visto.mensaje, /Push 1 commit from main\?/);
  assert.match(visto.detalle, /trabajo → origin\/main/);

  const si = await GIT.accionGit(d, 'push', '', { confirmar: async () => true });
  assert.strictEqual(si.ok, true, si.salida);
  assert.strictEqual(remotoHead(), g('rev-parse', 'HEAD').trim(), 'the remote has the new commit');
  fs.rmSync(base, { recursive: true, force: true });
});

test('textoPush without a status still names the folder', () => {
  assert.deepStrictEqual(GIT.textoPush('/x/proyecto', null), { mensaje: 'Push proyecto?', detalle: '/x/proyecto' });
  assert.match(GIT.textoPush('/x/p', { rama: 'dev', upstream: '', ahead: 3 }).mensaje, /Push 3 commits from dev\?/);
});
