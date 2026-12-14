// Window control on every Linux desktop (escritorio.js): detection, Hyprland Lua → classic fallback, Sway / X11 / KDE translations.
const test = require('node:test');
const assert = require('node:assert');
const E = require('../main/escritorio');

const buscarTodos = (c) => `/usr/bin/${c}`;
const buscarNada = () => null;
// Fake execFile: answers(exe, args) → string | Error; records every call.
function falso(respuestas) {
  const llamadas = [];
  const ejecutar = (exe, args, opc, cb) => {
    llamadas.push([exe.split('/').pop(), ...args]);
    let r; try { r = respuestas(exe.split('/').pop(), args); } catch (e) { r = e; }
    setImmediate(() => (r instanceof Error ? cb(r, '') : cb(null, r === undefined ? '' : r)));
  };
  return { ejecutar, llamadas };
}

test('detectar: Hyprland, Sway, KDE Plasma 6 Wayland, X11 and GNOME Wayland', () => {
  assert.strictEqual(E.detectar({ env: { HYPRLAND_INSTANCE_SIGNATURE: 'x' }, buscar: buscarTodos, plataforma: 'linux' }).nombre, 'hyprland');
  assert.strictEqual(E.detectar({ env: { SWAYSOCK: '/run/s', XDG_SESSION_TYPE: 'wayland' }, buscar: buscarTodos, plataforma: 'linux' }).nombre, 'sway');
  assert.strictEqual(E.detectar({ env: { XDG_SESSION_TYPE: 'wayland', XDG_CURRENT_DESKTOP: 'KDE', KDE_SESSION_VERSION: '6' }, buscar: buscarTodos, plataforma: 'linux' }).nombre, 'kde');
  const sinKdo = E.detectar({ env: { XDG_SESSION_TYPE: 'wayland', XDG_CURRENT_DESKTOP: 'KDE', KDE_SESSION_VERSION: '6' }, buscar: buscarNada, kdotoolPropio: '/no/existe', plataforma: 'linux' });
  assert.strictEqual(sinKdo.nombre, 'ninguno'); assert.match(sinKdo.motivo, /kdotool/);
  assert.strictEqual(E.detectar({ env: { XDG_SESSION_TYPE: 'x11', DISPLAY: ':0', XDG_CURRENT_DESKTOP: 'X-Cinnamon' }, buscar: buscarTodos, plataforma: 'linux' }).nombre, 'x11');
  assert.match(E.detectar({ env: { XDG_SESSION_TYPE: 'x11', DISPLAY: ':0' }, buscar: buscarNada, plataforma: 'linux' }).motivo, /wmctrl/);
  const gnome = E.detectar({ env: { XDG_SESSION_TYPE: 'wayland', XDG_CURRENT_DESKTOP: 'ubuntu:GNOME', WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0' }, buscar: buscarTodos, plataforma: 'linux' });
  assert.strictEqual(gnome.nombre, 'ninguno'); assert.match(gnome.motivo, /GNOME/);
  assert.strictEqual(E.crearEscritorio({ env: {}, buscar: buscarNada, plataforma: 'linux' }).disponible, false);
});

test('leerLua: the dispatcher lines zoom.js, apps.js, externas-cli.js and abrir-fuera.js send', () => {
  assert.deepStrictEqual(E.leerLua('hl.dsp.focus({ window = "address:0x1a" })'), { op: 'foco', dir: '0x1a' });
  assert.deepStrictEqual(E.leerLua('hl.dsp.focus({ workspace = 3 })'), { op: 'espacio', ws: '3' });
  assert.deepStrictEqual(E.leerLua('hl.dsp.window.fullscreen({ window = "address:0x1a", mode = "maximized", action = "unset" })'), { op: 'maximizar', dir: '0x1a', poner: false });
  assert.deepStrictEqual(E.leerLua('hl.dsp.window.move({ workspace = "special:paddock-min", window = "address:0x1a", follow = false })'), { op: 'mover', ws: 'special:paddock-min', dir: '0x1a' });
  assert.deepStrictEqual(E.leerLua('hl.dsp.window.close({ window = "address:0x1a" })'), { op: 'cerrar', dir: '0x1a' });
  assert.deepStrictEqual(E.leerLua("hl.dsp.exec_cmd([==['kitty' '-e' 'x']==], { workspace = '4 silent' })"), { op: 'ejecutar', linea: "'kitty' '-e' 'x'", ws: '4' });
  assert.strictEqual(E.leerLua('hl.dsp.focus({ window = "address:0x1a" }) ; rm -rf ~'), null);
});

test('Hyprland: Lua when it answers ok, else the classic dispatchers (and the dialect is remembered)', async () => {
  const lua = falso((exe, a) => (a[0] === 'dispatch' ? 'ok' : '[]'));
  const h1 = E.crearEscritorio({ env: { HYPRLAND_INSTANCE_SIGNATURE: 'x' }, buscar: buscarTodos, ejecutar: lua.ejecutar, plataforma: 'linux' });
  assert.strictEqual(await h1.run(['dispatch', 'hl.dsp.focus({ window = "address:0x1a" })']), 'ok');
  assert.deepStrictEqual(lua.llamadas, [['hyprctl', 'dispatch', 'hl.dsp.focus({ window = "address:0x1a" })']]);

  const cl = falso((exe, a) => {
    if (a[0] === 'clients') return JSON.stringify([{ address: '0x1a', fullscreen: false, fullscreenMode: 0 }]);
    if (a[0] === 'dispatch') return a[1].startsWith('hl.') ? 'Invalid dispatcher' : 'ok';
    return '{}';
  });
  const h2 = E.crearHyprland({ exe: 'hyprctl', correr: (exe, args) => new Promise((ok, mal) => cl.ejecutar(exe, args, {}, (e, so) => (e ? mal(e) : ok(String(so).trim())))) });
  assert.strictEqual(await h2.run(['dispatch', 'hl.dsp.window.move({ workspace = "special:paddock-min", window = "address:0x1a", follow = false })']), 'ok');
  assert.deepStrictEqual(cl.llamadas.at(-1), ['hyprctl', 'dispatch', 'movetoworkspacesilent', 'special:paddock-min,address:0x1a']);
  assert.strictEqual(h2.dialecto(), 'clasico');
  const antes = cl.llamadas.length;
  assert.strictEqual(await h2.run(['dispatch', "hl.dsp.exec_cmd([==['kitty']==], { workspace = '2 silent' })"]), 'ok');
  assert.deepStrictEqual(cl.llamadas.slice(antes), [['hyprctl', 'dispatch', 'exec', "[workspace 2 silent] 'kitty'"]]);   // no Lua retry once classic is known
  // maximize = focus + `fullscreen 1`, only when the state differs; old boolean fullscreen is normalized to 0/1/2
  assert.strictEqual(await h2.run(['dispatch', 'hl.dsp.window.fullscreen({ window = "address:0x1a", mode = "maximized", action = "set" })']), 'ok');
  assert.deepStrictEqual(cl.llamadas.slice(-2), [['hyprctl', 'dispatch', 'focuswindow', 'address:0x1a'], ['hyprctl', 'dispatch', 'fullscreen', '1']]);
  assert.strictEqual(JSON.parse(await h2.run(['clients', '-j']))[0].fullscreen, 0);
});

test('X11 (wmctrl): clients shaped like hyprctl, focus, maximize state kept, minimize and restore', async () => {
  const lista = '0x03a00007  0 4242   alacritty.Alacritty  mint Claude Code\n0x04000003 -1 900    xfce4-panel.Xfce4-panel  mint xfce4-panel\n';
  const f = falso((exe, a) => {
    if (exe === 'wmctrl' && a[0] === '-lpx') return lista;
    if (exe === 'wmctrl' && a[0] === '-d') return '0  - DG: 1920x1080\n1  * DG: 1920x1080\n';
    if (exe === 'xprop') return '_NET_ACTIVE_WINDOW(WINDOW): window id # 0x3a00007';
    return '';
  });
  const x = E.crearEscritorio({ env: { XDG_SESSION_TYPE: 'x11', DISPLAY: ':0' }, buscar: (c) => (c === 'xdotool' ? null : `/usr/bin/${c}`), ejecutar: f.ejecutar, plataforma: 'linux' });
  assert.strictEqual(x.nombre, 'x11');
  const c = JSON.parse(await x.run(['clients', '-j']));
  assert.deepStrictEqual(c[0], { mapped: true, initialClass: 'alacritty', initialTitle: 'Claude Code', address: '0x3a00007', pid: 4242, class: 'Alacritty', title: 'Claude Code', workspace: { id: 1, name: '1' }, fullscreen: 0 });
  assert.deepStrictEqual(JSON.parse(await x.run(['activeworkspace', '-j'])), { id: 2, name: '2' });
  assert.deepStrictEqual(JSON.parse(await x.run(['activewindow', '-j'])), { address: '0x3a00007' });
  assert.strictEqual(await x.run(['dispatch', 'hl.dsp.focus({ window = "address:0x3a00007" })']), 'ok');
  assert.deepStrictEqual(f.llamadas.at(-1), ['wmctrl', '-i', '-a', '0x3a00007']);
  assert.strictEqual(await x.run(['dispatch', 'hl.dsp.window.fullscreen({ window = "address:0x3a00007", mode = "maximized", action = "set" })']), 'ok');
  assert.deepStrictEqual(f.llamadas.at(-1), ['wmctrl', '-i', '-r', '0x3a00007', '-b', 'add,maximized_vert,maximized_horz']);
  assert.strictEqual(JSON.parse(await x.run(['clients', '-j']))[0].fullscreen, 1);
  assert.strictEqual(await x.run(['dispatch', 'hl.dsp.window.move({ workspace = "special:paddock-min", window = "address:0x3a00007", follow = false })']), 'ok');
  assert.strictEqual(JSON.parse(await x.run(['clients', '-j']))[0].workspace.name, E.MINIMIZADO);
  assert.strictEqual(await x.run(['dispatch', 'hl.dsp.window.move({ workspace = "1", window = "address:0x3a00007", follow = false })']), 'ok');
  assert.deepStrictEqual(f.llamadas.slice(-2), [['wmctrl', '-i', '-r', '0x3a00007', '-t', '0'], ['wmctrl', '-i', '-a', '0x3a00007']]);
  assert.strictEqual(JSON.parse(await x.run(['clients', '-j']))[0].workspace.name, '1');
});

test('Sway: tree leaves with their workspace, scratchpad = minimized, commands by con_id', async () => {
  const arbol = { type: 'root', nodes: [{ type: 'output', nodes: [
    { type: 'workspace', num: 2, name: '2', nodes: [{ type: 'con', id: 31, pid: 77, app_id: 'foot', name: 'claude', focused: true, nodes: [], fullscreen_mode: 0 }], floating_nodes: [] },
    { type: 'workspace', num: -1, name: '__i3_scratch', nodes: [], floating_nodes: [{ type: 'floating_con', id: 40, pid: 78, app_id: null, window_properties: { class: 'Spotify' }, name: 'Spotify', nodes: [] }] },
  ] }] };
  const f = falso((exe, a) => (a[1] === 'get_tree' ? JSON.stringify(arbol) : a[1] === 'get_workspaces' ? JSON.stringify([{ num: 2, name: '2', focused: true }]) : '[{"success":true}]'));
  const s = E.crearEscritorio({ env: { SWAYSOCK: '/run/s' }, buscar: buscarTodos, ejecutar: f.ejecutar, plataforma: 'linux' });
  const c = JSON.parse(await s.run(['clients', '-j']));
  assert.deepStrictEqual(c.map((x) => [x.address, x.pid, x.class, x.workspace.name]), [['0x1f', 77, 'foot', '2'], ['0x28', 78, 'Spotify', E.MINIMIZADO]]);
  assert.deepStrictEqual(JSON.parse(await s.run(['activewindow', '-j'])), { address: '0x1f' });
  assert.strictEqual(await s.run(['dispatch', 'hl.dsp.window.fullscreen({ window = "address:0x1f", mode = "maximized", action = "set" })']), 'ok');
  assert.deepStrictEqual(f.llamadas.at(-1), ['swaymsg', '-t', 'command', '[con_id=31] fullscreen enable']);
  assert.strictEqual(await s.run(['dispatch', 'hl.dsp.window.close({ window = "address:0x1f" })']), 'ok');
  assert.deepStrictEqual(f.llamadas.at(-1), ['swaymsg', '-t', 'command', '[con_id=31] kill']);
});

test('KDE (kdotool): one call lists every window; UUIDs get stable addresses; actions use the UUID', async () => {
  const u1 = '{11111111-2222-3333-4444-555555555555}', u2 = '{aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee}';
  const f = falso((exe, a) => {
    if (a[0] === 'search') return [u1, u2, '100', '200', 'org.kde.konsole', 'firefox', 'claude ~/x', 'Mozilla Firefox'].join('\n');
    if (a[0] === 'getactivewindow') return u2;
    if (a[0] === 'get_desktop') return '2';
    return '';
  });
  const k = E.crearEscritorio({ env: { XDG_SESSION_TYPE: 'wayland', XDG_CURRENT_DESKTOP: 'KDE', KDE_SESSION_VERSION: '6' }, buscar: buscarTodos, ejecutar: f.ejecutar, plataforma: 'linux' });
  const c = JSON.parse(await k.run(['clients', '-j']));
  assert.deepStrictEqual(c.map((x) => [x.pid, x.class, x.title]), [[100, 'org.kde.konsole', 'claude ~/x'], [200, 'firefox', 'Mozilla Firefox']]);
  const otra = JSON.parse(await k.run(['clients', '-j']));
  assert.strictEqual(otra[0].address, c[0].address);
  assert.deepStrictEqual(JSON.parse(await k.run(['activewindow', '-j'])), { address: c[1].address });
  assert.strictEqual(await k.run(['dispatch', `hl.dsp.focus({ window = "address:${c[0].address}" })`]), 'ok');
  assert.deepStrictEqual(f.llamadas.at(-1), ['kdotool', 'windowactivate', u1]);
  assert.strictEqual(await k.run(['dispatch', `hl.dsp.window.fullscreen({ window = "address:${c[0].address}", mode = "maximized", action = "set" })`]), 'ok');
  assert.deepStrictEqual(f.llamadas.at(-1), ['kdotool', 'windowstate', '--add', 'maximized', u1]);
  assert.strictEqual(JSON.parse(await k.run(['clients', '-j']))[0].fullscreen, 1);
  assert.strictEqual(await k.run(['dispatch', 'hl.dsp.focus({ window = "address:0xdead" })']), 'window not found');
});

test('zoom.js works unchanged on an emulated desktop (X11): jump maximizes, back undoes it', async () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const { crearZoom } = require('../main/zoom');
  let activa = '0x2';
  const f = falso((exe, a) => {
    if (exe === 'wmctrl' && a[0] === '-lpx') return '0x00000001  0 10 paddock-terminal-dashboard.paddock-terminal-dashboard  h Paddock\n0x00000002  0 20 kitty.kitty  h claude\n';
    if (exe === 'wmctrl' && a[0] === '-d') return '0  * DG\n';
    if (exe === 'wmctrl' && a[1] === '-a') activa = a[2];
    if (exe === 'xprop') return `window id # ${activa}`;
    return '';
  });
  const x = E.crearEscritorio({ env: { XDG_SESSION_TYPE: 'x11', DISPLAY: ':0' }, buscar: buscarTodos, ejecutar: f.ejecutar, plataforma: 'linux' });
  const archivo = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'esc-')), 'z.json');
  const z = crearZoom({ hypr: x, archivoEstado: archivo, clasePanel: 'paddock-terminal-dashboard' });
  await z.ir('0x2');
  assert.ok(f.llamadas.some((l) => l.join(' ') === 'wmctrl -i -r 0x2 -b add,maximized_vert,maximized_horz'));
  assert.deepStrictEqual(await z.volver(), { panel: true });
  assert.ok(f.llamadas.some((l) => l.join(' ') === 'wmctrl -i -r 0x2 -b remove,maximized_vert,maximized_horz'));
  assert.strictEqual(activa, '0x1');
});
