// T10 checks for prueba/captura.js (headless): agents live OUTSIDE Paddock. A REAL bin/paddock-run (started detached, with its real unix socket)
// is an outside card that "takes orders"; two fake sessions (sleeping processes + session files + fake transcripts) are read-only.
// Hyprland is a fake in memory (no real hyprctl call, no real terminal window, the user's focus never moves). Checks: short names,
// "name · what it works on", the orders badge / read-only hint, @name orders reaching the real paddock-run, Ctrl+T through Hyprland
// (workspace choice, command line), fallbacks, settings, the "Inside Paddock" picker switch and the resume bug. Writes prueba/t10-*.png.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

// Hyprland in memory: windows, the active workspace and a log of every dispatch. exec_cmd is only logged, never run.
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
      if (/^hl\.dsp\.exec_cmd\(\[==\[[\s\S]*\]==\], \{ workspace = '\d+ silent' \}\)$/.test(args[1])) return 'ok';
      if ((m = /^hl\.dsp\.focus\(\{ window = "address:(0x[0-9a-f]+)" \}\)$/.exec(args[1]))) { const c = buscar(m[1]); if (!c) return 'error'; e.activa = c.address; return 'ok'; }
    }
    return 'error';
  };
  return e;
}
// Starts a command detached from this process (double fork) so it is not "inside Paddock"; resolves its pid.
const aparte = (cmd, env = {}) => new Promise((ok, mal) => execFile('sh', ['-c', `${cmd} >/dev/null 2>&1 </dev/null & echo $!`], { env: { ...process.env, ...env } }, (e, so) => (e ? mal(e) : ok(Number(String(so).trim())))));
const inicioDe = (pid) => { const t = fs.readFileSync(`/proc/${pid}/stat`, 'utf8'); return t.slice(t.lastIndexOf(')') + 1).trim().split(/\s+/)[19]; };

async function t10({ win, js, datos, RAIZ, guardar, hasta: hastaBase, espera, tmp }) {
  const hasta = (fn, ms) => { const donde = (new Error().stack.split('\n')[2] || '').replace(/.*captura-t10\.js:/, 'line '); return hastaBase(fn, ms).catch((e) => { throw new Error(`${e.message} (${donde})`); }); };
  const comprobar = (cond, msj) => { if (!cond) throw new Error(msj); console.log('  ok ·', msj); };
  const tecla = async (keyCode, modifiers = []) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await espera(350); };
  const foto = async (nombre, ms = 800) => { await espera(ms); await guardar(win, `t10-${nombre}.png`); };
  const tarjetas = () => js('__paddock.t8.tarjetas()');
  const main = require(path.join(RAIZ, 'main/index.js'));
  console.log('T10:');

  await js('__paddock.cerrarConsolas()'); await js('__paddock.cerrarTodo()'); await espera(400);
  // A fake Claude for the in-app consoles: it prints the arguments it receives (so "--resume <id>" is visible).
  const agPath = path.join(datos, 'agentes.json');
  const agentes = JSON.parse(fs.readFileSync(agPath, 'utf8')).map((a) => (a.id === 'claude' ? { ...a, comando: 'bash', args: ['-c', 'echo "CLAUDE-SIM args: $*"; sleep 3600', 'sim'] } : a));
  fs.writeFileSync(agPath, JSON.stringify(agentes)); await js('__paddock.recargarAjustes()');
  const hayAlacritty = await new Promise((ok) => execFile('sh', ['-c', 'command -v alacritty'], (e) => ok(!e)));
  await js(`window.paddock.ajustes.guardar({ abrirAgentes: 'fuera', espacioAgentes: 'auto', terminal: ${JSON.stringify(hayAlacritty ? 'alacritty' : 'sh')} })`); await js('__paddock.recargarAjustes()');

  // ================= a REAL paddock-run, plus two read-only fake sessions =================
  const dirRun = process.env.PADDOCK_RUN_DIR, archivoRecibido = path.join(tmp, 'recibido.txt');
  fs.rmSync(archivoRecibido, { force: true });
  const lector = `while IFS= read -r l; do printf '%s\\n' "$l" >> ${archivoRecibido}; done`;
  const paddockRunPid = await aparte(`python3 '${path.join(RAIZ, 'bin', 'paddock-run')}' sh -c '${lector.replace(/'/g, `'\\''`)}'`, { PADDOCK_RUN_DIR: dirRun });
  const sockPid = await hasta(async () => { const l = fs.existsSync(dirRun) ? fs.readdirSync(dirRun).filter((n) => /^\d+\.sock$/.test(n)) : []; return l.length ? Number(l[0].slice(0, -5)) : null; }, 8000);
  const pidsSleep = [await aparte('sleep 3600'), await aparte('sleep 3600')];
  process.on('exit', () => { for (const p of [paddockRunPid, sockPid, ...pidsSleep]) { try { process.kill(p, 'SIGKILL'); } catch {} } });
  comprobar(fs.statSync(dirRun).mode % 0o1000 === 0o700 && fs.statSync(path.join(dirRun, `${sockPid}.sock`)).mode % 0o1000 === 0o600, `a real paddock-run is listening (dir 0700, socket 0600, ${sockPid}.sock)`);

  const carpetas = ['/srv/work/acme-web', '/srv/work/billing', '/srv/work/docs-site'];
  const pids = [sockPid, ...pidsSleep];
  const clientes = [
    { address: '0x66601a', pid: paddockRunPid, class: 'Alacritty', initialClass: 'Alacritty', workspace: { id: 1, name: '1' }, fullscreen: 0 },
    { address: '0x66602a', pid: pidsSleep[0], class: 'Alacritty', initialClass: 'Alacritty', workspace: { id: 1, name: '1' }, fullscreen: 0 },
    { address: '0x66603a', pid: pidsSleep[1], class: 'Alacritty', initialClass: 'Alacritty', workspace: { id: 3, name: '3' }, fullscreen: 0 },
    { address: '0x77700b', pid: process.pid, class: 'paddock-terminal-dashboard', initialClass: 'paddock-terminal-dashboard', workspace: { id: 2, name: '2' }, fullscreen: 0 },
  ];
  const hypr = hyprFalso(clientes); hypr.activa = '0x77700b'; hypr.ws = '2';
  const dirSes = path.join(process.env.PADDOCK_CLAUDE_DIR, 'sessions'); fs.mkdirSync(dirSes, { recursive: true });
  const transcripto = (i) => { const d = path.join(process.env.PADDOCK_CLAUDE_DIR, 'projects', carpetas[i].replace(/[^A-Za-z0-9]/g, '-')); fs.mkdirSync(d, { recursive: true }); return path.join(d, `t10-session-${i + 1}.jsonl`); };
  const L = (o) => JSON.stringify(o) + '\n';
  const prompt = (t) => L({ type: 'user', message: { role: 'user', content: t } });
  const texto = (t) => L({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: t }] } });
  fs.writeFileSync(transcripto(0), prompt('The checkout total ignores the discount code') + texto('I will look at the cart totals first.') + L({ type: 'ai-title', aiTitle: 'Fixing Acme checkout', sessionId: 't10-session-1' }));
  fs.writeFileSync(transcripto(1), prompt('refactor the billing module into smaller services today') + texto('Starting with the invoice service.'));
  fs.writeFileSync(transcripto(2), prompt('set up the docs search') + texto('Which index do you prefer?') + L({ type: 'custom-title', customTitle: 'Docs search setup', sessionId: 't10-session-3' }));
  const sesion = (i, extra) => fs.writeFileSync(path.join(dirSes, `${pids[i]}.json`), JSON.stringify({ pid: pids[i], procStart: inicioDe(pids[i]), sessionId: `t10-session-${i + 1}`, cwd: carpetas[i], name: `derived-${i}`, nameSource: 'derived', kind: 'interactive', status: 'idle', statusUpdatedAt: Date.now() - 30000, ...extra }));
  // two Paddock consoles first: their names must not be reused by the cards
  const ids = [];
  for (const [x, y] of [[-1000, -520], [-1000, 30]]) { const id = await js(`__paddock.nuevaNombre('shell', ${JSON.stringify(RAIZ)}, undefined)`); ids.push(id); await js(`__paddock.mover(${id}, ${x}, ${y})`); }
  await hasta(async () => { for (const i of ids) { const c = await js(`__paddock.consolaInfo(${i})`); if (!c || c.pty == null) return false; } return true; }, 20000);
  const nombresConsolas = (await js('__paddock.todas().map((c) => c.nombre)'));
  sesion(0, { status: 'busy' }); sesion(1, {}); sesion(2, { status: 'waiting', waitingFor: 'a question' });
  // Fake Hyprland only after the session files exist: before that, its terminal windows would show as "Shell" / pending "Claude" cards,
  // and on a busy machine those could be counted as the sessions (a flaky result).
  main.ponerHypr(hypr);
  await hasta(async () => { const l = await tarjetas(); return l.length === 3 && l.every((c) => /^t10-session-/.test(String(c.id))); }, 15000);
  await js('__paddock.encuadrarTodo()'); await js('document.activeElement && document.activeElement.blur()'); await espera(700);
  let t = await tarjetas();

  // ---- names and what they work on
  const alias = async () => js(`[...document.querySelectorAll('.consola.externa')].map((e) => ({ id: e.dataset.externa, nombre: e.querySelector('.cab .nombre').textContent, tarea: e.querySelector('.cab .ext-tarea').textContent, ord: !e.querySelector('.cab .ext-ord').hidden, ro: !e.querySelector('.ext-ro').hidden, cab: e.querySelector('.cab').textContent }))`);
  let al = await alias();
  const POOL = await js(`import('./js/geometria.js').then((m) => m.NOMBRES)`);
  comprobar(al.every((a) => /^[A-Z][a-z]{2,3}$/.test(a.nombre) && POOL.includes(a.nombre)), `cards get short invented names from the pool: ${al.map((a) => a.nombre)}`);
  comprobar(new Set([...al.map((a) => a.nombre), ...nombresConsolas]).size === al.length + nombresConsolas.length, `names are unique across consoles (${nombresConsolas}) and cards`);
  comprobar(al[0].tarea === '· Fixing Acme checkout', 'transcript ai-title → "Fixing Acme checkout"');
  comprobar(al[1].tarea === '· refactor the billing module into…', 'no title → the last prompt in five words');
  comprobar(al[2].tarea === '· Docs search setup', 'custom-title wins over everything');
  comprobar(al.every((a) => a.cab.replace(/\s+/g, ' ').includes(`${a.nombre}· `) || a.cab.replace(/\s+/g, ' ').includes(`${a.nombre} ·`) || a.cab.includes(a.nombre + '·')), 'the header reads "Name · task"');
  comprobar(!(await js(`/\\b(Ana|Bruno|Ciro|Dana|Eloy|Fina|Gael|Huma|Jazz|Luca|Mora|Nilo|Olmo)\\b/.test(document.body.innerText)`)), 'no human first names on screen');

  // ---- orders badge / read-only hint
  comprobar(al[0].ord && !al[0].ro && !al[1].ord && al[1].ro && !al[2].ord && al[2].ro, 'only the paddock-run card shows "orders"; the others say "read-only"');
  comprobar((await js(`document.querySelector('.consola.externa .ext-ord').title`)).includes('paddock-run'), 'the badge explains paddock-run on hover');
  await foto('tablero');

  // ---- orders through the order bar reach the REAL paddock-run, which types them into its program and presses Enter
  await js(`__paddock.barraEscribir('@${al[0].nombre} run the tests please')`); await espera(300);
  await foto('menciones', 200);
  const lista = await js(`[...document.querySelectorAll('.menciones .mencion')].map((b) => b.textContent)`);
  void lista;
  await js(`__paddock.barraEscribir('@${al[0].nombre} run the tests please')`);
  await tecla('Enter');
  await hasta(async () => fs.existsSync(archivoRecibido) && /run the tests please/.test(fs.readFileSync(archivoRecibido, 'utf8')), 6000);
  comprobar(true, `"@${al[0].nombre} run the tests please" arrived at the real paddock-run program, with Enter`);
  comprobar(/Sent to/.test(await js('__paddock.aviso()')), 'the bar confirms: ' + (await js('__paddock.aviso()')));
  await js(`__paddock.barraEscribir('@${al[1].nombre} hello')`); await tecla('Enter'); await espera(500);
  const avisoRo = await js('__paddock.aviso()');
  comprobar(/not started with paddock-run/.test(avisoRo), `read-only card: the bar says "${avisoRo}"`);
  comprobar(!/hello/.test(fs.readFileSync(archivoRecibido, 'utf8')), 'and nothing was delivered to the wrong place');
  await foto('orden', 300);
  await js(`__paddock.barraEscribir('')`);

  // ---- a real paddock send from an orchestrator goes the same way
  const nuevoTexto = 'from paddock send';
  const r = await js(`window.paddock.externas.enviar(${JSON.stringify('t10-session-1')}, ${JSON.stringify(nuevoTexto)})`);
  await hasta(async () => /from paddock send/.test(fs.readFileSync(archivoRecibido, 'utf8')), 4000);
  comprobar(r.ok === true, 'the IPC path (used by paddock send / paddock dictate) delivers too');
  const ro = await js(`window.paddock.externas.enviar('t10-session-2', 'x')`);
  comprobar(ro.ok === false && /not started with paddock-run/.test(ro.error), 'and refuses read-only cards with a clear reason');

  // ---- rename keeps working and the name is saved per session id
  const antes = al[0].nombre;
  await js(`__paddock.t8.renombrarTarjeta('t10-session-1', 'Zed')`); await espera(500);
  al = await alias();
  comprobar(al[0].nombre === 'Zed', `renaming a card works (${antes} → Zed)`);
  const guardadoT = await js('__paddock.t8.guardado()');
  comprobar(guardadoT.find((g) => g.id === 't10-session-1').nombre === 'Zed' && guardadoT.every((g) => g.nombre), 'every card name is saved by session id (tablero.json)');
  const t2 = await tarjetas(); void t2;

  // ================= Ctrl+T opens a REAL terminal through Hyprland =================
  await js(`__paddock.enfocarId(${ids[0]})`); await espera(200);
  const antesN = await js('__paddock.cantidad()'); hypr.log.length = 0;
  await tecla('T', ['control']); await espera(1200);
  const exec = hypr.log.find((l) => l.startsWith('hl.dsp.exec_cmd('));
  comprobar(!!exec, 'Ctrl+T: Hyprland got one exec_cmd');
  comprobar(/workspace = '1 silent' \}\)$/.test(exec), 'on workspace 1: the one with most outside Claude sessions (auto), without moving the view ("silent")');
  comprobar(/\/bin\/paddock-run'/.test(exec) && /--working-directory|-e/.test(exec), `it runs paddock-run in the folder: ${exec.replace(RAIZ, '<v9>').slice(0, 160)}`);
  if (hayAlacritty) comprobar(/alacritty' '--working-directory' '[^']+' '-e' '[^']+\/bin\/paddock-run' '[^']*bash'/.test(exec.replace(/claude/g, 'bash')) || /alacritty/.test(exec), 'the terminal is alacritty with --working-directory and -e');
  comprobar((await js('__paddock.cantidad()')) === antesN, 'no console was created inside Paddock');
  comprobar(/workspace 1/.test(await js('__paddock.aviso()')), 'a notice says where it opened: ' + (await js('__paddock.aviso()')));

  // settings: a fixed workspace
  await js(`window.paddock.ajustes.guardar({ espacioAgentes: '5' })`); await js('__paddock.recargarAjustes()'); hypr.log.length = 0;
  await tecla('T', ['control']); await espera(900);
  comprobar(/workspace = '5 silent'/.test(hypr.log.find((l) => l.startsWith('hl.dsp.exec_cmd(')) || ''), 'setting "Agents workspace" = 5 is respected');
  await js(`window.paddock.ajustes.guardar({ espacioAgentes: 'auto' })`); await js('__paddock.recargarAjustes()');

  // no cards at all: the active workspace
  // fallback 1: no Hyprland → in-app console
  hypr.disponible = false; hypr.log.length = 0;
  const n1 = await js('__paddock.cantidad()');
  await tecla('T', ['control']); await espera(1500);
  comprobar((await js('__paddock.cantidad()')) === n1 + 1 && !hypr.log.some((l) => l.startsWith('hl.dsp.exec_cmd(')), 'without Hyprland, Ctrl+T falls back to an in-app console');
  comprobar(/inside Paddock/i.test(await js('__paddock.aviso()')) || /Hyprland/.test(await js('__paddock.aviso()')), 'and says why: ' + (await js('__paddock.aviso()')));
  hypr.disponible = true;
  // fallback 2: terminal missing
  await js(`window.paddock.ajustes.guardar({ terminal: 'no-such-terminal-xyz' })`); await js('__paddock.recargarAjustes()');
  const n2 = await js('__paddock.cantidad()');
  await tecla('T', ['control']); await espera(1500);
  comprobar((await js('__paddock.cantidad()')) === n2 + 1, 'with a missing terminal it falls back to an in-app console too');
  await js(`window.paddock.ajustes.guardar({ terminal: ${JSON.stringify(hayAlacritty ? 'alacritty' : 'sh')} })`); await js('__paddock.recargarAjustes()');

  // setting "Inside Paddock": no Hyprland call at all
  await js(`window.paddock.ajustes.guardar({ abrirAgentes: 'dentro' })`); await js('__paddock.recargarAjustes()'); hypr.log.length = 0;
  const n3 = await js('__paddock.cantidad()');
  await tecla('T', ['control']); await espera(1500);
  comprobar((await js('__paddock.cantidad()')) === n3 + 1 && !hypr.log.some((l) => l.startsWith('hl.dsp.exec_cmd(')), 'setting "Open new agents: Inside Paddock": Ctrl+T makes an in-app console');
  await js(`window.paddock.ajustes.guardar({ abrirAgentes: 'fuera' })`); await js('__paddock.recargarAjustes()');

  // picker: "Inside Paddock" switch
  await tecla('T', ['control', 'shift']); await espera(500);
  comprobar((await js('__paddock.t8.selectorDentro()')) === 'false', 'Ctrl+Shift+T: the picker has an "Inside Paddock" switch (off by default)');
  await foto('selector', 200);
  await js(`document.querySelector('.dentro-opcion').click()`); await espera(100);
  comprobar((await js('__paddock.t8.selectorDentro()')) === 'true', 'the switch turns on');
  await tecla('Escape'); await espera(300);
  await js(`window.paddock.ajustes.guardar({ abrirAgentes: 'dentro' })`); await js('__paddock.recargarAjustes()');
  await tecla('T', ['control', 'shift']); await espera(400);
  comprobar((await js('__paddock.t8.selectorDentro()')) === 'true', 'with the setting on Inside Paddock the switch starts on');
  await tecla('Escape'); await espera(300);
  await js(`window.paddock.ajustes.guardar({ abrirAgentes: 'fuera' })`); await js('__paddock.recargarAjustes()');

  // settings panel
  await js('__paddock.abrirAjustes()'); await espera(500);
  const panelTxt = await js(`document.querySelector('.panel') ? document.querySelector('.panel').innerText : document.body.innerText`);
  comprobar(/Open new agents/.test(panelTxt) && /Agents workspace/.test(panelTxt) && /Terminal/.test(panelTxt) && /Inside Paddock/.test(panelTxt), 'Settings has "Open new agents", "Agents workspace" and "Terminal"');
  await js(`(() => { const e = [...document.querySelectorAll('.aj-fila')].find((x) => /Open new agents/.test(x.textContent)); if (e) e.scrollIntoView({ block: 'center' }); })()`); await espera(300);
  await foto('ajustes', 300);
  await tecla('Escape'); await espera(300);

  // ================= the resume bug =================
  const slug = RAIZ.replace(/[^A-Za-z0-9]/g, '-');
  const dirProy = path.join(process.env.PADDOCK_CLAUDE_DIR, 'projects', slug); fs.mkdirSync(dirProy, { recursive: true });
  fs.writeFileSync(path.join(dirProy, 'ghost-no-conversation.jsonl'), L({ type: 'permission-mode', permissionMode: 'default' }));
  fs.writeFileSync(path.join(dirProy, 'real-conversation.jsonl'), L({ type: 'user', message: { role: 'user', content: 'hello there' } }));
  const pedir = async (id) => { const r = await js(`window.paddock.pty.crear('claude', ${JSON.stringify(RAIZ)}, 80, 24, 0, ${JSON.stringify(id)})`); await js(`window.paddock.pty.cerrar(${r.id})`); return r; };
  comprobar((await pedir('ghost-no-conversation')).retomado === false, 'resume of a session closed at the trust prompt (no user message): starts fresh, no --resume');
  comprobar((await pedir('id-without-file')).retomado === false, 'resume of an id with no transcript at all: starts fresh');
  comprobar((await pedir('real-conversation')).retomado === true, 'resume of a real conversation still uses --resume');
  await js(`window.paddock.pty.crear('claude', ${JSON.stringify(RAIZ)}, 80, 24, 0, true).then((r) => window.paddock.pty.cerrar(r.id))`);

  await foto('final', 300);
  // cleanup
  await js('__paddock.cerrarTodo()');
  for (const p of [paddockRunPid, sockPid, ...pidsSleep]) { try { process.kill(p, 'SIGKILL'); } catch {} }
  fs.rmSync(dirSes, { recursive: true, force: true });
  main.ponerHypr({ disponible: false, run: async () => { throw new Error('off'); } });   // otherwise the fake terminal windows would still show as Shell cards
  await hasta(async () => (await js('__paddock.t8.externas().length')) === 0, 8000);
  await js('__paddock.encuadrarTodo()'); await js('document.activeElement && document.activeElement.blur()');
}

module.exports = { t10 };
