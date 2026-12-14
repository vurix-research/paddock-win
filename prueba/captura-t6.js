// T6 checks for prueba/captura.js: notes, checklist, kanban and big text (real mouse and keyboard), pencil and eraser with undo/redo, an image with marks
// sent to a console as a PNG, the repo diagram of this app with its exports, an agent-made Mermaid diagram, the memory panel and the cloud's note cards.
// Writes prueba/captura-t6-*.png.
const fs = require('fs');
const path = require('path');
const { nativeImage } = require('electron');

async function t6({ win, js, tecla: teclaBase, datos, RAIZ, guardar, hasta: hastaBase, espera, tmp }) {
  const hasta = (fn, ms) => { const donde = (new Error().stack.split('\n')[2] || '').replace(/.*captura-t6\.js:/, 'line '); return hastaBase(fn, ms).catch((e) => { throw new Error(`${e.message} (${donde})`); }); };
  const comprobar = (cond, msj) => { if (!cond) throw new Error(msj); console.log('  ok ·', msj); };
  const raton = (type, x, y, extra = {}) => win.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, ...extra });
  const centro = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  const clic = async (p, extra = {}) => { raton('mouseMove', p.x, p.y); await espera(40); raton('mouseDown', p.x, p.y, extra); raton('mouseUp', p.x, p.y, extra); await espera(250); };
  const dobleClic = async (p) => { raton('mouseMove', p.x, p.y); raton('mouseDown', p.x, p.y, { clickCount: 1 }); raton('mouseUp', p.x, p.y, { clickCount: 1 }); raton('mouseDown', p.x, p.y, { clickCount: 2 }); raton('mouseUp', p.x, p.y, { clickCount: 2 }); await espera(300); };
  // pointer path: down, moves through every point, up
  async function trazo(pts, { pasos = 1 } = {}) {
    raton('mouseMove', pts[0][0], pts[0][1]); await espera(40);
    raton('mouseDown', pts[0][0], pts[0][1]); await espera(30);
    for (const [x, y] of pts.slice(1)) { raton('mouseMove', x, y, { modifiers: ['leftButtonDown'] }); await espera(18); }
    const u = pts[pts.length - 1]; raton('mouseUp', u[0], u[1]); await espera(250);
  }
  const arrastrar = (a, b) => trazo([[a.x, a.y], ...Array.from({ length: 8 }, (_, k) => [a.x + ((b.x - a.x) * (k + 1)) / 8, a.y + ((b.y - a.y) * (k + 1)) / 8])]);
  const tecla = async (keyCode, modifiers = []) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await espera(250); };
  const escribirTexto = async (t) => { await win.webContents.insertText(t); await espera(150); };
  const rectSel = async (sel) => { const r = await js(`__paddock.rectSel(${JSON.stringify(sel)})`); if (!r) throw new Error('not on screen: ' + sel); return r; };
  const clicSel = async (sel) => clic(centro(await rectSel(sel)));
  const rectTexto = (sel, txt) => js(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.textContent.trim() === ${JSON.stringify(txt)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
  const clicTexto = async (sel, txt) => { const r = await rectTexto(sel, txt); if (!r) throw new Error(`no "${txt}" in ${sel}`); await clic(centro(r)); };
  const datosT6 = () => js('__paddock.t6.datos()');
  const nodosDe = async (tipo) => (await datosT6()).filter((n) => n.tipo === tipo);
  const aviso = () => js('__paddock.aviso()');
  const texto = async (id) => (await js(`__paddock.textoId(${id})`)).replace(/\n/g, '');
  // the terminal wraps lines (and drops the space at a wrap), so compare without whitespace
  const sinEsp = (t) => t.replace(/\s+/g, '');
  const contiene = async (id, frag) => sinEsp(await texto(id)).includes(sinEsp(frag));
  const tableroJson = () => JSON.parse(fs.readFileSync(path.join(datos, 'tablero.json'), 'utf8'));
  const guardado = (fn) => hasta(async () => { try { return fn(tableroJson()) ? true : null; } catch { return null; } }, 6000);
  const vivas = (ids) => hasta(async () => { for (const i of ids) { const c = await js(`__paddock.consolaInfo(${i})`); if (!c || c.pty == null) return false; } return true; }, 15000);
  const aPantalla = async (wx, wy) => { const v = await js('__paddock.t6.vista()'); return { x: v.ox + wx * v.z, y: v.oy + wy * v.z }; };
  console.log('T6:');

  await js('__paddock.cerrarConsolas()'); await js('__paddock.cerrarTodo()'); await espera(500);
  const ws1 = (await js('__paddock.espacios()'))[0].id;
  await js('__paddock.t6.ponerVista(330, 20, 0.75)'); await espera(300);

  // ================= rail: the new tools are there, Select starts active =================
  const botones = await js(`['#b-seleccionar', '#b-nota', '#b-lista', '#b-lapiz'].map((s) => { const b = document.querySelector(s); return b ? { s, activo: b.classList.contains('activo'), titulo: b.title } : null; })`);
  comprobar(botones.every(Boolean) && botones[0].activo && botones.slice(1).every((b) => !b.activo), 'the left rail has Note, Checklist and Pencil next to Select (Kanban and Big text left the rail)');
  comprobar(/Note/.test(botones[1].titulo) && /Pencil/.test(botones[3].titulo), `tooltips are in English ("${botones[1].titulo}")`);

  // an agent console that only echoes what it receives (safe to type into)
  const atlas = await js(`__paddock.nuevaOrq ? __paddock.nuevaNombre('orq-sim', ${JSON.stringify(RAIZ)}, 'Atlas') : 0`);
  await vivas([atlas]); await espera(1500);
  const v0 = await js('__paddock.t6.vista()');
  await js(`__paddock.mover(${atlas}, ${(110 - v0.ox) / v0.z}, ${(650 - v0.oy) / v0.z})`); await espera(400);

  await js('__paddock.pizarra(true)'); await espera(200);   // the whiteboard tools are off by default: turn them on here (and back off at the end)
  // ================= big text =================
  await js("__paddock.t6.usar('texto')");
  comprobar((await js('__paddock.t6.herramienta()')) === 'texto', 'Big text tool picked (old boards keep big text; it is no longer on the rail)');
  await clic({ x: 330, y: 115 });
  await hasta(() => js(`!!document.activeElement && document.activeElement.classList.contains('n-texto-edit')`), 3000);
  comprobar(true, 'a click on the board places the text and opens it for typing');
  comprobar((await js('__paddock.t6.herramienta()')) === 'seleccionar', 'the tool goes back to Select after placing');
  await escribirTexto('General Development'); await tecla('Enter');
  const textos = await nodosDe('texto');
  comprobar(textos.length === 1 && textos[0].texto === 'General Development', 'the big text says "General Development"');

  // ================= kanban =================
  await js("__paddock.t6.usar('kanban')"); await clic({ x: 430, y: 330 });
  let kan = (await nodosDe('kanban'))[0];
  comprobar(kan && kan.columnas.map((c) => c.nombre).join('|') === 'To do|Doing|Done', 'Kanban created with To do / Doing / Done');
  async function tarjeta(colIdx, titulo, { prio = '', fecha = '', nota = '' } = {}) {
    const adds = await js(`[...document.querySelectorAll('.nodo.kanban .k-add')].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })`);
    await clic(centro(adds[colIdx]));
    comprobar(await js(`!!document.querySelector('.dialogo.tarjeta-dlg') && document.activeElement && document.activeElement.getAttribute('aria-label') === 'Title'`), `"Add card" opens the card dialog with the title focused (${titulo})`);
    await escribirTexto(titulo);
    if (nota) { await clicSel('.dialogo.tarjeta-dlg textarea'); await escribirTexto(nota); }
    if (prio) await clicSel(`.dialogo.tarjeta-dlg [data-prio="${prio}"]`);
    if (fecha) await js(`(() => { const i = document.querySelector('.dialogo.tarjeta-dlg input[type=date]'); i.value = ${JSON.stringify(fecha)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await clicSel('.dialogo.tarjeta-dlg .boton.prim'); await espera(300);
  }
  await tarjeta(0, 'Write the T6 tests', { prio: 'high', fecha: '2026-12-10', nota: 'Notes, kanban, **pencil**, diagrams' });
  await tarjeta(0, 'Review the captures', { prio: 'med' });
  await tarjeta(1, 'Draw the repo diagram', { prio: 'low', fecha: '2026-12-12' });
  kan = (await nodosDe('kanban'))[0];
  comprobar(kan.columnas[0].tarjetas.length === 2 && kan.columnas[1].tarjetas.length === 1, 'three cards: two in To do, one in Doing');
  const c0 = kan.columnas[0].tarjetas[0];
  comprobar(c0.titulo === 'Write the T6 tests' && c0.prio === 'high' && c0.fecha === '2026-12-10' && /pencil/.test(c0.nota), 'a card keeps title, note, priority and date');
  // rename a column (double-click) and edit a card (double-click)
  await dobleClic(centro(await rectTexto('.nodo.kanban .k-nombre', 'Doing')));
  comprobar(await js(`document.activeElement && document.activeElement.getAttribute('aria-label') === 'Column name'`), 'double-click on a column name edits it');
  await escribirTexto('In progress'); await tecla('Enter');
  comprobar((await nodosDe('kanban'))[0].columnas[1].nombre === 'In progress', 'column renamed to "In progress"');
  await dobleClic(centro(await rectTexto('.k-tarjeta .k-titulo', 'Review the captures')));
  comprobar(await js(`!!document.querySelector('.dialogo.tarjeta-dlg')`), 'double-click on a card opens its dialog');
  await tecla('Escape');
  // drag a card from To do into Done with the real mouse
  const card = centro(await rectTexto('.k-tarjeta .k-titulo', 'Review the captures'));
  const hechoCol = await rectSel('.nodo.kanban .k-col[data-col="3"] .k-tarjetas');
  await arrastrar(card, { x: hechoCol.x + hechoCol.w / 2, y: hechoCol.y + 24 });
  kan = (await nodosDe('kanban'))[0];
  comprobar(kan.columnas[0].tarjetas.map((t) => t.titulo).join() === 'Write the T6 tests' && kan.columnas[2].tarjetas.map((t) => t.titulo).join() === 'Review the captures', 'dragging a card moves it to another column');
  // the kanban "+" adds a column
  await clicSel('.nodo.kanban .k-mas');
  comprobar((await nodosDe('kanban'))[0].columnas.length === 4, 'the + in the header adds a column');
  await clicSel('.nodo.kanban .k-col:last-child .k-col-cab .n-btn');
  comprobar((await nodosDe('kanban'))[0].columnas.length === 3, 'a column can be deleted');

  // ================= note with markdown, six colors =================
  await clicSel('#b-nota'); await clic({ x: 850, y: 195 });
  comprobar(await js(`document.activeElement && document.activeElement.classList.contains('n-nota-edit')`), 'Note placed and open for typing');
  await escribirTexto('# Release plan\n- **ship** T6\n- *then* the rest\n\nUse `npm test` first.');
  await tecla('Enter', ['control']);
  const nota = (await nodosDe('nota'))[0];
  comprobar(nota && /Release plan/.test(nota.texto), 'the note keeps what was typed');
  comprobar(await js(`!!document.querySelector('.nodo.nota .n-cuerpo h3') && document.querySelectorAll('.nodo.nota li').length === 2 && !!document.querySelector('.nodo.nota strong') && !!document.querySelector('.nodo.nota code')`), 'markdown is drawn: heading, 2 list items, bold, code');
  await clicSel('.nodo.nota .n-mas');   // like Sticky Notes: the colors are behind "…"
  await clicSel('.nodo.nota .n-punto[data-color="3"]');
  comprobar((await nodosDe('nota'))[0].color === 3, 'the note takes the fourth color');
  // move and resize the note
  const antes = (await nodosDe('nota'))[0].caja;
  const cab = await rectSel('.nodo.nota .n-cab');
  await arrastrar({ x: cab.x + cab.w / 2, y: cab.y + 12 }, { x: cab.x + cab.w / 2 + 40, y: cab.y + 12 + 30 });   // the middle of the bar (the right end holds … and ×)
  const movida = (await nodosDe('nota'))[0].caja;
  comprobar(Math.abs(movida.x - antes.x - 40 / 0.75) < 3 && Math.abs(movida.y - antes.y - 30 / 0.75) < 3, `the note moves with its header (${antes.x},${antes.y}) → (${movida.x},${movida.y})`);
  const asa = await rectSel('.nodo.nota .asa');
  await arrastrar(centro(asa), { x: centro(asa).x + 45, y: centro(asa).y + 30 });
  const grande = (await nodosDe('nota'))[0].caja;
  comprobar(grande.w > movida.w + 40 && grande.h > movida.h + 25, `the note resizes from its corner (${movida.w}×${movida.h} → ${grande.w}×${grande.h})`);

  // ================= checklist =================
  await clicSel('#b-lista'); await clic({ x: 850, y: 440 });
  comprobar(await js(`document.activeElement && document.activeElement.classList.contains('n-nuevo')`), 'Checklist placed with the "add an item" field focused');
  for (const t of ['Write the tests', 'Take the captures', 'Look at them']) { await escribirTexto(t); await tecla('Enter'); }
  let lista = (await nodosDe('lista'))[0];
  comprobar(lista.items.length === 3 && lista.items[1].t === 'Take the captures', 'three items added with Enter');
  await clicSel('.nodo.lista .n-item:nth-child(1) .chk');
  lista = (await nodosDe('lista'))[0];
  comprobar(lista.items[0].hecho && !lista.items[1].hecho && (await js(`document.querySelector('.nodo.lista .n-cuenta').textContent`)) === '1/3', 'ticking an item updates the counter (1/3)');

  // ================= delete with Del, keyboard focus rules =================
  await clicSel('#b-nota'); await clic({ x: 720, y: 720 });
  await tecla('Escape');                      // leaves the editor (the empty note stays)
  const total = (await datosT6()).length;
  const selId = await js('__paddock.t6.seleccion()');
  comprobar(total === 5 && selId !== null, `a throw-away note is selected (nodes ${total}, selection ${selId})`);
  await tecla('Delete');
  comprobar((await datosT6()).length === total - 1, 'Del deletes the selected node');

  // ================= a kanban card dropped on a console becomes an order =================
  const cardA = centro(await rectTexto('.k-tarjeta .k-titulo', 'Write the T6 tests'));
  const consolaRect = await rectSel(`.consola[data-id="${atlas}"] .cuerpo`);
  const medio = { x: consolaRect.x + consolaRect.w / 2, y: consolaRect.y + consolaRect.h / 2 };
  // pick it up, hover the console: it is highlighted and the ghost shows where it goes
  raton('mouseMove', cardA.x, cardA.y); await espera(40); raton('mouseDown', cardA.x, cardA.y); await espera(30);
  for (let k = 1; k <= 10; k++) { raton('mouseMove', cardA.x + ((medio.x - cardA.x) * k) / 10, cardA.y + ((medio.y - cardA.y) * k) / 10, { modifiers: ['leftButtonDown'] }); await espera(25); }
  await espera(200);
  comprobar(await js(`document.querySelector('.consola[data-id="${atlas}"]').classList.contains('destino-tarjeta') && /Drop on Atlas/.test(document.querySelector('.k-fantasma').dataset.destino)`), 'hovering a console while dragging a card: it lights up and the ghost says "Drop on Atlas…"');
  await guardar(win, 'captura-t6-tarjeta-arrastre.png');
  raton('mouseUp', medio.x, medio.y); await espera(600);
  await hasta(() => contiene(atlas, 'Please work on this task (from the board "Board"): Write the T6 tests'), 8000);
  comprobar(await contiene(atlas, '(priority high, due 2026-12-10)'), 'the console received the card as one order: title, notes, priority and date');
  comprobar((await nodosDe('kanban'))[0].columnas[0].tarjetas.length === 1, 'the card stays on the board after being sent');
  comprobar(/Card sent to Atlas/.test(await aviso()), 'a notice says it went to Atlas');

  await js('__paddock.t6.ponerVista(330, 20, 0.75)'); await espera(300);
  await clic({ x: 640, y: 880 });   // empty board: deselect
  await guardar(win, 'captura-t6-tablero.png');

  // ================= saved with the board =================
  await guardado((t) => t.nodos && t.nodos.some((n) => n.tipo === 'kanban') && t.nodos.some((n) => n.tipo === 'nota') && t.nodos.some((n) => n.tipo === 'lista') && t.nodos.some((n) => n.tipo === 'texto'));
  const t = tableroJson();
  comprobar(['nota', 'lista', 'kanban', 'texto'].every((k) => t.nodos.some((n) => n.tipo === k)) && t.siguienteNodo > Math.max(...t.nodos.map((n) => n.id)), `tablero.json holds ${t.nodos.length} nodes (note, checklist, kanban, big text) and the next id`);

  comprobar(await js(`document.querySelector('.nodo.nota li:nth-child(2)').textContent`) === 'then the rest', 'markdown keeps the space after an italic word');

  // ================= another space: the notes of this one are hidden, and come back =================
  const ws2 = await js('__paddock.nuevoEspacio()');
  await espera(400);
  comprobar((await js(`document.querySelectorAll('.nodo.oculta').length`)) === 4 && (await js(`document.querySelectorAll('.nodo:not(.oculta)').length`)) === 0, 'a new space starts empty: the 4 nodes of the first one are hidden');
  await js('__paddock.t6.ponerVista(480, 20, 0.8)'); await espera(300);

  // ================= images: paste and drop =================
  const muestra = await js('__paddock.t6.imagenDeMuestra(640, 400)');
  await js(`__paddock.t6.pegarImagen(${JSON.stringify(muestra)})`);
  await hasta(async () => (await nodosDe('imagen')).length === 1, 6000);
  let img = (await nodosDe('imagen'))[0];
  comprobar(img.caja.w === 460 && img.caja.h === 288 && img.base.w === 460, `pasting a picture puts it on the board (${img.caja.w}×${img.caja.h})`);
  comprobar(fs.readdirSync(path.join(datos, 'imagenes')).length === 1 && /^img-[0-9a-f]{16}\.png$/.test(img.archivo), 'the picture was stored once in the data folder');
  const pequena = await js('__paddock.t6.imagenDeMuestra(300, 200)');
  await js(`__paddock.t6.soltarImagen(${JSON.stringify(pequena)}, 1300, 760)`);
  await hasta(async () => (await nodosDe('imagen')).length === 2, 6000);
  const soltada = (await nodosDe('imagen'))[1];
  comprobar(soltada.caja.w === 300 && fs.readdirSync(path.join(datos, 'imagenes')).length === 2, 'dropping a file puts it where it fell');
  await tecla('Delete');
  comprobar((await nodosDe('imagen')).length === 1, 'Del removes the dropped picture');

  // ================= pencil =================
  await clicSel('#b-lapiz');
  comprobar(await js(`!document.querySelector('.barra-lapiz').hidden && document.querySelector('#b-lapiz').classList.contains('activo') && !document.querySelector('#capa-dibujo').hidden`), 'Pencil: the options bar shows and the rail button lights up');
  comprobar(await js(`document.querySelectorAll('.lp-color').length === 6 && document.querySelector('.lp-color').dataset.color === '0' && document.querySelector('.lp-color').title === 'Accent' && document.querySelectorAll('.lp-grosor').length === 3`), 'six colors (accent first) and three widths');
  await clicSel('.lp-color[data-color="4"]'); await clicSel('.lp-grosor[data-grosor="2"]');
  comprobar((await js('__paddock.t6.lapiz()')).color === 4 && (await js('__paddock.t6.lapiz()')).grosor === 2, 'blue and thick picked');
  const R = await rectSel('.nodo.imagen');
  const enImg = (u, v) => [R.x + (u / 640) * R.w, R.y + (v / 400) * R.h];
  // a loop around the "Continue" button (hand-drawn: many points, a little noise)
  const lazo = Array.from({ length: 46 }, (_, k) => { const a = (k / 45) * Math.PI * 2 + 0.3; return enImg(130 + Math.cos(a) * 112 + Math.sin(k * 7) * 2.2, 293 + Math.sin(a) * 36 + Math.cos(k * 5) * 2); });
  await trazo(lazo);
  let marcas = await nodosDe('trazo');
  comprobar(marcas.length === 1 && marcas[0].padre === img.id && marcas[0].color === 4 && marcas[0].grosor === 2, 'a stroke that starts on the picture belongs to the picture');
  comprobar(marcas[0].pts.length >= 6 && marcas[0].pts.length < lazo.length, `the stroke was smoothed (${lazo.length} mouse points → ${marcas[0].pts.length})`);
  comprobar(marcas[0].pts.every(([x, y]) => x > -40 && x < 500 && y > -40 && y < 330), 'its points are in the picture\'s own coordinates');
  comprobar(await js(`document.querySelectorAll('.nodo.imagen .i-trazos path.trazo').length === 1`), 'the stroke is drawn over the picture');
  // underline the title in thin amber
  await clicSel('.lp-color[data-color="2"]'); await clicSel('.lp-grosor[data-grosor="0"]');
  await trazo(Array.from({ length: 18 }, (_, k) => enImg(38 + k * 7.5, 99 + Math.sin(k) * 1.5)));
  // a free red stroke on the empty board (board coordinates)
  await clicSel('.lp-color[data-color="0"]'); await clicSel('.lp-grosor[data-grosor="1"]');
  const libre = [[300, 700], [330, 690], [370, 700], [410, 722], [450, 734], [500, 730], [540, 710], [560, 680], [590, 660]];
  await trazo(libre);
  marcas = await nodosDe('trazo');
  const roja = marcas[marcas.length - 1];
  const w0 = await js(`__paddock.t6.aMundo(${libre[0][0]}, ${libre[0][1]})`);
  comprobar(marcas.length === 3 && roja.padre === null && roja.color === 0 && Math.abs(roja.pts[0][0] - w0.x) < 2.5 && Math.abs(roja.pts[0][1] - w0.y) < 2.5, 'a free stroke is stored in board coordinates (red = the accent color)');
  comprobar((await js('__paddock.t6.lapiz()')).deshacer, 'Undo is enabled after drawing');
  // strokes follow the zoom
  const caja = () => js(`(() => { const r = document.querySelector('#dibujo path.trazo').getBoundingClientRect(); return { w: r.width, h: r.height }; })()`);
  const antesZ = await caja();
  await js('__paddock.t6.ponerVista(480, 20, 0.5)'); await espera(300);
  const despuesZ = await caja();
  comprobar(Math.abs(despuesZ.w / antesZ.w - 0.5 / 0.8) < 0.05, `strokes follow the zoom (width ${Math.round(antesZ.w)} → ${Math.round(despuesZ.w)} px at 80 % → 50 %)`);
  await js('__paddock.t6.ponerVista(480, 20, 0.8)'); await espera(300);
  await guardar(win, 'captura-t6-dibujo.png');

  // ---- eraser, undo and redo
  await clicSel('.lp-modo[data-modo="goma"]');
  comprobar((await js('__paddock.t6.lapiz()')).modo === 'goma', 'the eraser is on');
  await trazo([[330, 650], [335, 695], [340, 740]]);                 // crosses the red stroke only
  const quedan = await nodosDe('trazo');
  comprobar(quedan.length === 2 && quedan.every((t) => t.color !== 0), `the eraser removes the stroke it touches (and no other): ${quedan.map((t) => t.color)} left`);
  await tecla('Z', ['control']);
  comprobar((await nodosDe('trazo')).length === 3, 'Ctrl+Z brings the erased stroke back');
  await tecla('Z', ['control', 'shift']);
  comprobar((await nodosDe('trazo')).length === 2, 'Ctrl+Shift+Z erases it again');
  await tecla('Z', ['control']); await tecla('Z', ['control']);      // back, then undo the drawing itself
  comprobar((await nodosDe('trazo')).length === 2, 'Ctrl+Z twice more: the red stroke is gone (its drawing was undone)');
  await tecla('Z', ['control']); await tecla('Z', ['control']);
  comprobar((await nodosDe('trazo')).length === 0 && !(await js('__paddock.t6.lapiz()')).deshacer, 'undo all the way: no strokes, Undo disabled');
  await tecla('Z', ['control', 'shift']); await tecla('Z', ['control', 'shift']); await tecla('Z', ['control', 'shift']);
  comprobar((await nodosDe('trazo')).length === 3, 'redo all the way: the three strokes are back (blue on the picture, amber, red)');
  await clicSel('.lp-listo');
  comprobar((await js('__paddock.t6.herramienta()')) === 'seleccionar' && await js(`document.querySelector('.barra-lapiz').hidden`), 'Done leaves the pencil');

  // ---- marks stay attached to the picture: moving and resizing it
  const trazoRect = () => js(`(() => { const r = document.querySelector('.nodo.imagen .i-trazos path.trazo').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
  const puntosAntes = JSON.stringify((await nodosDe('trazo'))[0].pts);
  const tr0 = await trazoRect(), R0 = await rectSel('.nodo.imagen');
  await arrastrar({ x: R0.x + 120, y: R0.y + 150 }, { x: R0.x + 60, y: R0.y + 190 });
  const tr1 = await trazoRect(), R1 = await rectSel('.nodo.imagen');
  comprobar(Math.abs(R1.x - R0.x + 60) < 3 && Math.abs(tr1.x - tr0.x + 60) < 3 && Math.abs(tr1.y - tr0.y - 40) < 3, `moving the picture moves its marks with it (${Math.round(tr1.x - tr0.x)}, ${Math.round(tr1.y - tr0.y)} px)`);
  comprobar(JSON.stringify((await nodosDe('trazo'))[0].pts) === puntosAntes, 'the stored points did not change');
  const asaI = await rectSel('.nodo.imagen .asa');
  await arrastrar(centro(asaI), { x: centro(asaI).x - 60, y: centro(asaI).y - 40 });
  const tr2 = await trazoRect(), R2 = await rectSel('.nodo.imagen');
  comprobar(R2.w < R1.w - 40 && Math.abs(tr2.w / tr1.w - R2.w / R1.w) < 0.03, `resizing the picture scales its marks (${Math.round(R1.w)} → ${Math.round(R2.w)} px wide)`);
  await js('__paddock.t6.ponerVista(480, 20, 0.8)'); await espera(200);
  await js(`(() => { const n = __paddock.t6.datos().find((x) => x.tipo === 'imagen'); })()`);

  // ---- send the picture with its marks to a console
  await clicSel('.nodo.imagen .i-menu');
  comprobar(await js(`!!document.querySelector('.menu-imagen')`), 'the picture has a menu');
  await clicTexto('.menu-imagen .fila b', 'Send to @console…');
  comprobar(await js(`!!document.querySelector('.menu-destino .fila[data-id="${atlas}"]')`), 'a list of consoles opens ("Send to @console…")');
  await clicSel(`.menu-destino .fila[data-id="${atlas}"]`);
  const ruta = await hasta(async () => { const m = /(\/[^ ]*paddock-img-[^ ]*?\.png)/.exec(await texto(atlas)); return m ? m[1] : null; }, 10000);
  comprobar(await contiene(atlas, 'Look at this image (it has my marks drawn on it)'), 'the console got the order with the path of the PNG');
  comprobar(fs.existsSync(ruta) && ruta.startsWith(require('os').tmpdir()), `the PNG is in a temp folder (${path.basename(path.dirname(ruta))}/${path.basename(ruta)})`);
  const png = nativeImage.createFromPath(ruta), tam = png.getSize();
  const contar = (bmp, [r, g, b], tol = 40) => { let c = 0; for (let i = 0; i < bmp.length; i += 4) if (Math.abs(bmp[i + 2] - r) + Math.abs(bmp[i + 1] - g) + Math.abs(bmp[i] - b) < tol) c++; return c; };
  const bmp = png.toBitmap();
  comprobar(tam.width === 640 && tam.height === 400, `the PNG keeps the picture's real size (${tam.width}×${tam.height})`);
  comprobar(contar(bmp, [91, 155, 255]) > 150, `the blue marks are in the PNG (${contar(bmp, [91, 155, 255])} px)`);
  comprobar(contar(bmp, [245, 165, 36]) > 30, 'and the amber underline');
  const original = nativeImage.createFromPath(path.join(datos, 'imagenes', img.archivo)).toBitmap();
  comprobar(contar(bmp, [229, 72, 77], 12) === contar(original, [229, 72, 77], 12), 'the free red stroke (not on the picture) is not in it');
  comprobar(contar(original, [91, 155, 255]) === 0, 'the stored original stays clean (marks are separate)');
  await js('__paddock.t6.ponerVista(480, 20, 0.8)'); await espera(200);
  await guardar(win, 'captura-t6-imagen-enviada.png');

  console.log('  T6 part B done');

  // ================= repo diagram (no AI) of this app, from a console's menu =================
  const ws3 = await js('__paddock.nuevoEspacio()'); await espera(400);
  await js('__paddock.t6.ponerVista(0, 0, 0.8)');
  const mapper = await js(`__paddock.nuevaNombre('orq-sim', ${JSON.stringify(RAIZ)}, 'Mapper')`);
  const drafter = await js(`__paddock.nuevaNombre('orq-sim', ${JSON.stringify(RAIZ)}, 'Drafter')`);
  await vivas([mapper, drafter]); await espera(1500);
  await js(`__paddock.menuCab(${mapper})`); await espera(300);
  comprobar(await rectTexto('.menu-cab .fila b', 'Repo diagram') && await rectTexto('.menu-cab .fila b', 'Ask the agent for a diagram'), 'the console menu has "Repo diagram" and "Ask the agent for a diagram"');
  await clicTexto('.menu-cab .fila b', 'Repo diagram');
  await hasta(async () => (await nodosDe('diagrama')).length === 1, 30000);
  let dia = (await nodosDe('diagrama'))[0];
  comprobar(dia.grafo.nodos.length > 15 && dia.grafo.nodos.length <= 60 && dia.grafo.aristas.length > 20, `the diagram has ${dia.grafo.nodos.length} boxes and ${dia.grafo.aristas.length} arrows (≤ 60 boxes)`);
  comprobar(dia.titulo.includes(path.basename(RAIZ) + ' · diagram') && dia.grafo.nodos.some((x) => /main/.test(x.t)) && dia.grafo.nodos.some((x) => /renderer/.test(x.t)), 'its title names the folder, and the boxes are the main process and the page');
  comprobar(/Diagram ready: \d+ boxes, \d+ arrows/.test(await aviso()), `a notice says it is ready ("${(await aviso()).slice(0, 80)}")`);
  await espera(900);
  comprobar(await js(`document.querySelectorAll('.nodo.diagrama .d-trazo').length > 100 && document.querySelectorAll('.nodo.diagrama .d-texto').length >= ${dia.grafo.nodos.length}`), 'it is drawn as a hand-drawn figure (paths and labels)');
  await js('__paddock.cerrarTodo()'); await clic({ x: 100, y: 960 });
  await guardar(win, 'captura-t6-diagrama.png');

  // ---- export PNG and .excalidraw from the figure (written to a test folder instead of asking where)
  const exportDir = process.env.PADDOCK_EXPORT_DIR;
  await clicSel('.nodo.diagrama .d-png');
  const archivoPng = await hasta(async () => fs.readdirSync(exportDir).find((f) => f.endsWith('.png')), 15000);
  const dpng = nativeImage.createFromPath(path.join(exportDir, archivoPng));
  comprobar(dpng.getSize().width > 300 && dpng.getSize().height > 200 && fs.readFileSync(path.join(exportDir, archivoPng)).subarray(1, 4).toString() === 'PNG', `Export PNG wrote a real picture (${archivoPng}, ${dpng.getSize().width}×${dpng.getSize().height})`);
  const bmpD = dpng.toBitmap(); let claros = 0; for (let i = 0; i < bmpD.length; i += 4) if (bmpD[i] > 150) claros++;
  comprobar(claros > 2000, 'the PNG has the ink strokes drawn in it');
  await clicSel('.nodo.diagrama .d-ex');
  const archivoEx = await hasta(async () => fs.readdirSync(exportDir).find((f) => f.endsWith('.excalidraw')), 15000);
  const ex = JSON.parse(fs.readFileSync(path.join(exportDir, archivoEx), 'utf8'));
  const idsEx = new Set(ex.elements.map((e) => e.id));
  comprobar(ex.type === 'excalidraw' && ex.version === 2 && ex.appState && ex.files && idsEx.size === ex.elements.length, `Export .excalidraw is valid Excalidraw JSON (${ex.elements.length} elements)`);
  comprobar(ex.elements.filter((e) => e.type === 'rectangle').length >= dia.grafo.nodos.filter((x) => x.forma !== 'circle').length && ex.elements.filter((e) => e.type === 'arrow').length === dia.grafo.aristas.length, 'one rectangle per box and one arrow per dependency');
  comprobar(ex.elements.every((e) => ['id', 'type', 'x', 'y', 'width', 'height', 'strokeColor', 'seed', 'version', 'isDeleted'].every((k) => k in e)) && ex.elements.filter((e) => e.type === 'arrow').every((e) => idsEx.has(e.startBinding.elementId) && idsEx.has(e.endBinding.elementId)), 'every element has its fields and every arrow is tied to existing boxes');
  comprobar(/Saved .*\.excalidraw/.test(await aviso()), 'a notice says where it was saved');

  // ================= "Ask the agent for a diagram": the agent writes Mermaid into a file; when Ready, the app draws it =================
  await js(`__paddock.menuCab(${drafter})`); await espera(300);
  await clicTexto('.menu-cab .fila b', 'Ask the agent for a diagram');
  const rutaM = await hasta(async () => { const m = /(\/[^ ]*paddock-handoff-[^ ]*?handoff\.md)/.exec(await texto(drafter)); return m ? m[1] : null; }, 10000);
  comprobar(await contiene(drafter, `Draw the architecture of this repository (${path.basename(RAIZ)}) as a Mermaid flowchart`) && await contiene(drafter, 'Write ONLY the Mermaid code'), 'the console received the fixed order (Mermaid, one file)');
  comprobar(await js(`!!document.querySelector('.consola[data-id="${drafter}"] .insignia-cab.traspaso')`), 'a badge in the console header says the diagram is pending (with a cancel ×)');
  await espera(1200);
  comprobar((await nodosDe('diagrama')).length === 1, 'nothing is drawn while the file does not exist');
  fs.writeFileSync(rutaM, '```mermaid\ngraph LR\n  UI[Renderer page] -->|IPC| Main{{Main process}}\n  Main --> PTY[(Terminals)]\n  Main -- hooks --> Agents((Agents))\n  Agents --> Vault[[Obsidian vault]]\n  UI --> Vault\n```\n');
  await hasta(async () => (await nodosDe('diagrama')).length === 2, 30000);
  dia = (await nodosDe('diagrama'))[1];
  comprobar(dia.grafo.dir === 'LR' && dia.grafo.nodos.length === 5 && dia.grafo.aristas.length === 5 && /Drafter/.test(dia.titulo), 'once the console is Ready the Mermaid is read and drawn (5 boxes, 5 arrows, left to right)');
  comprobar(dia.grafo.nodos.find((x) => x.id === 'Main').forma === 'hexagon' && dia.grafo.aristas.some((e) => e.t === 'IPC'), 'shapes and arrow labels survive');
  comprobar(await js(`!document.querySelector('.consola[data-id="${drafter}"] .insignia-cab.traspaso')`), 'the badge is gone');
  await espera(900);   // the view eases to the new figure
  await guardar(win, 'captura-t6-diagrama-agente.png');
  // a bad answer: a clear notice and nothing on the board
  await js(`__paddock.menuCab(${drafter})`); await espera(300);
  await clicTexto('.menu-cab .fila b', 'Ask the agent for a diagram');
  const rutaM2 = await hasta(async () => { const todos = [...(await texto(drafter)).matchAll(/(\/[^ ]*paddock-handoff-[^ ]*?handoff\.md)/g)].map((m) => m[1]); return todos.find((r) => r !== rutaM) || null; }, 10000);
  fs.writeFileSync(rutaM2, 'sequenceDiagram\n  A->>B: hello\n');
  const aviso2 = await hasta(async () => { const a = await aviso(); return /could not be read/.test(a) ? a : null; }, 30000);
  comprobar((await nodosDe('diagrama')).length === 2, `a diagram kind it cannot read is refused with a notice and nothing is added ("${aviso2.slice(0, 70)}")`);

  console.log('  T6 part C done');

  // ================= memory panel (global + per project, in the vault) =================
  await js('__paddock.cerrarTodo()'); await js('__paddock.t6.ponerVista(0, 0, 0.8)');
  const vault = JSON.parse(fs.readFileSync(path.join(datos, 'ajustes.json'), 'utf8')).boveda;
  const notasAntes = await js('__paddock.t6.nubeTotal()');
  await js(`__paddock.enfocar(${await js(`__paddock.indice(${drafter})`)})`); await espera(300);
  await clicSel('#b-memoria');
  await hasta(() => js('__paddock.t6.memoriaAbierta() && !!document.querySelector(".memoria textarea[data-ambito=global]") && !!document.querySelector(".memoria textarea[data-ambito=proyecto]")'), 8000).catch(async (e) => {
    await guardar(win, 'captura-t6-fallo.png');
    throw new Error(e.message + ' · ' + await js('JSON.stringify({ abierta: __paddock.t6.memoriaAbierta(), datos: __paddock.t6.memoriaDatos() && Object.keys(__paddock.t6.memoriaDatos()), cuerpo: document.querySelector(".memoria-cuerpo").textContent.slice(0, 120) })'));
  });
  comprobar(await js(`document.body.classList.contains('memoria-abierta') && document.querySelector('.memoria header b').textContent === 'Memory'`), 'the Memory button of the right rail opens the panel');
  comprobar(await js(`[...document.querySelectorAll('.memoria .titulo-sec')].map((e) => e.textContent).join('|').startsWith('Global memory|This project · ${path.basename(RAIZ)}')`), 'it has Global memory and This project · v9 (the focused console\'s folder)');
  comprobar(await js(`document.querySelector('.mem-sub').value === 'Paddock/Memory'`), 'the vault subfolder defaults to Paddock/Memory');
  await clicSel('.memoria textarea[data-ambito="global"]');
  await escribirTexto('Always answer in English.\nPrefer small commits.');
  await clicSel('.memoria textarea[data-ambito="proyecto"]');
  await escribirTexto('This repo is Paddock. Run npm test before saying done.');
  await clicSel('.memoria .mem-sub');   // leaves the textarea: it saves
  const archivoG = path.join(vault, 'Paddock', 'Memory', 'Global memory.md'), archivoP = path.join(vault, 'Paddock', 'Memory', `Project - ${path.basename(RAIZ)}.md`);
  await hasta(async () => fs.existsSync(archivoG) && fs.existsSync(archivoP), 8000);
  comprobar(fs.readFileSync(archivoG, 'utf8') === 'Always answer in English.\nPrefer small commits.', 'global memory is a markdown note in the vault: Paddock/Memory/Global memory.md');
  comprobar(fs.readFileSync(archivoP, 'utf8') === `---\nfolder: ${RAIZ}\n---\nThis repo is Paddock. Run npm test before saying done.`, 'project memory is Paddock/Memory/Project - v9.md (it remembers its folder)');
  comprobar(await js(`document.querySelector('[data-estado-guardado="global"]').textContent === 'Saved'`), 'the panel says "Saved"');
  comprobar(!(await contiene(drafter, 'Always answer')) && !(await contiene(drafter, 'npm test before')), 'nothing reached a console: memory only goes where the user pushes it');
  await hasta(async () => (await js('__paddock.t6.nubeTotal()')) === notasAntes + 2, 15000);
  comprobar(await js(`!!__paddock.t6.notaDeNubePorTitulo('Global memory') && !!__paddock.t6.notaDeNubePorTitulo('Project - ${path.basename(RAIZ)}')`), `both notes appeared in the cloud (${notasAntes} → ${notasAntes + 2} dots)`);
  await guardar(win, 'captura-t6-memoria.png');

  // ---- push: the selection, then everything
  await js(`(() => { const t = document.querySelector('.memoria textarea[data-ambito=global]'); t.focus(); t.setSelectionRange(0, 25); t.dispatchEvent(new Event('select', { bubbles: true })); })()`);
  comprobar(await js(`document.querySelector('.mem-seccion[data-ambito=global] [data-accion=empujar]').textContent === 'Push selection to @console…'`), 'with text selected the button reads "Push selection to @console…"');
  await clicSel('.mem-seccion[data-ambito="global"] [data-accion="empujar"]');
  await clicSel(`.menu-destino .fila[data-id="${drafter}"]`);
  await hasta(() => contiene(drafter, 'Keep this in mind from now on:Always answer in English.'), 8000);
  comprobar(!(await contiene(drafter, 'Prefer small commits')), 'only the selection went to the console (as an order)');
  await js(`(() => { const t = document.querySelector('.memoria textarea[data-ambito=global]'); t.setSelectionRange(0, 0); t.dispatchEvent(new Event('select', { bubbles: true })); })()`);
  await clicSel('.mem-seccion[data-ambito="global"] [data-accion="empujar"]');
  await clicSel(`.menu-destino .fila[data-id="${drafter}"]`);
  await hasta(() => contiene(drafter, 'Prefer small commits'), 8000);
  comprobar(true, 'with nothing selected the whole note is pushed');
  // ---- Open in Obsidian
  const url = await js(`window.paddock.boveda.abrir('Paddock/Memory/Global memory.md')`);
  comprobar(url === 'obsidian://open?path=' + encodeURIComponent(archivoG), `Open in Obsidian builds ${url.slice(0, 40)}… (not opened during the test)`);
  await clicSel('.mem-seccion[data-ambito="global"] [data-accion="obsidian"]'); await espera(300);
  // ---- configurable subfolder
  await clicSel('.mem-sub'); await js(`(() => { const i = document.querySelector('.mem-sub'); i.select(); })()`);
  await escribirTexto('Brain/Agents'); await tecla('Enter');
  await hasta(async () => (await js('__paddock.t6.memoriaDatos()')).sub === 'Brain/Agents', 8000);
  await hasta(() => js(`document.querySelector('.memoria textarea[data-ambito=global]').value === ''`), 5000);
  await clicSel('.memoria textarea[data-ambito="global"]'); await escribirTexto('Elsewhere.'); await clicSel('.memoria .mem-sub');
  await hasta(async () => fs.existsSync(path.join(vault, 'Brain', 'Agents', 'Global memory.md')), 8000);
  comprobar(fs.readFileSync(path.join(vault, 'Brain', 'Agents', 'Global memory.md'), 'utf8') === 'Elsewhere.' && JSON.parse(fs.readFileSync(path.join(datos, 'ajustes.json'), 'utf8')).memoriaSub === 'Brain/Agents', 'the subfolder is configurable (Brain/Agents) and saved in the settings');
  await clicSel('.mem-sub'); await js(`document.querySelector('.mem-sub').select()`); await escribirTexto('../../etc'); await tecla('Enter');
  await hasta(async () => (await js('__paddock.t6.memoriaDatos()')).sub === 'Paddock/Memory', 8000);
  comprobar(/not valid/.test(await aviso()) && await js(`document.querySelector('.memoria textarea[data-ambito=global]').value.startsWith('Always answer')`), 'an unsafe subfolder ("../../etc") is refused: back to Paddock/Memory with the notes');
  await js('__paddock.t6.cerrarMemoria()'); await espera(400);

  // ================= a click on a dot of the cloud: title, preview, Open in Obsidian, Push to @console =================
  await js(`__paddock.activarEspacio(${ws2})`); await espera(500);       // the second space has nothing on the right: the cloud is free to click
  await js('__paddock.t6.ponerVista(480, 20, 0.8)'); await espera(500);
  const punto = await js(`__paddock.t6.notaDeNubePorTitulo('Paddock/Memory/Global memory.md')`);
  comprobar(!!punto, 'the memory note is a dot in the cloud');
  await clic({ x: punto.x, y: punto.y });
  await hasta(() => js(`!!document.querySelector('.nota-boveda .nb-vista .md')`), 8000).catch(async (e) => {
    await guardar(win, 'captura-t6-fallo.png');
    throw new Error(e.message + ' · ' + await js(`JSON.stringify({ punto: ${JSON.stringify(punto)}, tarjeta: !!document.querySelector('.nota-boveda'), titulo: document.querySelector('.nota-boveda .nb-t b') && document.querySelector('.nota-boveda .nb-t b').textContent, vista: document.querySelector('.nota-boveda .nb-vista') && document.querySelector('.nota-boveda .nb-vista').textContent.slice(0, 80) })`));
  });
  const visto = await js(`({ t: document.querySelector('.nota-boveda .nb-t b').textContent, v: document.querySelector('.nota-boveda .nb-vista').textContent.slice(0, 60) })`);
  comprobar(visto.t === 'Global memory' && /Always answer in English/.test(visto.v), `clicking the dot shows its title and a preview of the note (${JSON.stringify(visto)})`);
  comprobar(await js(`!!document.querySelector('.nota-boveda [data-accion=obsidian]') && !!document.querySelector('.nota-boveda [data-accion=empujar]')`), 'with "Open in Obsidian" and "Push to @console…"');
  await guardar(win, 'captura-t6-nube-nota.png');
  await clicSel('.nota-boveda [data-accion="empujar"]');
  await clicSel(`.menu-destino .fila[data-id="${mapper}"]`);
  await hasta(() => contiene(mapper, 'Keep this in mind from now on:Global memory'), 8000);
  comprobar(await contiene(mapper, 'Always answer in English'), 'Push to @console sends the title and text of the note to the console you pick');
  await tecla('Escape');
  const otro = await js(`__paddock.t6.notaDeNubePorTitulo('Paddock/Memory/Project - ${path.basename(RAIZ)}.md')`);
  await clic({ x: otro.x, y: otro.y });
  await hasta(() => js(`!!document.querySelector('.nota-boveda .nb-vista .md') && document.querySelector('.nota-boveda .nb-t b').textContent === 'Project - ${path.basename(RAIZ)}'`), 8000);
  comprobar(!/folder:/.test(await js(`document.querySelector('.nota-boveda .nb-vista').textContent`)), 'another dot opens its own card (the folder line is not shown)');
  await tecla('Escape');
  comprobar(await js('!document.querySelector(".nota-boveda")'), 'Esc closes the card');
  console.log('  T6 part D done');

  // ================= everything is saved and comes back after a restart =================
  await js('__paddock.t6.ponerVista(0, 0, 0.8)'); await espera(600);
  const conteoAntes = (await datosT6()).reduce((m, n) => ({ ...m, [n.tipo]: (m[n.tipo] || 0) + 1 }), {});
  await hasta(async () => { try { const t = tableroJson(); return t.nodos.length === (await datosT6()).length ? true : null; } catch { return null; } }, 6000);
  win.webContents.reload();
  await hasta(() => js('!!(window.__paddock && document.body.classList.contains("listo"))'));
  await espera(2500);
  const conteoDespues = (await datosT6()).reduce((m, n) => ({ ...m, [n.tipo]: (m[n.tipo] || 0) + 1 }), {});
  comprobar(JSON.stringify(conteoAntes) === JSON.stringify(conteoDespues) && conteoDespues.kanban === 1 && conteoDespues.imagen === 1 && conteoDespues.trazo === 3 && conteoDespues.diagrama === 2, `after a restart every node is back: ${JSON.stringify(conteoDespues)}`);
  const k = (await nodosDe('kanban'))[0];
  comprobar(k.columnas[0].tarjetas[0].titulo === 'Write the T6 tests' && k.columnas[0].tarjetas[0].fecha === '2026-12-10', 'the kanban keeps its cards, priorities and dates');
  await js(`__paddock.activarEspacio(${ws2})`); await espera(600);
  comprobar(await js(`document.querySelectorAll('.nodo.imagen .i-trazos path.trazo').length === 2 && document.querySelectorAll('#dibujo path.trazo:not([style*="none"])').length === 1`), 'in the second space the picture has its 2 marks and the free stroke is drawn');
  await hasta(() => js(`!!document.querySelector('.nodo.imagen .i-img[src^="data:image/png"]')`), 5000);
  comprobar(true, 'the picture itself loads from the data folder');
  await js(`__paddock.activarEspacio(${ws1})`); await espera(500);
  comprobar(await js(`document.querySelectorAll('#dibujo path.trazo:not([style*="none"])').length === 0 && !!document.querySelector('.nodo.kanban:not(.oculta)')`), 'back in the first space: the free stroke of the second one is hidden, the kanban is there');
  await js('__paddock.cerrarTodo(); __paddock.adoptar(); __paddock.t6.ponerVista(0, 0, 0.8)');
  await js('__paddock.pizarra(false)');
  console.log('  T6 done');
}

module.exports = { t6 };
