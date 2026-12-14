// Preview cards: the localhost allow-list (main and page in step), finding a local URL in console output, the hardening of the
// <webview> guests, the saved node, and `paddock preview` from the CLI down to the board API. Local .html files: parsing what is
// typed, the folder allow-list (../ and symlink escapes), the private origin, file:// blocked, live reload, the CLI paths.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as P from '../renderer/js/vista-core.js';
import { crearApi } from '../renderer/js/paddock-api.js';

const require = createRequire(import.meta.url);
const M = require('../main/vista.js');
const VA = require('../main/vista-archivos.js');
const { parsear, ejecutar } = require('../main/paddock-cli.js');
const { crearPuente } = require('../main/puente.js');
const { limpiarNodos } = require('../main/nodos.js');

const SI = ['http://localhost:5173/', 'http://localhost', 'https://localhost:8443/app?x=1#y', 'http://127.0.0.1:8000/', 'http://[::1]:3000/', 'HTTP://LOCALHOST:80/a'];
const NO = ['', 'localhost:5173', 'http://localhost.evil.com/', 'http://evil.com/?localhost', 'http://user:pw@localhost/', 'http://127.0.0.2/', 'http://0.0.0.0:3000/',
  'http://192.168.1.4:5173/', 'file:///etc/passwd', 'javascript:alert(1)', 'ws://localhost:5173/', 'http://localhost:99999/', 'http://local host/', 'http://[::2]/',
  'http://localhost@evil.example/', 'http://evil.com#@localhost', `http://localhost/${'a'.repeat(3000)}`, null, 42];

test('allow-list: only http(s) to localhost, 127.0.0.1 or [::1], any port; main and page agree', () => {
  for (const u of SI) { assert.ok(M.esLocal(u), `main allows ${u}`); assert.ok(P.esLocal(u), `page allows ${u}`); assert.equal(M.urlLocal(u), P.urlLocal(u)); }
  for (const u of NO) { assert.equal(M.urlLocal(u), '', `main refuses ${u}`); assert.equal(P.urlLocal(u), '', `page refuses ${u}`); }
  assert.equal(M.urlLocal('http://localhost:5173'), 'http://localhost:5173/');
});

test('normalizarUrl: a bare port or a host without scheme becomes a localhost URL; main and page agree', () => {
  const casos = { 5173: 'http://localhost:5173/', ':3000': 'http://localhost:3000/', '5173/app?x=1': 'http://localhost:5173/app?x=1', 'localhost:8080/app': 'http://localhost:8080/app', '127.0.0.1:9000': 'http://127.0.0.1:9000/',
    '[::1]:4000': 'http://[::1]:4000/', '  http://localhost:1/  ': 'http://localhost:1/', 0: '', 70000: '', 'example.com': '', 'localhost.evil.com': '', 'https://example.com': '' };
  for (const [entra, sale] of Object.entries(casos)) { assert.equal(M.normalizarUrl(entra), sale, entra); assert.equal(P.normalizarUrl(entra), sale, entra); }
});

test('local URLs in console output: colors stripped, other hosts ignored, a URL cut between chunks is not offered half', () => {
  assert.deepEqual(P.urlsLocales('  ➜  Local:   http://localhost:5173/\n  ➜  Network: http://192.168.1.4:5173/\nAPI at http://127.0.0.1:8000. ok'), ['http://localhost:5173/', 'http://127.0.0.1:8000/']);
  assert.deepEqual(P.urlsLocales('see (http://localhost:3000/docs) and "http://[::1]:4000/"'), ['http://localhost:3000/docs', 'http://[::1]:4000/']);
  assert.deepEqual(P.urlsLocales('http://localhost:3000.evil.com/ https://example.com'), []);
  const d = P.crearDetector();
  assert.equal(d.alimentar('  \x1b[32m➜\x1b[39m  Local:   \x1b[36mhttp://localhost:\x1b[1m51'), '', 'half a URL is not offered');
  assert.equal(d.alimentar('73\x1b[22m/\x1b[39m\r\n'), 'http://localhost:5173/');
  assert.equal(P.crearDetector().alimentar('compiling...\r\n'), '');
});

test('webview hardening: no preload, no Node, sandbox, own partition, no popups, local src only', () => {
  const prefs = { preload: '/evil.js', preloadURL: 'file:///evil.js', nodeIntegration: true, contextIsolation: false, sandbox: false, webSecurity: false, partition: 'persist:x' };
  const params = { src: 'http://localhost:5173/', allowpopups: 'true', preload: '/evil.js', partition: 'persist:x' };
  assert.equal(M.blindarWebview(prefs, params), true);
  assert.ok(!('preload' in prefs) && !('preloadURL' in prefs) && !('preload' in params));
  assert.equal(prefs.disablePopups, false, 'popups reach the window-open handler, which always denies the window');
  assert.deepEqual([prefs.nodeIntegration, prefs.contextIsolation, prefs.sandbox, prefs.webSecurity, prefs.webviewTag, prefs.partition, params.partition],
    [false, true, true, true, false, M.PARTICION, M.PARTICION]);
  assert.ok(!M.PARTICION.startsWith('persist:'), 'in-memory session');
  for (const src of ['https://example.com/', 'file:///etc/passwd', '', undefined]) assert.equal(M.blindarWebview({}, { src }), false, String(src));
});

test('guest page: outside links go to the browser (rate-limited), local ones stay, permissions and downloads denied, remote page loads cancelled', () => {
  const wc = new EventEmitter(), abiertas = [], cargadas = [];
  let t = 10000, abrir = null;
  wc.setWindowOpenHandler = (f) => { abrir = f; };
  wc.loadURL = (u) => { cargadas.push(u); return Promise.resolve(); };
  M.blindarInvitado(wc, (u) => abiertas.push(u), () => t);
  assert.deepEqual(abrir({ url: 'http://localhost:5173/other' }), { action: 'deny' });
  assert.deepEqual(abrir({ url: 'https://example.com/' }), { action: 'deny' });
  assert.deepEqual(abrir({ url: 'https://example.com/spam' }), { action: 'deny' });   // within 2 s: dropped
  assert.deepEqual(abrir({ url: 'file:///etc/passwd' }), { action: 'deny' });
  assert.deepEqual([cargadas, abiertas], [['http://localhost:5173/other'], ['https://example.com/']]);
  const nav = (url) => { const ev = { url, prevenido: false, preventDefault() { this.prevenido = true; } }; wc.emit('will-navigate', ev, url); return ev.prevenido; };
  t += 5000;
  assert.equal(nav('http://127.0.0.1:3000/next'), false);
  assert.equal(nav('https://example.org/'), true);
  assert.deepEqual(abiertas, ['https://example.com/', 'https://example.org/']);
  const red = { url: 'https://evil.example/', isMainFrame: true, prevenido: false, preventDefault() { this.prevenido = true; } };
  wc.emit('will-redirect', red); assert.equal(red.prevenido, true);
  const anidada = { prevenido: false, preventDefault() { this.prevenido = true; } }; wc.emit('will-attach-webview', anidada); assert.equal(anidada.prevenido, true);

  const ses = new EventEmitter(); const h = {};
  ses.setPermissionRequestHandler = (f) => { h.pedir = f; }; ses.setPermissionCheckHandler = (f) => { h.mirar = f; }; ses.setDevicePermissionHandler = (f) => { h.disp = f; };
  ses.webRequest = { onBeforeRequest: (_filtro, f) => { h.pedido = f; } };
  M.blindarSesion(ses);
  let r; h.pedir(null, 'media', (v) => { r = v; }); assert.equal(r, false);
  assert.equal(h.mirar(null, 'notifications'), false); assert.equal(h.disp(), false);
  const desc = { prevenido: false, preventDefault() { this.prevenido = true; } }; ses.emit('will-download', desc); assert.equal(desc.prevenido, true);
  const pedido = (url, resourceType) => { let x; h.pedido({ url, resourceType }, (v) => { x = v; }); return x.cancel; };
  assert.deepEqual([pedido('https://evil.example/', 'mainFrame'), pedido('http://localhost:5173/', 'mainFrame'), pedido('https://cdn.example/lib.js', 'script')], [true, false, false]);
});

test('saved preview nodes: only a local URL survives; the linked console is an id', () => {
  const ids = new Set([1]);
  const [a] = limpiarNodos([{ id: 3, tipo: 'vista', espacio: 1, url: 'http://localhost:5173', consola: 7, caja: { x: 10, y: 20, w: 640, h: 400 }, extra: 'x' }], ids);
  assert.deepEqual(a, { id: 3, espacio: 1, tipo: 'vista', caja: { x: 10, y: 20, w: 640, h: 400 }, url: 'http://localhost:5173/', consola: 7 });
  assert.deepEqual(limpiarNodos([{ id: 4, tipo: 'vista', espacio: 1, url: 'https://example.com/' }, { id: 5, tipo: 'vista', espacio: 1, url: '' }], ids), []);
  const [b] = limpiarNodos([{ id: 6, tipo: 'vista', espacio: 1, url: 'http://[::1]:3000/', consola: 'x' }], ids);
  assert.ok(!('consola' in b) && b.caja.w >= 280);
});

// ---- `paddock preview`
const conectarFalso = (respuesta, pedidos) => () => {
  const s = new EventEmitter();
  s.setEncoding = () => {}; s.destroy = () => {};
  s.write = (linea) => { const m = JSON.parse(linea); pedidos.push(m); setImmediate(() => s.emit('data', JSON.stringify(respuesta(m)) + '\n')); };
  setImmediate(() => s.emit('connect'));
  return s;
};
const correr = async (argv, respuesta = (m) => ({ ok: true, datos: { url: m.args.url, nueva: true } }), { cwd = process.cwd(), home = os.homedir() } = {}) => {
  const sal = [], err = [], pedidos = [];
  const codigo = await ejecutar(argv, { cwd, env: { PADDOCK_SOCKET: '/no/socket', PADDOCK_CONSOLA_ID: '4', HOME: home }, salida: (t) => sal.push(t), error: (t) => err.push(t), conectar: conectarFalso(respuesta, pedidos) });
  return { codigo, sal: sal.join('\n'), err: err.join('\n'), pedidos };
};

test('paddock preview: parsing, a bare port means localhost, anything not local is refused before asking the app', async () => {
  assert.equal(parsear(['preview', '5173']).cmd, 'vista');
  assert.equal(parsear(['vista', 'http://localhost:3000']).cmd, 'vista');
  let r = await correr(['preview', '5173']);
  assert.deepEqual([r.codigo, r.pedidos.map((m) => [m.c, m.cmd, m.args])], [0, [[4, 'vista', { url: 'http://localhost:5173/' }]]]);
  assert.match(r.sal, /Preview opened: http:\/\/localhost:5173\/ \(linked to this console\)/);
  r = await correr(['preview', 'localhost:8080/app'], () => ({ ok: true, datos: { url: 'http://localhost:8080/app', nueva: false } }));
  assert.match(r.sal, /Preview updated: http:\/\/localhost:8080\/app/);
  for (const malo of [['preview'], ['preview', 'a', 'b'], ['preview', 'https://example.com'], ['preview', 'http://localhost.evil.com:3000']]) {
    r = await correr(malo);
    assert.equal(r.codigo, 1, malo.join(' ')); assert.equal(r.pedidos.length, 0); assert.match(r.err, /paddock preview:/);
  }
  assert.match(require('../main/paddock-cli.js').AYUDA, /paddock preview <url\|port\|file>/);
  r = await ejecutar(['preview', '5173'], { env: {}, salida: () => {}, error: () => {} });
  assert.equal(r, 1, 'outside a Paddock console it needs PADDOCK_SOCKET / PADDOCK_CONSOLA_ID');
});

test('paddock preview: the bridge refuses a non-local URL and the board opens a preview linked to the caller', async () => {
  const enviadas = [];
  const puente = crearPuente({ enviarAPagina: (_canal, id, req) => { enviadas.push(req); setImmediate(() => puente.responder(id, { ok: true, datos: {} })); return true; } });
  assert.equal((await puente.pedir({ c: 2, cmd: 'vista', args: { url: 'https://example.com/' } })).ok, false);
  assert.equal((await puente.pedir({ c: 2, cmd: 'vista', args: { url: 'http://localhost:5173/' } })).ok, true);
  assert.deepEqual(enviadas, [{ c: 2, cmd: 'vista', args: { url: 'http://localhost:5173/' } }]);

  const kira = { id: 2, nombre: 'Kira', estado: 'listo', conectadas: new Set() }, abiertas = [];
  const api = crearApi({ consolas: () => [kira], equipos: () => [], abrirVista: (c, url) => { abiertas.push([c.nombre, url]); return { url, nueva: true }; } });
  assert.deepEqual(await api.manejar({ c: 2, cmd: 'vista', args: { url: 'http://localhost:5173' } }), { ok: true, datos: { url: 'http://localhost:5173/', nueva: true } });
  const mal = await api.manejar({ c: 2, cmd: 'vista', args: { url: 'http://evil.example/' } });
  assert.equal(mal.ok, false); assert.match(mal.error, /only shows pages on this computer/);
  assert.deepEqual(abiertas, [['Kira', 'http://localhost:5173/']]);
  assert.equal((await api.manejar({ c: 9, cmd: 'vista', args: { url: 'http://localhost:1/' } })).ok, false, 'an unknown console cannot open one');
});

// ---- local .html files
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-vista-'));
const sitio = path.join(tmp, 'site');
fs.mkdirSync(path.join(sitio, 'sub'), { recursive: true });
fs.mkdirSync(path.join(sitio, 'node_modules'));
fs.writeFileSync(path.join(sitio, 'index.html'), '<link rel=stylesheet href=style.css><a href="../secret.html">x</a>');
fs.writeFileSync(path.join(sitio, 'style.css'), 'body{color:red}');
fs.writeFileSync(path.join(sitio, 'sub', 'a.png'), 'png');
fs.writeFileSync(path.join(sitio, 'notas.txt'), 'x');
fs.writeFileSync(path.join(tmp, 'secret.html'), 'secret');
fs.writeFileSync(path.join(tmp, 'index.html'), 'home page');
fs.symlinkSync(path.join(tmp, 'secret.html'), path.join(sitio, 'escape.html'));
fs.symlinkSync(tmp, path.join(sitio, 'arriba'));
fs.symlinkSync(path.join(sitio, 'style.css'), path.join(sitio, 'alias.css'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('file previews: the file:// shape is checked the same in main and page; typed text that names a file', () => {
  for (const u of ['file:///home/user/site/index.html', 'file:///tmp/a%20b/x.HTM', 'file:///C:/site/index.html']) { assert.equal(M.urlArchivo(u), P.urlArchivo(u), u); assert.ok(P.esArchivo(u), u); }
  for (const u of ['file:///etc/passwd', 'file://host/share/x.html', 'file:///x.html\n', 'http://localhost/x.html', 'javascript:x.html', '', null]) { assert.equal(M.urlArchivo(u), '', String(u)); assert.equal(P.urlArchivo(u), '', String(u)); }
  assert.equal(P.urlVista('http://localhost:3000'), 'http://localhost:3000/'); assert.equal(M.urlVista('file:///s/i.html'), 'file:///s/i.html');
  for (const t of ['file:///s/i.html', '/home/user/s/index.html', '~/site/index.html', 'site/index.html', '"~/a b/x.htm"', 'C:\\site\\i.html']) assert.ok(P.pareceArchivo(t), t);
  for (const t of ['5173', 'localhost:3000', 'example.com', 'http://localhost:1/']) assert.ok(!P.pareceArchivo(t), t);
  const base = { origen: 'paddock-file://ab12', raiz: 'file:///home/user/site/' };
  assert.equal(P.deInterna('paddock-file://ab12/sub/p%20q.html?x#y', base), 'file:///home/user/site/sub/p%20q.html?x#y');
  assert.equal(P.deInterna('paddock-file://zz/x.html', base), ''); assert.equal(P.deInterna('paddock-file://ab12', base), '');
});

test('file previews: typed text → absolute path (file://, ~, absolute, relative only with a cwd)', () => {
  const o = { home: '/home/user', cwd: '/home/user/proj' };
  assert.equal(VA.rutaDeTexto('file:///home/user/a%20b/index.html', o), '/home/user/a b/index.html');
  assert.equal(VA.rutaDeTexto('~/site/index.html', o), '/home/user/site/index.html');
  assert.equal(VA.rutaDeTexto('  /srv/x/../y/i.html ', o), '/srv/y/i.html');
  assert.equal(VA.rutaDeTexto('"site/index.html"', o), '/home/user/proj/site/index.html');
  assert.equal(VA.rutaDeTexto('../other/i.html', o), '/home/user/other/i.html');
  assert.equal(VA.rutaDeTexto('site/index.html', { home: '/home/user' }), '', 'no cwd: relative paths are not guessed');
  assert.equal(VA.rutaDeTexto('~/x.html', {}), '');
  for (const t of ['https://example.com/i.html', 'file://host/x.html', '', 'a\0b.html']) assert.equal(VA.rutaDeTexto(t, o), '', t);
});

test('file previews: only an existing .html file; a folder means its index.html; never the whole disk or home folder', () => {
  assert.deepEqual(VA.archivoHtml(path.join(sitio, 'index.html')), { archivo: path.join(sitio, 'index.html') });
  assert.deepEqual(VA.archivoHtml(sitio), { archivo: path.join(sitio, 'index.html') });
  assert.deepEqual(VA.archivoHtml(path.join(sitio, 'nada.html')), { error: 'noExiste' });
  assert.deepEqual(VA.archivoHtml(path.join(sitio, 'notas.txt')), { error: 'noHtml' });
  assert.deepEqual(VA.archivoHtml(path.join(tmp, 'index.html'), { home: tmp }), { error: 'raiz' });
  const falso = { statSync: () => ({ isDirectory: () => false, isFile: () => true }) };
  assert.deepEqual(VA.archivoHtml('/index.html', { fsx: falso }), { error: 'raiz' });
});

test('file previews: the folder allow-list refuses ../, encoded ../ and symlinks that lead out of the folder', () => {
  assert.equal(VA.rutaPedida(sitio, '/sub/a.png'), path.join(sitio, 'sub', 'a.png'));
  for (const p of ['/../secret.html', '/%2e%2e/secret.html', '/sub/..%2F..%2Fsecret.html', '/sub/%2E%2E/%2E%2E/secret.html', '/%00x', '/%E0%A4%A']) assert.equal(VA.rutaPedida(sitio, p), '', p);
  assert.equal(VA.rutaReal(sitio, '/style.css'), fs.realpathSync(path.join(sitio, 'style.css')));
  assert.equal(VA.rutaReal(sitio, '/alias.css'), fs.realpathSync(path.join(sitio, 'style.css')), 'a symlink inside the folder is fine');
  assert.equal(VA.rutaReal(sitio, '/'), fs.realpathSync(path.join(sitio, 'index.html')), 'a folder serves its index.html');
  assert.equal(VA.rutaReal(sitio, '/escape.html'), '', 'symlink to a file outside');
  assert.equal(VA.rutaReal(sitio, '/arriba/secret.html'), '', 'symlink to a folder outside');
  assert.equal(VA.rutaReal(sitio, '/nada.css'), '');
  assert.ok(VA.dentroDe('/a/b', '/a/b') && VA.dentroDe('/a/b', '/a/b/c') && !VA.dentroDe('/a/b', '/a/bc') && !VA.dentroDe('/a/b', '/a'));
});

test('file previews: each folder gets a private random origin; the handler serves only that folder', async () => {
  const A = VA.crearArchivos({ home: tmp, vigilar: () => ({ cerrar() {} }) });
  const r = A.abrir(path.join(sitio, 'index.html'));
  assert.equal(r.url, pathToFileURL(path.join(sitio, 'index.html')).href);
  assert.match(r.interna, /^paddock-file:\/\/[0-9a-f]{18}\/index\.html$/);
  assert.equal(r.raiz, pathToFileURL(sitio).href + '/');
  assert.equal(P.deInterna(r.interna, r), r.url, 'the page maps the private address back to the file');
  assert.equal(A.abrir(r.url).interna, r.interna, 'same folder, same origin');
  assert.deepEqual(A.abrir('~/index.html'), { error: 'raiz', ruta: path.join(tmp, 'index.html') });
  assert.equal(A.abrir('nada.html').error, 'noRuta');
  assert.ok(A.conocida(r.interna) && !A.conocida('paddock-file://0000/index.html') && !A.conocida('file:///etc/passwd'));
  const res = async (u) => { const x = await A.servir({ url: u }); return [x.status, x.headers.get('content-type'), x.status === 200 ? await x.text() : '']; };
  const o = r.origen;
  assert.deepEqual(await res(`${o}/style.css`), [200, 'text/css; charset=utf-8', 'body{color:red}']);
  assert.equal((await A.servir({ url: `${o}/style.css` })).headers.get('cache-control'), 'no-store');
  assert.equal((await res(`${o}/sub/a.png`))[1], 'image/png');
  for (const u of [`${o}/escape.html`, `${o}/arriba/secret.html`, `${o}/%2e%2e/secret.html`, 'paddock-file://0000/index.html', `${o}/nada.js`]) assert.equal((await res(u))[0], 404, u);
  // Navigation: inside its own folder only.
  assert.ok(A.mismaCarpeta(`${o}/sub/x.html`, r.interna));
  const otra = fs.mkdtempSync(path.join(tmp, 'otra-')); fs.writeFileSync(path.join(otra, 'i.html'), 'x');
  const r2 = A.abrir(path.join(otra, 'i.html'));
  assert.notEqual(r2.origen, o);
  assert.ok(!A.mismaCarpeta(r2.interna, r.interna) && !A.mismaCarpeta('file:///etc/passwd', r.interna) && !A.mismaCarpeta(`${o}/x.html`, 'http://localhost:1/'));
});

test('file previews: the session blocks file:// and serves the private origins; a guest stays inside its folder', () => {
  const ses = new EventEmitter(), manejadores = {};
  Object.assign(ses, { setPermissionRequestHandler() {}, setPermissionCheckHandler() {}, webRequest: { onBeforeRequest() {} }, protocol: { handle: (e, f) => { manejadores[e] = f; } } });
  const archivos = { servir: (p) => 'servido:' + p.url };
  M.blindarSesion(ses, { archivos, esquema: VA.ESQUEMA, nuevaRespuesta: (cuerpo, o) => ({ cuerpo, ...o }) });
  assert.equal(manejadores[VA.ESQUEMA]({ url: 'paddock-file://ab/x.css' }), 'servido:paddock-file://ab/x.css');
  assert.equal(manejadores.file({ url: 'file:///home/user/.ssh/id_rsa' }).status, 403);
  assert.ok(VA.PRIVILEGIOS.standard && VA.PRIVILEGIOS.secure && !VA.PRIVILEGIOS.corsEnabled && !VA.PRIVILEGIOS.allowServiceWorkers);

  const wc = new EventEmitter(), abiertas = [], cargadas = [];
  wc.getURL = () => 'paddock-file://ab/index.html';
  wc.setWindowOpenHandler = (f) => { wc.abrir = f; };
  wc.loadURL = (u) => { cargadas.push(u); return Promise.resolve(); };
  const misma = (u, actual) => { try { return new URL(u).host === new URL(actual).host && u.startsWith('paddock-file:'); } catch { return false; } };
  M.blindarInvitado(wc, (u) => abiertas.push(u), () => 1e6, misma);
  const nav = (url) => { const ev = { url, prevenido: false, preventDefault() { this.prevenido = true; } }; wc.emit('will-navigate', ev, url); return ev.prevenido; };
  assert.equal(nav('paddock-file://ab/sub/about.html'), false, 'a page of its own folder');
  assert.equal(nav('paddock-file://cd/index.html'), true, 'another opened folder');
  assert.equal(nav('file:///home/user/other/index.html'), true, 'any local file');
  wc.abrir({ url: 'paddock-file://ab/new.html' }); wc.abrir({ url: 'file:///etc/passwd' });
  assert.deepEqual([cargadas, abiertas], [['paddock-file://ab/new.html'], []]);
  assert.equal(M.blindarWebview({}, { src: 'paddock-file://ab/index.html' }), false, 'by default only local URLs');
  assert.equal(M.blindarWebview({}, { src: 'paddock-file://ab/index.html' }, (u) => u.startsWith('paddock-file://ab/')), true);
});

test('file previews: a folder is watched while a guest shows it; a change reloads that guest; closing stops the watch', () => {
  const vigilados = [], A = VA.crearArchivos({ vigilar: (raiz, f) => { const v = { raiz, f, cerrado: false, cerrar() { this.cerrado = true; } }; vigilados.push(v); return v; } });
  const r = A.abrir(path.join(sitio, 'index.html'));
  const guest = (u) => { const wc = new EventEmitter(); wc.url = u; wc.getURL = () => wc.url; wc.recargas = 0; wc.reloadIgnoringCache = () => { wc.recargas++; }; A.seguir(wc); return wc; };
  const a = guest(r.interna), b = guest('http://localhost:5173/');
  a.emit('did-navigate'); b.emit('did-navigate');
  assert.deepEqual(A.vigiladas(), [sitio]); assert.equal(vigilados.length, 1);
  vigilados[0].f();
  assert.deepEqual([a.recargas, b.recargas], [1, 0]);
  a.url = 'http://localhost:3000/'; a.emit('did-navigate');
  assert.equal(vigilados[0].cerrado, true, 'changing address stops watching'); assert.deepEqual(A.vigiladas(), []);
  a.url = r.interna; a.emit('did-navigate'); assert.equal(vigilados.length, 2);
  a.emit('destroyed'); assert.equal(vigilados[1].cerrado, true, 'closing the card stops watching');
});

test('file previews: the watcher fires once per burst and ignores node_modules and .git', async () => {
  const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
  let n = 0;
  const v = VA.vigilarCarpeta(sitio, () => { n++; }, { espera: 60 });
  assert.ok(v.carpetas().every((d) => !d.includes('node_modules')));
  await espera(50);
  fs.writeFileSync(path.join(sitio, 'node_modules', 'x.js'), '1');
  await espera(200);
  assert.equal(n, 0, 'node_modules is ignored');
  fs.writeFileSync(path.join(sitio, 'style.css'), 'body{color:blue}'); fs.writeFileSync(path.join(sitio, 'sub', 'b.css'), 'x');
  await espera(300);
  assert.equal(n, 1, 'one reload for a burst of changes');
  v.cerrar();
  fs.writeFileSync(path.join(sitio, 'style.css'), 'body{color:red}');
  await espera(200);
  assert.equal(n, 1, 'closed: no more reloads');
});

test('file previews in console output: file:// URLs and absolute paths ending in .html; a half path is not offered', () => {
  assert.deepEqual(P.archivosEn('Wrote /home/user/site/index.html and file:///tmp/a%20b/x.htm. Open "~/s/i.html"\n'), ['/home/user/site/index.html', 'file:///tmp/a%20b/x.htm', '~/s/i.html']);
  assert.deepEqual(P.archivosEn('https://example.com/a.html //cdn/x.html src/index.html /home/user/style.css'), []);
  const d = P.crearDetector();
  assert.equal(d.alimentar('Saved to /home/user/si'), ''); assert.equal(d.alimentar('te/index.html\r\n'), '/home/user/site/index.html');
  assert.equal(P.crearDetector().alimentar('Local: http://localhost:5173/\nthen /home/x/a.html\n'), '/home/x/a.html', 'the newest one wins');
  assert.equal(P.crearDetector().alimentar('/home/x/a.html then Local: http://localhost:5173/\n'), 'http://localhost:5173/');
});

test('file previews: saved like local ones; the bridge and the board API accept a file URL', async () => {
  const ids = new Set([1]);
  const [a] = limpiarNodos([{ id: 8, tipo: 'vista', espacio: 1, url: 'file:///home/user/site/index.html', caja: { x: 0, y: 0, w: 720, h: 480 } }], ids);
  assert.equal(a.url, 'file:///home/user/site/index.html');
  assert.deepEqual(limpiarNodos([{ id: 9, tipo: 'vista', espacio: 1, url: 'file:///etc/passwd' }], ids), []);
  const puente = crearPuente({ enviarAPagina: (_c, id) => { setImmediate(() => puente.responder(id, { ok: true, datos: {} })); return true; } });
  assert.equal((await puente.pedir({ c: 2, cmd: 'vista', args: { url: 'file:///home/user/site/index.html' } })).ok, true);
  assert.equal((await puente.pedir({ c: 2, cmd: 'vista', args: { url: 'file:///etc/passwd' } })).ok, false);
  const kira = { id: 2, nombre: 'Kira', estado: 'listo', conectadas: new Set() };
  const api = crearApi({ consolas: () => [kira], equipos: () => [], abrirVista: (_c, url) => ({ url, nueva: true }) });
  assert.deepEqual(await api.manejar({ c: 2, cmd: 'vista', args: { url: 'file:///home/user/site/index.html' } }), { ok: true, datos: { url: 'file:///home/user/site/index.html', nueva: true } });
});

test('paddock preview <file>: a relative path is resolved against the console folder; missing, non-html or too wide is refused', async () => {
  const url = pathToFileURL(path.join(sitio, 'index.html')).href;
  for (const [arg, cwd] of [['index.html', sitio], ['site/index.html', tmp], ['./site', tmp], [path.join(sitio, 'index.html'), '/'], [url, '/']]) {
    const r = await correr(['preview', arg], undefined, { cwd, home: os.homedir() });
    assert.deepEqual([r.codigo, r.pedidos.map((m) => m.args.url)], [0, [url]], `${arg} in ${cwd}`);
  }
  let r = await correr(['preview', '~/site/index.html'], undefined, { home: tmp });
  assert.deepEqual(r.pedidos.map((m) => m.args.url), [url]);
  r = await correr(['preview', 'nada.html'], undefined, { cwd: sitio });
  assert.equal(r.codigo, 1); assert.match(r.err, /file not found: .*nada\.html/);
  r = await correr(['preview', 'notas.txt'], undefined, { cwd: sitio });
  assert.equal(r.codigo, 1); assert.match(r.err, /not an \.html file/);
  r = await correr(['preview', 'index.html'], undefined, { cwd: tmp, home: tmp });
  assert.equal(r.codigo, 1); assert.match(r.err, /its own folder/);
  assert.equal(r.pedidos.length, 0);
});

test('file preview: hidden files and folders (.env, .git…) are never served', () => {
  const raiz = '/srv/site';
  assert.strictEqual(VA.rutaPedida(raiz, '/.env'), '');
  assert.strictEqual(VA.rutaPedida(raiz, '/sub/.env.local'), '');
  assert.strictEqual(VA.rutaPedida(raiz, '/.git/config'), '');
  assert.strictEqual(VA.rutaPedida(raiz, '/%2Eenv'), '');
  assert.strictEqual(VA.rutaPedida(raiz, '/css/style.css'), path.join(raiz, 'css', 'style.css'));
});
