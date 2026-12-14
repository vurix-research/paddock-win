// Window control on any Linux desktop, behind the same `hypr` shape the rest of the app already uses:
//   { disponible, nombre, motivo, run(args) → Promise<stdout> }  with args = ['clients','-j'] | ['activeworkspace','-j'] |
//   ['activewindow','-j'] | ['dispatch', '<Lua dispatcher line>'].
// Backends:
//   hyprland  hyprctl. Speaks the new Lua dispatchers; if this Hyprland rejects them, the classic ones (focuswindow, movetoworkspacesilent...)
//             are tried and the dialect that worked is remembered.
//   sway      swaymsg (Sway and other i3-IPC compositors).
//   kde       kdotool (KDE Plasma 6 on Wayland). Found in PATH or next to the app (bin/kdotool, shipped in the packages).
//   x11       wmctrl (+ xprop) on any X11 session: Linux Mint Cinnamon/MATE/Xfce, KDE or GNOME on X11...
// GNOME on Wayland lets no app list or focus other windows: nothing to do there; the board and its own consoles still work.
// For sway/kde/x11 the answers are shaped like `hyprctl clients -j` and the Lua lines are translated, so zoom.js, apps.js,
// externas.js and terminales.js need no changes. Never runs a shell: execFile with array arguments.
const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');

const MINIMIZADO = 'special:paddock-min';   // same name apps.js uses for "minimized"
const DIR = '(0x[0-9a-f]+)';
const PATRONES = [
  ['foco', new RegExp(`^hl\\.dsp\\.focus\\(\\{ window = "address:${DIR}" \\}\\)$`), (m) => ({ dir: m[1] })],
  ['espacio', /^hl\.dsp\.focus\(\{ workspace = (\d+) \}\)$/, (m) => ({ ws: m[1] })],
  ['maximizar', new RegExp(`^hl\\.dsp\\.window\\.fullscreen\\(\\{ window = "address:${DIR}", mode = "maximized", action = "(set|unset)" \\}\\)$`), (m) => ({ dir: m[1], poner: m[2] === 'set' })],
  ['mover', new RegExp(`^hl\\.dsp\\.window\\.move\\(\\{ workspace = "([A-Za-z0-9_:.-]{1,60})", window = "address:${DIR}", follow = false \\}\\)$`), (m) => ({ ws: m[1], dir: m[2] })],
  ['cerrar', new RegExp(`^hl\\.dsp\\.window\\.close\\(\\{ window = "address:${DIR}" \\}\\)$`), (m) => ({ dir: m[1] })],
  ['ejecutar', /^hl\.dsp\.exec_cmd\(\[==\[([\s\S]*)\]==\], \{ workspace = '(\d+) silent' \}\)$/, (m) => ({ linea: m[1], ws: m[2] })],
];
// '<Lua dispatcher line>' → { op, ...} or null (a line this file does not know).
function leerLua(lua) {
  const s = String(lua || '');
  for (const [op, re, f] of PATRONES) { const m = re.exec(s); if (m) return { op, ...f(m) }; }
  return null;
}

// Full path of a command in PATH (plus the usual user folders), or null.
function buscarEnPath(cmd, env = process.env) {
  const home = env.HOME || require('os').homedir();
  const dirs = [...String(env.PATH || '').split(':'), path.join(home, '.local/bin'), path.join(home, '.cargo/bin'), '/usr/local/bin', '/usr/bin', '/bin'];
  for (const d of dirs) {
    if (!d) continue;
    const f = path.join(d, cmd);
    try { if (fs.statSync(f).isFile()) { fs.accessSync(f, fs.constants.X_OK); return f; } } catch {}
  }
  return null;
}

// Which desktop is this? Pure: reads only env and the `buscar` answers. → { nombre, exe?, motivo? }
function detectar({ env = process.env, buscar = (c) => buscarEnPath(c, env), kdotoolPropio = null, plataforma = process.platform } = {}) {
  if (plataforma === 'win32') return { nombre: 'windows' };
  if (plataforma !== 'linux') return { nombre: 'ninguno', motivo: 'Jumping to windows is only available on Linux and Windows.' };
  if (env.HYPRLAND_INSTANCE_SIGNATURE) return { nombre: 'hyprland', exe: buscar('hyprctl') || 'hyprctl' };
  if (env.SWAYSOCK || env.I3SOCK) {
    const exe = buscar('swaymsg') || buscar('i3-msg');
    if (exe) return { nombre: 'sway', exe };
  }
  const sesion = String(env.XDG_SESSION_TYPE || '').toLowerCase();
  const escritorio = String(env.XDG_CURRENT_DESKTOP || env.DESKTOP_SESSION || '').toLowerCase();
  const wayland = sesion === 'wayland' || (!sesion && !!env.WAYLAND_DISPLAY);
  if (wayland && (/kde|plasma/.test(escritorio) || env.KDE_SESSION_VERSION)) {
    if (String(env.KDE_SESSION_VERSION || '6') !== '6') return { nombre: 'ninguno', motivo: 'Jumping to windows on KDE Wayland needs Plasma 6.' };
    const exe = buscar('kdotool') || (kdotoolPropio && fs.existsSync(kdotoolPropio) ? kdotoolPropio : null);
    return exe ? { nombre: 'kde', exe } : { nombre: 'ninguno', motivo: 'Jumping to windows on KDE Wayland needs kdotool (it ships with the Paddock packages, or install it from your distro or github.com/jinliu/kdotool).' };
  }
  if (!wayland && (sesion === 'x11' || env.DISPLAY)) {
    const exe = buscar('wmctrl');
    return exe ? { nombre: 'x11', exe, xprop: buscar('xprop'), xdotool: buscar('xdotool') } : { nombre: 'ninguno', motivo: 'Jumping to windows on X11 needs wmctrl (sudo apt install wmctrl · sudo dnf install wmctrl · sudo pacman -S wmctrl).' };
  }
  if (wayland && /gnome|ubuntu|pop|cosmic|budgie/.test(escritorio)) return { nombre: 'ninguno', motivo: 'GNOME on Wayland does not let apps focus other windows. The board and its own consoles work fully; to jump to outside terminals, log in with an X11 session or use KDE, Sway or Hyprland.' };
  return { nombre: 'ninguno', motivo: 'This desktop does not let Paddock focus other windows (supported: Hyprland, Sway, KDE Plasma 6, any X11 session).' };
}

const correrCon = (ejecutar) => (exe, args, opc = {}) => new Promise((ok, mal) => {
  ejecutar(exe, args, { timeout: 4000, maxBuffer: 8 * 1024 * 1024, encoding: 'utf8', ...opc }, (err, so) => (err ? mal(err) : ok(String(so || '').trim())));
});
const lanzarLinea = (linea) => new Promise((ok) => {
  let h; try { h = process.platform === 'win32' ? spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${linea}"`], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true, windowsHide: true }) : spawn('sh', ['-c', linea], { detached: true, stdio: 'ignore' }); } catch (e) { return ok(String((e && e.message) || e)); }
  h.once('error', (e) => ok(String((e && e.message) || e)));
  h.once('spawn', () => { h.unref(); ok('ok'); });
});

// ---------- Hyprland: Lua first, classic as fallback ----------
const normalizarHypr = (c) => (c && typeof c.fullscreen === 'boolean' ? { ...c, fullscreen: c.fullscreen ? (c.fullscreenMode === 1 ? 1 : 2) : 0 } : c);
function crearHyprland({ exe = 'hyprctl', correr }) {
  let dialecto = null;   // null (unknown) | 'lua' | 'clasico'
  const hypr = (args) => correr(exe, args);
  const despachar = (...a) => hypr(['dispatch', ...a]).catch((e) => String((e && e.message) || e));
  async function clasico(p) {
    if (p.op === 'foco') return despachar('focuswindow', `address:${p.dir}`);
    if (p.op === 'espacio') return despachar('workspace', p.ws);
    if (p.op === 'mover') return despachar('movetoworkspacesilent', `${p.ws},address:${p.dir}`);
    if (p.op === 'cerrar') return despachar('closewindow', `address:${p.dir}`);
    if (p.op === 'ejecutar') return despachar('exec', `[workspace ${p.ws} silent] ${p.linea}`);
    if (p.op === 'maximizar') {   // classic `fullscreen 1` toggles maximize on the focused window: focus it, toggle only when needed
      const w = (JSON.parse((await hypr(['clients', '-j'])) || '[]').map(normalizarHypr)).find((c) => c.address === p.dir);
      if (!w) return 'window not found';
      if ((w.fullscreen === 1) === p.poner) return 'ok';
      const r = await despachar('focuswindow', `address:${p.dir}`);
      return r === 'ok' ? despachar('fullscreen', '1') : r;
    }
    return 'unknown dispatcher';
  }
  return {
    async run(args) {
      if (!(Array.isArray(args) && args[0] === 'dispatch' && args.length === 2)) {
        const so = await hypr(args);
        if (args[0] === 'clients' && dialecto === 'clasico') { try { return JSON.stringify(JSON.parse(so).map(normalizarHypr)); } catch { return so; } }
        return so;
      }
      const p = leerLua(args[1]);
      if (dialecto !== 'clasico') {
        const r = await despachar(args[1]);
        if (r === 'ok') { dialecto = 'lua'; return r; }
        if (dialecto === 'lua' || !p) return r;
      }
      const r2 = await clasico(p);
      if (r2 === 'ok') dialecto = 'clasico';
      return r2;
    },
    dialecto: () => dialecto,
  };
}

// ---------- shared emulation for sway / kde / x11 ----------
// b = { clientes() → [client], espacioActivo() → { id, name }, ventanaActiva() → address | '', foco(dir), espacio(ws), maximizar(dir, poner),
//       minimizar(dir), restaurar(dir, ws), mover(dir, ws), cerrar(dir), maximizadoReal? }  Every action → Promise<'ok' | error text>.
function emular(b) {
  const puestos = new Set();   // windows Paddock maximized (for backends that cannot read the maximize state back)
  const minimizadas = new Set();
  const conEstado = (c) => ({
    mapped: true, initialClass: c.class, initialTitle: c.title, ...c,
    fullscreen: b.maximizadoReal ? (c.fullscreen || 0) : (puestos.has(c.address) ? 1 : 0),
    ...(minimizadas.has(c.address) ? { workspace: { id: -99, name: MINIMIZADO } } : {}),
  });
  const seguro = (p) => Promise.resolve().then(p).catch((e) => String((e && e.message) || e));
  return {
    async run(args) {
      const [cmd, x] = Array.isArray(args) ? args : [];
      if (cmd === 'clients') {
        const l = await b.clientes();
        const vivas = new Set(l.map((c) => c.address));
        for (const s of [puestos, minimizadas]) for (const d of s) if (!vivas.has(d)) s.delete(d);
        return JSON.stringify(l.map(conEstado));
      }
      if (cmd === 'activeworkspace') return JSON.stringify(await b.espacioActivo());
      if (cmd === 'activewindow') { const a = await b.ventanaActiva(); return JSON.stringify(a ? { address: a } : {}); }
      if (cmd !== 'dispatch') throw new Error(`unsupported: ${cmd}`);
      const p = leerLua(x);
      if (!p) return 'unknown dispatcher';
      if (p.op === 'foco') return seguro(async () => { const r = await b.foco(p.dir); if (r === 'ok') minimizadas.delete(p.dir); return r; });
      if (p.op === 'espacio') return seguro(() => b.espacio(p.ws));
      if (p.op === 'cerrar') return seguro(() => b.cerrar(p.dir));
      if (p.op === 'ejecutar') return lanzarLinea(p.linea);
      if (p.op === 'maximizar') return seguro(async () => { const r = await b.maximizar(p.dir, p.poner); if (r === 'ok') { if (p.poner) puestos.add(p.dir); else puestos.delete(p.dir); } return r; });
      if (p.op === 'mover') {
        if (p.ws === MINIMIZADO) return seguro(async () => { const r = await b.minimizar(p.dir); if (r === 'ok') minimizadas.add(p.dir); return r; });
        if (minimizadas.has(p.dir)) return seguro(async () => { const r = await b.restaurar(p.dir, p.ws); if (r === 'ok') minimizadas.delete(p.dir); return r; });
        return seguro(() => b.mover(p.dir, p.ws));
      }
      return 'unknown dispatcher';
    },
  };
}

// ---------- Sway (i3 IPC) ----------
const hex = (n) => '0x' + Number(n).toString(16);
function hojasSway(arbol) {
  const r = [];
  const andar = (n, ws) => {
    if (!n || typeof n !== 'object') return;
    if (n.type === 'workspace') ws = { id: Number.isInteger(n.num) && n.num >= 0 ? n.num : -1, name: n.name === '__i3_scratch' ? MINIMIZADO : String(n.name || '') };
    const hijos = [...(n.nodes || []), ...(n.floating_nodes || [])];
    if ((n.type === 'con' || n.type === 'floating_con') && !hijos.length && (n.pid || n.window)) r.push({ n, ws });
    for (const h of hijos) andar(h, ws);
  };
  andar(arbol, null);
  return r;
}
function backendSway({ exe, correr }) {
  const msg = (tipo, extra = []) => correr(exe, ['-t', tipo, ...extra]);
  const orden = async (texto) => {
    try { const r = JSON.parse((await msg('command', [texto])) || '[]'); return Array.isArray(r) && r.every((x) => x && x.success) ? 'ok' : String((r.find((x) => !x.success) || {}).error || 'failed'); }
    catch (e) { return String((e && e.message) || e); }
  };
  const idDe = (dir) => parseInt(dir, 16);
  const arbol = async () => JSON.parse((await msg('get_tree')) || '{}');
  return {
    maximizadoReal: true,
    async clientes() {
      return hojasSway(await arbol()).map(({ n, ws }) => {
        const clase = String(n.app_id || (n.window_properties && n.window_properties.class) || '');
        return { address: hex(n.id), pid: n.pid, class: clase, initialClass: clase, title: String(n.name || ''), workspace: ws || { id: -1, name: '' }, fullscreen: n.fullscreen_mode ? 1 : 0 };
      });
    },
    async espacioActivo() { const w = (JSON.parse((await msg('get_workspaces')) || '[]')).find((x) => x.focused) || {}; return { id: w.num, name: String(w.name || '') }; },
    async ventanaActiva() { const h = hojasSway(await arbol()).find(({ n }) => n.focused); return h ? hex(h.n.id) : ''; },
    foco: (dir) => orden(`[con_id=${idDe(dir)}] focus`),
    espacio: (ws) => orden(`workspace number ${Number(ws)}`),
    maximizar: (dir, poner) => orden(`[con_id=${idDe(dir)}] fullscreen ${poner ? 'enable' : 'disable'}`),
    minimizar: (dir) => orden(`[con_id=${idDe(dir)}] move scratchpad`),
    restaurar: (dir, ws) => orden(`[con_id=${idDe(dir)}] move container to workspace "${ws}"; [con_id=${idDe(dir)}] floating disable`),
    mover: (dir, ws) => orden(ws === MINIMIZADO ? `[con_id=${idDe(dir)}] move scratchpad` : `[con_id=${idDe(dir)}] move container to workspace "${ws}"`),
    cerrar: (dir) => orden(`[con_id=${idDe(dir)}] kill`),
  };
}

// ---------- X11 (wmctrl) ----------
const dirX = (s) => { const n = parseInt(String(s), 16); return Number.isFinite(n) && n > 0 ? hex(n) : null; };
// `wmctrl -lpx` → [{ address, pid, class, title, workspace }]
function leerWmctrl(texto) {
  const r = [];
  for (const l of String(texto || '').split('\n')) {
    const m = /^(0x[0-9a-fA-F]+)\s+(-?\d+)\s+(\d+)\s+(\S+)\s+\S+\s?(.*)$/.exec(l);
    if (!m) continue;
    const address = dirX(m[1]);
    const partes = m[4].split('.');
    const clase = partes.length > 1 ? partes.slice(1).join('.') : partes[0];
    const desk = Number(m[2]);
    if (address) r.push({ address, pid: Number(m[3]) || 0, class: clase, initialClass: partes[0], title: m[5] || '', workspace: desk >= 0 ? { id: desk + 1, name: String(desk + 1) } : { id: -1, name: 'sticky' } });
  }
  return r;
}
function backendX11({ exe, xprop, xdotool, correr }) {
  const wm = (args) => correr(exe, args).then(() => 'ok', (e) => String((e && e.message) || e));
  let ultimoFoco = '';
  return {
    clientes: async () => leerWmctrl(await correr(exe, ['-lpx'])),
    async espacioActivo() {
      const l = String(await correr(exe, ['-d'])).split('\n').find((x) => /^\d+\s+\*/.test(x));
      const n = l ? Number(l.split(/\s+/)[0]) + 1 : 1;
      return { id: n, name: String(n) };
    },
    async ventanaActiva() {
      if (!xprop) return ultimoFoco;
      try { const m = /(0x[0-9a-f]+)/i.exec(await correr(xprop, ['-root', '_NET_ACTIVE_WINDOW'])); return m ? dirX(m[1]) || '' : ''; } catch { return ultimoFoco; }
    },
    foco: async (dir) => { const r = await wm(['-i', '-a', dir]); if (r === 'ok') ultimoFoco = dir; return r; },
    espacio: (ws) => wm(['-s', String(Math.max(0, Number(ws) - 1))]),
    maximizar: (dir, poner) => wm(['-i', '-r', dir, '-b', `${poner ? 'add' : 'remove'},maximized_vert,maximized_horz`]),
    minimizar: (dir) => (xdotool ? correr(xdotool, ['windowminimize', String(parseInt(dir, 16))]).then(() => 'ok', (e) => String(e.message || e)) : wm(['-i', '-r', dir, '-b', 'add,hidden'])),
    restaurar: async (dir, ws) => { if (/^\d+$/.test(ws)) await wm(['-i', '-r', dir, '-t', String(Number(ws) - 1)]); return wm(['-i', '-a', dir]); },
    mover: (dir, ws) => (/^\d+$/.test(ws) ? wm(['-i', '-r', dir, '-t', String(Number(ws) - 1)]) : Promise.resolve('ok')),
    cerrar: (dir) => wm(['-i', '-c', dir]),
  };
}

// ---------- Windows (user32 through main/windows-ayudante.js) ----------
// One desktop ("1"). The class of a window is the name of its process (WindowsTerminal, cmd, pwsh...), lower case.
function backendWindows({ ayudante = require('./windows-ayudante').ayudante(), procesos = () => require('./windows-ayudante').procesos() } = {}) {
  const h = (dir) => String(dir).replace(/^0x/, '');
  const orden = (o) => ayudante.pedir(o).then((r) => (/^True$/i.test(String(r).trim()) ? 'ok' : String(r).trim() || 'failed'), (e) => String((e && e.message) || e));
  return {
    maximizadoReal: true,
    async clientes() {
      const ps = procesos();
      return require('./windows-ayudante').leerVentanas(await ayudante.pedir('L')).map((v) => {
        const clase = ((ps.get(v.pid) || {}).nombre || '').toLowerCase();
        return { address: v.address, pid: v.pid, class: clase, initialClass: clase, title: v.title, workspace: { id: 1, name: '1' }, fullscreen: v.maximizada ? 1 : 0 };
      });
    },
    espacioActivo: async () => ({ id: 1, name: '1' }),
    async ventanaActiva() { try { const r = String(await ayudante.pedir('A')).trim(); return /^[0-9a-f]+$/.test(r) && r !== '0' ? '0x' + r : ''; } catch { return ''; } },
    foco: (dir) => orden(`F ${h(dir)}`),
    espacio: async () => 'ok',
    maximizar: (dir, poner) => orden(`X ${h(dir)} ${poner ? 1 : 0}`),
    minimizar: (dir) => orden(`N ${h(dir)}`),
    restaurar: (dir) => orden(`F ${h(dir)}`),
    mover: async () => 'ok',
    cerrar: (dir) => orden(`C ${h(dir)}`),
  };
}

// ---------- KDE Plasma 6 on Wayland (kdotool) ----------
// One kdotool call lists every window: ids, then pids, then classes, then titles (each action prints one line per window of the stack).
function backendKde({ exe, correr }) {
  const porId = new Map(), porDir = new Map();   // kdotool ids are UUIDs: they get a stable fake hex address
  let siguiente = 0x10000;
  const dirDe = (uuid) => { if (!porId.has(uuid)) { const d = hex(siguiente++); porId.set(uuid, d); porDir.set(d, uuid); } return porId.get(uuid); };
  const uuidDe = (dir) => porDir.get(dir);
  const kdo = (args) => correr(exe, args, { timeout: 6000 });
  const accion = async (dir, args) => {
    const u = uuidDe(dir);
    if (!u) return 'window not found';
    try { await kdo([...args.map((a) => (a === '%W' ? u : a))]); return 'ok'; } catch (e) { return String((e && e.message) || e); }
  };
  return {
    async clientes() {
      const l = String(await kdo(['search', '.', 'getwindowid', '%@', 'getwindowpid', '%@', 'getwindowclassname', '%@', 'getwindowname', '%@'])).split('\n');
      if (l.length === 1 && !l[0]) return [];
      if (l.length % 4) return [];   // a title with a line break: skip this round rather than mix windows up
      const n = l.length / 4, r = [];
      for (let i = 0; i < n; i++) {
        const uuid = l[i].trim();
        if (!/^\{[0-9a-f-]{36}\}$/i.test(uuid)) continue;
        r.push({ address: dirDe(uuid), pid: Number(l[n + i]) || 0, class: String(l[2 * n + i] || ''), title: String(l[3 * n + i] || ''), workspace: { id: 1, name: '1' } });
      }
      return r;
    },
    async espacioActivo() { let n = 1; try { n = Number(await kdo(['get_desktop'])) || 1; } catch {} return { id: n, name: String(n) }; },
    async ventanaActiva() { try { const u = String(await kdo(['getactivewindow'])).trim(); return porId.get(u) || (u ? dirDe(u) : ''); } catch { return ''; } },
    foco: (dir) => accion(dir, ['windowactivate', '%W']),
    espacio: async (ws) => { try { await kdo(['set_desktop', String(ws)]); return 'ok'; } catch (e) { return String(e.message || e); } },
    maximizar: (dir, poner) => accion(dir, ['windowstate', poner ? '--add' : '--remove', 'maximized', '%W']),
    minimizar: (dir) => accion(dir, ['windowminimize', '%W']),
    restaurar: (dir) => accion(dir, ['windowactivate', '%W']),
    mover: (dir, ws) => (/^\d+$/.test(ws) ? accion(dir, ['set_desktop_for_window', '%W', ws]) : Promise.resolve('ok')),
    cerrar: (dir) => accion(dir, ['windowclose', '%W']),
  };
}

// → { disponible, nombre, motivo, run }
function crearEscritorio({ env = process.env, ejecutar = execFile, buscar, kdotoolPropio = path.join(__dirname, '..', 'bin', 'kdotool'), plataforma = process.platform } = {}) {
  const d = detectar({ env, ...(buscar ? { buscar } : {}), kdotoolPropio, plataforma });
  const correr = correrCon(ejecutar);
  let impl = null;
  if (d.nombre === 'hyprland') impl = crearHyprland({ exe: d.exe, correr });
  else if (d.nombre === 'sway') impl = emular(backendSway({ exe: d.exe, correr }));
  else if (d.nombre === 'x11') impl = emular(backendX11({ exe: d.exe, xprop: d.xprop, xdotool: d.xdotool, correr }));
  else if (d.nombre === 'kde') impl = emular(backendKde({ exe: d.exe, correr }));
  else if (d.nombre === 'windows') impl = emular(backendWindows());
  return {
    disponible: !!impl,
    nombre: d.nombre,
    motivo: d.motivo || '',
    run: impl ? (args) => impl.run(args) : async () => { throw new Error(d.motivo || 'No window control on this desktop.'); },
  };
}

// Error text for "this needs window control" (what the page shows).
const sinEscritorio = (hypr, accion = 'Jumping') => `${accion} needs window control: ${(hypr && hypr.motivo) || 'supported on Hyprland, Sway, KDE Plasma 6 and X11 sessions.'}`;

module.exports = { crearEscritorio, detectar, leerLua, leerWmctrl, hojasSway, crearHyprland, emular, backendSway, backendX11, backendKde, backendWindows, sinEscritorio, MINIMIZADO };
