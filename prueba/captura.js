// Headless visual check: opens the app in Electron, creates 3 Shell consoles with an echo,
// waits for them to draw and saves prueba/captura-t1.png (plus two helper shots: picker and settings).
// Usage: node prueba/captura.js   (re-launches itself under Electron)
const path = require('path');
const fs = require('fs');
const os = require('os');

if (!process.versions.electron) {
  const electron = require('electron'); // in Node, this is the path to the executable
  const { spawnSync } = require('child_process');
  const r = spawnSync(electron, [__filename, '--ozone-platform=headless', '--ozone-override-screen-size=1600,1000', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--password-store=basic'], { stdio: ['ignore', 'inherit', 'pipe'], timeout: 900000 });
  // Ignore dbus / fontconfig noise from the headless environment; keep real errors.
  const err = String(r.stderr || '').split('\n').filter((l) => l && !/dbus|Fontconfig|gl_display|egl|viz_main|gpu_init|command_buffer|ozone/i.test(l));
  if (err.length) process.stderr.write(err.join('\n') + '\n');
  process.exit(r.status === null ? 1 : r.status);
}

const { app, BrowserWindow } = require('electron');
const RAIZ = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-prueba-'));

// Sample vault (test/fixtures/boveda-ejemplo.js): one .md note per point, with its [[links]].
const EJEMPLO = require(path.join(RAIZ, 'test/fixtures/boveda-ejemplo.js'));
const armarBoveda = () => EJEMPLO.escribirBoveda(path.join(tmp, 'boveda'));
const datos = path.join(tmp, 'datos');
fs.mkdirSync(datos, { recursive: true });
fs.writeFileSync(path.join(datos, 'ajustes.json'), JSON.stringify({ boveda: armarBoveda(), carpeta: RAIZ, bienvenida: true, voz: { modo: 'off' } }));
fs.writeFileSync(path.join(datos, 'ventana.json'), JSON.stringify({ width: 1600, height: 1000 }));
// Fake "Claude" agent to test hooks and resume without a real session: a bash script that prints the arguments it
// receives (so --settings <file> and --resume <id> are visible). It behaves like Claude: state via hooks and resume.
{
  const G = require(path.join(RAIZ, 'main/agentes.js'));
  const base = G.AGENTES_DEFECTO.map((a) => ({ ...a, args: [...a.args], ...(a.resume ? { resume: [...a.resume] } : {}) }));
  base.push({ id: 'orq-sim', nombre: 'Orchestrator (sim)', comando: 'bash', args: ['-c', 'echo ORQ-SIM-READY; cat', 'sim'], icono: 'hexagono', color: '#CFC9C1', estado: 'salida' });
  base.push({ id: 'claude-sim', nombre: 'Claude (sim)', comando: 'bash', args: ['-c', 'echo "CLAUDE-SIM args: $*"; echo "CFG=$(printenv CLAUDE_CONFIG_DIR || echo none)"; sleep 3600', 'sim'], icono: 'chispa', color: '#D97757', estado: 'hooks-claude', resume: ['--resume', '{id}'], perfilEnv: 'CLAUDE_CONFIG_DIR' });
  fs.writeFileSync(path.join(datos, 'agentes.json'), JSON.stringify(base));
}
process.env.PADDOCK_DATOS = datos;
// Sample Claude transcripts live here (the usage panel reads PADDOCK_CLAUDE_DIR instead of ~/.claude)
process.env.PADDOCK_CLAUDE_DIR = path.join(tmp, 'claude');
// paddock-run sockets of the tests live here (never the real $XDG_RUNTIME_DIR/paddock-run)
process.env.PADDOCK_RUN_DIR = path.join(tmp, 'paddock-run');
// Predictable test shell: zsh without .zshrc opens an assistant that swallows typed input.
const zdot = path.join(tmp, 'zsh');
fs.mkdirSync(zdot, { recursive: true });
fs.writeFileSync(path.join(zdot, '.zshrc'), "PROMPT='%F{8}%1~%f %F{red}❯%f '\n");
process.env.ZDOTDIR = zdot;
// Diagram exports (PNG, .excalidraw) go here instead of opening a save dialog
process.env.PADDOCK_EXPORT_DIR = path.join(tmp, 'exportaciones');
fs.mkdirSync(process.env.PADDOCK_EXPORT_DIR, { recursive: true });
process.env.PADDOCK_PRUEBA = '1';

const HALLAZGOS = {};
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function hasta(fn, ms = 15000, cada = 150) {
  const t0 = Date.now();
  for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() - t0 > ms) throw new Error('se acabó el tiempo esperando'); await espera(cada); }
}
async function guardar(win, nombre) {
  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.join(__dirname, nombre), img.toPNG());
  console.log('guardada', path.join('prueba', nombre), img.getSize());
}

// ---------- real interactions (simulated mouse) ----------
async function interacciones(win, js) {
  const raton = (type, x, y, extra = {}) => win.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, ...extra });
  async function arrastrar(x0, y0, dx, dy) {
    raton('mouseDown', x0, y0); await espera(50);
    for (let k = 1; k <= 8; k++) { raton('mouseMove', x0 + (dx * k) / 8, y0 + (dy * k) / 8, { modifiers: ['leftButtonDown'] }); await espera(25); }
    raton('mouseUp', x0 + dx, y0 + dy); await espera(200);
  }
  const caja = async (i) => (await js('__paddock.estados()'))[i].caja;
  const comprobar = (cond, msj) => { if (!cond) throw new Error(msj); console.log('  ok ·', msj); };
  console.log('interacciones:');
  // move by dragging the header
  let c0 = await caja(0), cab = await js('__paddock.rect(0, ".cab")'), z = await js('__paddock.zoom()');
  await arrastrar(cab.x + 70, cab.y + cab.h / 2, -60, 40);
  let c1 = await caja(0);
  comprobar(Math.abs(c1.x - c0.x - -60 / z) < 3 && Math.abs(c1.y - c0.y - 40 / z) < 3, `mover: (${c0.x},${c0.y}) → (${c1.x},${c1.y})`);
  // resize from the corner: the PTY gets more columns
  const cols0 = await js('__paddock.cols(0)'), asa = await js('__paddock.rect(0, ".asa")');
  await arrastrar(asa.x + asa.w / 2, asa.y + asa.h / 2, 120, 60); await espera(300);
  const c2 = await caja(0), cols1 = await js('__paddock.cols(0)');
  comprobar(c2.w > c1.w + 100 && cols1 > cols0, `agrandar: ${c1.w}x${c1.h} → ${c2.w}x${c2.h}, columnas ${cols0} → ${cols1}`);
  await js(`__paddock.escribir(0, 'stty size\\r')`);
  await hasta(async () => (await js('__paddock.texto(0)')).includes(` ${cols1}\n`) || (await js('__paddock.texto(0)')).match(new RegExp(`\\d+ ${cols1}`)), 5000);
  comprobar(true, `el PTY ve ${cols1} columnas (stty size)`);
  // editable name
  comprobar((await js('__paddock.renombrar(0, "Revisora")')) === 'Revisora', 'renombrar con doble clic');
  // duplicate and close (asks for confirmation because the process is still alive)
  await js('__paddock.boton(0, 2)'); await espera(800);
  // the first card was just resized by hand (it may touch a neighbor); the others must not overlap
  const sinGrande = await js('(() => { const r = [...document.querySelectorAll(".consola")].slice(1).map((e) => e.getBoundingClientRect()); return r.some((a, i) => r.some((b, j) => i < j && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)); })()');
  comprobar((await js('__paddock.cantidad()')) === 4 && !sinGrande, 'duplicar: 4 consolas, las nuevas sin encimarse');
  const nueva = await js('__paddock.ultima()');
  await hasta(async () => (await js('__paddock.estados()'))[nueva].pty, 5000);
  await js(`__paddock.boton(${nueva}, 3)`); await espera(1200); // software WebGL (no GPU) is slow to draw frames
  comprobar(await js('!!document.querySelector(".velo-dialogo")'), 'cerrar pide confirmación');
  await guardar(win, 'captura-t1-confirmar.png');
  await js('document.querySelector(".velo-dialogo .boton.peligro").click()'); await espera(400);
  comprobar((await js('__paddock.cantidad()')) === 3, 'cerrar: vuelven a ser 3');
  // end the process and restart
  await js(`__paddock.escribir(2, 'exit\\r')`);
  await hasta(async () => (await js('__paddock.estados()'))[2].estado === 'detenida', 5000);
  comprobar(true, 'exit → chip "Detenida"');
  await js('__paddock.boton(2, 1)');
  await hasta(async () => { const e = (await js('__paddock.estados()'))[2]; return e.pty && e.estado !== 'detenida'; }, 6000);
  comprobar(true, 'reiniciar → vuelve a estar viva');
  // shortcuts with focus inside a terminal: Ctrl+T opens the picker, Esc closes it, Ctrl+, opens Settings
  const tecla = async (keyCode, modifiers = []) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await espera(250); };
  await js('__paddock.enfocar(1)'); await espera(150);
  await tecla('T', ['control', 'shift']);
  await hasta(() => js('!!document.querySelector(".flotante.selector:not(.saliendo)")'), 5000);
  comprobar(true, 'Ctrl+Shift+T (desde una terminal) abre el selector (Ctrl+T abre Claude directo: lo prueba captura-t9)');
  await tecla('Escape');
  await hasta(() => js('!document.querySelector(".flotante.selector:not(.saliendo)")'), 5000);
  comprobar(true, 'Esc cierra el selector');
  await tecla(',', ['control']);
  await hasta(() => js('document.querySelector(".panel").classList.contains("abierto")'), 5000);
  comprobar(true, 'Ctrl+, abre Ajustes');
  await tecla('Escape'); await espera(200);
  // zoom with the wheel over the background
  const z0 = await js('__paddock.zoom()');
  win.webContents.sendInputEvent({ type: 'mouseWheel', x: 1300, y: 880, deltaX: 0, deltaY: -120, wheelTicksY: -1, canScroll: true });
  const z1 = await hasta(async () => { const z = await js('__paddock.zoom()'); return Math.abs(z - z0) > 0.02 ? z : null; }, 3000).catch(() => z0);
  comprobar(Math.abs(z1 - z0) > 0.02, `rueda: zoom ${Math.round(z0 * 100)} % → ${Math.round(z1 * 100)} %`);
  // real Claude Code, if installed
  const ags = await js('window.paddock.ajustes.leer().then((e) => e.agentes)');
  if (!process.env.PADDOCK_SOLO && ags.find((a) => a.id === 'claude' && a.instalado)) {   // (not in a PADDOCK_SOLO run: it would start a real session)
    await js(`__paddock.nuevaConsola('claude', ${JSON.stringify(RAIZ)})`);
    const i = await js('__paddock.ultima()');
    await hasta(async () => (await js(`__paddock.texto(${i})`)).trim().length > 20, 15000);
    const t = (await js(`__paddock.texto(${i})`)).split('\n').map((l) => l.trim()).filter(Boolean);
    comprobar(true, `Claude Code arrancó en una consola real (${t.length} líneas; primera: «${t[0].slice(0, 60)}»)`);
    // real hooks: on start, Claude Code sends SessionStart (session_id) through the app socket
    // (the first run asks for a theme etc.: press Enter until the session starts)
    let sid = null;
    for (let k = 0; k < 8 && !sid; k++) { sid = await hasta(async () => (await js('__paddock.estados()'))[i].sessionId, 3500).catch(() => null); if (!sid) await js(`__paddock.escribir(${i}, '\\r')`); }
    console.log(sid ? `  ok · Claude real: el hook llegó (session_id ${sid.slice(0, 8)}…, estado ${(await js('__paddock.estados()'))[i].estado})` : '  ! Claude real: no llegó ningún hook en 20 s (¿sin login o pide confiar en la carpeta?)');
    HALLAZGOS.hookReal = !!sid;
    await espera(5000); // let it finish drawing its start screen
    await js(`__paddock.enfocar(${i})`); await espera(300);
    await guardar(win, 'captura-t1-claude.png');
    await js(`__paddock.boton(${i}, 3)`); await espera(250);
    await js('document.querySelector(".velo-dialogo .boton.peligro") && document.querySelector(".velo-dialogo .boton.peligro").click()'); await espera(300);
  }
  if (!['t4', 't5', 't6', 't7', 't9', 't10', 't13', 't14'].includes(process.env.PADDOCK_SOLO)) {   // PADDOCK_SOLO=t4 / t5 / t6 skips the T2/T3 section (faster while working on one part)
    await t2(win, js, tecla);
    await require('./captura-t3').t3({ win, js, tecla, datos, RAIZ, guardar, hasta, espera });
  }
  if (!['t5', 't6', 't7', 't9', 't10', 't13', 't14'].includes(process.env.PADDOCK_SOLO)) await require('./captura-t4').t4({ win, js, tecla, datos, RAIZ, guardar, hasta, espera, tmp });
  if (!['t6', 't7', 't9', 't10', 't13', 't14'].includes(process.env.PADDOCK_SOLO)) await require('./captura-t5').t5({ win, js, tecla, datos, RAIZ, guardar, hasta, espera, tmp });
  if (!['t7', 't9', 't10', 't13', 't14'].includes(process.env.PADDOCK_SOLO)) await require('./captura-t6').t6({ win, js, tecla, datos, RAIZ, guardar, hasta, espera, tmp });
  if (!['t9', 't10', 't13', 't14'].includes(process.env.PADDOCK_SOLO)) await require('./captura-t7').t7({ win, js, tecla, datos, RAIZ, guardar, hasta, espera, tmp });
  if (!['t10', 't13', 't14'].includes(process.env.PADDOCK_SOLO)) await require('./captura-t9').t9({ win, js, tecla, datos, RAIZ, guardar, hasta, espera, tmp });
  if (!['t9', 't13', 't14'].includes(process.env.PADDOCK_SOLO)) await require('./captura-t10').t10({ win, js, tecla, datos, RAIZ, guardar, hasta, espera, tmp });
  if (!process.env.PADDOCK_SOLO || process.env.PADDOCK_SOLO === 't13') await require('./captura-t13').t13({ win, js, tecla, datos, RAIZ, guardar, hasta, espera, tmp });
  if (!process.env.PADDOCK_SOLO || process.env.PADDOCK_SOLO === 't14') await require('./captura-t14').t14({ win, js, tecla, datos, RAIZ, guardar, hasta, espera, tmp });
  // settings: save, reload the page and check they persist
  await js('__paddock.abrirAjustes()'); await espera(300);
  await js('document.querySelector(".paso button[aria-label=\'Larger\']").click()'); await espera(400);
  await js('__paddock.cerrarTodo()');
  win.webContents.reload();
  await hasta(() => js('!!(window.__paddock && document.body.classList.contains("listo"))'));
  const aj = await js('window.paddock.ajustes.leer().then((e) => e.ajustes)');
  comprobar(aj.letra === 13, `ajustes guardados y recargados (letra ${aj.letra} px)`);
  const vueltas = await js('__paddock.restaurados()');
  comprobar(vueltas > 0 && (await js('__paddock.cantidad()')) === vueltas, `al recargar vuelven las ${vueltas} consolas guardadas (sin procesos huérfanos)`);
  // no vault: empty state
  await js('window.paddock.ajustes.guardar({ boveda: "" })'); await espera(800);
  comprobar(await js('!document.querySelector(".vacio-boveda").hidden'), 'sin bóveda: "Elegí tu bóveda de Obsidian"');
  await guardar(win, 'captura-t1-sin-boveda.png');
}


// ---------- live states, order bar, safe delivery, paste, shortcuts, resume ----------
const net = require('net');
async function t2(win, js, tecla) {
  const H = require(path.join(RAIZ, 'main/hooks.js'));
  const comprobar = (cond, msj) => { if (!cond) throw new Error(msj); console.log('  ok ·', msj); };
  const sock = H.rutaSocket(datos);
  // Simulates what hook.js does: writes one { c, p } line to the app socket.
  const hook = (id, ev, extra = {}) => new Promise((ok, mal) => {
    const s = net.connect(sock, () => s.end(JSON.stringify({ c: id, p: { hook_event_name: ev, session_id: `sesion-${id}`, ...extra } }) + '\n', ok));
    s.on('error', mal);
  }).then(() => espera(160));
  const estado = async (i) => (await js('__paddock.estados()'))[i].estado;
  const texto = async (i) => (await js(`__paddock.texto(${i})`)).replace(/\n/g, '');
  const clickEn = async (sel, i) => { const r = await js(`__paddock.rect(${i}, ${JSON.stringify(sel)})`); win.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(r.x + r.w / 2), y: Math.round(r.y + r.h / 2), button: 'left', clickCount: 1 }); win.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(r.x + r.w / 2), y: Math.round(r.y + r.h / 2), button: 'left', clickCount: 1 }); await espera(200); };
  const escribirTecla = async (txt) => { for (const ch of txt) { win.webContents.sendInputEvent({ type: 'keyDown', keyCode: ch }); win.webContents.sendInputEvent({ type: 'char', keyCode: ch }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: ch }); await espera(25); } };
  console.log('T2:');

  // ----- 8 consoles: 4 fake Claude (hooks) and 4 shells (by output)
  await js('__paddock.cerrarConsolas()'); await espera(300);
  for (const ag of ['claude-sim', 'claude-sim', 'claude-sim', 'claude-sim', 'shell', 'shell', 'shell', 'shell']) { await js(`__paddock.nuevaConsola(${JSON.stringify(ag)}, ${JSON.stringify(RAIZ)})`); await espera(200); }
  await hasta(async () => (await js('__paddock.estados()')).every((c) => c.pty), 10000);
  await espera(1500);
  const E = await js('__paddock.estados()');
  const [A, B, C, D, F, G, S1, S2] = E.map((c) => c.id), nom = E.map((c) => c.nombre);
  const args = await texto(0);
  console.log('  texto de la 1ª:', JSON.stringify(args.slice(0, 200)));
  comprobar(/CLAUDE-SIM args: --settings \S*hooks-claude\.json/.test(args), 'Claude (hooks): la app lanza el agente con --settings <archivo en userData>');
  comprobar(!/--resume/.test(args), 'consola nueva: sin --resume');

  // ----- real Claude, non-interactive (-p): its hooks go through main/hook.js (Electron's node) and the app socket
  {
    const { spawn } = require('child_process');
    const env = { ...process.env };
    for (const k of Object.keys(env)) if (/^(CLAUDE|AI_AGENT)/.test(k)) delete env[k];
    env.PADDOCK_SOCKET = sock; env.PADDOCK_CONSOLA_ID = String(S2);
    const vistos = [];
    const p = spawn('claude', ['-p', 'Respondé solo: hola', '--settings', path.join(datos, 'hooks-claude.json')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let salida = ''; p.stdout.on('data', (d) => { salida += d; }); p.stderr.on('data', (d) => { salida += d; });
    const fin = await new Promise((ok) => { const t = setTimeout(() => { p.kill(); ok('timeout'); }, 90000); p.on('error', () => { clearTimeout(t); ok('sin-claude'); }); p.on('exit', (c) => { clearTimeout(t); ok(c); }); });
    await espera(600);
    const e7 = (await js('__paddock.estados()'))[7];
    HALLAZGOS.hookPrint = fin === 0 && !!e7.sessionId;
    console.log(HALLAZGOS.hookPrint
      ? `  ok · Claude real (-p) con el hook de la app (Electron como node): llegó a la consola, session_id ${e7.sessionId.slice(0, 8)}…, estado ${e7.estado}`
      : `  ! Claude real (-p) no pudo probarse (salida ${fin}: ${JSON.stringify(salida.slice(0, 120))})`);
  }

  // ----- the 5 states via hooks (and shells via output)
  await hook(A, 'UserPromptSubmit', { prompt: 'x' });
  await hook(B, 'Notification', { message: 'Claude needs your permission to use Bash', notification_type: 'permission_prompt' });
  await hook(C, 'Notification', { message: 'Claude has a question: ¿Qué rama uso?', notification_type: 'elicitation_dialog' });
  await hook(D, 'Stop');
  await js(`__paddock.escribir(4, 'exit 3\\r')`);       // error: exited with a non-zero code
  await js(`__paddock.escribir(5, 'exit\\r')`);         // stopped: exited cleanly
  await hasta(async () => (await estado(4)) === 'error' && (await estado(5)) === 'detenida', 6000);
  comprobar((await estado(0)) === 'trabajando' && (await estado(1)) === 'necesita' && (await estado(3)) === 'listo', 'hooks: UserPromptSubmit → Trabajando · Notification → Te necesita · Stop → Listo');
  comprobar((await js('__paddock.estados()'))[1].mensaje.includes('permission'), 'Notification guarda el texto del mensaje');
  comprobar((await estado(4)) === 'error' && (await estado(5)) === 'detenida', 'proceso con código 3 → Error · proceso cerrado → Detenida');
  const ses = (await js('__paddock.estados()'))[0].sessionId;
  comprobar(ses === `sesion-${A}`, `se guarda el session_id que llega en los hooks (${ses})`);
  // output heuristic: a shell that writes goes to Working and back to Ready after ~2 s
  await js(`__paddock.escribir(6, 'sleep 0.3; echo hecho\\r')`);
  await hasta(async () => (await estado(6)) === 'trabajando', 3000);
  await hasta(async () => (await estado(6)) === 'listo', 6000);
  comprobar(true, 'shell (por salida): salida reciente → Trabajando · silencio ~2 s → Listo');
  const cont = await js('__paddock.contador()');
  comprobar(cont.visible && cont.n === '2', `barra superior: "● ${cont.n} te necesitan"`);
  await js('__paddock.cerrarTodo(); __paddock.enfocar(99); __paddock.encuadrar()'); await espera(1500); // no focused console: all 5 states are visible
  await guardar(win, 'captura-t2-estados.png');

  // ----- N jumps one at a time
  await js('document.activeElement && document.activeElement.blur()');
  await tecla('N');
  comprobar((await js('__paddock.enfocadaId()')) === B && (await js('__paddock.zoom()')) > 0.5, `N: salta y hace zoom a la primera que te necesita (${nom[1]}), zoom ${Math.round((await js('__paddock.zoom()')) * 100)} %`);
  await espera(400);
  await tecla('N', ['control', 'shift']);
  comprobar((await js('__paddock.enfocadaId()')) === C, `Ctrl+Shift+N (desde la terminal): la siguiente (${nom[2]})`);
  await espera(300);
  await tecla('N', ['control', 'shift']);
  comprobar((await js('__paddock.enfocadaId()')) === B, 'y da la vuelta a la primera');
  await js('__paddock.enfocar(99)'); await js('document.activeElement && document.activeElement.blur()');
  await js('document.querySelector("#necesitan").click()'); await espera(300);
  comprobar((await js('__paddock.enfocadaId()')) === B || (await js('__paddock.enfocadaId()')) === C, 'clic en el contador también salta');

  // ----- order bar
  await js('__paddock.enfocar(99); document.activeElement && document.activeElement.blur(); __paddock.encuadrar()'); await espera(900);
  await tecla('K', ['control']);
  comprobar(await js('__paddock.barraEnfocada()'), 'Ctrl+K enfoca la barra');
  await tecla('Escape');
  comprobar(!(await js('__paddock.barraEnfocada()')), 'Esc sale de la barra');
  await tecla('/');
  comprobar(await js('__paddock.barraEnfocada()'), '/ (fuera de una terminal) enfoca la barra');
  await js(`__paddock.barraEscribir('@')`); await espera(300);
  // with software WebGL the frames are slow: wait until the list's fade-in has finished before the screenshot
  await hasta(async () => (await js('getComputedStyle(document.querySelector(".menciones")).opacity')) === '1', 20000);
  comprobar((await js('document.querySelectorAll(".mencion").length')) === 8, 'escribir @ abre la lista con las 8 consolas');
  const bw = await js('document.querySelector(".orden-pildora").getBoundingClientRect().width');
  comprobar(Math.abs(bw - 640) < 2, `barra de ${Math.round(bw)} px de ancho, sin fila de botones (${await js('document.querySelectorAll(".barra-orden button:not(.mencion)").length')} botones)`);
  console.log('  lista @:', JSON.stringify(await js('(() => { const l = document.querySelector(".menciones"); const r = l.getBoundingClientRect(); const cs = getComputedStyle(l); return { hidden: l.hidden, x: r.x, y: r.y, w: r.width, h: r.height, op: cs.opacity, disp: cs.display, act: document.activeElement.className }; })()')));
  await guardar(win, 'captura-t2-barra.png');
  await tecla('Escape'); await js(`__paddock.barraEscribir('')`);
  // pick with arrows and Enter, and send to the two live shells
  await js(`__paddock.barraEscribir('@')`); await espera(150);
  for (let k = 0; k < 6; k++) await tecla('Down');
  await tecla('Return'); await espera(150);
  const t1 = await js('__paddock.barraTexto()');
  comprobar(t1 === `@${nom[6]} `, `flechas + Enter eligen la consola (${JSON.stringify(t1)})`);
  await win.webContents.insertText(`@${nom[7]} echo MULTI-T2`); await espera(200);
  console.log('  barra:', JSON.stringify(await js('__paddock.barraTexto()')));
  await tecla('Return'); await espera(500);
  await hasta(async () => (await texto(6)).split('MULTI-T2').length > 2 && (await texto(7)).split('MULTI-T2').length > 2, 6000);
  comprobar(true, `@${nom[6]} @${nom[7]} manda a las dos consolas (cada una ejecutó el echo)`);
  comprobar(!(await texto(0)).includes('MULTI-T2') && !(await texto(4)).includes('MULTI-T2'), 'y a ninguna otra');
  // no mention: the focused one
  await js('__paddock.enfocar(6)'); await tecla('B', ['control', 'shift']);
  await js(`__paddock.barraEscribir('echo SOLO-ENFOCADA')`); await tecla('Return');
  await hasta(async () => (await texto(6)).split('SOLO-ENFOCADA').length > 2, 5000);
  comprobar(!(await texto(7)).includes('SOLO-ENFOCADA'), 'sin mención y con una consola enfocada: va a esa (y solo a esa)');
  // nothing
  await js('__paddock.enfocar(99)'); await js(`__paddock.barraEscribir('hola')`); await tecla('Return');
  comprobar((await js('__paddock.aviso()')).includes('Who is it for? Use @'), 'sin mención y sin consola enfocada: aviso "¿A quién? Usá @"');
  await guardar(win, 'captura-t2-aviso.png');
  // history
  await js(`__paddock.barraEscribir('')`); await tecla('Up');
  comprobar((await js('__paddock.barraTexto()')) === 'echo SOLO-ENFOCADA', 'historial: ↑ trae la última orden enviada');
  await tecla('Up');
  comprobar((await js('__paddock.barraTexto()')) === `@${nom[6]} @${nom[7]} echo MULTI-T2`, 'historial: ↑ otra vez, la anterior (y ↓ vuelve)');
  await tecla('Down');
  comprobar((await js('__paddock.barraTexto()')) === 'echo SOLO-ENFOCADA', 'historial: ↓ avanza');
  await js(`__paddock.barraEscribir('')`); await tecla('Escape');

  // ----- safe delivery: B waits for a permission
  await js(`__paddock.barraEscribir('@${nom[1]} echo ORDEN-EN-COLA')`); 
  await tecla('Return'); await espera(500);
  let eb = (await js('__paddock.estados()'))[1];
  // a console that "needs you" takes the order as the ANSWER right away (the queue is only for one-key answers fanned out by an @team mention)
  await hasta(async () => (await texto(1)).includes('ORDEN-EN-COLA'), 4000);
  comprobar(eb.estado === 'necesita' && eb.cola === 0, `consola en Te necesita: la orden es la respuesta y sale ya (${eb.cola} en cola)`);
  comprobar((await texto(1)).includes('ORDEN-EN-COLA'), 'y llegó al PTY');
  await js('__paddock.enfocar(1)'); await espera(500);
  await guardar(win, 'captura-t2-cola.png');
  await hook(B, 'PostToolUse', { tool_name: 'Bash' }); // user approved: back to Working
  await hasta(async () => (await js('__paddock.estados()'))[1].estado === 'trabajando', 4000);
  eb = (await js('__paddock.estados()'))[1];
  comprobar(eb.cola === 0 && eb.estado === 'trabajando', 'al volver a Trabajando la cola sigue vacía');

  // ----- paste several lines
  const lineas = Array.from({ length: 14 }, (_, i) => `echo PEGADO-${i + 1}`).join('\n');
  const { clipboard } = require('electron');
  clipboard.writeText(lineas);
  await js('__paddock.enfocar(6)'); await espera(300);
  win.webContents.paste(); await espera(400);
  comprobar(await js('__paddock.pegadoAbierto()'), 'pegar 14 líneas pide confirmación');
  comprobar((await js('document.querySelector(".dialogo.pegado b").textContent')) === 'You are about to paste 14 lines', 'dice "You are about to paste 14 lines" y muestra vista previa');
  await guardar(win, 'captura-t2-pegado.png');
  await js('document.querySelector(".dialogo.pegado .boton:not(.prim)").click()'); await espera(400);
  comprobar(!(await texto(6)).includes('PEGADO-14') && !(await js('__paddock.pegadoAbierto()')), 'Cancelar: no se pega nada');
  clipboard.writeText(lineas); await js('__paddock.enfocar(6)'); await espera(200);
  win.webContents.paste(); await espera(400);
  await js('document.querySelector("#no-preguntar-pegado").click(); document.querySelector(".dialogo.pegado .boton.prim").click()');
  await hasta(async () => (await texto(6)).includes('PEGADO-14'), 6000);
  comprobar(true, 'Pegar (con "no volver a preguntar"): las 14 líneas llegan a la terminal');
  clipboard.writeText('una sola'); await js('__paddock.enfocar(6)'); win.webContents.paste(); await espera(300);
  comprobar(!(await js('__paddock.pegadoAbierto()')), 'una línea sola se pega sin preguntar');
  clipboard.writeText(lineas); await js('__paddock.enfocar(6)'); win.webContents.paste(); await espera(500);
  comprobar(!(await js('__paddock.pegadoAbierto()')), '"No volver a preguntar" se respeta en los pegados siguientes');
  await js('window.paddock.ajustes.guardar({ avisarPegado: true })');

  // ----- shortcuts that do not break typing inside a terminal
  const n0 = await js('__paddock.cantidad()');
  await js('__paddock.enfocar(7)'); await espera(200);
  await escribirTecla('nf0?'); await espera(300);
  comprobar((await texto(7)).includes('nf0?'), 'dentro de una terminal: se tipea "nf0?" (n, f, 0 y ? no disparan atajos)');
  await tecla('W', ['control']); await espera(300);
  comprobar(!(await texto(7)).includes('nf0?'), 'Ctrl+W llega al shell (borra la palabra, como en cualquier terminal)');
  await tecla('K', ['control']);
  comprobar((await js('__paddock.cantidad()')) === n0 && !(await js('document.querySelector(".velo-dialogo")')) && !(await js('__paddock.ayudaAbierta()')) && !(await js('__paddock.barraEnfocada()')), 'Ctrl+W y Ctrl+K dentro de una terminal no cierran ni abren nada de la app');
  await tecla('C', ['control']); // clear the line
  await tecla('W', ['control', 'shift']); await espera(400);
  comprobar(await js('!!document.querySelector(".velo-dialogo")'), 'Ctrl+Shift+W (dentro de la terminal) pide confirmación para cerrar la enfocada');
  await tecla('Escape'); await espera(300);
  await js('__paddock.enfocar(7); document.activeElement && document.activeElement.blur()');
  const c0 = (await js('__paddock.estados()'))[7].caja;
  await tecla('F', ['shift']); await espera(400);
  const c1 = (await js('__paddock.estados()'))[7].caja;
  comprobar(c1.w > c0.w * 1.3 && c1.h > c0.h * 1.3, `F agranda la enfocada (${c0.w}x${c0.h} → ${c1.w}x${c1.h})`);
  await guardar(win, 'captura-t2-grande.png');
  await js('document.activeElement && document.activeElement.blur()'); await tecla('F', ['shift']); await espera(300);
  const c2 = (await js('__paddock.estados()'))[7].caja;
  comprobar(c2.w === c0.w && c2.h === c0.h, 'F otra vez: vuelve al tamaño anterior');
  await js('__paddock.encuadrar()'); await espera(500);   // bring the card on screen first: the view position depends on the layout
  const cab = await js('__paddock.rect(7, ".cab .hueco")');
  win.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(cab.x + cab.w / 2), y: Math.round(cab.y + cab.h / 2), button: 'left', clickCount: 2 });
  win.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(cab.x + cab.w / 2), y: Math.round(cab.y + cab.h / 2), button: 'left', clickCount: 2 }); await espera(400);
  const c3 = (await js('__paddock.estados()'))[7].caja;
  comprobar(c3.w > c0.w * 1.3, 'doble clic en el encabezado también agranda');
  await js('document.activeElement && document.activeElement.blur()'); await tecla('F', ['shift']); await espera(300);
  await js('document.activeElement && document.activeElement.blur()');
  await tecla('1', ['control']); await espera(300);
  comprobar((await js('__paddock.enfocadaId()')) === A, 'Ctrl+1 enfoca la primera consola');
  await js('document.activeElement && document.activeElement.blur()');
  await tecla('3', ['control']); await espera(300);
  comprobar((await js('__paddock.enfocadaId()')) === C, 'Ctrl+3 enfoca la tercera');
  await js('document.activeElement && document.activeElement.blur()');
  await tecla('W', ['control']); await espera(400);
  comprobar(await js('!!document.querySelector(".velo-dialogo")'), 'Ctrl+W (fuera de la terminal) pide confirmar el cierre de la enfocada');
  await tecla('Escape'); await espera(300);
  comprobar((await js('__paddock.cantidad()')) === n0, 'Esc en la confirmación: no se cerró nada');
  await js('__paddock.enfocar(99); document.activeElement && document.activeElement.blur()');
  await js('document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "?", bubbles: true }))'); await espera(500);
  comprobar(await js('__paddock.ayudaAbierta()'), '? abre el panel de ayuda con los atajos');
  await guardar(win, 'captura-t2-ayuda.png');
  await tecla('Escape'); await espera(300);

  // ----- save the board and resume on reopen
  // with software WebGL the zoom animations lag: settle the view first so the saved zoom is the final one
  await js('__paddock.encuadrar()'); await espera(1200);
  const antesZoom = await js('__paddock.zoom()');
  const fichero = path.join(datos, 'tablero.json');
  await hasta(async () => { try { return JSON.parse(fs.readFileSync(fichero, 'utf8')).consolas.length === 8; } catch { return false; } }, 5000);
  const tj = JSON.parse(fs.readFileSync(fichero, 'utf8'));
  comprobar(tj.consolas.length === 8 && tj.consolas.filter((c) => c.sessionId).length === 4 + (HALLAZGOS.hookPrint ? 1 : 0) && tj.espacios[0].vista && tj.consolas.every((c) => c.caja.w > 0 && c.nombre), `tablero.json: 8 consolas con posición, tamaño, session_id y la vista (zoom ${tj.espacios[0].vista.z.toFixed(2)})`);
  const nombresAntes = tj.consolas.map((c) => c.nombre).join();
  // the app only offers "Retomar" (resume) for a session with a real conversation behind it: give the fake sessions one
  for (const c of tj.consolas.filter((x) => x.sessionId)) { const d = path.join(process.env.PADDOCK_CLAUDE_DIR, 'projects', 'sim'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, `${c.sessionId}.jsonl`), JSON.stringify({ type: 'user', message: { role: 'user', content: 'hola' } }) + '\n'); }
  win.webContents.reload();
  await hasta(() => js('!!(window.__paddock && document.body.classList.contains("listo"))'));
  await espera(2500);
  const R = await js('__paddock.todas()');
  comprobar(R.length === 8 && R.map((c) => c.nombre).join() === nombresAntes, 'al reabrir vuelven las 8 consolas con sus nombres');
  comprobar(R.filter((c) => c.pendiente).length === 4 && R.filter((c) => c.agente === 'claude-sim').every((c) => c.pendiente && !c.pty), 'las 4 de Claude esperan con el cartel "Retomar la conversación anterior" (sin lanzar nada)');
  comprobar(R.filter((c) => c.agente === 'shell').every((c) => c.pty), 'las shells se relanzan limpias');
  comprobar((await js('document.querySelectorAll(".cartel-retomar").length')) === 4 && !(await js('document.querySelector("#banner-retomar").hidden')) && (await js('document.querySelector("#retomar-txt").textContent')).includes('4 '), 'banner arriba: "Retomar todas" (4)');
  comprobar(Math.abs((await js('__paddock.zoom()')) - antesZoom) < 0.01, 'la vista (zoom y paneo) también se restauró');
  await js('__paddock.adoptar(); __paddock.cerrarTodo(); __paddock.enfocar(99)'); await espera(1200);
  await guardar(win, 'captura-t2-retomar.png');
  const sim = R.filter((c) => c.agente === 'claude-sim').map((c) => c.id);
  const idx = async (id) => (await js('__paddock.todas()')).findIndex((c) => c.id === id);
  // Resume (first) → claude --resume <session_id>
  await clickEn('.cartel-retomar .boton.prim', await idx(sim[0]));
  await hasta(async () => (await texto(await idx(sim[0]))).includes('CLAUDE-SIM args:'), 6000);
  const t_ret = await texto(await idx(sim[0]));
  comprobar(t_ret.includes(`--resume sesion-${sim[0]}`) && t_ret.includes('--settings'), `Retomar lanza el agente con --resume sesion-${sim[0]} (y de nuevo --settings)`);
  // New (second) → no --resume
  await clickEn('.cartel-retomar .boton:not(.prim)', await idx(sim[1]) );
  await hasta(async () => (await texto(await idx(sim[1]))).includes('CLAUDE-SIM args:'), 6000);
  comprobar(!(await texto(await idx(sim[1]))).includes('--resume'), 'Nueva lanza limpio, sin --resume');
  comprobar((await js('document.querySelector("#banner-retomar").hidden')) === true || (await js('document.querySelector("#retomar-txt").textContent')).includes('2 '), 'el banner baja a 2 pendientes');
  await js('document.querySelector("#retomar-todas").click()');
  await hasta(async () => (await js('__paddock.todas()')).filter((c) => c.agente === 'claude-sim').every((c) => c.pty), 6000);
  await espera(800);
  const t_todas = await texto(await idx(sim[3]));
  comprobar(t_todas.includes(`--resume sesion-${sim[3]}`), 'Retomar todas: las que faltaban salen con su --resume');
  comprobar((await js('document.querySelector("#banner-retomar").hidden')) === true && (await js('document.querySelectorAll(".cartel-retomar").length')) === 0, 'se van el banner y los carteles');
  fs.rmSync(path.join(process.env.PADDOCK_CLAUDE_DIR, 'projects', 'sim'), { recursive: true, force: true });   // the fake conversations must not count in the later usage total
}

require(path.join(RAIZ, 'main/index.js'));
const errores = [];
app.whenReady().then(async () => {
  let ok = false;
  try {
    const win = await hasta(async () => BrowserWindow.getAllWindows()[0]);
    win.webContents.on('console-message', (e) => { const m = e.message || ''; if (e.level === 'error' || e.level === 3) errores.push(m); });
    const js = (c) => win.webContents.executeJavaScript(c);
    await hasta(() => js('!!(window.__paddock && document.body.classList.contains("listo"))'));
    await espera(600);
    await guardar(win, 'captura-t1-vacio.png');
    for (let i = 0; i < 3; i++) { await js(`__paddock.nuevaConsola('shell', ${JSON.stringify(RAIZ)})`); await espera(250); }
    await hasta(async () => (await js('__paddock.estados()')).every((c) => c.pty));
    await espera(1800); // let each shell start
    const frases = ['echo "Consola uno: lista para trabajar"', 'echo "Consola dos: $(basename $PWD)" && ls renderer', 'printf "\\033[31mrojo\\033[0m \\033[32mverde\\033[0m \\033[1mnegrita\\033[0m\\n"'];
    for (let i = 0; i < 3; i++) await js(`__paddock.escribir(${i}, ${JSON.stringify(frases[i] + '\r')})`);
    await hasta(async () => (await js('__paddock.texto(0)')).includes('lista para trabajar'), 8000);
    await js('__paddock.enfocar(1); __paddock.encuadrar()');
    await espera(1200);
    const est = await js('__paddock.estados()');
    console.log('consolas:', est.map((c) => `${c.nombre}=${c.estado} [${c.caja.x},${c.caja.y} ${c.caja.w}x${c.caja.h}]`).join('  '));
    if (await js('__paddock.solapadas()')) throw new Error('hay consolas encimadas');
    const rot = await js('document.querySelector(".rotulo-nube").dataset.notas + " notes"');
    console.log('rótulo:', rot, '· cables:', await js('__paddock.cables()'));
    if (!(await js('document.querySelector(".rotulo-nube").hidden'))) throw new Error('the cloud label should stay hidden');
    if (!new RegExp(`\\b${EJEMPLO.notas.length} notes`).test(rot)) throw new Error(`la nube no leyó las ${EJEMPLO.notas.length} notas de la bóveda de ejemplo`);
    // Mouse selection on a console scaled by zoom: it must select the exact cells.
    const z = await js('__paddock.zoom()');
    const fila = 1, a = await js(`__paddock.celda(0, -0.25, ${fila})`), b = await js(`__paddock.celda(0, 11.4, ${fila})`);
    const raton = (type, p, extra = {}) => win.webContents.sendInputEvent({ type, x: Math.round(p.x), y: Math.round(p.y), button: 'left', clickCount: 1, ...extra });
    raton('mouseDown', a); await espera(60);
    for (let k = 1; k <= 6; k++) { raton('mouseMove', { x: a.x + ((b.x - a.x) * k) / 6, y: a.y }, { modifiers: ['leftButtonDown'] }); await espera(30); }
    raton('mouseUp', b); await espera(150);
    const sel = await js('__paddock.seleccion(0)'), esperado = (await js(`__paddock.linea(0, ${fila})`)).slice(0, 12);
    console.log(`selección a ${Math.round(z * 100)} %:`, JSON.stringify(sel), sel === esperado ? 'OK' : `(esperaba ${JSON.stringify(esperado)})`);
    // (xterm snaps a selection point to the nearest cell edge: start at the left quarter of cell 0 and end at 0.9 of cell 11; the exact cell centre sits on the rounding boundary and, after Math.round of the pixel, can start one cell late)
    if (sel !== esperado) { if (process.env.PADDOCK_SOLO) console.warn('  ! la selección con el mouse no coincide con las celdas (solo aviso con PADDOCK_SOLO)'); else throw new Error('la selección con el mouse no coincide con las celdas'); }
    await js('__paddock.enfocar(1)'); await espera(500); // focus the right-hand one for the shot (after the transition ends)
    await guardar(win, 'captura-t1.png');
    await js('__paddock.abrirSelector()'); await espera(400);
    await guardar(win, 'captura-t1-selector.png');
    await js('__paddock.cerrarTodo(); __paddock.abrirAjustes()'); await espera(500);
    await guardar(win, 'captura-t1-ajustes.png');
    await js('__paddock.cerrarTodo()'); await espera(300);
    await interacciones(win, js);
    ok = true;
  } catch (e) {
    console.error('FALLÓ:', e.message);
  }
  if (errores.length) console.error('errores de la página:\n  ' + errores.join('\n  '));
  fs.rmSync(tmp, { recursive: true, force: true });
  app.exit(ok && !errores.length ? 0 : 1);
});
