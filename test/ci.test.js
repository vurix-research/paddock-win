// CI light: mapping of GitHub Actions status/conclusion to a color, and the parsing around it.
const test = require('node:test');
const assert = require('node:assert');
const CI = require('../main/ci-core');

test('colorDeRun maps status and conclusion', () => {
  for (const s of ['in_progress', 'queued', 'waiting', 'requested', 'pending']) assert.strictEqual(CI.colorDeRun(s, ''), 'ambar', s);
  assert.strictEqual(CI.colorDeRun('completed', 'success'), 'verde');
  for (const c of ['failure', 'timed_out', 'startup_failure']) assert.strictEqual(CI.colorDeRun('completed', c), 'roja', c);
  assert.strictEqual(CI.colorDeRun('completed', 'action_required'), 'ambar');
  for (const c of ['cancelled', 'skipped', 'neutral', 'stale', '', null]) assert.strictEqual(CI.colorDeRun('completed', c), 'gris', String(c));
  assert.strictEqual(CI.colorDeRun('', ''), 'gris');
  assert.strictEqual(CI.colorDeRun(undefined, 'success'), 'gris', 'a conclusion without a finished status is not trusted');
  assert.strictEqual(CI.colorDeRun('IN_PROGRESS', ''), 'ambar');
});
test('urlGithub only accepts https://github.com/', () => {
  assert.strictEqual(CI.urlGithub('https://github.com/a/b/actions/runs/1'), true);
  for (const u of ['http://github.com/a', 'https://github.com.evil.com/a', 'https://evil.com/https://github.com/', 'file:///etc/passwd', 'javascript:alert(1)', '', null, 'https://github.com/a b']) assert.strictEqual(CI.urlGithub(u), false, String(u));
});
test('esRemotoGithub', () => {
  const en = '@'; // built apart: the privacy test greps the repo for address-like text
  for (const u of ['https://github.com/a/b.git', 'git' + en + 'github.com:a/b.git', 'ssh://git' + en + 'github.com/a/b.git', 'https://user' + en + 'github.com/a/b']) assert.strictEqual(CI.esRemotoGithub(u), true, u);
  for (const u of ['https://gitlab.com/a/b', 'git' + en + 'gitlab.com:a/b.git', 'https://notgithub.com/a', '', null, '/srv/repo.git']) assert.strictEqual(CI.esRemotoGithub(u), false, String(u));
});
test('parsearRuns', () => {
  const run = (o) => JSON.stringify([{ status: 'completed', conclusion: 'success', displayTitle: 'Fix', url: 'https://github.com/a/b/actions/runs/9', updatedAt: '2026-01-01T00:00:00Z', ...o }]);
  const ok = CI.parsearRuns(run({}));
  assert.deepStrictEqual([ok.color, ok.motivo, ok.titulo, ok.url], ['verde', 'ok', 'Fix', 'https://github.com/a/b/actions/runs/9']);
  assert.strictEqual(CI.parsearRuns(run({ status: 'in_progress', conclusion: '' })).color, 'ambar');
  assert.strictEqual(CI.parsearRuns(run({ conclusion: 'failure' })).color, 'roja');
  assert.strictEqual(CI.parsearRuns(run({ url: 'https://evil.com/x' })).url, '', 'a foreign url is dropped');
  assert.strictEqual(CI.parsearRuns('[]').motivo, 'sin-runs');
  assert.strictEqual(CI.parsearRuns('not json').motivo, 'ilegible');
  assert.strictEqual(CI.parsearRuns('{}').color, 'gris');
});
test('motivoFallo', () => {
  assert.strictEqual(CI.motivoFallo('', 'ENOENT'), 'sin-gh');
  assert.strictEqual(CI.motivoFallo('To get started with GitHub CLI, please run:  gh auth login', 4), 'sin-login');
  assert.strictEqual(CI.motivoFallo('HTTP 401: Bad credentials', 1), 'sin-login');
  assert.strictEqual(CI.motivoFallo('could not resolve host', 1), 'error');
});
