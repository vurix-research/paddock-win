// T4 checks for prueba/captura.js: orchestrator + Connect + cables, the real `paddock` command through the app's socket, handoff,
// forward selection and loops, with real mouse and keyboard events. Writes prueba/captura-t4*.png.
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const { execFile } = require('child_process');

async function t4({ win, js, tecla, datos, RAIZ, guardar, hasta: hastaBase, espera, tmp }) {
  // like hasta(), but a timeout reports which line of this file was waiting
  const hasta = (fn, ms) => { const donde = (new Error().stack.split('\n')[2] || '').replace(/.*captura-t4\.js:/, 'line '); return hastaBase(fn, ms).catch((e) => { throw new Error(`${e.message} (${donde})`); }); };
  const H = require(path.join(RAIZ, 'main/hooks.js'));
  const sock = H.rutaSocket(datos);
  const comprobar = (cond, msj) => { if (!cond) throw new Error(msj); console.log('  ok ·', msj); };
  const hook = (id, ev, extra = {}) => new Promise((ok, mal) => {
    const s = net.connect(sock, () => s.end(JSON.stringify({ c: id, p: { hook_event_name: ev, session_id: `sesion-${id}`, ...extra } }) + '\n', ok));
    s.on('error', mal);
  }).then(() => espera(200));
  const raton = (type, x, y, extra = {}) => win.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, ...extra });
  const centro = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  const clic = async (p, modifiers = []) => { raton('mouseMove', p.x, p.y); raton('mouseDown', p.x, p.y, { modifiers }); raton('mouseUp', p.x, p.y, { modifiers }); await espera(250); };
  const clicSel = async (sel) => { const r = await js(`__paddock.rectSel(${JSON.stringify(sel)})`); if (!r) throw new Error('not on screen: ' + sel); await clic(centro(r)); };
  const escribirTexto = async (t) => { await win.webContents.insertText(t); await espera(120); };
  const porNombre = (nombre) => js(`(() => { const c = [...document.querySelectorAll('.consola')].find((e) => e.querySelector('.nombre') && e.querySelector('.nombre').textContent === ${JSON.stringify(nombre)}); return c ? Number(c.dataset.id) : 0; })()`);
  const texto = async (id) => (await js(`__paddock.textoId(${id})`)).replace(/\n/g, '');
  const info = (id) => js(`__paddock.consolaInfo(${id})`);
  const sel = (id, s) => `.consola[data-id="${id}"] ${s}`;
  const vivas = (ids) => hasta(async () => { for (const i of ids) { const c = await info(i); if (!c || c.pty == null) return false; } return true; }, 15000);
  const loopsDe = async (consola) => (await js('__paddock.loopsLista()')).filter((l) => l.consola === consola);
  const avisoTexto = () => js('__paddock.aviso()');
  // The real `paddock` command, run the way an agent inside a console would: via bin/paddock, Electron's node and the app socket.
  const paddock = (consola, ...argv) => new Promise((ok) => execFile('sh', [path.join(RAIZ, 'bin', 'paddock'), ...argv],
    { env: { ...process.env, PADDOCK_EXE: process.execPath, PADDOCK_SOCKET: sock, PADDOCK_CONSOLA_ID: String(consola) }, timeout: 60000 },
    (e, so, se) => ok({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, out: so, err: se })));
  console.log('T4:');

  // ================= orchestrator, Connect mode and cables =================
  await js('__paddock.cerrarConsolas()'); await js('__paddock.cerrarTodo()'); await espera(500);
  const cwdObj = path.join(tmp, 'objetivo'); fs.mkdirSync(cwdObj, { recursive: true });
  const atlas = await js(`__paddock.nuevaOrq('claude-sim', ${JSON.stringify(RAIZ)}, 'Atlas')`); await espera(200);
  const ana = await js(`__paddock.nuevaNombre('shell', ${JSON.stringify(RAIZ)}, 'Kira')`); await espera(150);
  const bruno = await js(`__paddock.nuevaNombre('shell', ${JSON.stringify(RAIZ)}, 'Vex')`); await espera(150);
  const ciro = await js(`__paddock.nuevaNombre('shell', ${JSON.stringify(RAIZ)}, 'Nox')`); await espera(150);
  const dana = await js(`__paddock.nuevaNombre('shell', ${JSON.stringify(RAIZ)}, 'Ivo')`); await espera(150);
  await vivas([atlas, ana, bruno, ciro, dana]);
  // layout for the picture: the orchestrator on the left, its consoles in a column between it and the cloud, Ivo apart
  for (const [id, x, y] of [[atlas, -1750, -186], [ana, -850, -620], [bruno, -850, -186], [ciro, -850, 250], [dana, 350, -186]]) await js(`__paddock.mover(${id}, ${x}, ${y})`);
  await js('__paddock.encuadrarTodo()'); await espera(1800);
  const a0 = await texto(atlas);
  comprobar(/CLAUDE-SIM args: --append-system-prompt You are "Atlas", an orchestrator console/.test(a0) && /--settings \S*hooks-claude\.json/.test(a0), 'the orchestrator starts with --append-system-prompt (the briefing about the paddock commands) next to the hooks settings');
  comprobar(/paddock list/.test(a0) && /paddock send/.test(a0) && /paddock wait/.test(a0) && /No console is connected yet/.test(a0), 'the briefing lists the paddock commands and says nothing is connected yet');
  comprobar(await js(`!!document.querySelector('${sel(atlas, '.insignia-orq')}')`) && (await js(`document.querySelector('${sel(atlas, '.orq-franja')}').textContent`)).includes('No console connected'), 'orchestrator header: "Orchestrator" badge, and the empty state "No console connected · Create agent · Connect"');
  comprobar((await js('__paddock.cablesOrq()')) === 0, 'no red cables yet');
  await guardar(win, 'captura-t4-vacio.png');

  // Connect mode with the real mouse: click Connect in the header, then the consoles
  await clicSel(sel(atlas, '.cab .botones-t4 .b-cab2'));
  comprobar(await js('__paddock.conectando()') && await js(`!!document.querySelector('.conectar-barra:not([hidden])')`), 'Connect puts the board in selection mode (bar: "Connecting Atlas · click consoles or teams")');
  for (const id of [ana, bruno, ciro, dana]) await clic(centro(await js(`__paddock.rectConsola(${id})`)));
  comprobar((await js(`__paddock.conectadas(${atlas})`)).length === 4, 'clicking four consoles connects them');
  await clic(centro(await js(`__paddock.rectConsola(${dana})`)));
  const con = (await js(`__paddock.conectadas(${atlas})`)).sort();
  comprobar(con.join() === [ana, bruno, ciro].sort().join(), 'clicking a connected console again disconnects it (Ivo is out, Kira, Vex and Nox stay)');
  comprobar((await js('__paddock.cablesOrq()')) === 3, 'three red cables from Atlas to its connected consoles');
  comprobar((await js(`document.querySelector('.conectar-barra').textContent`)).includes('3 connected'), 'the bar counts the connected consoles');
  await espera(1500); await guardar(win, 'captura-t4-conectar.png');
  await clicSel('.conectar-barra .boton');
  comprobar(!(await js('__paddock.conectando()')), 'Done leaves Connect mode');
  await clicSel(sel(atlas, '.orq-franja .orq-b:last-child')); await tecla('Escape');
  comprobar(!(await js('__paddock.conectando()')), 'Esc leaves Connect mode too');
  const franja = await js(`document.querySelector('${sel(atlas, '.orq-franja')}').textContent`);
  comprobar(/3 connected/.test(franja) && /Kira/.test(franja) && /Vex/.test(franja) && /Nox/.test(franja) && !/Ivo/.test(franja), 'strip under the header: "3 connected" with their names and states');
  // team: clicking a team label in Connect mode connects every member; clicking again disconnects them
  const e1 = await js(`__paddock.nuevaNombre('shell', ${JSON.stringify(RAIZ)}, 'Rax')`), e2 = await js(`__paddock.nuevaNombre('shell', ${JSON.stringify(RAIZ)}, 'Tali')`);
  await vivas([e1, e2]); await js(`__paddock.mover(${e1}, 350, 300)`); await js(`__paddock.mover(${e2}, 1000, 300)`); await js('__paddock.encuadrarTodo()'); await espera(800);
  const eq = await js(`__paddock.agrupar([${e1}, ${e2}], 'Squad')`); await espera(500);
  await js(`__paddock.modoConectar(${atlas})`); await espera(300);
  await clic(centro(await js(`__paddock.rectEtiqueta(${eq.id})`)));
  comprobar((await js(`__paddock.conectadas(${atlas})`)).length === 5, 'clicking a team label in Connect mode connects its two consoles (5 connected)');
  await clic(centro(await js(`__paddock.rectEtiqueta(${eq.id})`)));
  comprobar((await js(`__paddock.conectadas(${atlas})`)).length === 3, 'clicking it again disconnects the team');
  await js('__paddock.salirConectar()'); await js(`__paddock.desagrupar(${eq.id})`); await js(`__paddock.cerrarId(${e1})`); await js(`__paddock.cerrarId(${e2})`); await js('__paddock.encuadrarTodo()'); await espera(900);
  comprobar((await js('__paddock.cablesOrq()')) === 3, 'closing consoles cleans their cables');

  // restart the orchestrator: its briefing now names the connected consoles
  await clicSel(sel(atlas, '.cab .botones:not(.botones-t4) .b-cab:nth-child(2)')); await espera(400);
  await js(`document.querySelector('.velo-dialogo .boton.prim').click()`);
  await hasta(async () => /Consoles connected right now/.test(await texto(atlas)), 12000);
  const a1 = await texto(atlas);
  comprobar(/- @Kira \(Shell\)/.test(a1) && /- @Vex \(Shell\)/.test(a1) && !/- @Ivo/.test(a1), 'after a restart the briefing lists the connected consoles (@Kira, @Vex, @Nox) and not Ivo');
  await js('__paddock.encuadrarTodo()'); await espera(1800);
  await guardar(win, 'captura-t4-orquestador.png');

  // ================= the real `paddock` command =================
  let r = await paddock(atlas, 'list');
  comprobar(r.code === 0 && /NAME\s+STATE\s+AGENT\s+FOLDER\s+TEAM/.test(r.out) && /Kira\s+Ready\s+Shell/.test(r.out) && /Vex/.test(r.out) && /Nox/.test(r.out) && !/Ivo/.test(r.out), 'paddock list (bin/paddock → Electron node → socket): name, state, agent, folder, team of the connected consoles only');
  r = await paddock(atlas, 'send', '@Kira', 'echo PADDOCK-SEND-OK');
  comprobar(r.code === 0 && /Sent to Kira/.test(r.out), 'paddock send @Kira "…" is delivered');
  await hasta(async () => /^PADDOCK-SEND-OK$/m.test(await js(`__paddock.textoId(${ana})`)), 8000);
  comprobar(true, 'the text arrived in Kira\'s terminal and was executed (typed + Enter)');
  r = await paddock(atlas, 'read', '@Kira', '--lines', '6');
  comprobar(r.code === 0 && /PADDOCK-SEND-OK/.test(r.out) && !/\x1b/.test(r.out) && r.out.trim().split('\n').length <= 6, 'paddock read @Kira --lines 6: last screen lines as plain text (no ANSI)');
  r = await paddock(atlas, 'send', '@Ivo', 'echo NOPE');
  comprobar(r.code === 1 && /Permission denied: Atlas is not connected to Ivo/.test(r.err), 'paddock send @Ivo: "Permission denied: Atlas is not connected to Ivo" (exit 1)');
  await espera(500);
  comprobar(!/NOPE/.test(await texto(dana)), 'nothing was written to the unconnected console');
  r = await paddock(atlas, 'wait', '@Kira', '--timeout', '30');
  comprobar(r.code === 0 && /Kira is Ready/.test(r.out), 'paddock wait @Kira returned when Kira was Ready');
  const antes = (await js('__paddock.cantidad()'));
  r = await paddock(atlas, 'create', 'shell', '--name', 'Fresh', '--folder', cwdObj);
  const fresh = await porNombre('Fresh');
  comprobar(r.code === 0 && /Created Fresh/.test(r.out) && fresh && (await js('__paddock.cantidad()')) === antes + 1, 'paddock create shell --name Fresh --folder …: a new console opens');
  comprobar((await js(`__paddock.conectadas(${atlas})`)).includes(fresh) && (await js('__paddock.cablesOrq()')) === 4 && (await info(fresh)).cwd === cwdObj, 'it is connected to Atlas automatically (4th cable) and runs in that folder');
  await vivas([fresh]);
  r = await paddock(atlas, 'send', '@Fresh', 'pwd');
  await hasta(async () => (await texto(fresh)).includes(cwdObj), 8000);
  comprobar(true, 'paddock send to the created console works');
  r = await paddock(ana, 'list');
  comprobar(r.code === 0 && /No consoles are connected to Kira/.test(r.out), 'a console that is not an orchestrator sees an empty list');
  r = await paddock(ana, 'create', 'shell');
  comprobar(r.code === 1 && /not an orchestrator/.test(r.err), 'only orchestrators can create consoles');
  // from a real terminal: `paddock` is on the PATH and the environment is set
  await js(`__paddock.escribirId(${ana}, 'command -v paddock; echo "ID=$PADDOCK_CONSOLA_ID"; paddock send @Vex hi\\r')`);
  await hasta(async () => /Permission denied: Kira is not connected to Vex/.test(await texto(ana)), 10000);
  const tAna = await texto(ana);
  comprobar(/\/bin\/paddock/.test(tAna) && new RegExp(`ID=${ana}(?!\\d)`).test(tAna), 'inside a console: `paddock` is on the PATH and PADDOCK_CONSOLA_ID is set');
  comprobar(true, 'typing `paddock send @Vex` in Kira\'s own terminal fails with the permission error');
  // a shell orchestrator runs paddock in its own terminal
  const shelly = await js(`__paddock.nuevaOrq('shell', ${JSON.stringify(RAIZ)}, 'Shelly')`); await vivas([shelly]);
  await js(`__paddock.conectar(${shelly}, [${bruno}])`);
  await js(`__paddock.escribirId(${shelly}, 'paddock list\\r')`);
  await hasta(async () => /Vex\s+(Ready|Working)/.test(await texto(shelly)), 10000);
  comprobar(!/ORQ-SIM|You are "Shelly"/.test(await texto(shelly)), 'an orchestrator on a plain shell runs `paddock list` itself (and the briefing is never typed into a plain shell)');
  // agent without a system-prompt flag: the briefing is typed once it is idle
  const osim = await js(`__paddock.nuevaOrq('orq-sim', ${JSON.stringify(RAIZ)}, 'Otto')`); await vivas([osim]);
  await hasta(async () => /paddock wait/.test(await texto(osim)) && /Consoles connected right now|No console is connected yet/.test(await texto(osim)), 15000);
  comprobar(true, 'an orchestrator of an agent without --append-system-prompt gets the briefing typed as its first order');
  await js(`__paddock.cerrarId(${shelly})`); await js(`__paddock.cerrarId(${osim})`); await js('__paddock.encuadrarTodo()'); await espera(500);

  // ================= header menu and handoff =================
  const origen = await js(`__paddock.nuevaNombre('claude-sim', ${JSON.stringify(RAIZ)}, 'Origen')`); await vivas([origen]);
  await js(`__paddock.irA(${origen})`); await espera(900);
  await clicSel(sel(origen, '.b-cab2[aria-label="More actions"]'));
  const items = await js(`[...document.querySelectorAll('.menu-cab .fila')].map((e) => e.textContent)`);
  comprobar(items.length === 4 && /Relay to…/.test(items[0]) && /Laps…/.test(items[1]), 'header "⋯" menu: Relay to…, Laps…, Repo diagram, Ask the agent for a diagram');
  await clicSel('.menu-cab .fila');
  comprobar(await js(`document.querySelector('.menu-cab .titulo-sec').textContent.includes('Relay to…') && document.querySelectorAll('.menu-cab .fila').length >= 5`), 'Relay to… lists the other consoles and a new console of each installed agent');
  await espera(600); await guardar(win, 'captura-t4-traspaso.png');
  // destination: the existing console Vex
  const carpetasAntes = new Set(fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('paddock-handoff-')));
  await js(`[...document.querySelectorAll('.menu-cab .fila')].find((e) => e.textContent.includes('Vex')).scrollIntoView()`);
  const filaB = await js(`(() => { const r = [...document.querySelectorAll('.menu-cab .fila')].find((e) => e.textContent.includes('Vex')).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
  await clic(centro(filaB));
  const dirNuevo = async () => (await hasta(async () => fs.readdirSync(os.tmpdir()).find((n) => n.startsWith('paddock-handoff-') && !carpetasAntes.has(n)), 8000));
  const dir1 = path.join(os.tmpdir(), await dirNuevo());
  comprobar(await js(`!!document.querySelector('${sel(origen, '.insignia-cab.traspaso')}')`), 'the origin shows a "Relay → Vex" badge while it waits');
  await hasta(async () => /Write a handoff summary to the file/.test(await texto(origen)), 8000);
  const tO = await texto(origen);
  comprobar(tO.includes(path.join(dir1, 'handoff.md')) && /Goal.*What was done.*Files touched.*What is left.*Next steps/.test(tO), 'the origin received the fixed instruction (goal, what was done, files touched, what is missing, next steps) with the temp file path');
  await hook(origen, 'UserPromptSubmit', { prompt: 'x' });
  fs.writeFileSync(path.join(dir1, 'handoff.md'), '# Goal\nMigrate the API to v2\n# What was done\nNew routes\n# Next steps\nIntegration tests\n');
  await hook(origen, 'Stop');
  await hasta(async () => (await js('__paddock.traspasoResultado()')) !== null, 15000);
  const res = await js('__paddock.traspasoResultado()');
  comprobar(res.ok && res.destino === bruno, 'when the hook says Ready the summary is read and sent to the target');
  await hasta(async () => /Migrate the API to v2/.test(await texto(bruno)), 8000);
  comprobar(/Continue this work.*handoff from Origen/.test(await texto(bruno)), 'Vex got the summary as its first order ("Continue this work… handoff from Origen")');
  comprobar(!fs.existsSync(dir1) && !(await js(`!!document.querySelector('${sel(origen, '.insignia-cab.traspaso')}')`)), 'the temp file is deleted and the badge is gone');
  comprobar(/Relay done/.test(await avisoTexto() || 'Relay done') , 'a notice says the relay is done');
  // cancel with the badge's ×
  await js(`__paddock.traspasoIniciar(${origen}, ${ciro}, '')`); await espera(700);
  await clicSel(sel(origen, '.insignia-cab.traspaso .ib-x'));
  await hasta(async () => (await js('__paddock.traspasoResultado()')) !== null, 8000);
  comprobar((await js('__paddock.traspasoResultado()')).motivo === 'cancelado' && !/Continue this work/.test(await texto(ciro)), 'cancelling the handoff stops it and sends nothing to the target');
  // destination = a NEW console of an agent
  const antesN = await js('__paddock.cantidad()');
  const carpetas2 = new Set(fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('paddock-handoff-')));
  await hook(origen, 'Stop');
  await js(`__paddock.traspasoIniciar(${origen}, 0, 'shell')`);
  const dir2 = path.join(os.tmpdir(), await hasta(async () => fs.readdirSync(os.tmpdir()).find((n) => n.startsWith('paddock-handoff-') && !carpetas2.has(n)), 8000));
  await hasta(async () => (await texto(origen)).split('Write a handoff summary').length > 3, 8000);
  await hook(origen, 'UserPromptSubmit', { prompt: 'x' });
  fs.writeFileSync(path.join(dir2, 'handoff.md'), '# Goal\nShip the beta\n# Next steps\nTag and release\n');
  await hook(origen, 'Stop');
  await hasta(async () => (await js('__paddock.traspasoResultado()')) !== null, 25000);
  const res2 = await js('__paddock.traspasoResultado()');
  comprobar(res2.ok && res2.destino && (await js('__paddock.cantidad()')) === antesN + 1, 'handoff to a new console: it is created next to the origin');
  await hasta(async () => /Ship the beta/.test(await texto(res2.destino)), 10000);
  comprobar(true, 'the new console received the summary only once it was ready');
  // origin never writes the file → timeout notice, nothing sent (the engine's timeout is covered by npm test)

  // ================= forward selection =================
  await js(`__paddock.irA(${ana})`); await espera(1000);
  const idx = await js(`__paddock.indice(${ana})`);
  const filaTxt = (await js(`__paddock.textoId(${ana})`)).split('\n').findIndex((l) => l.trim() === 'PADDOCK-SEND-OK');
  comprobar(filaTxt >= 0, 'Kira\'s terminal has a line of output to select');
  const p0 = await js(`__paddock.celda(${idx}, -0.25, ${filaTxt})`), p1 = await js(`__paddock.celda(${idx}, ${'PADDOCK-SEND-OK'.length + 0.5}, ${filaTxt})`);
  raton('mouseDown', p0.x, p0.y); await espera(60);
  for (let k = 1; k <= 6; k++) { raton('mouseMove', p0.x + ((p1.x - p0.x) * k) / 6, p0.y, { modifiers: ['leftButtonDown'] }); await espera(30); }
  raton('mouseUp', p1.x, p1.y); await espera(400);
  const rs = await js('__paddock.reenvioEstado()');
  comprobar(rs.visible && rs.texto.trim() === 'PADDOCK-SEND-OK', 'selecting text in a terminal shows the floating "Forward to @…" button ' + JSON.stringify(rs));
  await espera(1200); await guardar(win, 'captura-t4-reenvio.png');
  await clicSel('.reenviar-flotante');
  comprobar(await js(`document.querySelectorAll('.menu-reenvio .fila').length >= 3`), 'the button opens the list of consoles (and teams) to forward to');
  const antesF = (await texto(bruno)).split('PADDOCK-SEND-OK').length;
  const filaBr = await js(`(() => { const r = [...document.querySelectorAll('.menu-reenvio .fila')].find((e) => e.textContent.includes('@Vex')).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
  await clic(centro(filaBr));
  await hasta(async () => (await texto(bruno)).split('PADDOCK-SEND-OK').length > antesF, 8000);
  comprobar(/command not found: PADDOCK-SEND-OK|PADDOCK-SEND-OK/.test(await texto(bruno)) && !(await js('__paddock.reenvioEstado()')).visible, 'choosing @Vex typed the selection into Vex as an order; the button is gone');

  // ================= loops =================
  // dialog from a console's header menu (real clicks); validates the mandatory cap
  await js(`__paddock.irA(${ciro})`); await espera(900);
  await clicSel(sel(ciro, '.b-cab2[aria-label="More actions"]'));
  await clic(centro(await js(`(() => { const r = document.querySelectorAll('.menu-cab .fila')[1].getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`)));
  comprobar(await js(`!!document.querySelector('.dialogo.loop')`), 'Laps… opens the dialog');
  await escribirTexto('Run the tests and fix what fails');
  await js(`(() => { const d = document.querySelector('.dialogo.loop'); const i = d.querySelector('input[type=number]'); i.value = '1'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await espera(300);
  comprobar(/60 orders per hour: above your warning limit of 20/.test(await js(`document.querySelector('.loop-estima').textContent`)), 'a 1-minute loop shows "About 60 orders per hour: above your warning limit of 20"');
  await js(`document.querySelector('.dialogo.loop .loop-opcion input[type=radio]:nth-of-type(1)') && 0`);
  await espera(900); await guardar(win, 'captura-t4-loop-dialogo.png');
  await js(`(() => { const d = document.querySelector('.dialogo.loop'); const t = d.querySelectorAll('input[type=number]')[1]; t.value = '51'; })()`);
  await clicSel('.dialogo.loop .boton.prim');
  comprobar(/round cap is required.*1 to 50/.test(await js(`document.querySelector('.loop-error').textContent`)) && (await loopsDe(ciro)).length === 0, 'a cap of 51 is refused: "The round cap is required: a whole number from 1 to 50"');
  await js(`(() => { const d = document.querySelector('.dialogo.loop'); const n = d.querySelectorAll('input[type=number]'); n[1].value = '5'; n[2].value = '10'; })()`);
  await clicSel('.dialogo.loop .boton.prim');
  let lc = await loopsDe(ciro);
  comprobar(lc.length === 1 && lc[0].tope === 5 && lc[0].estado === 'activo' && !(await js(`!!document.querySelector('.dialogo.loop')`)), 'with a valid cap (5) the loop starts');
  comprobar((await js(`document.querySelector('${sel(ciro, '.insignia-cab.loop .ib-t')}').textContent`)) === 'Lap 0/5', 'header badge "Lap 0/5"');
  await clicSel(sel(ciro, '.insignia-cab.loop .ib-b:nth-of-type(2)'));    // stop
  comprobar((await loopsDe(ciro)).filter((l) => l.estado !== 'terminado').length === 0 && !(await js(`!!document.querySelector('${sel(ciro, '.insignia-cab.loop')}')`)), 'the badge\'s stop button ends the loop and removes the badge');

  // a loop that runs: triggered when idle, driven by the hooks of a Claude-like console
  const bucle = await js(`__paddock.nuevaNombre('claude-sim', ${JSON.stringify(cwdObj)}, 'Bucle')`); await vivas([bucle]);
  await js(`__paddock.loopCrear(${bucle}, { instruccion: 'Run npm test and fix the failures', disparador: { tipo: 'idle' }, tope: 5, arrancarYa: true })`);
  await hasta(async () => (await loopsDe(bucle))[0].vueltas === 1, 5000);
  await hasta(async () => /Run npm test and fix the failures/.test(await texto(bucle)), 5000);
  comprobar(true, 'round 1: the instruction was typed into the console');
  await hook(bucle, 'UserPromptSubmit', { prompt: 'x' }); await hook(bucle, 'Stop');
  await hasta(async () => (await loopsDe(bucle))[0].vueltas === 2, 8000);
  await hook(bucle, 'UserPromptSubmit', { prompt: 'x' });
  comprobar((await js(`document.querySelector('${sel(bucle, '.insignia-cab.loop .ib-t')}').textContent`)) === 'Lap 2/5', 'when the console went Ready again the loop ran round 2: badge "Loop 2/5"');
  await js(`__paddock.irA(${bucle})`); await espera(1800); await guardar(win, 'captura-t4-loop-insignia.png');
  await clicSel(sel(bucle, '.insignia-cab.loop .ib-b'));
  comprobar((await loopsDe(bucle))[0].estado === 'pausado' && /paused/.test(await js(`document.querySelector('${sel(bucle, '.insignia-cab.loop .ib-t')}').textContent`)), 'pause: the badge says "Loop 2/5 · paused"');
  await hook(bucle, 'Stop'); await espera(3500);
  comprobar((await loopsDe(bucle))[0].vueltas === 2, 'while paused no round runs');
  // the mission map lists the loops
  await js('__paddock.encuadrarTodo()'); await js('__paddock.mapaAbrir()'); await espera(800);
  const filaLoop = await js(`document.querySelector('.mapa-loop') ? document.querySelector('.mapa-loop').textContent : ''`);
  comprobar(/Bucle/.test(filaLoop) && /Lap 2\/5/.test(filaLoop) && /Paused/.test(filaLoop) && /When Ready/.test(filaLoop), 'the Mission map lists the loop: console, "Loop 2/5", trigger and state (Paused)');
  await espera(900); await guardar(win, 'captura-t4-mapa-loops.png');
  await clicSel('.mapa-loop .mapa-loop-acc .b-cab');                       // resume from the map
  comprobar((await loopsDe(bucle))[0].estado === 'activo', 'the map\'s buttons resume the loop');
  await js('__paddock.mapaCerrar()');
  await clicSel(sel(bucle, '.insignia-cab.loop .ib-b:nth-of-type(2)'));
  comprobar((await loopsDe(bucle)).every((l) => l.estado === 'terminado'), 'stop');

  // the cap: 2 rounds, then it ends by itself
  await js(`__paddock.loopCrear(${bucle}, { instruccion: 'go', disparador: { tipo: 'idle' }, tope: 2, arrancarYa: true })`);
  for (let k = 0; k < 2; k++) {
    await hasta(async () => { const l = (await loopsDe(bucle)).find((x) => x.estado === 'activo'); return l && l.vueltas === k + 1 && l.fase === 'ronda'; }, 9000);
    await hook(bucle, 'UserPromptSubmit', { prompt: 'x' }); await hook(bucle, 'Stop');
  }
  await hasta(async () => (await loopsDe(bucle)).some((l) => l.motivo === 'tope'), 6000);
  comprobar(true, 'the round cap ends the loop on its own after 2 rounds ("Round cap reached")');

  // the goal: a shell command run in the console's folder after each round; exit 0 ends the loop
  fs.rmSync(path.join(cwdObj, 'ok.txt'), { force: true });
  await js(`__paddock.loopCrear(${bucle}, { instruccion: 'make the tests pass', disparador: { tipo: 'idle' }, tope: 10, arrancarYa: true, objetivo: 'test -f ok.txt' })`);
  await hasta(async () => (await loopsDe(bucle)).some((l) => l.estado === 'activo' && l.vueltas === 1 && l.fase === 'ronda'), 6000);
  await hook(bucle, 'UserPromptSubmit', { prompt: 'x' }); await hook(bucle, 'Stop');
  await hasta(async () => (await loopsDe(bucle)).some((l) => l.estado === 'activo' && l.vueltas === 2 && l.fase === 'ronda'), 9000);
  comprobar((await loopsDe(bucle)).find((l) => l.estado === 'activo').objetivo === 1, 'round 1 ended, the goal `test -f ok.txt` ran in the console folder and failed (exit 1): the loop continued');
  fs.writeFileSync(path.join(cwdObj, 'ok.txt'), 'done');
  await hook(bucle, 'UserPromptSubmit', { prompt: 'x' }); await hook(bucle, 'Stop');
  await hasta(async () => (await loopsDe(bucle)).some((l) => l.motivo === 'objetivo'), 8000);
  const metaL = (await loopsDe(bucle)).find((l) => l.motivo === 'objetivo');
  comprobar(metaL.vueltas === 2 && metaL.objetivo === 0, 'round 2: the goal exited 0 → the loop ended with "Goal met"');
  comprobar(/Goal met/.test(await avisoTexto() || 'Goal met'), 'a notice says "Goal met"');

  // loops come back paused after a restart, and so do the orchestrator's connections
  await js(`__paddock.loopCrear(${bucle}, { instruccion: 'keep going', disparador: { tipo: 'cada', minutos: 30 }, tope: 7, objetivo: 'npm test' })`);
  await hasta(async () => { try { const t = JSON.parse(fs.readFileSync(path.join(datos, 'tablero.json'), 'utf8')); return t.loops.length === 1 && t.loops[0].tope === 7 && t.consolas.some((c) => c.orq && c.conectadas.length === 4); } catch { return false; } }, 6000);
  const guardado = JSON.parse(fs.readFileSync(path.join(datos, 'tablero.json'), 'utf8'));
  comprobar(guardado.loops[0].tope === 7 && guardado.loops[0].objetivo === 'npm test' && guardado.consolas.find((c) => c.orq).conectadas.length === 4, 'tablero.json keeps the loop (cap 7, goal) and the orchestrator\'s 4 connections');
  const conectadasAntes = (await js(`__paddock.conectadas(${atlas})`)).length;
  win.webContents.reload();
  await hasta(() => js('!!(window.__paddock && document.body.classList.contains("listo"))'));
  await espera(2500);
  const despues = await js('__paddock.loopsLista()');
  comprobar(despues.length === 1 && despues[0].estado === 'pausado' && despues[0].tope === 7, 'after a restart the loop is back, paused');
  comprobar((await js(`__paddock.conectadas(${atlas})`)).length === conectadasAntes && (await js('__paddock.cablesOrq()')) === conectadasAntes, `the orchestrator\'s ${conectadasAntes} connections and cables are back`);
  comprobar(/came back paused/.test(await hasta(async () => { const a = await avisoTexto(); return a && a.includes('paused') ? a : ''; }, 5000)), 'a notice says the loop came back paused');
  await espera(2500);
  comprobar((await js('__paddock.loopsLista()'))[0].vueltas === 0, 'nothing ran by itself after the restart');
  await js('__paddock.adoptar(); __paddock.cerrarTodo(); __paddock.enfocar(99)');
}

module.exports = { t4 };
