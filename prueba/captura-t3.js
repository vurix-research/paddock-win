// T3 checks for prueba/captura.js: workspaces, presets, teams and the mission map, with real mouse and keyboard events.
// Called from captura.js (inside Electron, headless) after the first two parts. Writes prueba/captura-t3*.png.
const fs = require('fs');
const net = require('net');
const path = require('path');

async function t3({ win, js, tecla, datos, RAIZ, guardar, hasta, espera }) {
  const H = require(path.join(RAIZ, 'main/hooks.js'));
  const sock = H.rutaSocket(datos);
  const comprobar = (cond, msj) => { if (!cond) throw new Error(msj); console.log('  ok ·', msj); };
  const hook = (id, ev, extra = {}) => new Promise((ok, mal) => {
    const s = net.connect(sock, () => s.end(JSON.stringify({ c: id, p: { hook_event_name: ev, session_id: `sesion-${id}`, ...extra } }) + '\n', ok));
    s.on('error', mal);
  }).then(() => espera(200));
  const raton = (type, x, y, extra = {}) => win.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, ...extra });
  const centro = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  const clic = async (p, modifiers = [], veces = 1) => {
    for (let k = 1; k <= veces; k++) { raton('mouseDown', p.x, p.y, { modifiers, clickCount: k }); raton('mouseUp', p.x, p.y, { modifiers, clickCount: k }); }
    await espera(250);
  };
  async function arrastrar(x0, y0, dx, dy, mods = []) {
    raton('mouseDown', x0, y0, { modifiers: mods }); await espera(60);
    for (let k = 1; k <= 10; k++) { raton('mouseMove', x0 + (dx * k) / 10, y0 + (dy * k) / 10, { modifiers: ['leftButtonDown', ...mods] }); await espera(25); }
    raton('mouseUp', x0 + dx, y0 + dy, { modifiers: mods }); await espera(300);
  }
  const escribirTexto = async (t) => { await win.webContents.insertText(t); await espera(120); };
  const espacios = () => js('__paddock.espacios()');
  const porId = (id) => js(`__paddock.porId(${id})`);
  const crear = async (esp, ag) => js(`__paddock.nuevaConsolaEn(${esp}, ${JSON.stringify(ag)}, ${JSON.stringify(RAIZ)})`);
  const vivas = async (ids) => hasta(async () => { for (const i of ids) { const c = await porId(i); if (!c || c.pty == null) return false; } return true; }, 15000);
  const sinFoco = () => js('__paddock.enfocar(99); document.activeElement && document.activeElement.blur()');
  const choca = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  console.log('T3:');

  // ================= workspaces =================
  await js('__paddock.cerrarConsolas()'); await js('__paddock.cerrarTodo()'); await espera(500);
  const s1 = (await espacios())[0].id;
  const A = [];
  for (let k = 0; k < 3; k++) { A.push(await crear(s1, 'shell')); await espera(150); }
  const s2 = await js('__paddock.nuevoEspacio()');
  const B = [await crear(s2, 'claude-sim'), await crear(s2, 'claude-sim')];
  const s3 = await js('__paddock.nuevoEspacio()');
  const C = [await crear(s3, 'shell')];
  await vivas([...A, ...B, ...C]); await espera(1200);
  let sp = await espacios();
  comprobar(sp.length === 3 && sp.map((e) => e.nombre).join() === 'Space 1,Space 2,Space 3' && sp.map((e) => e.n).join() === '3,2,1', 'three workspaces ("Space 1..3") with 3 / 2 / 1 consoles');
  comprobar(sp[2].activo && (await js('__paddock.ocultas()')) === 5, 'the consoles of the two hidden workspaces are invisible (5), the active one shows its own');
  comprobar(sp.every((e) => e.vivas === e.n), 'hidden workspaces keep every process alive (PTY not cut)');
  await js(`__paddock.escribirId(${A[0]}, 'echo HIDDEN-' + (40 + 2) + '\\r')`);
  await hasta(async () => (await js(`__paddock.textoId(${A[0]})`)).includes('HIDDEN-42'), 8000);
  comprobar(true, 'a console of a hidden workspace keeps running and receiving output (HIDDEN-42)');
  let pes = await js('__paddock.pestanas()');
  comprobar(pes.length === 3 && pes.map((p) => p.n).join() === '3,2,1' && pes[2].activa, 'tab bar: three tabs with a console counter each, the third active');
  await hook(B[0], 'Notification', { message: 'Claude needs your permission to use Bash', notification_type: 'permission_prompt' });
  await hook(B[1], 'UserPromptSubmit', { prompt: 'x' });
  pes = await js('__paddock.pestanas()');
  comprobar(pes[1].necesita && !pes[0].necesita && !pes[2].necesita, 'amber dot on the tab of the workspace whose console needs you');

  // switching: click a tab, Ctrl+Tab / Ctrl+Shift+Tab (from inside a terminal)
  await clic(centro(pes[0].rect));
  comprobar((await espacios())[0].activo && (await js('__paddock.ocultas()')) === 3, 'click on a tab switches the workspace (and hides the other consoles)');
  await js('__paddock.enfocar(0)'); await espera(250);
  await tecla('Tab', ['control']);
  comprobar((await espacios())[1].activo, 'Ctrl+Tab → next workspace (even with the focus inside a terminal)');
  await tecla('Tab', ['control', 'shift']);
  comprobar((await espacios())[0].activo, 'Ctrl+Shift+Tab → previous workspace');
  await tecla('Tab', ['control', 'shift']);
  comprobar((await espacios())[2].activo, 'Ctrl+Shift+Tab from the first wraps to the last');
  await js(`__paddock.activarEspacio(${s1})`); await espera(300);

  // rename (double-click), reorder (drag), close (with confirmation)
  pes = await js('__paddock.pestanas()');
  await clic(centro(await js(`__paddock.rectSel('.pestana[data-id="${s1}"] .p-nombre')`)), [], 2); await espera(200);
  comprobar(await js('!!document.querySelector(".p-edit")'), 'double-click on a tab opens the name editor');
  await escribirTexto('Backend'); await tecla('Return');
  comprobar((await js('__paddock.pestanas()'))[0].nombre === 'Backend', 'rename: "Space 1" → "Backend"');
  pes = await js('__paddock.pestanas()');
  await arrastrar(pes[2].rect.x + 20, pes[2].rect.y + pes[2].rect.h / 2, -(pes[2].rect.x - pes[0].rect.x) - 10, 0);
  comprobar((await espacios()).map((e) => e.id).join() === [s3, s1, s2].join(), `reorder by dragging: tab order is now ${(await espacios()).map((e) => e.nombre).join(' · ')}`);
  await espera(1500); // software WebGL is slow: let the frame catch up before the screenshot
  await guardar(win, 'captura-t3-pestanas.png');
  await js(`__paddock.activarEspacio(${s2})`); await espera(200);
  await clic(centro(await js(`__paddock.rectSel('.pestana[data-id="${s3}"] .p-x')`))); await espera(500);
  comprobar(await js('!!document.querySelector(".velo-dialogo")'), 'closing a workspace with live consoles asks for confirmation');
  await js('document.querySelector(".velo-dialogo .boton.peligro").click()'); await espera(900);
  sp = await espacios();
  comprobar(sp.length === 2 && !(await porId(C[0])), 'confirmed: the workspace and its console are gone (2 workspaces left)');
  const tj0 = JSON.parse(fs.readFileSync(path.join(datos, 'tablero.json'), 'utf8'));
  await hasta(async () => { try { return JSON.parse(fs.readFileSync(path.join(datos, 'tablero.json'), 'utf8')).espacios.length === 2; } catch { return false; } }, 5000);
  comprobar(tj0.version === 2 && tj0.espacios.length >= 2, 'tablero.json is saved in the v2 format (workspaces with their own view)');

  // the folder pill is the workspace's default folder (the new-console picker starts there)
  await js('__paddock.carpetaEspacio("/tmp")'); await espera(300);
  comprobar((await js('document.querySelector("#proyecto-nombre").textContent')) === 'tmp', 'the folder pill shows the default folder of the workspace');
  await js('__paddock.abrirSelector()'); await espera(400);
  comprobar((await js('document.querySelector(".selector .fila.carpeta.activa b").textContent')) === 'tmp', 'the new-console picker starts in that folder');
  await js('__paddock.cerrarTodo()'); await espera(300);
  await js('__paddock.carpetaEspacio("")'); await espera(200);

  // ================= presets =================
  const sP = await js('__paddock.nuevoEspacio()'); await espera(300);
  await js('__paddock.abrirPresets()'); await espera(500);
  await hasta(async () => (await js('getComputedStyle(document.querySelector(".menu-presets")).opacity')) === '1', 20000);
  const filas = await js('document.querySelectorAll(".menu-presets .preset-fila").length');
  comprobar(filas === 5, 'presets menu lists the 5 built-in layouts');
  await espera(600);
  await guardar(win, 'captura-t3-presets-menu.png');
  await clic(centro(await js('(() => { const r = document.querySelectorAll(".menu-presets .preset-fila")[1].getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()')));
  await espera(400);
  comprobar((await js('document.querySelector(".selector .titulo-sec").textContent')) === 'Agent for 4 consoles', 'choosing a preset opens the agent/folder picker ("Agent for 4 consoles")');
  await clic(centro(await js('(() => { const f = [...document.querySelectorAll(".selector .fila.agente")].find((x) => x.textContent.includes("Shell")); const r = f.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()')));
  const idsP = [];
  await hasta(async () => { const e = (await espacios()).find((x) => x.id === sP); return e && e.n === 4; }, 8000);
  comprobar(true, '"4 in a grid" creates 4 consoles in the active workspace');
  const cajasP = [];
  for (const c of (await js('__paddock.todas()')).filter((c) => c.caja)) { const p = await porId(c.id); if (p.espacio === sP) { idsP.push(p.id); cajasP.push(p.caja); } }
  const nube = await js('__paddock.nube()');
  comprobar(idsP.length === 4 && !(await js('__paddock.solapadas()')) && cajasP.every((c) => !choca(c, nube)), 'the 4 consoles do not overlap each other nor cover the cloud');
  comprobar(cajasP.filter((c) => c.x < 0).length === 2 && cajasP.filter((c) => c.x > 0).length === 2, 'two on each side of the cloud');
  await vivas(idsP); await espera(1200);
  await js('__paddock.cerrarTodo(); __paddock.enfocar(99); __paddock.encuadrarTodo()'); await espera(1500);
  await guardar(win, 'captura-t3-preset.png');
  // a second preset on a busy board: placed in free spots
  const nuevas = await js(`__paddock.presetAplicar('two', 'shell', ${JSON.stringify(RAIZ)})`);
  const todasP = [];
  for (const id of [...idsP, ...nuevas]) todasP.push((await porId(id)).caja);
  comprobar(nuevas.length === 2 && !(await js('__paddock.solapadas()')) && todasP.every((c) => !choca(c, nube)), '"2 side by side" on an already busy board: still no overlaps, cloud free');
  const gid = await js(`__paddock.presetGuardarActual('My six')`);
  const pj = JSON.parse(fs.readFileSync(path.join(datos, 'presets.json'), 'utf8'));
  comprobar(gid && pj.length === 1 && pj[0].nombre === 'My six' && pj[0].huecos.length === 6, 'saving the current layout writes presets.json (name + 6 boxes)');
  await js('__paddock.abrirPresets()'); await espera(400);
  comprobar((await js('document.querySelectorAll(".menu-presets .preset-fila").length')) === 6, 'the saved preset appears in the menu');
  await js('__paddock.cerrarPresets()'); await espera(300);
  // review preset = team with roles
  const sR = await js('__paddock.nuevoEspacio()'); await espera(300);
  const rv = await js(`__paddock.presetAplicar('review', 'shell', ${JSON.stringify(RAIZ)})`);
  const eqR = await js('__paddock.equipos()');
  comprobar(rv.length === 4 && eqR.some((t) => t.nombre === 'Review' && t.miembros.length === 4 && t.espacio === sR) && (await porId(rv[0])).rol === 'author' && (await porId(rv[3])).rol === 'reviewer', '"Review team (1 + 3)": a team named Review with roles author / reviewer');

  // ================= teams =================
  const sT = await js('__paddock.nuevoEspacio()'); await espera(300);
  const T = [await crear(sT, 'shell'), await crear(sT, 'shell'), await crear(sT, 'shell')];
  const F = [await crear(sT, 'claude-sim'), await crear(sT, 'claude-sim')];
  await vivas([...T, ...F]); await espera(1500);
  await js('__paddock.encuadrarTodo()'); await espera(500);
  // role via the header button
  await js(`__paddock.boton(${await js(`__paddock.indice(${T[0]})`)}, 0)`); await espera(200);
  comprobar(await js('!!document.querySelector(".rol-edit")'), 'the header button opens the role editor');
  await escribirTexto('reviewer'); await tecla('Return');
  comprobar((await porId(T[0])).rol === 'reviewer' && (await js(`document.querySelector(".consola:not(.oculta) .rol:not([hidden])").textContent`)) === 'reviewer', 'role "reviewer" is shown in the header');
  await js(`__paddock.boton(${await js(`__paddock.indice(${T[1]})`)}, 0)`); await espera(200); await escribirTexto('frontend'); await tecla('Return');
  await sinFoco(); await espera(300);
  // shift+click selection
  await clic(centro(await js(`__paddock.rectConsola(${T[0]})`)), ['shift']);
  await clic(centro(await js(`__paddock.rectConsola(${T[1]})`)), ['shift']);
  let sel = await js('__paddock.seleccionEquipo()');
  comprobar(sel.length === 2 && sel.includes(T[0]) && sel.includes(T[1]) && (await js('!document.querySelector(".sel-barra").hidden')), 'Shift+click selects consoles (selection bar appears)');
  await clic(centro(await js(`__paddock.rectConsola(${T[1]})`)), ['shift']);
  comprobar((await js('__paddock.seleccionEquipo()')).length === 1, 'Shift+click again removes it from the selection');
  await tecla('Escape');
  comprobar((await js('__paddock.seleccionEquipo()')).length === 0, 'Esc clears the selection');
  // lasso: Shift + drag on the empty board. The two Claude consoles are moved far right first, so the rectangle around the
  // three shells cannot contain one of them, whatever the automatic layout chose.
  await js(`__paddock.mover(${F[0]}, 2600, -300); __paddock.mover(${F[1]}, 2600, 200); __paddock.encuadrarTodo()`); await espera(700);
  const rs = [];
  for (const id of T) rs.push(await js(`__paddock.rectConsola(${id})`));
  const x0 = Math.min(...rs.map((r) => r.x)) - 18, y0 = Math.min(...rs.map((r) => r.y)) - 22, x1 = Math.max(...rs.map((r) => r.x + r.w)) + 12, y1 = Math.max(...rs.map((r) => r.y + r.h)) + 12;
  await arrastrar(x0, y0, x1 - x0, y1 - y0, ['shift']);
  sel = await js('__paddock.seleccionEquipo()');
  comprobar(T.every((id) => sel.includes(id)) && !sel.includes(F[0]), `lasso (Shift+drag on the empty board) selected the ${sel.length} consoles inside the rectangle (sel=${JSON.stringify(sel)} T=${JSON.stringify(T)} F=${F[0]} rect=${[x0,y0,x1,y1]} T=${JSON.stringify(rs.map((r) => [r.x|0, r.y|0, r.w|0, r.h|0]))} F0=${JSON.stringify(await js(`__paddock.rectConsola(${F[0]})`))} vista=${JSON.stringify(await js('__paddock.t6.vista()'))})`);
  await js('__paddock.seleccionEquipo().forEach((id) => __paddock.marcar(id))');   // unselect all, then pick two for the team
  await js(`__paddock.marcar(${T[0]}); __paddock.marcar(${T[1]})`);
  await tecla('G', ['control']); await espera(400);
  comprobar(await js('!!document.querySelector(".eq-edit")'), 'Ctrl+G groups the selection and opens the team name for editing');
  await escribirTexto('Crew'); await tecla('Return'); await espera(300);
  let eqs = await js('__paddock.equipos()');
  const team = eqs.find((t) => t.nombre === 'Crew' && t.espacio === sT);
  comprobar(team && team.miembros.length === 2 && (await js('__paddock.seleccionEquipo()')).length === 0, 'team "Crew" created with its 2 consoles (selection cleared)');
  const marco = await js(`__paddock.rectEquipo(${team.id})`), r0 = await js(`__paddock.rectConsola(${T[0]})`), r1 = await js(`__paddock.rectConsola(${T[1]})`);
  comprobar(marco.x < r0.x && marco.x < r1.x && marco.y < r0.y && marco.x + marco.w > r1.x + r1.w && marco.y + marco.h > r1.y + r1.h, 'a faint frame surrounds the consoles of the team');
  comprobar((await js(`__paddock.etiquetaTexto(${team.id})`)).startsWith('Crew'), 'the label shows the team name and a counter per state');
  // move the whole team by dragging its label
  const antes = [await porId(T[0]), await porId(T[1])], z = await js('__paddock.zoom()');
  const et = await js(`__paddock.rectEtiqueta(${team.id})`);
  await arrastrar(et.x + 12, et.y + et.h / 2, 90, 60);
  const desp = [await porId(T[0]), await porId(T[1])], ter = await porId(T[2]);
  const d = desp.map((c, i) => [c.caja.x - antes[i].caja.x, c.caja.y - antes[i].caja.y]);
  comprobar(d.every(([dx, dy]) => Math.abs(dx - 90 / z) < 3 && Math.abs(dy - 60 / z) < 3), `dragging the label moves the whole team together (Δ ${Math.round(d[0][0])},${Math.round(d[0][1])} board px = 90,60 screen px at ${Math.round(z * 100)} %)`);
  comprobar(Math.abs((desp[1].caja.x - desp[0].caja.x) - (antes[1].caja.x - antes[0].caja.x)) < 2 && ter.caja.x === (await porId(T[2])).caja.x, 'distances inside the team are kept and the other console stayed');
  // @team
  await js('__paddock.enfocar(99); document.activeElement && document.activeElement.blur()');
  await js(`__paddock.barraEscribir('@Cre')`); await espera(400);
  comprobar((await js('document.querySelectorAll(".mencion.equipo-m").length')) === 1, 'typing @Cre lists the team in the @ menu');
  await js(`__paddock.barraEscribir('@Crew echo EQ-' + 'OK')`); await tecla('Return'); await espera(1200);
  const txt = async (id) => (await js(`__paddock.textoId(${id})`));
  comprobar((await txt(T[0])).includes('EQ-OK') && (await txt(T[1])).includes('EQ-OK') && !(await txt(T[2])).includes('EQ-OK'), '@Crew sends the order to every console of the team (and only them)');
  // label menu: color and ungroup
  await js(`__paddock.menuEquipo(${team.id})`); await espera(300);
  await clic(centro(await js('(() => { const r = document.querySelectorAll(".menu-equipo .muestra")[3].getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()')));
  comprobar((await js('__paddock.equipos()')).find((t) => t.id === team.id).color === 3, 'label menu: color changed to blue');
  await js(`__paddock.menuEquipo(${team.id})`); await espera(300);
  await clic(centro(await js('(() => { const f = [...document.querySelectorAll(".menu-equipo .fila")].find((x) => x.textContent.includes("Ungroup")); const r = f.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()')));
  comprobar((await js('__paddock.equipos()')).filter((t) => t.espacio === sT).length === 0 && (await porId(T[0])).equipo === null, 'label menu: Ungroup removes the team (consoles stay)');
  // regroup for the screenshot: two teams, with states
  const t1 = await js(`__paddock.agrupar([${T[0]}, ${T[1]}], 'Crew', 3)`), t2 = await js(`__paddock.agrupar([${F[0]}, ${F[1]}], 'Frontend', 4)`);
  comprobar(t1 && t2 && t1.nombre === 'Crew' && t2.nombre === 'Frontend', 'two teams side by side');
  await js(`__paddock.moverEquipo(${t1.id}, ${-Math.round(d[0][0])}, ${-Math.round(d[0][1])})`);   // put the moved team back so nothing overlaps in the picture
  await hook(F[0], 'Notification', { message: 'Claude needs your permission to run npm test', notification_type: 'permission_prompt' });
  await hook(F[1], 'UserPromptSubmit', { prompt: 'x' });
  await js('__paddock.encuadrarTodo()'); await espera(1500);
  await guardar(win, 'captura-t3-equipo.png');

  // ================= mission map =================
  // fewer consoles for a readable map: close the two preset workspaces (each asks for confirmation)
  for (const id of [sP, sR]) {
    await js(`void __paddock.cerrarEspacio(${id})`);
    await hasta(() => js('!!document.querySelector(".velo-dialogo .boton.peligro")'), 5000);
    await js('document.querySelector(".velo-dialogo .boton.peligro").click()'); await espera(900);
  }
  await js(`__paddock.activarEspacio(${sT})`); await espera(300);
  await js(`__paddock.escribirId(${T[2]}, 'exit\\r')`);
  await hasta(async () => (await porId(T[2])).estado === 'detenida', 6000);
  await sinFoco();
  await tecla('M'); await espera(500);
  comprobar(await js('__paddock.mapaAbierto()'), 'M opens the mission map');
  let g = await js('__paddock.mapaGrupos()');
  const nombreDe = async (id) => (await porId(id)).nombre;
  comprobar(g.map((x) => x.titulo).join() === 'Needs you,Working,Ready,Stopped', `groups by state in order: ${g.map((x) => `${x.titulo} (${x.items.length})`).join(' · ')}`);
  const nec = g.find((x) => x.titulo === 'Needs you').items;
  comprobar(nec.includes(await nombreDe(F[0])) && nec.includes(await nombreDe(B[0])), 'it lists consoles of all workspaces (the one waiting in "Space 2" too)');
  comprobar(g.find((x) => x.titulo === 'Stopped').items.includes(await nombreDe(T[2])), 'the console that exited is under "Stopped"');
  const filas2 = await js('__paddock.mapaFilas()');
  comprobar(filas2.some((f) => f.texto.includes('permission')) && filas2.some((f) => f.texto.includes('Frontend')), 'each row shows the last hook message and its team');
  await espera(700);
  await guardar(win, 'captura-t3-mapa.png');
  await js(`document.querySelector('.mapa-filtro').focus()`); await escribirTexto('frontend'); await espera(300);
  comprobar((await js('__paddock.mapaFilas()')).length === 2, 'the text filter narrows the list (team "Frontend": 2 rows)');
  await js(`(() => { const i = document.querySelector('.mapa-filtro'); i.value = ''; i.dispatchEvent(new Event('input')); })()`); await espera(300);
  // click a row of a console in another workspace
  const otra = A[1];
  await js(`document.querySelector('.mapa-fila[data-id="${otra}"]').scrollIntoView({ block: 'center' })`); await espera(200);
  const f = await js(`(() => { const r = document.querySelector('.mapa-fila[data-id="${otra}"]').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
  await clic(centro(f)); await espera(900);
  comprobar((await js('__paddock.enfocadaId()')) === otra && (await espacios()).find((e) => e.activo).id === s1, 'clicking a row jumps to that console (switching workspace and zooming to it)');
  await tecla('Escape'); await js('__paddock.mapaCerrar()'); await espera(250);

  // ================= everything survives a restart =================
  await hasta(async () => { try { const t = JSON.parse(fs.readFileSync(path.join(datos, 'tablero.json'), 'utf8')); return t.espacios.some((e) => e.equipos.length) && t.consolas.some((c) => c.rol === 'reviewer'); } catch { return false; } }, 6000);
  const antesSp = (await espacios()).map((e) => `${e.nombre}:${e.n}`).join();
  const antesEq = (await js('__paddock.equipos()')).map((t) => `${t.nombre}:${t.miembros.length}`).sort().join();
  win.webContents.reload();
  await hasta(() => js('!!(window.__paddock && document.body.classList.contains("listo"))'));
  await espera(2500);
  comprobar((await espacios()).map((e) => `${e.nombre}:${e.n}`).join() === antesSp, `after a restart the workspaces come back (${antesSp})`);
  comprobar((await js('__paddock.equipos()')).map((t) => `${t.nombre}:${t.miembros.length}`).sort().join() === antesEq && (await porId(T[0])).rol === 'reviewer', `teams and roles come back too (${antesEq})`);
  await js('__paddock.adoptar(); __paddock.cerrarTodo(); __paddock.enfocar(99)');
}

module.exports = { t3 };
