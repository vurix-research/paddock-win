// A Claude that waits on "Do you trust this folder?" gets a pending card that says so, takes the answer and never times out.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { crearConfianza, armarPendientes } = require('../main/externas');

test('confianza: a folder or a parent with hasTrustDialogAccepted is trusted; the rest (and the home folder) is not', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'conf-')), f = path.join(d, '.claude.json');
  fs.writeFileSync(f, JSON.stringify({ projects: { '/p/repo': { hasTrustDialogAccepted: true }, '/h': { hasTrustDialogAccepted: false } } }));
  const c = crearConfianza(f);
  assert.strictEqual(c('/p/repo'), true);
  assert.strictEqual(c('/p/repo/sub/dir'), true);
  assert.strictEqual(c('/h'), false);
  assert.strictEqual(c('/otro'), false);
  assert.strictEqual(crearConfianza(path.join(d, 'no-existe.json'))('/otro'), true);   // no config: as before
});

test('armarPendientes: an untrusted folder asks (needs you, takes the Enter) and does not expire; a trusted one expires after maxMs', () => {
  const visto = new Map([[11, 0], [12, 0]]);
  const sockets = new Map([[11, '/r/11.sock'], [12, '/r/12.sock']]);
  const carpetaDe = (pid) => (pid === 11 ? '/h' : '/p/repo');
  const l = armarPendientes([], sockets, { proc: '/nada', visto, ahora: 200000, maxMs: 90000, carpetaDe, confiada: (c) => c === '/p/repo' });
  assert.deepStrictEqual(l.map((x) => [x.id, x.confiar, x.estado, x.puedeOrdenes]), [['pend-11', true, 'necesita', true]]);
});
