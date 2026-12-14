// "Now playing": parsing playerctl, choosing the player, and the guards on actions and cover art.
const test = require('node:test');
const assert = require('node:assert');
const { crearMusica, parsear, elegir, SEP } = require('../main/musica');

const linea = (...c) => c.join(SEP);
const SALIDA = [
  linea('chromium.instance42', 'chromium', 'Paused', 'A video', '', '', '', '', '1000000'),
  linea('spotify', 'spotify', 'Playing', 'Song | with bar', 'Artist', 'Album', 'https://i.scdn.co/x', '213731000', '27178000'),
].join('\n');

test('parsear reads every player and converts microseconds to seconds', () => {
  const l = parsear(SALIDA);
  assert.strictEqual(l.length, 2);
  assert.deepStrictEqual(l[1], { id: 'spotify', nombre: 'spotify', estado: 'Playing', titulo: 'Song | with bar', artista: 'Artist', album: 'Album', tapa: 'https://i.scdn.co/x', largo: 213.731, pos: 27.178 });
  assert.strictEqual(l[0].largo, 0);
  assert.deepStrictEqual(parsear('No players found'), []);
  assert.deepStrictEqual(parsear(''), []);
});

test('elegir prefers a playing player, then a paused one with a title', () => {
  const l = parsear(SALIDA);
  assert.strictEqual(elegir(l).id, 'spotify');
  assert.strictEqual(elegir([{ ...l[1], estado: 'Stopped' }, l[0]]).id, 'chromium.instance42');
  assert.strictEqual(elegir([]), null);
});

function falso(salida, { error = null } = {}) {
  const llamadas = [];
  const ejecutar = (cmd, args, _o, cb) => { llamadas.push([cmd, ...args]); setImmediate(() => cb(error, args.includes('metadata') ? salida : '')); };
  return { llamadas, ejecutar };
}

test('estado: no playerctl → falta; no players → nothing playing', async () => {
  const e = Object.assign(new Error('spawn playerctl ENOENT'), { code: 'ENOENT' });
  assert.deepStrictEqual(await crearMusica({ ejecutar: falso('', { error: e }).ejecutar }).estado(), { ok: false, falta: true });
  const r = await crearMusica({ ejecutar: falso('', { error: new Error('No players found') }).ejecutar }).estado();
  assert.deepStrictEqual(r, { ok: true, actual: null, otros: 0 });
});

test('accion only runs known actions on a player that was listed, without a shell', async () => {
  const f = falso(SALIDA);
  const m = crearMusica({ ejecutar: f.ejecutar });
  assert.strictEqual((await m.accion('spotify', 'next')).ok, false);          // not listed yet
  await m.estado();
  assert.strictEqual((await m.accion('spotify', 'rm -rf')).ok, false);
  assert.strictEqual((await m.accion('evil; ls', 'next')).ok, false);
  assert.deepStrictEqual(await m.accion('spotify', 'play-pause'), { ok: true });
  assert.deepStrictEqual(f.llamadas.at(-1), ['playerctl', '-p', 'spotify', 'play-pause']);
});

test('tapa only fetches art a player reported, checks the type and caches', async () => {
  let pedidos = 0;
  const traer = async () => { pedidos++; return { ok: true, headers: { get: () => 'image/jpeg' }, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }; };
  const m = crearMusica({ ejecutar: falso(SALIDA).ejecutar, traer, resolver: async () => [{ address: '151.101.1.1', family: 4 }] });
  assert.strictEqual(await m.tapa('https://i.scdn.co/x'), null);               // nothing listed yet
  await m.estado();
  assert.strictEqual(await m.tapa('file:///etc/passwd'), null);
  assert.strictEqual(await m.tapa('https://i.scdn.co/x'), 'data:image/jpeg;base64,AQID');
  await m.tapa('https://i.scdn.co/x');
  assert.strictEqual(pedidos, 1);
});

test('tapa never fetches loopback, private or link-local hosts, nor plain http', async () => {
  const { ipPrivada } = require('../main/musica');
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.9', '172.20.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '[::ffff:7f00:1]', '::ffff:a00:1']) assert.ok(ipPrivada(ip), ip);
  for (const ip of ['151.101.1.1', '8.8.8.8', '2606:4700::1111']) assert.ok(!ipPrivada(ip), ip);
  let pedidos = 0;
  const traer = async () => { pedidos++; return { ok: true, headers: { get: () => 'image/png' }, arrayBuffer: async () => new Uint8Array([1]).buffer }; };
  for (const [url, ip] of [['https://evil.example/a.png', '127.0.0.1'], ['https://127.0.0.1/a.png', ''], ['https://[::1]/a.png', ''], ['https://metadata.example/a.png', '169.254.169.254'], ['http://i.scdn.co/a.png', '151.101.1.1']]) {
    const linea = ['spotify', 'spotify', 'Playing', 'T', 'A', 'B', url, '1000000', '0'].join('\x1f');
    const m = crearMusica({ ejecutar: falso(linea).ejecutar, traer, resolver: async () => [{ address: ip || '8.8.8.8', family: 4 }] });
    await m.estado();
    assert.strictEqual(await m.tapa(url), null, url);
  }
  assert.strictEqual(pedidos, 0);
});

// AppImage variables do not leak into consoles.
test('entornoPara drops AppImage variables and its library folders', () => {
  const { entornoPara } = require('../main/pty');
  const e = entornoPara({ APPDIR: '/tmp/.mount_pdk1', APPIMAGE: '/x.AppImage', ARGV0: 'x', OWD: '/home', LD_LIBRARY_PATH: '/tmp/.mount_pdk1/usr/lib:/opt/lib', HOME: '/h' }, '/usr/bin', 'paddock');
  assert.ok(!('APPDIR' in e) && !('APPIMAGE' in e) && !('ARGV0' in e) && !('OWD' in e));
  assert.strictEqual(e.LD_LIBRARY_PATH, '/opt/lib');
  assert.ok(!('LD_LIBRARY_PATH' in entornoPara({ APPDIR: '/m', LD_LIBRARY_PATH: '/m/lib' }, '/usr/bin', 'paddock')));
});
