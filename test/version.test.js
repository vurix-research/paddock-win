const { test } = require('node:test');
const assert = require('node:assert/strict');
const V = require('../main/version-core');

test('version: compares x.y.z, ignores pre-releases, drafts and foreign links', () => {
  assert.equal(V.masNueva('0.1.5', '0.1.6'), true);
  assert.equal(V.masNueva('0.1.9', '0.1.10'), true);
  assert.equal(V.masNueva('0.2.0', '0.1.10'), false);
  assert.equal(V.masNueva('0.1.5', '0.1.5'), false);
  assert.equal(V.masNueva('0.1.5', '0.2.0-beta'), false);
  const rel = { tag_name: 'v0.1.6', html_url: V.URL_RELEASES + 'tag/v0.1.6', draft: false, prerelease: false };
  assert.deepEqual(V.nuevaDe('0.1.5', rel), { version: '0.1.6', url: V.URL_RELEASES + 'tag/v0.1.6' });
  assert.equal(V.nuevaDe('0.1.6', rel), null);
  assert.equal(V.nuevaDe('0.1.5', { ...rel, draft: true }), null);
  assert.equal(V.nuevaDe('0.1.5', { ...rel, html_url: 'https://evil.example/x' }).url, V.URL_RELEASES + 'latest');
  assert.equal(V.nuevaDe('0.1.5', null), null);
});
