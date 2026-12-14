// Review pass: socket privacy, favourites that are not installed, window preference, hyprctl failures, clients cache, icons.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const AP = require('../main/apps');
const H = require('../main/hooks');
const IA = require('../main/iconos-app');
const VZ = require('../main/voz');
const { crearServidor } = require('../main/servidor-hooks');
const { conCacheClientes } = require('../main/zoom');
const { promptOrquestador } = require('../main/orquestador');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-rev-'));
const win = (address, clase, ws = '1', extra = {}) => ({ address, class: clase, initialClass: clase, title: 't', workspace: { id: /^\d+$/.test(ws) ? Number(ws) : -98, name: ws }, fullscreen: 0, pid: 5, mapped: true, ...extra });

test('rutaSocket: the long-path fallback lives in XDG_RUNTIME_DIR, or in a private paddock-<uid> folder, never loose in /tmp', () => {
  const largo = path.join(tmp(), 'x'.repeat(120));
  const a = H.rutaSocket(largo, { tmp: '/tmp', uid: 1000, runtime: '/run/user/1000' });
  assert.ok(a.startsWith('/run/user/1000/paddock-') && a.endsWith('.sock'));
  const b = H.rutaSocket(largo, { tmp: '/tmp', uid: 1000, runtime: '' });
  assert.ok(b.startsWith('/tmp/paddock-1000/') && b.endsWith('.sock'));
  assert.ok(Buffer.byteLength(a) <= 100 && Buffer.byteLength(b) <= 100);
});

test('crearServidor: the socket is born 0600 under a restrictive umask and the umask is restored; a foreign paddock-<uid> folder is refused', async () => {
  const antes = process.umask();
  const d = tmp(), ruta = path.join(d, 's.sock');
  const srv = await crearServidor({ ruta, alEvento: () => {} });
  assert.strictEqual(process.umask(), antes);
  assert.strictEqual(fs.statSync(ruta).mode & 0o777, 0o600);
  srv.cerrar();
  // fallback folder with loose permissions: not used
  const uid = process.getuid();
  const base = tmp(), carpeta = path.join(base, `paddock-${uid}`);
  fs.mkdirSync(carpeta); fs.chmodSync(carpeta, 0o755);
  assert.strictEqual(await crearServidor({ ruta: path.join(carpeta, 'a.sock'), alEvento: () => {} }), null);
  const base2 = tmp(), nueva = path.join(base2, `paddock-${uid}`, 'a.sock');
  const s2 = await crearServidor({ ruta: nueva, alEvento: () => {} });
  assert.ok(s2); assert.strictEqual(fs.statSync(path.dirname(nueva)).mode & 0o777, 0o700);
  s2.cerrar();
});

test('urlSegura: https anywhere, http only to this machine', () => {
  assert.ok(VZ.urlSegura('https://api.openai.com/v1'));
  assert.ok(VZ.urlSegura('http://localhost:8080/v1') && VZ.urlSegura('http://127.0.0.1/x') && VZ.urlSegura('http://[::1]:9/x'));
  assert.ok(!VZ.urlSegura('http://example.com/v1') && !VZ.urlSegura('http://localhost.evil.com/') && !VZ.urlSegura('http://localhost\x40evil.com/'));
  assert.strictEqual(VZ.limpiarVoz({ url: 'http://example.com/v1' }).url, VZ.VOZ_DEFECTO.url);
});

test('orchestrator briefing names the `paddock` command', () => {
  assert.match(promptOrquestador({}), /with the `paddock` command/);
});

test('iconoDeApp: an automatic entry never reads a class that is a path', () => {
  const d = tmp(), png = path.join(d, 'secreto.png');
  fs.writeFileSync(png, Buffer.from('89504e470d0a1a0a', 'hex'));
  const dirs = { dirsDesktop: [], dirsIconos: [], dirsPixmaps: [] };
  assert.strictEqual(IA.iconoDeApp({ id: 'auto-x', auto: true, clases: [png] }, dirs), null);
  assert.ok(IA.iconoDeApp({ id: 'x', clases: [png] }, dirs), 'a configured app may still point at an absolute icon');
});

test('estadoApps: several windows of a configured app prefer the one that is not in a scratchpad', () => {
  const apps = [{ id: 'chat-app', nombre: 'G', tipo: 'ventana', clases: ['chat-app'], abrir: 'chat-app', activa: true }];
  const r = AP.estadoApps(apps, [win('0xa1', 'chat-app', 'special:fondo'), win('0xb2', 'chat-app', '3')], () => false)[0];
  assert.deepStrictEqual([r.estado, r.address, r.wsNum], ['open', '0xb2', 3]);
  assert.strictEqual(AP.estadoApps(apps, [win('0xa1', 'chat-app', 'special:fondo')], () => false)[0].estado, 'hidden');
});

test('tick: when hyprctl fails the last window list is kept; the first failure paints closed', async () => {
  let falla = false;
  const hypr = { disponible: true, run: async () => { if (falla) throw new Error('boom'); return JSON.stringify([win('0xa1', 'vivaldi', '2')]); } };
  const apps = [{ id: 'vivaldi', nombre: 'L', tipo: 'ventana', clases: ['vivaldi'], abrir: 'vivaldi', activa: true }];
  const a = AP.crearApps({ hypr, zoom: {}, leerApps: () => apps, proceso: () => false, clasesTerminal: () => [], instalada: () => true });
  assert.strictEqual((await a.tick())[0].estado, 'open');
  falla = true;
  assert.strictEqual((await a.tick())[0].estado, 'open', 'kept');
  const b = AP.crearApps({ hypr, zoom: {}, leerApps: () => apps, proceso: () => false, clasesTerminal: () => [], instalada: () => true });
  assert.strictEqual((await b.tick())[0].estado, 'closed');
});

test('ir: if the jump fails after bringing a window out of a scratchpad, the window goes back', async () => {
  const log = [];
  const cl = [win('0xa1', 'chat-app', 'special:fondo')];
  const hypr = { disponible: true, run: async (args) => { log.push(args.join(' ')); if (args[0] === 'clients') return JSON.stringify(cl); if (args[0] === 'activeworkspace') return '{"name":"2"}'; return 'ok'; } };
  const apps = [{ id: 'chat-app', nombre: 'G', tipo: 'ventana', clases: ['chat-app'], abrir: 'chat-app', activa: true }];
  const a = AP.crearApps({ hypr, zoom: { ir: async () => { throw new Error('no focus'); } }, leerApps: () => apps, proceso: () => false, clasesTerminal: () => [] });
  const r = await a.ir('chat-app');
  assert.strictEqual(r.ok, false);
  const mv = log.filter((x) => /window\.move/.test(x));
  assert.strictEqual(mv.length, 2);
  assert.match(mv[0], /workspace = "2"/); assert.match(mv[1], /workspace = "special:fondo"/);
});

test('favourites that are closed and not installed are hidden; installed or open ones stay; the PATH check is cached', async () => {
  const bin = tmp(); fs.writeFileSync(path.join(bin, 'vivaldi'), '#!/bin/sh\n', { mode: 0o755 });
  const apps = [
    { id: 'vivaldi', nombre: 'L', tipo: 'ventana', clases: ['vivaldi'], abrir: 'vivaldi', activa: true },
    { id: 'spotify', nombre: 'S', tipo: 'ventana', clases: ['spotify'], abrir: 'spotify-launcher --x', activa: true },
    { id: 'discord', nombre: 'D', tipo: 'ventana', clases: ['discord'], abrir: 'discord', activa: true },
    { id: 'topbar', nombre: 'N', tipo: 'proceso', proceso: 'topbar', activa: true },
    { id: 'web', nombre: 'W', tipo: 'navegador', titulo: 'W', abrir: 'https://a.io', activa: true },
  ];
  let t = 0;
  const hypr = { disponible: true, run: async () => JSON.stringify([win('0xd1', 'discord', '2')]) };   // discord is open though not in PATH
  const a = AP.crearApps({ hypr, zoom: {}, leerApps: () => apps, proceso: () => false, clasesTerminal: () => [], env: () => ({ PATH: bin }), dirsDesktop: () => [], ahora: () => t });
  assert.deepStrictEqual((await a.tick()).map((x) => x.id), ['vivaldi', 'discord', 'web']);
  fs.writeFileSync(path.join(bin, 'topbar-shell'), '', { mode: 0o755 }); t = 30000;
  assert.ok(!(await a.tick()).some((x) => x.id === 'topbar'), 'cached within 60 s');
  t = 61000;
  assert.ok((await a.tick()).some((x) => x.id === 'topbar'), 'seen after the cache expires');
  // a known .desktop counts as installed
  const dd = tmp(); fs.writeFileSync(path.join(dd, 'spotify.desktop'), '[Desktop Entry]\nName=Spotify\nIcon=spotify\nExec=x\n');
  const b = AP.crearApps({ hypr, zoom: {}, leerApps: () => apps, proceso: () => false, clasesTerminal: () => [], env: () => ({ PATH: bin }), dirsDesktop: () => [dd] });
  assert.ok((await b.tick()).some((x) => x.id === 'spotify'));
});

test('conCache (processes / PATH) keeps an answer for its time only', () => {
  let n = 0, t = 0; const f = AP.conCache((k) => ++n, 10000, () => t);
  assert.deepStrictEqual([f('a'), f('a'), f('b')], [1, 1, 2]); t = 10001; assert.strictEqual(f('a'), 3);
});

test('conCacheClientes: `clients -j` is shared (in flight and for ttl); other commands and failures are not cached', async () => {
  let n = 0, t = 0, falla = false; const llamadas = [];
  const base = { disponible: true, run: async (a) => { llamadas.push(a.join(' ')); if (a[0] === 'clients') { n++; if (falla) throw new Error('x'); return `[${n}]`; } return 'ok'; } };
  const h = conCacheClientes(base, { ttlMs: 1000, ahora: () => t });
  const [x, y] = await Promise.all([h.run(['clients', '-j']), h.run(['clients', '-j'])]);
  assert.deepStrictEqual([x, y, n], ['[1]', '[1]', 1]);
  t = 900; assert.strictEqual(await h.run(['clients', '-j']), '[1]');
  t = 1100; assert.strictEqual(await h.run(['clients', '-j']), '[2]');
  await h.run(['dispatch', 'a']); await h.run(['dispatch', 'a']);
  assert.strictEqual(llamadas.filter((l) => l.startsWith('dispatch')).length, 2);
  falla = true; t = 5000; await assert.rejects(h.run(['clients', '-j']));
  falla = false; assert.strictEqual(await h.run(['clients', '-j']), '[4]', 'a failure is retried at once');
  assert.strictEqual(h.disponible, true);
});

test('index.js: test mode is ignored when packaged; the packaged app never reads PADDOCK_PRUEBA directly', () => {
  const src = require('./fuente-main').fuenteMain();
  assert.match(src, /const PADDOCK_PRUEBA = !!process\.env\.PADDOCK_PRUEBA && !app\.isPackaged;/);
  assert.ok(!/process\.env\.PADDOCK_PRUEBA/.test(src.replace(/const PADDOCK_PRUEBA = [^\n]*/, '')));
});
