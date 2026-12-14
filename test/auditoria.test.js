// Fixes of the audit: voice URL, corrupt JSON, git read-only flags, vault paths, env, watcher retry.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const V = require('../main/voz');
const A = require('../main/ajustes');
const M = require('../main/memoria');
const Gt = require('../main/git');
const { entornoPara } = require('../main/pty');
const { mirarBoveda } = require('../main/boveda');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-aud-'));

test('voz: only https or http to localhost', () => {
  for (const u of ['https://api.openai.com/v1', 'http://localhost:8080/v1', 'http://127.0.0.1/v1']) assert.equal(V.limpiarVoz({ url: u }).url, u);
  for (const u of ['http://evil.example.com/v1', 'http://localhost.evil.com/v1', 'ftp://x.com']) assert.equal(V.limpiarVoz({ url: u }).url, V.VOZ_DEFECTO.url);
});

test('ajustes: corrupt JSON is moved aside, missing file is not', () => {
  const d = tmp(), f = path.join(d, 'x.json');
  assert.equal(A.leerJson(f), null);
  assert.deepEqual(fs.readdirSync(d), []);
  fs.writeFileSync(f, '{ roto');
  assert.equal(A.leerJson(f), null);
  const resto = fs.readdirSync(d);
  assert.equal(resto.length, 1);
  assert.match(resto[0], /^x\.json\.corrupt-\d+$/);
});

test('ajustes: escribirJson leaves no temp file when rename fails', () => {
  const d = tmp(), f = path.join(d, 'dest');
  fs.mkdirSync(f); // renaming a file over a directory fails
  assert.throws(() => A.escribirJson(f, { a: 1 }));
  assert.deepEqual(fs.readdirSync(d), ['dest']);
});

test('git: read-only calls disable fsmonitor and hooks', () => {
  const a = Gt.lectura(['status']);
  assert.ok(a.includes('core.fsmonitor=false'));
  assert.ok(a.some((x) => /^core\.hooksPath=(\/dev\/null|NUL)$/.test(x)));
  assert.equal(a[a.length - 1], 'status');
});

test('pty: env drops CLAUDECODE', () => {
  const e = entornoPara({ CLAUDECODE: '1', CLAUDE_CODE_X: '1', FOO: 'a' }, '/bin', 'Paddock');
  assert.equal(e.CLAUDECODE, undefined); assert.equal(e.CLAUDE_CODE_X, undefined); assert.equal(e.FOO, 'a');
});

test('memoria: no mkdir into a missing vault, folder newlines stripped', () => {
  const d = tmp(), noExiste = path.join(d, 'nada');
  assert.throws(() => M.guardarMemoria(noExiste, '', '', 'hola'));
  assert.equal(fs.existsSync(noExiste), false);
  const b = path.join(d, 'b'); fs.mkdirSync(b);
  const r = M.guardarMemoria(b, '', '/tmp/a\nfolder: /etc', 'x');
  assert.equal(M.partir(fs.readFileSync(r.ruta, 'utf8')).cuerpo, 'x');
  assert.ok(!/^folder: \/etc/m.test(fs.readFileSync(r.ruta, 'utf8')));
});

test('memoria: rutaEnBoveda rejects symlinks that leave the vault', (t) => {
  const d = tmp(), b = path.join(d, 'b'), fuera = path.join(d, 'fuera');
  fs.mkdirSync(b); fs.mkdirSync(fuera);
  fs.writeFileSync(path.join(fuera, 'n.md'), 'x');
  try { fs.symlinkSync(fuera, path.join(b, 'enlace')); } catch { return t.skip('no symlinks'); }
  assert.equal(M.rutaEnBoveda(b, 'enlace/n.md'), null);
  fs.writeFileSync(path.join(b, 'ok.md'), 'x');
  assert.equal(M.rutaEnBoveda(b, 'ok.md'), path.join(b, 'ok.md'));
  assert.equal(M.rutaEnBoveda(b, 'no-existe.md'), path.join(b, 'no-existe.md'));
});

test('boveda: mirarBoveda retries until the folder exists and stops cleanly', async () => {
  const d = tmp(), raiz = path.join(d, 'v');
  let n = 0;
  const parar = mirarBoveda(raiz, () => { n++; }, 20, 30);
  await new Promise((r) => setTimeout(r, 80));
  fs.mkdirSync(raiz);
  await new Promise((r) => setTimeout(r, 250));
  parar();
  assert.ok(n >= 1);
});
