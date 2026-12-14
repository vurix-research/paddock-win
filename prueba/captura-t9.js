// T9 checks for prueba/captura.js: outside Claude sessions as CARDS ON THE BOARD (3 fake ones: sleeping processes + session files + fake
// transcripts in a temporary PADDOCK_CLAUDE_DIR, with a FAKE Hyprland: no real hyprctl call is ever made, so no focus or window of the user moves),
// next to Paddock consoles: live view, "needs you" blocks, keyboard (moves, numbers, Enter = jump, focus mode), the jump / back commands through the
// real bin/paddock, ending sessions, saved positions, the mission map and the hidden whiteboard tools. Writes prueba/t9-*.png.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

// A Hyprland that only exists in memory: windows, the active one, the active workspace, and a log of every dispatch.
function hyprFalso(clientes) {
  const e = { clientes, activa: null, ws: '2', log: [], disponible: true };
  const buscar = (a) => e.clientes.find((c) => c.address === a);
  e.run = async (args) => {
    if (args[0] === 'clients') return JSON.stringify(e.clientes);
    if (args[0] === 'activewindow') return JSON.stringify(e.activa ? { address: e.activa } : {});
    if (args[0] === 'activeworkspace') return JSON.stringify({ name: e.ws });
    if (args[0] === 'dispatch') {
      e.log.push(args[1]);
      let m;
      if ((m = /^hl\.dsp\.focus\(\{ window = "address:(0x[0-9a-f]+)" \}\)$/.exec(args[1]))) { const c = buscar(m[1]); if (!c) return 'error'; e.activa = c.address; e.ws = c.workspace.name; return 'ok'; }
      if ((m = /^hl\.dsp\.window\.fullscreen\(\{ window = "address:(0x[0-9a-f]+)", mode = "maximized", action = "(set|unset)" \}\)$/.exec(args[1]))) { const c = buscar(m[1]); if (!c) return 'error'; c.fullscreen = m[2] === 'set' ? 1 : 0; return 'ok'; }
      if ((m = /^hl\.dsp\.focus\(\{ workspace = (\d+) \}\)$/.exec(args[1]))) { e.ws = m[1]; return 'ok'; }
    }
    return 'error';
  };
  return e;
}

// Starts `sleep` detached from this process (double fork), so it is not "inside Paddock"; resolves its pid.
const dormir = () => new Promise((ok, mal) => execFile('sh', ['-c', 'sleep 3600 >/dev/null 2>&1 & echo $!'], (e, so) => (e ? mal(e) : ok(Number(String(so).trim())))));
const inicioDe = (pid) => { const t = fs.readFileSync(`/proc/${pid}/stat`, 'utf8'); return t.slice(t.lastIndexOf(')') + 1).trim().split(/\s+/)[19]; };

async function t9({ win, js, datos, RAIZ, guardar, hasta: hastaBase, espera, tmp }) {
  const hasta = (fn, ms) => { const donde = (new Error().stack.split('\n')[2] || '').replace(/.*captura-t9\.js:/, 'line '); return hastaBase(fn, ms).catch((e) => { throw new Error(`${e.message} (${donde})`); }); };
  const comprobar = (cond, msj) => { if (!cond) throw new Error(msj); console.log('  ok ·', msj); };
  const raton = (type, x, y, extra = {}) => win.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, ...extra });
  const centro = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  const clic = async (p, extra = {}) => { raton('mouseMove', p.x, p.y); await espera(40); raton('mouseDown', p.x, p.y, extra); raton('mouseUp', p.x, p.y, extra); await espera(300); };
  const rectSel = async (sel) => { const r = await js(`__paddock.rectSel(${JSON.stringify(sel)})`); if (!r) throw new Error('not on screen: ' + sel); return r; };
  const tecla = async (keyCode, modifiers = []) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await espera(350); };
  const cs = ['control', 'shift'];
  const foto = async (nombre, ms = 900) => { await espera(ms); await guardar(win, `t9-${nombre}.png`); };
  const enfocada = () => js('__paddock.enfocadaId()');
  const tarjetas = () => js('__paddock.t8.tarjetas()');
  const tarjeta = async (id) => (await tarjetas()).find((t) => t.id === id);
  const paddock = (...argv) => new Promise((ok) => execFile('sh', [path.join(RAIZ, 'bin', 'paddock'), ...argv],
    { env: { ...process.env, PADDOCK_EXE: process.execPath, PADDOCK_DATOS: datos, PADDOCK_SOCKET: '' }, timeout: 30000 }, (e, so, se) => ok({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, out: so, err: se })));
  const main = require(path.join(RAIZ, 'main/index.js'));
  console.log('T9:');

  await js('__paddock.cerrarConsolas()'); await js('__paddock.cerrarTodo()'); await espera(400);
  const agPath = path.join(datos, 'agentes.json');
  const agentes = JSON.parse(fs.readFileSync(agPath, 'utf8')).map((a) => (a.id === 'claude' ? { ...a, comando: 'bash', args: ['-c', 'echo CLAUDE-POR-DEFECTO; sleep 3600', 'sim'] } : a));
  fs.writeFileSync(agPath, JSON.stringify(agentes)); await js('__paddock.recargarAjustes()');

  // ================= rails: every tool visible, each with its name =================
  const visibles = async () => js(`['b-seleccionar','b-terminal','b-nueva','b-app','b-musica','b-nota','b-lista','b-lapiz','b-imagen','b-sistema','b-mapa','b-rendimiento','b-uso','b-memoria','b-presets','b-ajustes'].filter((id) => { const e = document.getElementById(id), r = e.getBoundingClientRect(); return getComputedStyle(e).display !== 'none' && r.width > 0; })`);
  comprobar((await visibles()).length === 15, 'both rails show every tool');
  comprobar(await js(`[...document.querySelectorAll('.riel-nom')].every((n) => n.textContent.trim() && n.scrollWidth <= n.clientWidth + 1)`), 'every rail tool has a readable name that fits');

  // ================= fake outside sessions with fake transcripts =================
  const pids = [await dormir(), await dormir(), await dormir()];
  process.on('exit', () => { for (const p of pids) { try { process.kill(p, 'SIGKILL'); } catch {} } });
  const nombres = ['api-server', 'docs-site', ''], carpetas = ['/srv/work/api-server', '/srv/work/docs-site', '/srv/work/billing'];
  const clientes = [
    ...pids.map((p, i) => ({ address: `0x5500${i + 1}a`, pid: p, class: 'Alacritty', initialClass: 'Alacritty', workspace: { id: 1, name: '1' }, fullscreen: 0 })),
    { address: '0x77700b', pid: process.pid, class: 'paddock-terminal-dashboard', initialClass: 'paddock-terminal-dashboard', workspace: { id: 2, name: '2' }, fullscreen: 0 },
  ];
  const hypr = hyprFalso(clientes); hypr.activa = '0x77700b';
  main.ponerHypr(hypr);
  const dirSes = path.join(process.env.PADDOCK_CLAUDE_DIR, 'sessions');
  fs.mkdirSync(dirSes, { recursive: true });
  const transcripto = (i) => { const d = path.join(process.env.PADDOCK_CLAUDE_DIR, 'projects', carpetas[i].replace(/[^A-Za-z0-9]/g, '-')); fs.mkdirSync(d, { recursive: true }); return path.join(d, `fake-session-${i + 1}.jsonl`); };
  const L = (o) => JSON.stringify(o) + '\n';
  const prompt = (t) => L({ type: 'user', message: { role: 'user', content: t } });
  const texto = (t) => L({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: t }] } });
  const herr = (id, name, input) => L({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } });
  const resu = (id) => L({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
  fs.writeFileSync(transcripto(0), prompt('Fix the failing test in the auth module') + texto('I will run the tests first to see what fails.') + herr('a1', 'Bash', { command: 'npm test' }) + resu('a1')
    + texto('Two tests fail because the token expiry is read in seconds, not milliseconds. Fixing the helper now.') + herr('a2', 'Read', { file_path: '/srv/work/api-server/main/auth.js' }) + resu('a2')
    + herr('a3', 'Edit', { file_path: '/srv/work/api-server/main/auth.js', old_string: 'a', new_string: 'b' }));
  fs.writeFileSync(transcripto(1), prompt('Set up the database for the docs search') + texto('There are two reasonable options for the storage layer.')
    + herr('q1', 'AskUserQuestion', { questions: [{ question: 'Which database should the docs search use?', header: 'Database', multiSelect: false, options: [{ label: 'SQLite', description: 'one file, no server' }, { label: 'Postgres', description: 'robust, needs a server' }] }] }));
  fs.writeFileSync(transcripto(2), prompt('Build the billing service for production') + texto('Tests pass. I will now run the production build.') + herr('b1', 'Bash', { command: 'npm run build -- --prod' }));
  const sesion = (i, extra) => fs.writeFileSync(path.join(dirSes, `${pids[i]}.json`), JSON.stringify({ pid: pids[i], procStart: inicioDe(pids[i]), sessionId: `fake-session-${i + 1}`, cwd: carpetas[i], name: nombres[i], kind: 'interactive', status: 'idle', statusUpdatedAt: Date.now() - 60000, ...extra }));
  comprobar((await tarjetas()).length === 0, 'no outside sessions: no cards');

  // two Paddock consoles on the board, as the user has them
  const ids = [];
  for (const [n, x, y] of [['Kira', -1000, -520], ['Vex', -1000, 30]]) {
    const id = await js(`__paddock.nuevaNombre('shell', ${JSON.stringify(RAIZ)}, ${JSON.stringify(n)})`);
    ids.push(id); await js(`__paddock.mover(${id}, ${x}, ${y})`);
  }
  await hasta(async () => { for (const i of ids) { const c = await js(`__paddock.consolaInfo(${i})`); if (!c || c.pty == null) return false; } return true; }, 20000);

  sesion(0, { status: 'busy', statusUpdatedAt: Date.now() - 125000 });
  sesion(1, { status: 'waiting', waitingFor: 'a question', statusUpdatedAt: Date.now() - 42000 });
  sesion(2, { status: 'waiting', waitingFor: 'approve Bash(npm run build)', statusUpdatedAt: Date.now() - 9000 });
  await hasta(async () => (await tarjetas()).filter((t) => /api-server|docs-site|billing/.test(t.texto)).length === 3, 8000);   // (the fake terminal windows first show up as Shell cards for a moment)
  await hasta(async () => (await tarjetas()).every((t) => t.vivo.length > 20), 8000);
  await js('__paddock.encuadrarTodo()'); await js('document.activeElement && document.activeElement.blur()'); await espera(700);
  let t = await tarjetas();

  // ---- the cards look and behave like console cards
  await js('__paddock.enfocar(99); document.activeElement && document.activeElement.blur()'); await espera(500);   // a focused console is drawn slightly larger: measure with none focused
  const tamCons = await js(`__paddock.rectConsola(${ids[0]})`), tamCard = await rectSel('.consola.externa');
  comprobar(Math.abs(tamCons.w - tamCard.w) < 2 && Math.abs(tamCons.h - tamCard.h) < 2, `an outside card has the same size as a console (card ${Math.round(tamCard.w)}x${Math.round(tamCard.h)} vs console ${Math.round(tamCons.w)}x${Math.round(tamCons.h)})`);
  comprobar(t.length === 3 && /api-server/.test(t[0].texto) && /docs-site/.test(t[1].texto) && /billing/.test(t[2].texto), 'three cards named by the session (or its folder) ' + JSON.stringify(t.map((x) => x.texto)));
  comprobar(/Working/.test(t[0].texto) && /Needs you · question/.test(t[1].texto) && /Needs you · permission/.test(t[2].texto), 'state chips: Working / Needs you · question / Needs you · permission');
  comprobar(t.every((x) => /WS 1/.test(x.texto)), 'every header has its "WS 1" badge');
  comprobar((await js('document.querySelectorAll(".consola.externa .cab .ext-insignia svg").length')) === 3, 'and the outside icon');
  comprobar(t.map((x) => x.num).join('') === '345', `numbers continue after the consoles: ${t.map((x) => x.num)}`);
  const cajas = [...(await js('__paddock.todas().map((c) => c.caja)')), ...t.map((x) => x.caja)];
  const solapan = cajas.some((a, i) => cajas.some((b, j) => i < j && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h));
  comprobar(!solapan, 'the new cards were placed in free space (nothing overlaps)');
  comprobar((await js('__paddock.t8.necesitanTotal()')) === 2, 'the top-bar counter counts both outside cards that need you');

  // ---- live view
  comprobar(/> Fix the failing test/.test(t[0].vivo.replace(/\s+/g, ' ')) || /Fix the failing test/.test(t[0].vivo), 'live view: your prompt');
  comprobar(/I will run the tests first/.test(t[0].vivo) && /Two tests fail because/.test(t[0].vivo), 'live view: Claude text');
  comprobar(/Bash\(npm test\)/.test(t[0].vivo) && /Read\(auth\.js\)/.test(t[0].vivo) && /Edit\(auth\.js\)/.test(t[0].vivo), 'live view: one line per tool call');
  comprobar(t[1].pedido && /Which database should the docs search use\?/.test(t[1].vivo) && /SQLite/.test(t[1].vivo) && /Postgres/.test(t[1].vivo), 'a pending question shows as a highlighted block with its options');
  comprobar(t[2].pedido && /Needs your permission/.test(t[2].vivo) && /npm run build -- --prod/.test(t[2].vivo), 'a permission shows as a highlighted block with the command');
  comprobar((await js('document.querySelectorAll(".consola.externa .v-h.en-curso").length')) >= 2, 'tool calls without a result yet are marked as running');
  await foto('tablero', 500);
  // growing transcript → the card follows (auto-scroll to the bottom)
  fs.appendFileSync(transcripto(0), resu('a3') + texto('Done: the helper now converts seconds to milliseconds. Running the tests again.') + herr('a4', 'Bash', { command: 'npm test -- --coverage' }));
  await hasta(async () => /npm test -- --coverage/.test((await tarjeta('fake-session-1')).vivo), 6000);
  const pie = await js(`(() => { const v = document.querySelector('.consola.externa .ext-vivo'); return v.scrollTop + v.clientHeight >= v.scrollHeight - 4; })()`);
  comprobar(pie, 'the live view updated by itself and stays scrolled to the bottom');

  // ---- keyboard: moves, numbers, Enter = jump
  await js(`__paddock.enfocarId(${ids[0]})`); await js('__paddock.encuadrarTodo()'); await espera(300);
  const antes = await js('__paddock.t8.numeros().map((x) => x.num).join("")');
  comprobar(antes === '12345', `numbers 1 2 3 4 5 in board order (${antes})`);
  await tecla('Right', cs);
  comprobar((await js('__paddock.t8.enfocadaExterna()')) !== null && (await enfocada()) === null, 'Ctrl+Shift+→ from a console lands on an outside card (and only one thing has the focus)');
  const primero = await js('__paddock.t8.enfocadaExterna()');
  await tecla('Down', cs); await tecla('Up', cs);
  comprobar(!!(await js('__paddock.t8.enfocadaExterna()')), 'Ctrl+Shift+↑↓ move between cards');
  await tecla('Left', cs); comprobar((await enfocada()) !== null && (await js('__paddock.t8.enfocadaExterna()')) === null, 'Ctrl+Shift+← goes back to a console (the card lets go of the focus)');
  await tecla('5', cs); comprobar((await js('__paddock.t8.enfocadaExterna()')) === 'fake-session-3', 'Ctrl+Shift+5 focuses outside card number 5');
  await tecla('PageUp'); await tecla('PageDown');
  comprobar(!!(await js('__paddock.t8.enfocadaExterna()')), 'PgUp / PgDn scroll the live view without leaving the card');
  await tecla('3', cs); await tecla('Return');
  await hasta(async () => hypr.activa === '0x55001a' && hypr.clientes[0].fullscreen === 1, 5000);
  comprobar(hypr.log.some((l) => l === 'hl.dsp.focus({ window = "address:0x55001a" })') && hypr.log.some((l) => l.includes('address:0x55001a", mode = "maximized", action = "set"')), 'Enter on a card: focus + maximize of THAT terminal window (fake Hyprland)');
  await paddock('back'); hypr.activa = '0x77700b';
  await js('__paddock.encuadrarTodo()'); await espera(700);   // cards are grouped by folder: bring them all into view
  await clic(centro(await rectSel('.consola.externa[data-externa="fake-session-2"] .cab .sub')));   // a plain click on the card jumps (no double click needed)
  await hasta(async () => hypr.activa === '0x55002a', 5000);
  comprobar(true, 'T13: a plain click on the header jumps to the real terminal');
  await paddock('back'); hypr.activa = '0x77700b'; await espera(900);   // the 700 ms "one jump" guard of the card
  raton('mouseDown', ...Object.values(centro(await rectSel('.consola.externa[data-externa="fake-session-2"] .b-ir'))));
  raton('mouseUp', ...Object.values(centro(await rectSel('.consola.externa[data-externa="fake-session-2"] .b-ir'))));
  await hasta(async () => hypr.activa === '0x55002a', 5000);
  comprobar(true, 'the header button jumps to the real terminal too');
  let o = await paddock('jump', '3'); comprobar(o.code === 0 && /Jumped to #3/.test(o.out), `paddock jump 3 → ${o.out.trim()}`);
  o = await paddock('back'); comprobar(o.code === 0 && hypr.activa === '0x77700b' && hypr.clientes.slice(0, 3).every((c) => c.fullscreen === 0), 'paddock back: un-maximized, focus returned to the Paddock window (class paddock)');

  // ---- N: goes to the card on the board (does not touch the real window)
  const logAntes = hypr.log.length;
  await js('document.activeElement && document.activeElement.blur()');
  await tecla('N'); await espera(300);
  comprobar((await js('__paddock.t8.enfocadaExterna()')) === 'fake-session-2' && hypr.log.length === logAntes, 'N goes to the first card that needs you, on the board (the real window is not moved)');
  await tecla('N'); comprobar((await js('__paddock.t8.enfocadaExterna()')) === 'fake-session-3', 'N again: the next one');

  // ---- focus mode on an outside card
  await js('document.activeElement && document.activeElement.blur()');
  await tecla('4', cs); await tecla('F', cs); await espera(700);
  const f = await js('__paddock.t8.focoExterna()'), vp = await js('({ w: innerWidth, h: innerHeight })');
  const rc = await rectSel('.consola.externa.foco-total');
  comprobar(f && f.id === 'fake-session-2', 'Ctrl+Shift+4 then Ctrl+Shift+F on an outside card: focus mode');
  comprobar(rc.w >= vp.w - 2 && rc.h >= vp.h - 56 && Math.abs(f.z - 1) < 0.001, `the live view fills the window (${Math.round(rc.w)}x${Math.round(rc.h)} of ${vp.w}x${vp.h}) at 100 %`);
  comprobar((await js('document.querySelectorAll(".consola.foco-total").length')) === 1 && (await js('getComputedStyle(document.querySelector(".riel")).visibility')) === 'hidden', 'the rest of the board is hidden');
  await foto('foco', 500);
  await tecla('1', cs); await espera(500);
  comprobar(((await js('__paddock.t8.foco()')) || {}).id === ids[0] && !(await js('__paddock.t8.focoExterna()')), 'Ctrl+Shift+1 in focus mode: focus mode moves from the card to console 1');
  await tecla('3', cs); await espera(500);
  comprobar(((await js('__paddock.t8.focoExterna()')) || {}).id === 'fake-session-1' && !(await js('__paddock.t8.foco()')), 'Ctrl+Shift+3: and back to an outside card');
  await js('document.activeElement && document.activeElement.blur()'); await tecla('Escape'); await espera(500);
  comprobar(!(await js('__paddock.t8.focoExterna()')) && !(await js('__paddock.t8.foco()')), 'Esc leaves focus mode');

  // ---- move a card by dragging its header: it stays, and its position is saved by session id
  await js('__paddock.encuadrarTodo()'); await espera(400);
  const c3 = await tarjeta('fake-session-3'), h3 = await rectSel('.consola.externa[data-externa="fake-session-3"] .cab');
  const p0 = { x: h3.x + 140, y: h3.y + h3.h / 2 };
  raton('mouseMove', p0.x, p0.y); await espera(40); raton('mouseDown', p0.x, p0.y);
  for (let k = 1; k <= 6; k++) { raton('mouseMove', p0.x + k * 20, p0.y + k * 10, { modifiers: ['leftButtonDown'] }); await espera(30); }
  raton('mouseUp', p0.x + 120, p0.y + 60); await espera(700);
  comprobar(!(await js("document.body.classList.contains('arrastrando')")), 'the drag ended cleanly');
  const c3b = await tarjeta('fake-session-3');
  comprobar(c3b.caja.x !== c3.caja.x && c3b.caja.y !== c3.caja.y, `dragging the header moves the card (${c3.caja.x},${c3.caja.y}) → (${c3b.caja.x},${c3b.caja.y})`);
  await espera(800);
  const guardadas = await js('__paddock.t8.guardado()');
  comprobar(guardadas.length === 3 && JSON.stringify(guardadas.find((g) => g.id === 'fake-session-3').caja) === JSON.stringify(c3b.caja), 'positions are kept by session id (saved in tablero.json)');

  // ---- mission map
  await js('__paddock.mapaAbrir()'); await espera(500);
  const filas = await js('__paddock.mapaFilas()');
  comprobar(filas.some((r) => /api-server/.test(r.texto)) && filas.some((r) => /docs-site/.test(r.texto)) && filas.some((r) => /Kira/.test(r.texto)), 'the mission map lists consoles and outside cards');
  comprobar((await js('__paddock.mapaGrupos().find((g) => g.clave === "necesita").items.length')) === 2, 'both outside cards are under "Needs you"');
  await foto('mapa', 300); await js('__paddock.mapaCerrar()');

  // ---- a session ends: the card says Ended for ~10 s and goes away; the moved one stays, dimmed
  process.kill(pids[0], 'SIGKILL'); process.kill(pids[2], 'SIGKILL');
  fs.rmSync(path.join(dirSes, `${pids[0]}.json`), { force: true }); fs.rmSync(path.join(dirSes, `${pids[2]}.json`), { force: true });
  await hasta(async () => { const x = await tarjeta('fake-session-1'); return !!x && x.fin; }, 6000);
  const fin = await tarjeta('fake-session-1');
  comprobar(/Ended/.test(fin.texto) && fin.estado === 'detenida', 'an ended session: its card says "Ended"');
  await foto('terminada', 300);
  await hasta(async () => !(await tarjeta('fake-session-1')), 16000);
  comprobar(!!(await tarjeta('fake-session-3')) && (await tarjeta('fake-session-3')).fin, 'it disappears after about 10 s; the card the user moved stays (dimmed)');

  // ---- Ctrl+T still opens Claude Code in the folder of the focused console
  await js(`__paddock.enfocarId(${ids[0]})`); await espera(200);
  const antesN = await js('__paddock.cantidad()');
  await tecla('T', ['control']); await espera(1200);
  const ultimo = await js('__paddock.todas().sort((a, b) => b.id - a.id)[0]');
  comprobar((await js('__paddock.cantidad()')) === antesN + 1 && ultimo.agente === 'claude' && (await enfocada()) === ultimo.id, 'Ctrl+T opens the default agent without a picker (the new console is placed clear of the cards)');

  // cleanup: the sleeping processes and the session files
  await js('__paddock.cerrarTodo()');
  for (const p of pids) { try { process.kill(p, 'SIGKILL'); } catch {} }
  fs.rmSync(dirSes, { recursive: true, force: true });
  main.ponerHypr({ disponible: false, run: async () => { throw new Error('off'); } });   // otherwise the fake terminal windows would still show as Shell cards
  await hasta(async () => (await js('__paddock.t8.externas().length')) === 0, 8000);
  // the dimmed card of the session the user moved stays until removed by hand: remove it so the next part starts with no outside cards
  await js(`document.querySelectorAll('.consola.externa.terminada [aria-label="Remove this card"]').forEach((b) => b.click())`); await espera(300);
  comprobar((await js('__paddock.t8.tarjetas().length')) === 0, 'the leftover ended card is removed (clean board for the next part)');
  await js('__paddock.encuadrarTodo()'); await js('document.activeElement && document.activeElement.blur()');
  await tecla('?'); await foto('ayuda', 700); await tecla('Escape');
}

module.exports = { t9 };
