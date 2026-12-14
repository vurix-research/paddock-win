// App cards: state from `hyprctl clients -j`, settings sanitizing, jumping (open / bring out of the scratchpad), zoom "give back" and the Q key.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const AP = require('../main/apps');
const { viejas } = require('./fixtures/apps-viejas');
const A = require('../main/ajustes');
const { crearZoom } = require('../main/zoom');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-apps-'));
const leer = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const { fuenteMain } = require('./fuente-main');
const win = (address, clase, titulo, ws = '1', extra = {}) => ({ address, class: clase, initialClass: clase, title: titulo, workspace: { id: 1, name: ws }, fullscreen: 0, pid: 500, mapped: true, ...extra });

test('estadoApps: open, hidden (special workspace), closed; class compare ignores case; workspace number for the badge', () => {
  const apps = viejas();
  assert.deepStrictEqual(apps.map((x) => x.id), ['chat-app', 'vivaldi', 'google-chrome', 'spotify', 'topbar', 'discord']);
  const clients = [win('0xa1', 'Chat-App', 'Chat', 'special:fondo', { workspace: { id: -98, name: 'special:fondo' } }), win('0xb2', 'Vivaldi', 'x', '3', { workspace: { id: 3, name: '3' } }),
    win('0xc3', 'Google-chrome', 'x', '2', { workspace: { id: 2, name: '2' } }), win('0xd4', 'Alacritty', 'Spotify')];
  let r = AP.estadoApps(apps, clients, () => false);
  assert.deepStrictEqual(r.map((x) => [x.id, x.estado, x.address, x.wsNum]), [['chat-app', 'hidden', '0xa1', null], ['vivaldi', 'open', '0xb2', 3], ['google-chrome', 'open', '0xc3', 2], ['spotify', 'closed', null, null], ['topbar', 'closed', null, null], ['discord', 'closed', null, null]]);
  assert.strictEqual(r[0].ws, 'special:fondo');
  // a 'proceso' app has no window: it runs when its process exists
  r = AP.estadoApps(apps, [], (n) => n === 'topbar');
  assert.deepStrictEqual(r.map((x) => x.estado), ['closed', 'closed', 'closed', 'closed', 'open', 'closed']);
  assert.strictEqual(r[4].tipo, 'proceso'); assert.strictEqual(r[4].address, null);
  assert.deepStrictEqual(AP.estadoApps(apps, null).map((x) => x.estado), ['closed', 'closed', 'closed', 'closed', 'closed', 'closed']);
  assert.strictEqual(AP.estadoApps(apps, [win('0xb2', 'google-chrome-stable', 'x')])[2].estado, 'open', 'both chrome classes count');
  const solo = [{ ...apps[0], activa: false }, apps[1]];
  assert.deepStrictEqual(AP.estadoApps(solo, []).map((x) => x.id), ['vivaldi'], 'apps that are off have no icon');
  const propio = [{ id: 'x', nombre: 'X', tipo: 'navegador', titulo: 'X', navegadores: ['mibrowser'], abrir: 'https://x.io', activa: true }];
  assert.strictEqual(AP.estadoApps(propio, [win('0x1', 'mibrowser', 'x')])[0].estado, 'open');
  assert.strictEqual(AP.estadoApps(propio, [win('0x1', 'firefox', 'x')])[0].estado, 'closed');
});

test('hayProceso: comm, argv[0], and the arguments of quickshell / qs; nothing else', () => {
  const proc = tmp();
  const mk = (pid, comm, args) => { fs.mkdirSync(path.join(proc, String(pid))); fs.writeFileSync(path.join(proc, String(pid), 'comm'), comm + '\n'); fs.writeFileSync(path.join(proc, String(pid), 'cmdline'), args.join('\0') + '\0'); };
  mk(10, 'bash', ['bash', '-c', 'echo topbar']);   // the word in an argument of a shell is NOT the bar
  assert.strictEqual(AP.hayProceso('topbar', proc), false);
  mk(11, 'qs', ['/usr/bin/qs', '-c', 'topbar-shell']);
  assert.strictEqual(AP.hayProceso('topbar', proc), true);
  fs.rmSync(path.join(proc, '11'), { recursive: true }); mk(12, 'topbar-shell', ['topbar-shell']);
  assert.strictEqual(AP.hayProceso('topbar', proc), true);
  assert.strictEqual(AP.hayProceso('spotify', proc), false); assert.strictEqual(AP.hayProceso('', proc), false);
});

test('settings: generic suggestions (9, none personal), sanitizing, at most 12', () => {
  assert.deepStrictEqual(A.limpiar({ letra: 12 }).apps.map((x) => x.id), ['firefox', 'google-chrome', 'brave-browser', 'code', 'discord', 'slack', 'telegram', 'spotify', 'obsidian']);
  assert.deepStrictEqual(A.limpiar(null).apps, AP.defectoApps());
  const d = tmp(); fs.writeFileSync(path.join(d, 'ajustes.json'), JSON.stringify({ acento: '#112233' }));
  assert.strictEqual(A.leerAjustes(d).apps.length, 9);
  const bad = [null, 5, { nombre: 'a' }, { nombre: 'A', tipo: 'otro' }, { nombre: 'W', tipo: 'ventana', clases: [], abrir: 'w' }, { nombre: 'J', tipo: 'navegador', titulo: 'J', abrir: 'javascript:alert(1)' },
    { nombre: 'F', tipo: 'navegador', titulo: 'F', abrir: 'file:///etc/passwd' }, { nombre: 'S', tipo: 'navegador', titulo: 'S', abrir: 'https://a.com/ b' }, { nombre: 'P', tipo: 'proceso', proceso: 'a b' }, { nombre: 'P2', tipo: 'proceso' }];
  assert.deepStrictEqual(A.limpiar({ apps: bad }).apps, []);
  const ok = A.limpiar({ apps: [{ id: 'My App!', nombre: ' My   App ', tipo: 'ventana', clases: ['MyApp'], abrir: 'myapp --x', activa: false }, { nombre: 'My App', tipo: 'navegador', titulo: 'T', abrir: 'https://x.io/a' }, { nombre: 'Bar', tipo: 'proceso', proceso: 'Bar-Shell' }] }).apps;
  assert.deepStrictEqual(ok[0], { id: 'my-app', nombre: 'My App', tipo: 'ventana', clases: ['myapp'], abrir: 'myapp --x', activa: false });
  assert.deepStrictEqual(ok[1], { id: 'bar', nombre: 'Bar', tipo: 'proceso', proceso: 'bar-shell', activa: true });
  assert.strictEqual(ok.length, 3, 'same id twice: the second is dropped (the third entry is the Discord default added by the migration)');
  assert.strictEqual(ok[2].id, 'discord');
  const muchas = Array.from({ length: 30 }, (_, i) => ({ nombre: `A${i}`, tipo: 'ventana', clases: ['a'], abrir: 'a' }));
  assert.strictEqual(A.limpiar({ apps: muchas }).apps.length, AP.MAX_APPS);
  assert.deepStrictEqual(A.limpiar({ apps: [] }).apps, [], 'an empty list stays empty');
  const g = A.guardarAjustes(d, { apps: viejas().map((x) => ({ ...x, activa: false })) });
  assert.ok(g.apps.every((x) => x.activa === false));
});

test('discord migration: a file from before it gets it ONCE; once saved, removing it sticks; never into an empty list', () => {
  const lista5 = viejas().filter((x) => x.id !== 'discord');
  assert.strictEqual(AP.APPS_DEFECTO.find((x) => x.id === 'discord').abrir, 'discord');
  assert.deepStrictEqual(AP.APPS_DEFECTO.find((x) => x.id === 'discord').clases, ['discord']);
  // the real file: the old list of 5 and no appsVersion
  let a = A.limpiar({ apps: lista5 });
  assert.deepStrictEqual(a.apps.map((x) => x.id), ['chat-app', 'vivaldi', 'google-chrome', 'spotify', 'topbar', 'discord']);
  assert.strictEqual(a.appsVersion, AP.VERSION_DEFECTOS);
  // saved on disk, then the user removes Discord on purpose: it does not come back
  const d = tmp(); fs.writeFileSync(path.join(d, 'ajustes.json'), JSON.stringify({ apps: lista5 }));
  const l1 = A.leerAjustes(d); A.guardarAjustes(d, { apps: l1.apps.filter((x) => x.id !== 'discord') });
  assert.ok(!A.leerAjustes(d).apps.some((x) => x.id === 'discord'));
  assert.ok(!A.leerAjustes(d).apps.some((x) => x.id === 'discord'), 'still gone on the next read');
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(d, 'ajustes.json'), 'utf8')).appsVersion, AP.VERSION_DEFECTOS);
  // limpiarApps on an already clean list (what the poller does) never re-adds it
  assert.ok(!AP.limpiarApps(lista5).some((x) => x.id === 'discord'));
  // an empty list stays empty, a user's own discord entry is kept as is
  assert.deepStrictEqual(A.limpiar({ apps: [] }).apps, []);
  const propio = A.limpiar({ apps: [{ id: 'discord', nombre: 'Discord Canary', tipo: 'ventana', clases: ['discord'], abrir: 'discord-canary', activa: false }] }).apps;
  assert.deepStrictEqual(propio.map((x) => [x.id, x.nombre, x.activa]), [['discord', 'Discord Canary', false]]);
});

test('apps automáticas: any non-terminal window, grouped by class, no duplicates of the configured apps, no terminals, no Paddock itself', () => {
  const apps = viejas();
  const cfg = { clasesTerminal: ['alacritty', 'kitty'] };
  const clients = [win('0x1', 'chat-app', 'g'), win('0x2', 'discord', 'd'), win('0x3', 'Alacritty', 'zsh'), win('0x4', 'paddock-terminal-dashboard', 'Paddock'), win('0x5', '', 'sin clase'),
    win('0x6', 'org.gnome.Nautilus', 'Files', '2', { workspace: { id: 2, name: '2' } }), win('0x7', 'org.gnome.Nautilus', 'Files 2', '4', { workspace: { id: 4, name: '4' } }),
    win('0x8', 'mpv', 'video', 'special:fondo', { workspace: { id: -98, name: 'special:fondo' } }), win('0x9', 'kitty', 'k'), win('0xa', 'Pavucontrol', 'p', '1'), win('0xb', 'google-chrome-stable', 'c'),
    win('0xc', 'zoom', 'z', '1', { mapped: false })];
  const r = AP.estadoApps(apps, clients, () => false, cfg);
  const auto = r.filter((x) => x.auto);
  assert.deepStrictEqual(r.filter((x) => !x.auto).map((x) => x.id), apps.map((x) => x.id), 'favorites first, unchanged');
  assert.deepStrictEqual(auto.map((x) => x.id), ['auto-mpv', 'auto-org-gnome-nautilus', 'auto-pavucontrol'], 'sorted by class, stable ids; no terminals, no Paddock, no discord/chat/chrome, no unmapped, no empty class');
  const naut = auto[1];
  assert.deepStrictEqual([naut.nombre, naut.n, naut.estado, naut.wsNum, naut.address, naut.tipo, naut.clase], ['Nautilus', 2, 'open', 2, '0x6', 'ventana', 'org.gnome.nautilus']);
  assert.deepStrictEqual([auto[0].estado, auto[0].wsNum, auto[0].n], ['hidden', null, 1]);
  assert.strictEqual(auto[2].nombre, 'Pavucontrol');
  // a name provider (the .desktop) is used, a failing one falls back to the capitalized class
  assert.strictEqual(AP.estadoApps([], [win('0x6', 'mpv', 'v')], () => false, { clasesTerminal: [], nombreDe: () => 'mpv Media Player' })[0].nombre, 'mpv Media Player');
  assert.strictEqual(AP.estadoApps([], [win('0x6', 'mpv', 'v')], () => false, { clasesTerminal: [], nombreDe: () => { throw new Error('x'); } })[0].nombre, 'Mpv');
  // off by default (the old signature): no automatic entries; an icon switched off still hides its windows from the automatic ones
  assert.strictEqual(AP.estadoApps(apps, clients, () => false).filter((x) => x.auto).length, 0);
  const apagada = apps.map((x) => (x.id === 'discord' ? { ...x, activa: false } : x));
  assert.ok(!AP.estadoApps(apagada, clients, () => false, cfg).some((x) => x.id === 'auto-discord'));
  // a window that is hidden next to one that is shown counts as shown; terminals come from the setting
  const dos = [win('0x1', 'foo', 'a', 'special:x', { workspace: { id: -99, name: 'special:x' } }), win('0x2', 'foo', 'b', '3', { workspace: { id: 3, name: '3' } })];
  assert.deepStrictEqual(AP.estadoApps([], dos, () => false, { clasesTerminal: [] }).map((x) => [x.estado, x.n, x.address]), [['open', 2, '0x2']]);
  assert.deepStrictEqual(AP.estadoApps([], [win('0x1', 'Foot', 'f')], () => false, { clasesTerminal: ['foot'] }), []);
});

test('apps automáticas: the poller lists them and a click brings the window (hidden → active workspace, focus, maximize); a vanished one is an error', async () => {
  const h = hyprFalso({ clientes: [PANEL, win('0x61', 'mpv', 'video', 'special:fondo', { workspace: { id: -98, name: 'special:fondo' } }), win('0x62', 'Alacritty', 't')], ws: '2' });
  const { apps, lanzados } = montar(h, { clasesTerminal: () => ['alacritty'], nombreDe: (c) => `App ${c}` });
  const l = await apps.tick();
  const a = l.find((x) => x.auto);
  assert.deepStrictEqual(l.filter((x) => x.auto).map((x) => [x.id, x.nombre, x.estado]), [['auto-mpv', 'App mpv', 'hidden']]);
  assert.deepStrictEqual(await apps.ir(a.id), { ok: true });
  assert.strictEqual(h.activa, '0x61'); assert.strictEqual(h.clientes[1].workspace.name, '2');
  assert.ok(h.log.some((x) => /maximized/.test(x) && /set/.test(x)), 'maximized, like a terminal');
  assert.strictEqual(lanzados.length, 0, 'an automatic entry is never launched');
  h.clientes.splice(1, 1);
  assert.deepStrictEqual(await apps.ir('auto-mpv'), { ok: false, error: 'That app is not set up.' });
  assert.deepStrictEqual(await apps.ir('auto-paddock'), { ok: false, error: 'That app is not set up.' });
});

// A fake Hyprland that knows about special workspaces and the move dispatcher.
function hyprFalso({ clientes, ws = '2' }) {
  const e = { clientes: clientes.map((c) => ({ ...c, workspace: { ...c.workspace } })), ws, activa: null, log: [], disponible: true };
  const buscar = (a) => e.clientes.find((c) => c.address === a);
  e.run = async (args) => {
    e.log.push(args.join(' '));
    if (args[0] === 'clients') return JSON.stringify(e.clientes);
    if (args[0] === 'activewindow') return JSON.stringify(e.activa ? { address: e.activa } : {});
    if (args[0] === 'activeworkspace') return JSON.stringify({ name: e.ws });
    let m;
    if ((m = /^hl\.dsp\.window\.move\(\{ workspace = "([^"]+)", window = "address:(0x[0-9a-f]+)", follow = false \}\)$/.exec(args[1]))) { const c = buscar(m[2]); if (!c) return 'error'; c.workspace = { id: 9, name: m[1] }; return 'ok'; }
    if ((m = /^hl\.dsp\.focus\(\{ window = "address:(0x[0-9a-f]+)" \}\)$/.exec(args[1]))) { const c = buscar(m[1]); if (!c) return 'error'; e.activa = c.address; return 'ok'; }
    if ((m = /^hl\.dsp\.window\.fullscreen\(\{ window = "address:(0x[0-9a-f]+)", mode = "maximized", action = "(set|unset)" \}\)$/.exec(args[1]))) { const c = buscar(m[1]); if (!c) return 'error'; c.fullscreen = m[2] === 'set' ? 1 : 0; return 'ok'; }
    if ((m = /^hl\.dsp\.focus\(\{ workspace = (\d+) \}\)$/.exec(args[1]))) { e.ws = m[1]; return 'ok'; }
    return 'error: unknown dispatcher';
  };
  return e;
}
const PANEL = win('0xccc3', 'paddock-terminal-dashboard', 'Paddock', '2');
const montar = (h, extra = {}) => {
  const d = tmp(), zoom = crearZoom({ hypr: h, archivoEstado: path.join(d, 'z.json') });
  const lanzados = [], urls = [];
  const apps = AP.crearApps({ hypr: h, zoom, leerApps: () => viejas(), pausaMs: 5, esperaMs: 60, lanzar: (c, env) => lanzados.push([c, env]), abrirUrl: async (u) => { urls.push(u); }, instalada: () => true, ...extra });   // "installed" never depends on the machine running the tests
  return { apps, zoom, lanzados, urls, archivo: path.join(d, 'z.json') };
};

test('ir: a hidden window comes to the active workspace first, then focus and maximize; zoom remembers where to give it back', async () => {
  const h = hyprFalso({ clientes: [PANEL, win('0xa1', 'chat-app', 'Chat', 'special:fondo')], ws: '2' });
  const { apps, zoom, archivo } = montar(h);
  const r = await apps.ir('chat-app');
  assert.deepStrictEqual(r, { ok: true });
  const mv = h.log.findIndex((x) => x === 'dispatch hl.dsp.window.move({ workspace = "2", window = "address:0xa1", follow = false })');
  const fo = h.log.findIndex((x) => x.startsWith('dispatch hl.dsp.focus({ window = "address:0xa1"'));
  assert.ok(mv >= 0 && fo > mv, 'moved before focusing');
  assert.strictEqual(h.clientes[1].fullscreen, 1, 'apps open maximized, never split');
  assert.strictEqual(h.activa, '0xa1');
  const z = JSON.parse(fs.readFileSync(archivo, 'utf8'));
  assert.strictEqual(z.devolverA, 'special:fondo'); assert.strictEqual(z.puse, true);
  await zoom.volver();   // Super+B / paddock back
  assert.strictEqual(h.clientes[1].workspace.name, 'special:fondo', 'back where it lived');
  assert.strictEqual(h.clientes[1].fullscreen, 0, 'the maximize Paddock put is undone');
  assert.strictEqual(h.activa, '0xccc3', 'the panel has the focus');
  assert.ok(!fs.existsSync(archivo));
});

test('ir: an open window is focused and maximized where it is (no move); a process app does nothing', async () => {
  const h = hyprFalso({ clientes: [PANEL, win('0xb2', 'vivaldi', 'x', '3')] });
  const { apps, archivo } = montar(h, { proceso: () => true });
  assert.deepStrictEqual(await apps.ir('vivaldi'), { ok: true });
  assert.ok(!h.log.some((x) => /window\.move/.test(x)));
  assert.strictEqual(h.clientes[1].fullscreen, 1);
  assert.strictEqual(h.activa, '0xb2');
  assert.strictEqual(JSON.parse(fs.readFileSync(archivo, 'utf8')).devolverA, undefined);
  const antes = h.log.length;
  assert.deepStrictEqual(await apps.ir('topbar'), { ok: true, sinAccion: true });
  assert.strictEqual(h.log.length, antes, 'no Hyprland call for the bar');
});

test('ir: a closed app is launched (detached, with the app PATH) and focused when its window appears', async () => {
  const h = hyprFalso({ clientes: [PANEL] });
  const env = { PATH: '/x/bin' };
  const { apps, lanzados } = montar(h, { env: () => env });
  setTimeout(() => h.clientes.push(win('0xa1', 'chat-app', 'Chat', '4')), 20);
  assert.deepStrictEqual(await apps.ir('chat-app'), { ok: true });
  assert.deepStrictEqual(lanzados, [['chat-app', env]]); assert.strictEqual(h.activa, '0xa1'); assert.strictEqual(h.clientes[1].fullscreen, 1);
  setTimeout(() => h.clientes.push(win('0xc3', 'spotify', 'Spotify', '5')), 20);
  assert.deepStrictEqual(await apps.ir('spotify'), { ok: true });
  assert.deepStrictEqual(lanzados[1], ['spotify-launcher', env]);
  // the real helpers: no shell anywhere
  const src = fs.readFileSync(path.join(__dirname, '..', 'main', 'apps.js'), 'utf8');
  assert.ok(/execFile\('xdg-open', \[url\]/.test(src) && !/shell\s*:\s*true|exec\(|execSync/.test(src.replace(/execFile/g, '')), 'xdg-open through execFile with argv');
  assert.ok(/detached: true, stdio: 'ignore'/.test(src));
  assert.ok(/ESPERA_MS = 20000/.test(src), 'waits 20 s for the window');
});

test('ir: timeout message, unknown app, no Hyprland, launch error', async () => {
  const h = hyprFalso({ clientes: [PANEL] });
  const { apps } = montar(h);
  assert.match((await apps.ir('chat-app')).error, /^Chat App did not open in \d+ s\.$/);
  assert.deepStrictEqual(await apps.ir('nada'), { ok: false, error: 'That app is not set up.' });
  const sin = montar({ disponible: false, run: async () => '' });
  assert.strictEqual((await sin.apps.ir('chat-app')).ok, false);
  const mal = montar(h, { lanzar: () => { throw new Error('ENOENT'); } });
  assert.match((await mal.apps.ir('chat-app')).error, /^Could not open Chat App: ENOENT/);
});

test('poll: pushes only when something visible changed, and not at all without Hyprland', async () => {
  const h = hyprFalso({ clientes: [PANEL] });
  const avisos = []; let barra = false;
  const { apps } = montar(h, { alCambiar: (l) => avisos.push(l), proceso: () => barra });
  await apps.tick(); await apps.tick();
  assert.strictEqual(avisos.length, 1); assert.deepStrictEqual(avisos[0].map((x) => x.estado), ['closed', 'closed', 'closed', 'closed', 'closed', 'closed']);
  h.clientes.push(win('0xa1', 'chat-app', 'g', '1')); await apps.tick();
  assert.strictEqual(avisos.length, 2);
  h.clientes[1].address = '0xa2'; await apps.tick();
  assert.strictEqual(avisos.length, 2, 'a new address with the same state is not news');
  barra = true; await apps.tick();
  assert.strictEqual(avisos.length, 3, 'the bar process appeared');
  const sin = []; const m = montar({ disponible: false, run: async () => { throw new Error('no'); } }, { alCambiar: (l) => sin.push(l) });
  await m.apps.tick(); m.apps.iniciar(); m.apps.parar();
  assert.strictEqual(sin.length, 0); assert.deepStrictEqual(m.apps.lista(), []);
});

test('zoom maximizar:false: focuses without maximizing, and still gives the window back on `back`', async () => {
  const h = hyprFalso({ clientes: [PANEL, win('0xa1', 'chat-app', 'g', '5')] });
  const d = tmp(), zoom = crearZoom({ hypr: h, archivoEstado: path.join(d, 'z.json') });
  await zoom.ir('0xa1', { maximizar: false });
  assert.strictEqual(h.clientes[1].fullscreen, 0); assert.strictEqual(h.activa, '0xa1');
  await zoom.ir('0xa1', { maximizar: false });   // again: still nothing maximized
  assert.strictEqual(h.clientes[1].fullscreen, 0);
  await zoom.volver();
  assert.strictEqual(h.clientes[1].fullscreen, 0); assert.strictEqual(h.activa, '0xccc3');
});

test('zoom devolverA: stored, validated, and given back after the maximize is undone; bad names are ignored', async () => {
  const h = hyprFalso({ clientes: [PANEL, win('0xa1', 'chat-app', 'g', '5')] });
  const d = tmp(), zoom = crearZoom({ hypr: h, archivoEstado: path.join(d, 'z.json') });
  await zoom.ir('0xa1', { devolverA: 'special:fondo"}) os.execute("x' });
  assert.strictEqual(zoom.leerEstado().devolverA, undefined, 'a name that is not a plain workspace name is dropped');
  await zoom.volver();
  assert.ok(!h.log.some((x) => /window\.move/.test(x)));
  await zoom.ir('0xa1', { devolverA: 'special:fondo' });
  h.clientes[1].workspace = { id: 2, name: '2' };   // pretend it was moved to the active workspace
  await zoom.volver();
  assert.strictEqual(h.clientes[1].workspace.name, 'special:fondo');
  // jumping from the app to a terminal gives the app back first
  await zoom.ir('0xa1', { devolverA: 'special:fondo' }); h.clientes[1].workspace = { id: 2, name: '2' };
  h.clientes.push(win('0xd4', 'Alacritty', 't', '1'));
  await zoom.ir('0xd4');
  assert.strictEqual(h.clientes[1].workspace.name, 'special:fondo'); assert.strictEqual(h.clientes[2].fullscreen, 1);
});

test('keys and board: Enter jumps on outside cards, the item list has no app cards any more, the page may save apps', async () => {
  const { resolver } = await import('../renderer/js/teclas-tablero.js');
  const { itemsTablero } = await import('../renderer/js/externas-core.js');
  const { monograma, appDesdeForm, etiquetaInsignia, claseIcono, tituloIcono } = await import('../renderer/js/apps-core.js');
  const ctx = { dialogo: false, enTerminal: false, escribiendo: false, enBoton: false, item: { tipo: 'externa' } };
  assert.deepStrictEqual(resolver({ key: 'Enter' }, ctx), { accion: 'jump' });
  const its = itemsTablero([{ id: 1, caja: {} }], [{ n: 2, caja: {} }, { n: 1, caja: {} }]);
  assert.deepStrictEqual(its.map((x) => x.tipo), ['consola', 'externa', 'externa']);
  assert.strictEqual(monograma('Chat App'), 'CA'); assert.strictEqual(monograma('Notes'), 'N');
  assert.strictEqual(etiquetaInsignia({ estado: 'open', wsNum: 3 }), '3'); assert.strictEqual(etiquetaInsignia({ estado: 'hidden', wsNum: null }), 'hidden');
  assert.strictEqual(etiquetaInsignia({ estado: 'open', wsNum: null, tipo: 'proceso' }), ''); assert.strictEqual(etiquetaInsignia({ estado: 'closed' }), '');
  assert.strictEqual(claseIcono({ estado: 'open' }), 'on'); assert.strictEqual(claseIcono({ estado: 'hidden' }), 'on'); assert.strictEqual(claseIcono({ estado: 'closed' }), 'off');
  assert.match(tituloIcono({ nombre: 'Top Bar', tipo: 'proceso', estado: 'open' }), /top bar/i);
  assert.ok(appDesdeForm({ nombre: 'X', tipo: 'navegador', texto: 'X', abrir: 'ftp://x' }).error);
  assert.deepStrictEqual(appDesdeForm({ nombre: 'My App', tipo: 'ventana', texto: 'MyApp', abrir: 'myapp' }, [{ id: 'my-app' }]).app.id, 'my-app-2');
  assert.ok(/'voz', 'bienvenida', 'apps'/.test(fuenteMain()), 'the page may save apps');
  assert.ok(/'apps:ir'/.test(fuenteMain()) && /'apps:lista'/.test(fuenteMain()) && /'apps:icono'/.test(fuenteMain()));
  assert.ok(!/App cards/.test(leer('renderer/js/strings.js')), 'the settings section is "App icons"');
  assert.match(leer('renderer/js/strings.js'), /seccion: 'App icons'/);
});

test('icons: a program without a .desktop file gives the icon shipped next to it (resources/icon.png), shared bin folders never', () => {
  const IA = require('../main/iconos-app');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-ico-'));
  const dir = path.join(base, 'opt', 'mi-app'); fs.mkdirSync(path.join(dir, 'resources'), { recursive: true });
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da6300010000050001', 'hex');
  fs.writeFileSync(path.join(dir, 'resources', 'icon.png'), png);
  fs.writeFileSync(path.join(dir, 'mi-app'), '#!/bin/sh\n', { mode: 0o755 });
  const bin = path.join(base, 'bin'); fs.mkdirSync(bin); fs.symlinkSync(path.join(dir, 'mi-app'), path.join(bin, 'mi-app'));
  assert.strictEqual(IA.programaDe('mi-app --x', { PATH: bin }), path.join(bin, 'mi-app'));
  assert.match(IA.iconoJuntoAlPrograma(path.join(bin, 'mi-app')) || '', /^data:image\/png;base64,/);
  assert.strictEqual(IA.iconoJuntoAlPrograma('/usr/bin/sh'), null);
  assert.strictEqual(IA.iconoJuntoAlPrograma('relativo'), null);
  const vacio = path.join(base, 'vacio');
  const u = IA.iconoDeApp({ id: 'mi-app', abrir: path.join(bin, 'mi-app') }, { dirsDesktop: [vacio], dirsIconos: [vacio], dirsPixmaps: [vacio] });
  assert.match(u || '', /^data:image\/png;base64,/);
});

test('ir: with several windows of one app, a click while one has the focus brings the next one (and wraps around)', async () => {
  const h = hyprFalso({ clientes: [PANEL, win('0xd1', 'vivaldi', 'one', '3'), win('0xd2', 'vivaldi', 'two', '4'), win('0xd3', 'vivaldi', 'hidden', 'special:fondo')] });
  const { apps } = montar(h);
  await apps.ir('vivaldi'); assert.strictEqual(h.activa, '0xd1', 'from elsewhere: the first window');
  await apps.ir('vivaldi'); assert.strictEqual(h.activa, '0xd2', 'again: the next one');
  await apps.ir('vivaldi'); assert.strictEqual(h.activa, '0xd1', 'wraps around, the scratchpad one is skipped');
  assert.ok(!h.log.some((x) => /window\.move/.test(x)));
  assert.deepStrictEqual([h.clientes[1].fullscreen, h.clientes[2].fullscreen], [1, 0], 'only the focused one stays maximized');
});
