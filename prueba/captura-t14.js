// T14 checks for prueba/captura.js (headless): worst-case data in the dock, the right-click menu and the app blocks (long, short, non-Latin
// and emoji names, huge window counts, long window titles, a menu opened at the screen edge), the "Now playing" card (demo song, a
// worst-case live stream, nothing playing) and the pill for a new card outside the view. The data enters where the real data does:
// ajustes.json `apps`, a fake Hyprland client list and a fake playerctl. Writes prueba/t14-*.png.
const path = require('path');
const { execFile } = require('child_process');
const aparte = (cmd) => new Promise((ok, mal) => execFile('sh', ['-c', `${cmd} >/dev/null 2>&1 </dev/null & echo $!`], (e, so) => (e ? mal(e) : ok(Number(String(so).trim())))));

const svg = (a, b) => 'data:image/svg+xml;base64,' + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/><circle cx="150" cy="150" r="70" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="10"/></svg>`).toString('base64');

function musicaFalsa() {
  const m = { modo: 'demo', acciones: [] };
  const DEMO = { id: 'spotify', nombre: 'spotify', app: 'Spotify', estado: 'Playing', titulo: 'Young Grasshopper', artista: 'Delivery Boys', album: 'Night Shift', tapa: 'demo-tapa', largo: 213.7, pos: 61.2 };
  const PEOR = { id: 'chromium.instance2581843', nombre: 'chromium', app: 'Chromium', estado: 'Paused', titulo: 'Symphony No. 9 in D minor, Op. 125 “Choral”: IV. Presto – Allegro assai – Andante maestoso (Live at the Royal Albert Hall, 2019 Remaster)',
    artista: 'Berliner Philharmoniker, Herbert von Karajan, Gundula Janowitz, Hilde Rössel-Majdan, Waldemar Kmentt, Walter Berry', album: '', tapa: '', largo: 0, pos: 4123.4 };
  m.estado = async () => (m.modo === 'nada' ? { ok: true, actual: null, otros: 0 } : m.modo === 'falta' ? { ok: false, falta: true } : { ok: true, actual: m.modo === 'peor' ? PEOR : DEMO, otros: 2 });
  m.accion = async (id, que) => { m.acciones.push([id, que]); return { ok: true }; };
  m.tapa = async (u) => (u === 'demo-tapa' ? svg('#E5484D', '#2A1B3D') : null);
  return m;
}

async function t14({ win, js, RAIZ, guardar, hasta, espera }) {
  const comprobar = (cond, msj) => { if (!cond) throw new Error(msj); console.log('  ok ·', msj); };
  const main = require(path.join(RAIZ, 'main/index.js'));
  console.log('T14:');
  const tecla0 = async (keyCode) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode }); await espera(60); };
  await js('__paddock.cerrarTodo()'); await espera(300);

  // ---------- worst-case apps (names at the 30-character limit, 2 letters, CJK, RTL, emoji) ----------
  const apps = [
    { id: 'notas', nombre: 'Bartholomew’s Research Notes', tipo: 'ventana', clases: ['obsidian'], abrir: 'obsidian', activa: true, bloque: true },
    { id: 'jo', nombre: 'Jo', tipo: 'ventana', clases: ['jo'], abrir: 'jo', activa: true },
    { id: 'wechat', nombre: '微信', tipo: 'ventana', clases: ['wechat'], abrir: 'wechat', activa: true },
    { id: 'musica', nombre: '🎵 Música en casa', tipo: 'ventana', clases: ['music'], abrir: 'music', activa: true },
    { id: 'telegram', nombre: 'تيليجرام', tipo: 'ventana', clases: ['telegramdesktop'], abrir: 'telegram-desktop', activa: true, bloque: true },
    { id: 'barra', nombre: 'Top Bar Shell', tipo: 'proceso', proceso: 'topbar', activa: true },
  ];
  await js(`window.paddock.ajustes.guardar({ apps: ${JSON.stringify(apps)} })`);
  const w = (address, clase, ws, title, extra = {}) => ({ address, class: clase, initialClass: clase, title, pid: 5000 + parseInt(address.slice(-3), 16), workspace: { id: ws, name: String(ws) }, fullscreen: 0, mapped: true, ...extra });
  const clientes = [
    w('0x77700b', 'paddock-terminal-dashboard', 2, 'Paddock', { pid: process.pid }),
    w('0x14a001', 'obsidian', 10, 'Q3 planning — bartholomew.fitzgerald@northwind-industries-holdings.example.com — Research Vault — Obsidian v1.7.7'),
    w('0x14a002', 'wechat', 3, '微信'),
    w('0x14a003', 'music', -98, 'Música', { workspace: { id: -98, name: 'special:fondo' } }),
    w('0x14a004', 'telegramdesktop', 1, '‏مرحبا بالعالم — Telegram (1,284)'),
  ];
  // automatic apps: long reverse-DNS classes, one with 120 windows, one with 2
  const autos = ['com.github.johnfactotum.Foliate', 'org.kde.dolphin', 'jetbrains-idea-ce', 'org.gnome.Calculator', 'thunderbird', 'com.obsproject.Studio', 'virt-manager', 'org.inkscape.Inkscape'];
  autos.forEach((c, i) => clientes.push(w('0x14b' + String(100 + i), c, 4 + (i % 3), c + ' window')));
  for (let i = 0; i < 120; i++) clientes.push(w('0x14c' + String(100 + i).padStart(3, '0'), 'kitty-ssh', 5, 'ssh ' + i));
  clientes.push(w('0x14d001', 'org.kde.dolphin', 6, 'Downloads'));
  const hypr = { clientes, disponible: true, activa: '0x77700b', run: async (args) => {
    if (args[0] === 'clients') return JSON.stringify(clientes);
    if (args[0] === 'activewindow') return JSON.stringify({ address: hypr.activa });
    if (args[0] === 'activeworkspace') return JSON.stringify({ id: 2, name: '2' });
    return 'ok';
  } };
  main.ponerHypr(hypr); main.apps.iniciar();
  await hasta(() => js('document.querySelectorAll(".dock-ico").length >= 10'), 12000);
  await hasta(() => js('document.querySelectorAll(".consola.externa[data-tipo=app]").length >= 2'), 12000);
  await js('__paddock.encuadrarTodo()'); await espera(900);

  // the dock: inside the window, every icon square, no label past its icon, the count capped at 99
  const dock = await js(`(() => { const d = document.querySelector('.dock-apps').getBoundingClientRect();
    const icos = [...document.querySelectorAll('.dock-ico')].map((b) => { const r = b.getBoundingClientRect(), c = b.querySelector('.dock-cara').getBoundingClientRect(), n = b.querySelector('.dock-nom');
      return { w: r.width, cw: c.width, ch: c.height, nomDesborda: n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).textOverflow !== 'ellipsis', cuenta: b.querySelector('.dock-n').hidden ? '' : b.querySelector('.dock-n').textContent }; });
    return { d: { l: d.left, r: d.right, t: d.top, b: d.bottom }, W: innerWidth, H: innerHeight, icos }; })()`);
  comprobar(dock.d.l >= 0 && dock.d.r <= dock.W && dock.d.b <= dock.H, `dock inside the window (${Math.round(dock.d.r)} ≤ ${dock.W})`);
  comprobar(dock.icos.every((x) => Math.abs(x.cw - x.ch) < 1), 'every dock icon stays square');
  comprobar(dock.icos.every((x) => !x.nomDesborda), 'long app names are cut with an ellipsis, not overflowing');
  comprobar(dock.icos.some((x) => x.cuenta === '99'), 'a 120-window app shows 99');
  await espera(450); await guardar(win, 't14-dock-peor.png');

  // the right-click menu at the right and bottom edges stays on screen
  const borde = await js(`(() => { const b = [...document.querySelectorAll('.dock-ico')].pop(); b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: innerWidth - 4, clientY: innerHeight - 4 }));
    const m = document.querySelector('.menu-app'); if (!m) return null; const r = m.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, W: innerWidth, H: innerHeight, foco: document.activeElement && document.activeElement.closest('.menu-app') ? document.activeElement.textContent : '' }; })()`);
  comprobar(borde && borde.r <= borde.W && borde.b <= borde.H && borde.l >= 0 && borde.t >= 0, 'menu opened at the corner stays inside the window');
  comprobar(!!borde.foco, 'the menu takes the keyboard focus');
  await js(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))`); await espera(80);
  const foco2 = await js(`document.activeElement && document.activeElement.closest('.menu-app') ? document.activeElement.textContent : ''`);
  comprobar(foco2 && foco2 !== borde.foco, 'arrow down moves to the next menu item');
  await espera(450); await guardar(win, 't14-menu-borde.png');
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await espera(120);
  comprobar(await js('!document.querySelector(".menu-app")'), 'Esc closes the menu');

  // simple view under 25 %: a card shows only its name and state; back to the full header at 60 %
  await js('__paddock.fijarVista({ z: 0.2 })');
  await hasta(() => js(`getComputedStyle(document.querySelector('#mundo .consola.externa .cab + *')).opacity === '0'`), 4000).catch(() => {});   // the body fades out (0.2 s)
  const lejos = await js(`(() => { const e = document.querySelector('#mundo .consola.externa'); const vis = (s) => { const x = e.querySelector(s); return !!x && x.getClientRects().length > 0; };
    return { clase: document.querySelector('#mundo').classList.contains('lejos'), nombre: vis('.cab .nombre'), chip: vis('.cab .chip'), botones: vis('.cab .botones'), cuerpo: getComputedStyle([...e.children].find((x) => !x.classList.contains('cab'))).opacity }; })()`);
  comprobar(lejos.clase && lejos.nombre && lejos.chip && !lejos.botones && lejos.cuerpo === '0', 'zoomed out under 25 %: cards show only their name and state ' + JSON.stringify(lejos));
  await guardar(win, 't14-vista-simple.png');
  await js('__paddock.fijarVista({ z: 0.6 })'); await espera(150);
  comprobar(await js("!document.querySelector('#mundo').classList.contains('lejos')"), 'at 60 % the full cards come back');
  // app blocks: long window title is cut in the header, the name never pushes the buttons out
  const bloques = await js(`[...document.querySelectorAll('.consola.externa[data-tipo=app]')].map((e) => { const r = e.getBoundingClientRect(), cab = e.querySelector('.cab'), ir = e.querySelector('.b-ir').getBoundingClientRect();
    return { nombre: e.querySelector('.nombre').textContent, tarea: e.querySelector('.ext-tarea').textContent, irDentro: ir.right <= r.right + 0.5 && ir.width > 0, cabDesborda: cab.scrollWidth > cab.clientWidth + 1, aria: e.getAttribute('aria-label') || '' }; })`);
  comprobar(bloques.length >= 2, `${bloques.length} app blocks on the board`);
  comprobar(bloques.every((b) => b.irDentro && !b.cabDesborda), 'block headers keep their jump button inside (long titles are cut)');
  comprobar(bloques.some((b) => b.tarea.includes('Q3 planning')), 'an app block shows its window title');
  comprobar(bloques.every((b) => b.aria), 'app blocks have an accessible name');
  await js(`(() => { const e = document.querySelector('.consola.externa[data-tipo=app]'); const r = e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 30, clientY: r.top + 20 })); })()`);
  await espera(150);
  await espera(450); await guardar(win, 't14-bloques-peor.png');
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await espera(100);

  // ---------- Now playing ----------
  const mf = musicaFalsa(); main.ponerMusica(mf);
  await js('__paddock.musica()');
  await hasta(() => js(`(document.querySelector('.nodo.sonando .sn-titulo') || {}).textContent === 'Young Grasshopper'`), 6000);
  await hasta(() => js(`!document.querySelector('.nodo.sonando .sn-tapa:not(.vacia)').hidden`), 4000);
  const sn = () => js(`(() => { const e = document.querySelector('.nodo.sonando'), r = e.getBoundingClientRect(), t = e.querySelector('.sn-titulo'), ctrl = e.querySelector('.sn-ctrl').getBoundingClientRect(), arte = e.querySelector('.sn-arte').getBoundingClientRect();
    return { titulo: t.textContent, corta: t.scrollWidth > t.clientWidth, ctrlDentro: ctrl.right <= r.right && ctrl.bottom <= r.bottom, arteCuadrada: Math.abs(arte.width - arte.height) < 1.5, pista: e.querySelector('.sn-pista').offsetHeight >= 2, play: e.querySelector('.sn-play').getAttribute('aria-label'), deshab: e.querySelector('.sn-play').disabled, artista: e.querySelector('.sn-artista').textContent }; })()`);
  let s = await sn();
  comprobar(s.pista && s.play === 'Pause' && s.arteCuadrada && s.ctrlDentro, 'now playing: cover, progress, pause button');
  await js(`document.querySelector('.nodo.sonando .sn-btn[aria-label="Next"]').click()`); await espera(300);
  comprobar(mf.acciones.some(([id, q]) => id === 'spotify' && q === 'next'), 'Next goes to the player');
  await espera(450); await guardar(win, 't14-sonando.png');
  mf.modo = 'peor'; await espera(1400);
  s = await sn();
  comprobar(s.corta && s.ctrlDentro && !s.pista && s.play === 'Play', 'worst case: long title cut, no progress for a stream, controls stay inside');
  await espera(450); await guardar(win, 't14-sonando-peor.png');
  mf.modo = 'nada'; await espera(1400);
  s = await sn();
  comprobar(s.titulo === 'Nothing playing' && s.deshab, 'nothing playing: empty state, buttons disabled');
  mf.modo = 'falta'; await espera(1400);
  s = await sn();
  comprobar(/playerctl/.test(s.titulo), 'no playerctl: says what to install');
  await espera(450); await guardar(win, 't14-sonando-vacia.png');

  // ---------- a new card outside the view ----------
  // Two shells in the same folder: the second card is placed next to the first, which is far from the view by then.
  const sh = [await aparte("sh -c 'cd /usr; sleep 3600; true'"), await aparte("sh -c 'cd /usr; sleep 3600; true'")];
  process.on('exit', () => { for (const p of sh) { try { process.kill(p, 'SIGKILL'); } catch {} } });
  const term = (address, pid, title) => ({ address, class: 'Alacritty', initialClass: 'Alacritty', title, pid, workspace: { id: 1, name: '1' }, fullscreen: 0, mapped: true });
  clientes.push(term('0x14e001', sh[0], 'zsh — usr'));
  await hasta(() => js(`[...document.querySelectorAll('.consola.externa[data-tipo=shell]')].length >= 1`), 12000);
  await espera(2800);   // past the start-up quiet time of the pill
  await js('__paddock.fijarVista({ x: 9000, y: 9000, z: 0.8 })'); await espera(300);
  clientes.push(term('0x14e002', sh[1], 'fish — usr'));
  const vio = await hasta(() => js('__paddock.avisoNuevas().visible'), 12000).then(() => true, () => false);
  comprobar(vio, 'a new card outside the view shows the pill: ' + (await js('__paddock.avisoNuevas().texto')));
  await espera(450); await guardar(win, 't14-aviso-nueva.png');
  await js('document.querySelector(".aviso-nuevas").click()'); await espera(800);
  comprobar(!(await js('__paddock.avisoNuevas().visible')), 'one click on the pill goes to the card and hides it');
  const seVe = await js(`(() => { const e = [...document.querySelectorAll('.consola.externa[data-tipo=shell]')].pop().getBoundingClientRect(); return e.right > 0 && e.left < innerWidth && e.bottom > 0 && e.top < innerHeight; })()`);
  comprobar(seVe, 'the new card is on screen after the click');

  // ---- widgets from the right rail, the dock's + (installed apps, own command, website) and the Sticky-Notes-like note
  await js('__paddock.cerrarTodo()'); await espera(300);
  await js('__paddock.fijarVista({ x: 0, y: 0, z: 1 })'); await espera(200);
  comprobar(await js(`['reloj', 'red', 'temporizador', 'calendario'].every((k) => !document.querySelector('#b-' + k))`), 'Clock, Network, Timer and Calendar left the rail');
  await js(`document.querySelector('#b-rendimiento').click()`); await espera(250);
  await js('__paddock.encuadrarTodo()');
  await hasta(() => js(`/%/.test(document.querySelector('.wg-sistema .wg-val').textContent)`), 8000);
  await espera(2500);   // a second sample: the heaviest program needs two
  const wg = await js(`(() => { const v = [...document.querySelectorAll('.wg-sistema .wg-val, .wg-sistema .wg-dato-v')].map((x) => x.textContent); return { n: document.querySelectorAll('.nodo.widget').length, v }; })()`);
  comprobar(wg.n === 1 && /^\d+%/.test(wg.v[0]) && /\/ /.test(wg.v[1]) && /min|h|d/.test(wg.v[wg.v.length - 1]), 'the System widget shows CPU, memory, disk, what uses most and time on ' + JSON.stringify(wg));
  const rieles = await js(`[...document.querySelectorAll('.riel')].map((r) => { const b = r.getBoundingClientRect(), k = [...r.children].filter((x) => x.getClientRects().length), p = k[0].getBoundingClientRect(), u = k[k.length - 1].getBoundingClientRect(); return [Math.round(p.top - b.top), Math.round(b.bottom - u.bottom)]; })`);
  comprobar(rieles.every(([a, b]) => a <= 8 && b <= 8), 'each rail hugs its tools: no empty space above or below ' + JSON.stringify(rieles));
  await guardar(win, 't14-widgets.png');
  // the dock's +
  await js(`document.querySelector('.dock-mas').click()`);
  await hasta(() => js(`!!document.querySelector('.agregar-app') && document.querySelectorAll('.agregar-app .aa-fila').length > 0`), 8000);
  const nApps = await js(`document.querySelectorAll('.agregar-app .aa-fila').length`);
  comprobar(nApps > 0, `the + lists the apps installed on this computer (${nApps})`);
  await guardar(win, 't14-agregar-app.png');
  await js(`[...document.querySelectorAll('.agregar-app .aa-pie .boton')][1].click()`); await espera(200);
  const ok = await js(`(async () => { const f = document.querySelector('.aa-form'); const [n, u] = f.querySelectorAll('input'); n.value = 'Example site'; u.value = 'https://example.com/'; f.requestSubmit(); await new Promise((r) => setTimeout(r, 900)); return !!document.querySelector('.dock-ico[data-app="example-site"]'); })()`);
  comprobar(ok, 'a website added from the + shows up in the dock');
  comprobar(await js(`(() => { const x = document.querySelector('.dock-ico[data-app="example-site"] .dock-quitar'); return !!x && !x.hidden; })()`), 'your own dock icons carry a × for hover');
  await js(`document.querySelector('.dock-ico[data-app="example-site"] .dock-quitar').click()`); await espera(700);
  comprobar(await js(`!document.querySelector('.dock-ico[data-app="example-site"]')`), 'the × removes it from the dock');
  comprobar(await js(`!!document.querySelector('.aviso-barra .aviso-accion')`), 'the notice offers Undo');
  await js(`document.querySelector('.aviso-barra .aviso-accion').click()`); await espera(700);
  comprobar(await js(`!!document.querySelector('.dock-ico[data-app="example-site"]')`), 'Undo brings it back');
  // two removed in a row: one notice, and its Undo brings both back in their places
  await js(`window.paddock.apps.agregarPropia({ nombre: 'Second site', url: 'https://example.org/' })`); await hasta(() => js(`!!document.querySelector('.dock-ico[data-app="second-site"]')`), 8000);
  const ordenDock = await js(`[...document.querySelectorAll('.dock-ico')].map((b) => b.dataset.app).join(',')`);
  for (const id of ['example-site', 'second-site']) { await js(`document.querySelector('.dock-ico[data-app="${id}"] .dock-quitar').click()`); await espera(600); }
  comprobar(await js(`/2 apps removed/.test(document.querySelector('.aviso-barra').textContent)`), 'two removed in a row share one notice');
  await js(`document.querySelector('.aviso-barra .aviso-accion').click()`); await espera(1200);
  comprobar(await js(`[...document.querySelectorAll('.dock-ico')].map((b) => b.dataset.app).join(',')`) === ordenDock, 'its Undo brings both back, in their places');
  // Delete on a focused icon removes it too (the × is for the mouse)
  { const ids = await js(`[...document.querySelectorAll('.dock-ico')].filter((q) => q.offsetParent).map((q) => q.dataset.app)`);
    await js(`document.querySelector('.dock-ico[data-app="${ids[0]}"]').focus()`); await tecla0('Right'); await tecla0('Right'); await tecla0('Left');
    comprobar(await js(`document.activeElement.dataset.app`) === ids[1], 'arrow keys move between dock icons (not to the board)'); }
  await js(`document.querySelector('.dock-ico[data-app="second-site"]').focus()`); await tecla0('Delete'); await espera(700);
  comprobar(await js(`!document.querySelector('.dock-ico[data-app="second-site"]')`), 'Delete on a focused dock icon removes it');
  await js(`window.paddock.apps.quitar('example-site')`); await espera(600);
  comprobar(await js(`!document.querySelector('.dock-ico[data-app="example-site"]')`), 'and "Remove from the dock" takes it away');
  // note
  await js('__paddock.fijarVista({ x: 6000, y: 6000, z: 1 })'); await espera(200);   // an empty part of the board
  await js(`document.querySelector('#b-nota').click()`); await espera(150);
  const r = await js(`(() => { const t = document.querySelector('#tablero').getBoundingClientRect(); return { x: t.left + t.width / 2 - 160, y: t.top + t.height / 2 }; })()`);
  win.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(r.x), y: Math.round(r.y), button: 'left', clickCount: 1 }); win.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(r.x), y: Math.round(r.y), button: 'left', clickCount: 1 });
  await espera(400);
  await js(`document.querySelector('.nodo.nota .n-otra').click()`); await espera(400);
  comprobar(await js(`document.querySelectorAll('.nodo.nota').length`) === 2, 'the + of a note opens another one beside it');
  comprobar(await js(`(() => { const f = [...document.querySelectorAll('.nodo.nota .n-formato')].find((x) => !x.hidden); return !!f && f.querySelectorAll('.n-btn').length === 5 && document.activeElement && document.activeElement.classList.contains('n-nota-edit'); })()`), 'the new note is ready to type, with the format bar (bold, italic, strike, list, task)');
  const tecla = async (keyCode, modifiers = []) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); if (!modifiers.includes('control')) win.webContents.sendInputEvent({ type: 'char', keyCode, modifiers }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await espera(60); };
  const escribir = async (t) => { for (const ch of t) await tecla(ch === ' ' ? 'Space' : ch); };
  const vaciar = () => js(`(() => { const a = document.activeElement, p = document.createElement('p'); p.append(document.createElement('br')); a.replaceChildren(p); const r = document.createRange(); r.setStart(p, 0); r.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(r); })()`);
  // rich text: the bold button bolds the selection and no ** shows on screen
  await escribir('Buy milk');
  await js(`(() => { const a = document.activeElement, t = a.querySelector('p').firstChild, r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 3); getSelection().removeAllRanges(); getSelection().addRange(r);
    [...document.querySelectorAll('.nodo.nota .n-formato')].find((x) => !x.hidden).querySelector('[data-formato=negrita]').click(); })()`); await espera(100);
  comprobar(await js(`document.activeElement.md()`) === '**Buy** milk' && await js(`!!document.activeElement.querySelector('b, strong') && !document.activeElement.textContent.includes('*')`), 'Bold wraps the selection, shown as real bold (no ** on screen)');
  // Ctrl+B with nothing selected, typed, Ctrl+B again: the bold ends there
  await vaciar();
  await escribir('Buy '); await tecla('B', ['control']); await escribir('milk'); await tecla('B', ['control']); await escribir(' now');
  comprobar(await js(`document.activeElement.md()`) === 'Buy **milk** now', 'Ctrl+B, typing and Ctrl+B again ends the bold');
  // "[x] " starts a ticked task; Enter carries an unticked box; Enter on an empty one ends the list
  await tecla('Return'); await escribir('[x] eggs'); await tecla('Return'); await escribir('bread'); await tecla('Return'); await tecla('Return'); await escribir('end');
  const mdNota = await js(`document.activeElement.md()`);
  comprobar(mdNota === 'Buy **milk** now\n\n- [x] eggs\n- [ ] bread\n\nend', 'typing "[x] " makes a task; Enter continues the list and ends it on an empty item (' + JSON.stringify(mdNota) + ')');
  comprobar(await js(`document.activeElement.querySelectorAll('li.md-tarea').length === 2 && !document.activeElement.textContent.includes('[')`), 'tasks are drawn as boxes while typing');
  await guardar(win, 't14-nota-escribiendo.png');
  // Esc keeps what was typed (Sticky Notes saves as you go)
  await tecla('Escape'); await espera(200);
  comprobar(await js(`[...document.querySelectorAll('.nodo.nota .n-cuerpo')].some((c) => c.textContent.includes('bread'))`), 'Esc keeps the text of the note');
  // a task box ticks with one click while reading
  await js(`[...document.querySelectorAll('.nodo.nota .n-cuerpo')].find((c) => c.textContent.includes('bread')).querySelectorAll('.md-check')[1].click()`); await espera(200);
  comprobar(await js(`(() => { const d = __paddock.t6.datos(); return (Array.isArray(d) ? d : d.nodos); })().some((n) => n.tipo === 'nota' && n.texto.includes('- [x] bread'))`), 'a click on a task box ticks it');
  await guardar(win, 't14-notas.png');
  // × deletes the note, and the notice brings it back
  const nNotas = await js(`document.querySelectorAll('.nodo.nota').length`);
  await js(`[...document.querySelectorAll('.nodo.nota')].find((c) => c.textContent.includes('bread')).querySelector('.n-x').click()`); await espera(300);
  comprobar(await js(`document.querySelectorAll('.nodo.nota').length`) === nNotas - 1 && await js(`!!document.querySelector('.aviso-barra:not([hidden]) .aviso-accion')`), '× deletes the note and offers Undo');
  await js(`document.querySelector('.aviso-barra .aviso-accion').click()`); await espera(300);
  comprobar(await js(`[...document.querySelectorAll('.nodo.nota .n-cuerpo')].some((c) => c.textContent.includes('bread'))`), 'Undo brings the note back with its text');
  // light theme from Settings › Appearance; terminals keep their dark skin; back to dark
  await js(`document.querySelector('#b-ajustes').click()`); await espera(400);
  await js(`document.querySelector('.panel [data-tema="claro"]').click()`); await espera(500);
  comprobar(await js(`document.documentElement.classList.contains('claro') && getComputedStyle(document.body).backgroundColor !== 'rgb(12, 12, 13)'`), 'Light theme turns the board light');
  await guardar(win, 't14-claro-ajustes.png');
  await js(`document.querySelector('#b-ajustes').click()`); await espera(300);
  await js('__paddock.encuadrarTodo()'); await espera(500);
  comprobar(await js(`(() => { const c = document.querySelector('.consola'); return !c || getComputedStyle(c).getPropertyValue('--tx').trim().toUpperCase() === '#ECECEE'; })()`), 'terminals stay dark in the light theme');
  await guardar(win, 't14-claro.png');
  await js(`window.paddock.ajustes.guardar({ tema: 'oscuro' })`); await js(`document.querySelector('#b-ajustes').click()`); await espera(300);
  await js(`document.querySelector('.panel [data-tema="oscuro"]').click()`); await espera(300); await js(`document.querySelector('#b-ajustes').click()`); await espera(200);
  comprobar(await js(`!document.documentElement.classList.contains('claro')`), 'and back to dark');
}

module.exports = { t14 };
