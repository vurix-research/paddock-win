// T13 checks for prueba/captura.js (headless): every terminal window is a card (Shell cards: title, folder, workspace; none next to a Claude
// session; gone with the window), cards of one folder sit together, a click jumps and a drag moves, the apps are an icon dock (lit / dim,
// workspace badge) and the bar says it is an answer when a console needs you. Hyprland is a fake in memory (no real window moves).
// Writes prueba/t13-*.png. The zoom state file of the real runtime dir is saved and put back (a jump writes it).
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

function hyprFalso(clientes) {
  const e = { clientes, activa: null, ws: '2', log: [], disponible: true };
  const buscar = (a) => e.clientes.find((c) => c.address === a);
  e.run = async (args) => {
    if (args[0] === 'clients') return JSON.stringify(e.clientes);
    if (args[0] === 'activewindow') return JSON.stringify(e.activa ? { address: e.activa } : {});
    if (args[0] === 'activeworkspace') return JSON.stringify({ id: Number(e.ws), name: e.ws });
    if (args[0] === 'dispatch') {
      e.log.push(args[1]);
      let m;
      if ((m = /^hl\.dsp\.focus\(\{ window = "address:(0x[0-9a-f]+)" \}\)$/.exec(args[1]))) { const c = buscar(m[1]); if (!c) return 'error'; e.activa = c.address; e.ws = c.workspace.name; return 'ok'; }
      if ((m = /^hl\.dsp\.window\.fullscreen\(\{ window = "address:(0x[0-9a-f]+)", mode = "maximized", action = "(set|unset)" \}\)$/.exec(args[1]))) { const c = buscar(m[1]); if (!c) return 'error'; c.fullscreen = m[2] === 'set' ? 1 : 0; return 'ok'; }
    }
    return 'error';
  };
  return e;
}
const aparte = (cmd) => new Promise((ok, mal) => execFile('sh', ['-c', `${cmd} >/dev/null 2>&1 </dev/null & echo $!`], (e, so) => (e ? mal(e) : ok(Number(String(so).trim())))));
const inicioDe = (pid) => { const t = fs.readFileSync(`/proc/${pid}/stat`, 'utf8'); return t.slice(t.lastIndexOf(')') + 1).trim().split(/\s+/)[19]; };

async function t13({ win, js, datos, RAIZ, guardar, hasta, espera }) {
  const comprobar = (cond, msj) => { if (!cond) throw new Error(msj); console.log('  ok ·', msj); };
  const main = require(path.join(RAIZ, 'main/index.js'));
  const { archivoEstadoPorDefecto } = require(path.join(RAIZ, 'main/zoom.js'));
  const zoomArchivo = archivoEstadoPorDefecto(), zoomAntes = (() => { try { return fs.readFileSync(zoomArchivo); } catch { return null; } })();
  console.log('T13:');
  await js('__paddock.cerrarTodo()'); await espera(400);   // (the consoles of the earlier parts stay: the cards are placed around them)
  const raton = (type, x, y, extra = {}) => win.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, ...extra });

  // two "shells" (a `sh` whose child sleeps in /usr: the card reads the child's folder), one with a Claude session, a browser and a hidden app
  const shellPids = [await aparte("sh -c 'cd /usr; sleep 3600; true'"), await aparte("sh -c 'cd /usr; sleep 3600; true'")];
  const claudePid = await aparte('sleep 3600');
  process.on('exit', () => { for (const p of [...shellPids, claudePid]) { try { process.kill(p, 'SIGKILL'); } catch {} } });
  const w = (address, clase, pid, ws, extra = {}) => ({ address, class: clase, initialClass: clase, title: extra.title || clase, pid, workspace: { id: ws, name: String(ws) }, fullscreen: 0, mapped: true, ...extra });
  const clientes = [
    w('0x13a001', 'Alacritty', shellPids[0], 1, { title: 'zsh — usr' }), w('0x13a002', 'kitty', shellPids[1], 1, { title: 'fish — usr' }), w('0x13a003', 'Alacritty', claudePid, 1, { title: 'claude' }),
    w('0x13b001', 'vivaldi', 4242, 3, { title: 'Docs' }), w('0x13c001', 'chat-app', 4243, -98, { title: 'Chat', workspace: { id: -98, name: 'special:fondo' } }),
    w('0x77700b', 'paddock-terminal-dashboard', process.pid, 2),
    w('0x13d001', 'discord', 4244, 2, { title: 'Discord' }), w('0x13e001', 'org.gnome.Nautilus', 4245, 1, { title: 'Files' }), w('0x13e002', 'org.gnome.Nautilus', 4246, 4, { title: 'Downloads' }),
    w('0x13f001', 'mpv', 4247, -98, { title: 'video', workspace: { id: -98, name: 'special:fondo' } }),
  ];
  const hypr = hyprFalso(clientes); hypr.activa = '0x77700b'; hypr.ws = '2';
  main.ponerHypr(hypr); main.apps.iniciar();   // the dock poller only starts by itself when Hyprland is there at start-up
  const dirSes = path.join(process.env.PADDOCK_CLAUDE_DIR, 'sessions'); fs.mkdirSync(dirSes, { recursive: true });
  const escribirSesion = (extra) => fs.writeFileSync(path.join(dirSes, `${claudePid}.json`), JSON.stringify({ pid: claudePid, procStart: inicioDe(claudePid), sessionId: 't13-session', cwd: '/usr', name: 'billing', nameSource: 'user', kind: 'interactive', status: 'idle', statusUpdatedAt: Date.now(), ...extra }));
  escribirSesion({});

  const filas = () => js(`[...document.querySelectorAll('.consola.externa')].map((e) => { const r = e.getBoundingClientRect(); return { id: e.dataset.externa, tipo: e.dataset.tipo, chip: e.querySelector('.chip').textContent, titulo: (e.querySelector('.sh-titulo') || {}).textContent || '', carpeta: (e.querySelector('.sh-carpeta') || {}).textContent || '', ws: e.querySelector('.ext-ws').textContent, ro: !e.querySelector('.ext-ro').hidden, x: r.left, y: r.top, w: r.width, h: r.height }; })`);
  await hasta(async () => (await filas()).filter((x) => x.tipo !== "app").length === 3 && (await filas()).some((x) => x.tipo === "app"), 12000);
  await js('__paddock.encuadrarTodo()'); await js('document.activeElement && document.activeElement.blur()'); await espera(900);
  // framing: no card ends up under the dock or the order bar (as the window shows at start-up)
  const tapadas = await js(`(() => { const r = (s) => { const e = document.querySelector(s); if (!e || e.hidden || !e.getClientRects().length) return null; return e.getBoundingClientRect(); };
    const obs = ['.dock-apps', '.barra-orden', '.barra'].map(r).filter(Boolean), cruza = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    return [...document.querySelectorAll('#mundo .consola')].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect()).filter((c) => obs.some((o) => cruza(c, o))).length; })()`);
  comprobar(tapadas === 0, 'framing: no card sits under the dock, the order bar or the top bar');
  await guardar(win, 't13-encuadre.png');
  let f = await filas();
  const shells = f.filter((x) => x.tipo === 'shell'), agentes = f.filter((x) => x.tipo === 'claude');
  comprobar(shells.length === 2 && agentes.length === 1, 'two terminal windows with no agent are Shell cards; the window with a Claude session has its agent card only (no duplicate)');
  comprobar(shells.every((s) => s.chip.includes('Shell') && s.carpeta === '/usr' && s.ws === 'WS 1' && !s.ro), `Shell cards show the label, the folder of the shell (${shells[0].carpeta}) and the workspace (${shells[0].ws})`);
  comprobar(shells[0].titulo === 'zsh — usr' || shells[1].titulo === 'zsh — usr', 'the window title is on the card');
  const centro = (x) => ({ x: x.x + x.w / 2, y: x.y + x.h / 2 });
  const lejos = (a, b) => Math.hypot(centro(a).x - centro(b).x, centro(a).y - centro(b).y);
  const solapan = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  comprobar(f.every((a, i) => f.every((b, j) => j <= i || !solapan(a, b))), 'no card overlaps another');
  comprobar(lejos(shells[0], shells[1]) < 1.5 * Math.max(shells[0].w, shells[0].h) * 1.4 && Math.min(lejos(shells[0], agentes[0]), lejos(shells[1], agentes[0])) < lejos(shells[0], shells[1]) + 400, 'cards of the same folder (/usr) sit together');

  // ---- the dock
  const dock = await js(`[...document.querySelectorAll('#dock-apps .dock-ico')].map((b) => ({ id: b.dataset.app, estado: b.dataset.estado, on: b.classList.contains('on'), ins: (b.querySelector('.dock-ins') || {}).hidden === false ? b.querySelector('.dock-ins').textContent : '', img: !b.querySelector('.dock-img').hidden, titulo: b.title }))`);
  comprobar(dock.length === 7 && dock.map((d) => d.id).join() === 'vivaldi,google-chrome,spotify,topbar,discord,auto-mpv,auto-org-gnome-nautilus', 'the dock has the favorites (Chat App is a board block now) plus the automatic ones (mpv, Files), no terminals and no Paddock itself');
  comprobar(dock[0].on && dock[0].ins === '3' && !dock[2].on && !dock[1].on, 'Vivaldi lit with badge 3, Chrome and Spotify dim');
  comprobar(dock[4].on && dock[4].ins === '2' && dock[6].on && dock[5].on && dock[5].ins === 'hidden', 'Discord lit on workspace 2, Files lit, mpv hidden in a scratchpad');
  // ---- T15: Chat App is a block on the board, like an agent
  const bloque = await js(`(() => { const c = document.querySelector('.consola.externa[data-tipo="app"]'); return c && { id: c.dataset.externa, nombre: c.querySelector('.nombre').textContent, chip: c.querySelector('.chip').textContent, pie: (c.querySelector('.app-pie') || {}).textContent || '' }; })()`);
  comprobar(bloque && bloque.id === 'ap-chat-app' && bloque.nombre === 'Chat App' && bloque.chip.includes('App') && bloque.pie.includes('Hidden'), `Chat App has its own block on the board (${JSON.stringify(bloque)})`);
  comprobar((await js(`document.querySelector('#dock-apps .dock-n:not([hidden])').textContent`)) === '2' && (await js(`!!document.querySelector('#dock-apps .dock-ico.auto') && !document.querySelector('#dock-apps .dock-sep')`)), 'Files shows its window count (2) and automatic apps carry the .auto style (no separator)');
  comprobar(await js(`(() => { const d = document.querySelector('#dock-apps').getBoundingClientRect(); return [...document.querySelectorAll('.barra-orden, .zoom, .riel')].every((e) => { const r = e.getBoundingClientRect(); return !r.width || r.right <= d.left || r.left >= d.right || r.bottom <= d.top || r.top >= d.bottom; }); })()`), 'the dock does not cover the command bar, the zoom controls or the left rail');
  comprobar((await js(`document.querySelector('#dock-apps').getBoundingClientRect().bottom`)) > 900, 'the dock sits on the bottom edge of the board');
  const badges = await js(`[...document.querySelectorAll('.dock-ico')].map((b) => { const r = (s) => { const e = b.querySelector(s); return e && !e.hidden ? e.getBoundingClientRect() : null; };
    const n = r('.dock-n'), i = r('.dock-ins'); return n && i ? Math.max(0, Math.min(n.right, i.right) - Math.max(n.left, i.left)) * (n.top < i.bottom && i.top < n.bottom ? 1 : 0) : 0; })`);
  console.log('    dock badge overlaps (px):', JSON.stringify(badges));
  comprobar(badges.every((x) => x === 0), 'dock: the window count and the workspace badge never overlap');
  await guardar(win, 't13-dock-shells.png');

  // ---- a click jumps, a drag moves (real mouse)
  const abajo = hypr.log.length;
  const cab = async (id) => js(`(() => { const s = document.querySelector('[data-externa="${id}"] .cab .sub'), r = (s.getClientRects().length ? s : s.closest('.cab')).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  const caja = async (id) => (await filas()).find((x) => x.id === id);
  const s0 = shells[0].id, antes = await caja(s0), p = await cab(s0);
  raton('mouseDown', p.x, p.y); await espera(50); raton('mouseMove', p.x + 2, p.y + 1, { modifiers: ['leftButtonDown'] }); await espera(30); raton('mouseUp', p.x + 2, p.y + 1); await espera(900);
  const tras = await caja(s0);
  comprobar(Math.abs(tras.x - antes.x) < 1 && Math.abs(tras.y - antes.y) < 1, 'a click (2 px) does not move the card');
  comprobar(hypr.log.slice(abajo).some((l) => l.includes(`address:${antes.id.replace('sh-', '')}`)), 'a click jumps to the real terminal (focus sent for that window)');
  const logTrasClic = hypr.log.length;
  const p2 = await cab(s0);
  raton('mouseDown', p2.x, p2.y); await espera(50);
  for (let k = 1; k <= 8; k++) { raton('mouseMove', p2.x + 12 * k, p2.y + 6 * k, { modifiers: ['leftButtonDown'] }); await espera(25); }
  raton('mouseUp', p2.x + 96, p2.y + 48); await espera(600);
  const movida = await caja(s0);
  comprobar(Math.abs(movida.x - tras.x - 96) < 4 && Math.abs(movida.y - tras.y - 48) < 4, `a drag moves the card (${Math.round(movida.x - tras.x)}, ${Math.round(movida.y - tras.y)} px)`);
  comprobar(hypr.log.length === logTrasClic, 'a drag does not jump');
  const guardado = await js('__paddock.t8.guardado()');
  comprobar(!guardado.some((g) => g.id === s0), 'a moved Shell card (sh-* id) is not saved: those ids are ephemeral and would pile up');

  // ---- the bar says it is an answer
  escribirSesion({ status: 'waiting', waitingFor: 'a question' });
  await hasta(async () => (await js(`document.querySelector('[data-externa="t13-session"]').dataset.estado`)) === 'necesita', 8000);
  const nombre = await js(`document.querySelector('[data-externa="t13-session"] .cab .nombre').textContent`);
  await js(`__paddock.barraEscribir('@${nombre} 2')`); await espera(400);
  comprobar(await js(`!document.querySelector('.pista-respuesta').hidden`), 'bar: a hint appears when the mentioned console needs you');
  comprobar((await js(`document.querySelector('.pista-respuesta').textContent`)).includes('It is asking you something — your text goes as the answer'), 'the hint says the text goes as the answer');
  await guardar(win, 't13-pista.png');
  await js(`__paddock.barraEscribir('')`); await espera(200);
  comprobar(await js(`document.querySelector('.pista-respuesta').hidden`), 'the hint goes away with the text');

  // ---- cards disappear when their window closes
  hypr.clientes.splice(hypr.clientes.findIndex((c) => c.address === '0x13a002'), 1);
  await hasta(async () => (await filas()).filter((x) => x.tipo === 'shell').length === 1, 9000);
  comprobar(true, 'closing a terminal window removes its Shell card');

  // ---- right-click on a dock icon › "Show on the board": an app the dock found by itself (mpv) becomes a live block; right-click the block › back
  const rDock = (id) => js(`(() => { const b = document.querySelector('.dock-ico[data-app="${id}"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  const derecho = async (p) => { raton('mouseDown', p.x, p.y, { button: 'right' }); await espera(40); raton('mouseUp', p.x, p.y, { button: 'right' });
    win.webContents.sendInputEvent({ type: 'contextMenu', x: Math.round(p.x), y: Math.round(p.y) }); await espera(300); };
  const pDock = await rDock('auto-mpv');
  comprobar(!!pDock, 'mpv is an automatic dock icon');
  await derecho(pDock);
  comprobar(await js(`!!document.querySelector('.menu-app')`), 'right-click on a dock icon opens its menu');
  comprobar((await js(`document.querySelector('.menu-app').textContent`)).includes('Show on the board'), 'the menu offers "Show on the board"');
  await guardar(win, 't13-menu-app.png');
  await js(`document.querySelector('.menu-app .fila').click()`);
  await hasta(async () => (await filas()).some((x) => x.tipo === 'app' && /mpv/i.test(x.chip + x.id)), 9000);
  comprobar(true, 'the app is a live block on the board now');
  await hasta(async () => !(await rDock('auto-mpv')), 6000);
  comprobar(true, 'and it left the dock');
  const bloqueMpv = (await filas()).find((x) => x.tipo === "app" && /mpv/i.test(x.id));
  await derecho({ x: bloqueMpv.x + bloqueMpv.w / 2, y: bloqueMpv.y + bloqueMpv.h / 2 });
  comprobar((await js(`(document.querySelector('.menu-app') || {}).textContent || ''`)).includes('Back to the dock'), 'right-click on the block offers "Back to the dock"');
  await js(`document.querySelector('.menu-app .fila').click()`);
  await hasta(async () => !(await filas()).some((x) => x.tipo === 'app' && /mpv/i.test(x.id)), 9000);
  comprobar(true, 'back in the dock: the block is gone');

  // cleanup
  for (const p of [...shellPids, claudePid]) { try { process.kill(p, 'SIGKILL'); } catch {} }
  fs.rmSync(dirSes, { recursive: true, force: true });
  main.apps.parar(); main.ponerHypr({ disponible: false, run: async () => { throw new Error('off'); } });
  await hasta(async () => (await js('__paddock.t8.externas().length')) === 0, 8000);
  try { if (zoomAntes) fs.writeFileSync(zoomArchivo, zoomAntes); else fs.rmSync(zoomArchivo, { force: true }); } catch {}
  await js('__paddock.encuadrarTodo()');
}
module.exports = { t13 };
