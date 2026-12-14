// T15: apps marked `bloque` are cards on the board while open, and leave the dock meanwhile.
const test = require('node:test');
const assert = require('node:assert');
const AP = require('../main/apps');
const { viejas } = require('./fixtures/apps-viejas');

const cli = (o) => ({ address: '0x1a', class: 'chat-app', initialClass: 'chat-app', title: 'Chat', pid: 10, mapped: true, workspace: { id: 4, name: '4' }, stableId: '1800049a', ...o });

test('limpiarApps keeps an explicit block setting (on or off) and adds none by itself', () => {
  const app = { id: 'chat-app', nombre: 'Chat App', tipo: 'ventana', clases: ['chat-app'], abrir: 'chat-app' };
  assert.strictEqual(AP.limpiarApps([{ ...app, bloque: true }])[0].bloque, true);
  assert.strictEqual(AP.limpiarApps([{ ...app, bloque: false }])[0].bloque, false);
  assert.strictEqual(AP.limpiarApps([app])[0].bloque, undefined);
});

test('armarBloques: one card per open block app, with a safe window id; closed or off apps give none', () => {
  const apps = viejas();
  const l = AP.armarBloques(apps, [cli(), cli({ address: '0x2b', class: 'spotify', initialClass: 'spotify' })], 5);
  assert.strictEqual(l.length, 1);
  assert.deepStrictEqual([l[0].id, l[0].tipo, l[0].nombre, l[0].n, l[0].ventana.stableId, l[0].ventana.ws, l[0].ventana.oculta], ['ap-chat-app', 'app', 'Chat App', 5, '1800049a', 4, false]);
  assert.strictEqual(AP.armarBloques(apps, [cli({ stableId: '$(rm -rf)' })])[0].ventana.stableId, '');
  assert.strictEqual(AP.armarBloques(apps, [cli({ workspace: { id: -98, name: 'special:magic' } })])[0].ventana.oculta, true);
  assert.deepStrictEqual(AP.armarBloques(apps, []), []);
  assert.deepStrictEqual(AP.armarBloques(apps.map((a) => ({ ...a, activa: false })), [cli()]), []);
});

test('sinBloques: an open block app leaves the dock, a closed one stays to be opened', () => {
  const apps = viejas();
  const lista = [{ id: 'chat-app', estado: 'open' }, { id: 'spotify', estado: 'open' }];
  assert.deepStrictEqual(AP.sinBloques(lista, apps).map((x) => x.id), ['spotify']);
  assert.deepStrictEqual(AP.sinBloques([{ id: 'chat-app', estado: 'closed' }], apps).map((x) => x.id), ['chat-app']);
});

test('capturarVentana: only a hex id reaches grim, as one argument', async () => {
  let args = null;
  const ejecutar = (cmd, a, o, cb) => { args = [cmd, ...a]; cb(null, Buffer.alloc(200, 1)); };
  assert.strictEqual(await AP.capturarVentana('bad id', { ejecutar }), null);
  assert.strictEqual(args, null);
  const u = await AP.capturarVentana('1800049a', { ejecutar });
  assert.ok(u.startsWith('data:image/jpeg;base64,'));
  assert.deepStrictEqual(args.slice(-3), ['-T', '1800049a', '-']);
});

test('minimize: a minimized block app has no card and is back in the dock; minimizar moves only its visible windows to Paddock\'s scratchpad', async () => {
  const w = (address, clase, ws) => ({ address, class: clase, initialClass: clase, title: 't', pid: 9, mapped: true, fullscreen: 0, workspace: { id: ws.startsWith('special:') ? -90 : 2, name: ws } });
  const apps = [{ id: 'spotify', nombre: 'Spotify', tipo: 'ventana', clases: ['spotify'], abrir: 'spotify', activa: true, bloque: true }];
  assert.strictEqual(AP.armarBloques(apps, [w('0xa1', 'spotify', '2')]).length, 1, 'visible: a card');
  assert.strictEqual(AP.armarBloques(apps, [w('0xa1', 'spotify', AP.MINIMIZADO)]).length, 0, 'minimized: no card');
  assert.strictEqual(AP.armarBloques(apps, [w('0xa1', 'spotify', 'special:fondo')]).length, 1, 'another scratchpad keeps its card (as before)');
  const est = AP.estadoApps(apps, [w('0xa1', 'spotify', AP.MINIMIZADO)], () => false);
  assert.deepStrictEqual(AP.sinBloques(est, apps).map((x) => [x.id, x.estado]), [['spotify', 'hidden']], 'minimized: in the dock');
  assert.strictEqual(AP.sinBloques(AP.estadoApps(apps, [w('0xa1', 'spotify', '2')], () => false), apps).length, 0, 'visible: out of the dock (it has a card)');
  const ordenes = [];
  const clientes = [w('0xa1', 'spotify', '2'), w('0xa2', 'spotify', 'special:fondo'), w('0xb1', 'firefox', '2')];
  const hypr = { disponible: true, run: async (args) => { if (args[0] === 'clients') return JSON.stringify(clientes); if (args[0] === 'dispatch') { ordenes.push(args[1]); return 'ok'; } return '{}'; } };
  const a = AP.crearApps({ hypr, zoom: { ir: async () => {} }, leerApps: () => apps, intervaloMs: 1e9 });
  assert.deepStrictEqual(await a.minimizar('spotify'), { ok: true });
  assert.deepStrictEqual(ordenes, [`hl.dsp.window.move({ workspace = "${AP.MINIMIZADO}", window = "address:0xa1", follow = false })`]);
  assert.strictEqual((await a.minimizar('nada')).ok, false);
  assert.strictEqual((await AP.crearApps({ hypr: { disponible: false }, zoom: {}, leerApps: () => apps }).minimizar('spotify')).ok, false);
});
