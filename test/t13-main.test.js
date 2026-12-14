// T13 · terminals: every terminal window gets a card (dedupe against agent sessions, folder from /proc), pending cards for a starting
// Claude, the Needs-you answer rule, app icons (.desktop → icon → data URL) and the app state of a 'proceso' app.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const TM = require('../main/terminales');
const X = require('../main/externas');
const IA = require('../main/iconos-app');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-t13-'));
const win = (address, clase, pid, extra = {}) => ({ address, class: clase, initialClass: clase, title: `${clase} title`, pid, workspace: { id: 2, name: '2' }, fullscreen: 0, mapped: true, ...extra });
function armarProc(procs) {
  const dir = tmp();
  for (const p of procs) {
    fs.mkdirSync(path.join(dir, String(p.pid)));
    const campos = ['S', p.ppid, ...Array(17).fill(0), p.inicio, 0];
    fs.writeFileSync(path.join(dir, String(p.pid), 'stat'), `${p.pid} (${p.comm || 'x'}) ${campos.join(' ')}\n`);
    if (p.cwd) fs.symlinkSync(p.cwd, path.join(dir, String(p.pid), 'cwd'));
  }
  return dir;
}

test('esTerminal: the default classes, compared in lowercase (class or initialClass), unmapped / pid-less windows are not terminals', () => {
  for (const c of ['Alacritty', 'kitty', 'foot', 'org.wezfurlong.wezterm', 'com.mitchellh.ghostty', 'Konsole', 'XTerm']) assert.ok(TM.esTerminal(win('0xa', c, 5)), c);
  assert.ok(!TM.esTerminal(win('0xa', 'firefox', 5)));
  assert.ok(!TM.esTerminal(win('0xa', 'paddock-terminal-dashboard', 5)));
  assert.ok(!TM.esTerminal(win('0xa', 'alacritty', 5, { mapped: false })));
  assert.ok(!TM.esTerminal(win('0xa', 'alacritty', undefined)));
  assert.ok(!TM.esTerminal(win('nope', 'alacritty', 5)));
  assert.ok(TM.esTerminal({ address: '0xa', class: 'x', initialClass: 'Mine', pid: 3 }, ['mine']), 'initialClass counts and the list is configurable');
  assert.ok(!TM.esTerminal(win('0xa', 'alacritty', 5), ['kitty']));
});

test('terminal classes in settings: cleaned, lowercase, text or array, bad values fall back to the defaults', () => {
  const A = require('../main/ajustes');
  assert.deepStrictEqual(TM.limpiarClases(['Kitty', ' foot ', 'foot', 'bad class!', 5]), ['kitty', 'foot']);
  assert.deepStrictEqual(TM.limpiarClases('Kitty, Foot  st-256color'), ['kitty', 'foot', 'st-256color']);
  assert.deepStrictEqual(TM.limpiarClases(null), TM.CLASES_TERMINAL);
  assert.deepStrictEqual(A.limpiar({}).terminalesClases, [...TM.CLASES_TERMINAL]);
  assert.deepStrictEqual(A.limpiar({ terminalesClases: ['Foot'] }).terminalesClases, ['foot']);
  assert.deepStrictEqual(A.limpiar({ terminalesClases: [] }).terminalesClases, [...TM.CLASES_TERMINAL], 'an empty list is not "no terminals": back to the defaults');
});

test('carpetaDeShell: the cwd of the shell child (first child with a readable cwd), the window own folder as a last resort, null when nothing', () => {
  const proc = armarProc([{ pid: 100, ppid: 1, inicio: 1, comm: 'alacritty' }, { pid: 110, ppid: 100, inicio: 2, comm: 'zsh', cwd: '/home/user/work/api' }, { pid: 111, ppid: 110, inicio: 3, comm: 'vim', cwd: '/tmp' },
    { pid: 200, ppid: 1, inicio: 4, comm: 'foot', cwd: '/home/user/solo' }, { pid: 300, ppid: 1, inicio: 5, comm: 'kitty' }]);
  const hijos = TM.hijosPorPid(proc);
  assert.strictEqual(TM.carpetaDeShell(100, hijos, proc), '/home/user/work/api', 'the shell, not the program it runs');
  assert.strictEqual(TM.carpetaDeShell(200, hijos, proc), '/home/user/solo');
  assert.strictEqual(TM.carpetaDeShell(300, hijos, proc), null);
  assert.strictEqual(TM.carpetaDeShell(999, hijos, proc), null);
});

test('proyectoDe: git root when there is one, else the folder', () => {
  const existe = (p) => p === '/home/user/work/api/.git';
  assert.strictEqual(TM.proyectoDe('/home/user/work/api/src/deep', existe), '/home/user/work/api');
  assert.strictEqual(TM.proyectoDe('/home/user/work/api', existe), '/home/user/work/api');
  assert.strictEqual(TM.proyectoDe('/home/user/other', existe), '/home/user/other');
  assert.strictEqual(TM.proyectoDe('', existe), '');
});

test('armarShells: one card per terminal window; windows that hold a shown session (by address or by process tree) get none', () => {
  const clientes = [win('0xa1', 'Alacritty', 100, { title: 'zsh — ~/work' }), win('0xb2', 'kitty', 200), win('0xc3', 'Alacritty', 300), win('0xd4', 'firefox', 400), win('0xe5', 'foot', 500, { workspace: { id: 7, name: '7' } })];
  const lista = [{ pid: 111, ventana: { address: '0xa1' } }, { pid: 311, ventana: null }];
  const cadena = (p) => ({ 111: [111, 110, 100], 311: [311, 310, 300] }[p] || [p]);
  const sh = TM.armarShells(clientes, lista, { cadena, carpetaDe: (pid) => (pid === 200 ? '/home/user/kitty' : null), desde: 3 });
  assert.deepStrictEqual(sh.map((x) => x.id), ['sh-0xb2', 'sh-0xe5'], '0xa1 has an agent card (address), 0xc3 holds session 311 (process tree)');
  assert.deepStrictEqual(sh.map((x) => x.n), [3, 4]);
  assert.strictEqual(sh[0].tipo, 'shell'); assert.strictEqual(sh[0].carpeta, '/home/user/kitty'); assert.strictEqual(sh[0].nombre, 'Shell');
  assert.strictEqual(sh[1].carpeta, ''); assert.strictEqual(sh[1].ventana.ws, 7); assert.strictEqual(sh[1].ventana.address, '0xe5');
  assert.strictEqual(sh[0].estado, 'listo'); assert.strictEqual(sh[0].puedeOrdenes, false);
  assert.deepStrictEqual(TM.armarShells(clientes, [], { clases: ['foot'] }).map((x) => x.id), ['sh-0xe5'], 'the class list is a setting');
  assert.deepStrictEqual(TM.armarShells(null, []), []);
});

test('crearExternas: shell cards follow the windows (title, folder, workspace), no duplicate next to a Claude session, gone with the window', async () => {
  const proc = armarProc([{ pid: 100, ppid: 1, inicio: 1000, comm: 'alacritty' }, { pid: 110, ppid: 100, inicio: 1010, comm: 'zsh' }, { pid: 111, ppid: 110, inicio: 1110, comm: 'claude' },
    { pid: 200, ppid: 1, inicio: 2000, comm: 'kitty' }, { pid: 210, ppid: 200, inicio: 2010, comm: 'fish', cwd: '/home/user/work/api' }]);
  const claude = tmp(); fs.mkdirSync(path.join(claude, 'sessions'));
  fs.writeFileSync(path.join(claude, 'sessions', '111.json'), JSON.stringify({ pid: 111, procStart: '1110', sessionId: 'sid-111', cwd: '/home/user/work/proj', kind: 'interactive', status: 'idle' }));
  let clientes = [win('0xa1', 'Alacritty', 100), win('0xb2', 'kitty', 200, { title: 'fish ~/work/api' })];
  let t = 1e6;
  const hypr = { disponible: true, run: async () => JSON.stringify(clientes) };
  const avisos = [];
  const e = X.crearExternas({ dirClaude: claude, propios: () => [], hypr, proc, ahora: () => t, dirSockets: path.join(tmp(), 'nada'), alCambiar: (l) => avisos.push(l) });
  let l = await e.tick();
  assert.deepStrictEqual(l.map((x) => [x.tipo || 'claude', x.n]), [['claude', 1], ['shell', 2]], 'the Alacritty window shows its Claude card only');
  assert.strictEqual(l[1].titulo, 'fish ~/work/api'); assert.strictEqual(l[1].carpeta, '/home/user/work/api'); assert.strictEqual(l[1].ventana.ws, 2);
  assert.strictEqual(l[1].proyecto, '/home/user/work/api');
  assert.strictEqual(e.porId('sh-0xb2').pid, 200);
  assert.strictEqual(await e.vistaDe('sh-0xb2'), null, 'a shell card has no live view');
  assert.deepStrictEqual(await e.enviarOrden('sh-0xb2', 'ls'), { ok: false, error: 'This agent was not started with paddock-run, so it is read-only.' });
  clientes = [clientes[0]]; t += 4000;
  l = await e.tick({ forzar: true });
  assert.deepStrictEqual(l.map((x) => x.tipo || 'claude'), ['claude'], 'the card goes when the window closes');
  assert.ok(avisos.length >= 2);
  // a third terminal that opens later
  clientes = [...clientes, win('0xf6', 'foot', 100, { workspace: { id: 5, name: '5' } })];
  clientes[1].pid = 200; t += 4000;
  l = await e.tick({ forzar: true });
  assert.deepStrictEqual(l.map((x) => x.id), ['sid-111', 'sh-0xf6']);
});

test('pending card: a paddock-run socket with no session file yet; the session that appears carries pendId so the card is renamed in place', () => {
  const proc = armarProc([{ pid: 900, ppid: 1, inicio: 1, comm: 'alacritty' }, { pid: 910, ppid: 900, inicio: 2, comm: 'paddock-run' }, { pid: 911, ppid: 910, inicio: 3, comm: 'claude', cwd: '/home/user/work/new' }]);
  const sockets = new Map([[911, '/run/paddock-run/911.sock']]);
  const clientes = [win('0xa1', 'Alacritty', 900)];
  const visto = new Map();
  const p = X.armarPendientes([], sockets, { clientes, proc, visto, ahora: 1000, carpetaDe: () => '/home/user/work/new', desde: 1 });
  assert.deepStrictEqual(p.map((x) => [x.id, x.tipo, x.n, x.carpeta, x.estado, x.ventana && x.ventana.address]), [['pend-911', 'pendiente', 1, '/home/user/work/new', 'trabajando', '0xa1']]);
  assert.deepStrictEqual(TM.armarShells(clientes, p, { cadena: () => [] }).map((x) => x.id), [], 'the window of a pending card gets no shell card');
  // the session shows up: no pending card, and the session says which card it replaces
  const lista = [{ id: 'sid-911', pid: 911 }];
  assert.deepStrictEqual(X.armarPendientes(lista, sockets, { clientes, proc, visto, ahora: 2000 }), []);
  assert.strictEqual(lista[0].pendId, 'pend-911');
  // a socket whose agent never writes a session file (not Claude) stops being "starting" after 90 s; sockets of Paddock itself never are
  assert.deepStrictEqual(X.armarPendientes([], sockets, { clientes, proc, visto: new Map([[911, 0]]), ahora: 91000 }), []);
  assert.deepStrictEqual(X.armarPendientes([], sockets, { propios: new Set([900]), clientes, proc, visto: new Map(), ahora: 1 }), []);
  assert.strictEqual(X.pendIdDe('/run/user/1000/paddock-run/4242.sock'), 'pend-4242');
});

test('Needs-you answer rule: 1-9, y and n are ONE key (no Enter); anything else is text + Enter; whitespace around is ignored', () => {
  for (const k of ['1', '9', 'y', 'n', 'Y', 'N', ' 2 ']) assert.deepStrictEqual(X.respuestaPara(k), { tipo: 'keys', dato: k.trim() }, k);
  for (const t of ['0', '10', 'yes', 'no', 'ok', 'y n', '12', 'use the second one']) assert.strictEqual(X.respuestaPara(t).tipo, 'text', t);
  assert.deepStrictEqual(X.respuestaPara('use 2'), { tipo: 'text', dato: 'use 2' });
});

// ---------------------------------------------------------------- icons
const desktop = (o) => `[Desktop Entry]\nName=${o.name}\nExec=${o.exec}\nIcon=${o.icon}\nType=Application\n${o.wm ? `StartupWMClass=${o.wm}\n` : ''}[Desktop Action x]\nIcon=wrong\n`;
test('icons: .desktop → Icon= → hicolor / pixmaps file → data URL; matching by file name, StartupWMClass and Exec; monogram (null) when nothing', () => {
  const raiz = tmp(), apps = path.join(raiz, 'apps'), apps2 = path.join(raiz, 'apps2'), ico = path.join(raiz, 'icons'), pix = path.join(raiz, 'pixmaps');
  for (const d of [apps, apps2, pix]) fs.mkdirSync(d);
  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  const poner = (f, b = png) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); };
  fs.writeFileSync(path.join(apps, 'vivaldi.desktop'), desktop({ name: 'Vivaldi', exec: 'vivaldi %u', icon: 'vivaldi' }));
  poner(path.join(ico, 'hicolor/16x16/apps/vivaldi.png')); poner(path.join(ico, 'hicolor/128x128/apps/vivaldi.png'), Buffer.from('big'));
  fs.writeFileSync(path.join(apps, 'com.spotify.Client.desktop'), desktop({ name: 'Spotify', exec: 'spotify %U', icon: 'spotify-client', wm: 'Spotify' }));
  poner(path.join(ico, 'hicolor/scalable/apps/spotify-client.svg'), Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'));
  fs.writeFileSync(path.join(apps2, 'chrome-x.desktop'), desktop({ name: 'Chrome', exec: '/opt/google/chrome/google-chrome-stable %U', icon: 'google-chrome', wm: 'Google-chrome' }));
  poner(path.join(pix, 'google-chrome.png'));
  fs.writeFileSync(path.join(apps, 'chat.desktop'), desktop({ name: 'Chat', exec: 'chat-app', icon: '/nonexistent/chat.png' }));
  poner(path.join(ico, 'hicolor/48x48/apps/chat-app.png'), Buffer.from('chat48'));
  const dirs = { dirsDesktop: [apps, apps2], dirsIconos: [ico], dirsPixmaps: [pix] };
  const dec = (u) => Buffer.from(u.split(',')[1], 'base64').toString();
  // by file name: the best size (128 beats 16)
  let u = IA.iconoDeApp({ id: 'vivaldi', clases: ['vivaldi'], abrir: 'vivaldi' }, dirs);
  assert.match(u, /^data:image\/png;base64,/); assert.strictEqual(dec(u), 'big');
  // by StartupWMClass (the file is called com.spotify.Client): the svg of the scalable folder
  u = IA.iconoDeApp({ id: 'spotify', clases: ['spotify'], abrir: 'spotify-launcher' }, dirs);
  assert.match(u, /^data:image\/svg\+xml;base64,/);
  // by Exec first word, in the second folder, icon found in pixmaps
  u = IA.iconoDeApp({ id: 'google-chrome', clases: ['google-chrome', 'google-chrome-stable'], abrir: 'google-chrome-stable' }, dirs);
  assert.match(u, /^data:image\/png;base64,/);
  // an Icon= that is a missing absolute path: falls back to the app id in the theme
  assert.strictEqual(dec(IA.iconoDeApp({ id: 'chat-app', clases: ['chat-app'], abrir: 'chat-app' }, dirs)), 'chat48');
  // an automatic entry has no configured app: the icon comes from its window class (the .desktop), never from a path
  assert.strictEqual(dec(IA.iconoDeApp({ id: 'auto-chat-app', clases: ['chat-app'] }, dirs)), 'chat48');
  assert.strictEqual(IA.iconoDeApp({ id: 'auto-x', clases: ['../../etc/passwd', '/etc/passwd'] }, dirs), null);
  assert.strictEqual(IA.buscarDesktop({ id: 'vivaldi', clases: ['vivaldi'] }, dirs.dirsDesktop).d.name, 'Vivaldi');
  // nothing at all: null (the page draws a monogram)
  assert.strictEqual(IA.iconoDeApp({ id: 'topbar', proceso: 'topbar' }, dirs), null);
  // pieces: only the [Desktop Entry] group is read; a path outside is refused; huge files are refused
  assert.deepStrictEqual(IA.leerDesktop(desktop({ name: 'N', exec: 'x -y', icon: 'i', wm: 'W' })), { name: 'N', icon: 'i', wmclass: 'W', exec: 'x -y' });
  assert.strictEqual(IA.resolverIcono('../../etc/passwd', { dirsIconos: [ico], dirsPixmaps: [pix] }), null);
  assert.strictEqual(IA.resolverIcono('vivaldi', { dirsIconos: [path.join(raiz, 'nada')], dirsPixmaps: [] }), null);
  poner(path.join(raiz, 'grande.png'), Buffer.alloc(500 * 1024));
  assert.strictEqual(IA.datosUrl(path.join(raiz, 'grande.png')), null);
  assert.strictEqual(IA.datosUrl(path.join(raiz, 'x.xpm')), null);
});

test('new Claude (T): the new Claude opens silently on its workspace, nothing focuses it, and the card is looked for at once', () => {
  const AF = require('../main/abrir-fuera');
  assert.match(AF.luaExec('alacritty -e x', 3), /workspace = '3 silent'/);
  const src = fs.readFileSync(path.join(__dirname, '..', 'main', 'abrir-fuera.js'), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!/focus/i.test(src), 'abrir-fuera never focuses anything');
  const idx = require('./fuente-main').fuenteMain();
  const bloque = idx.slice(idx.indexOf("manejar('agentes:abrir-fuera'"), idx.indexOf("manejar('tablero:leer'")).replace(/\/\/.*$/gm, '');
  assert.ok(!/focus|zoom\./i.test(bloque), 'the handler does not focus or jump');
  assert.match(bloque, /for \(const ms of \[250, 700/);
  const app = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'js', 'app.js'), 'utf8');
  const nuevo = app.slice(app.indexOf('async function abrirAfuera'), app.indexOf('const alAfuera'));
  assert.ok(!/saltar|enfocar|focus/i.test(nuevo), 'the page does not take the focus after opening outside');
});
