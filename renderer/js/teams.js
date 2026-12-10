// Teams: selection (Shift+click or lasso), grouping (Ctrl+G), the faint frame with a label around each team's
// consoles (name, color, counter per state), moving a team in block by dragging its label, and the label's menu.
import { h } from './dom.js';
import { icono } from './iconos.js';
import { S } from './strings.js';
import { ESTADOS } from './estados.js';
import { COLORES_EQUIPO, marcoEquipo, contarEstados, idsEnRect, nombreEquipoLibre, nombreUnico, colorLibre, agruparEn, desagrupar, podarEquipos } from './teams-core.js';
import { planAutoGrupos, cadena, archivosEnComun, clavesAuto, acomodar, SEP } from './autogrupos-core.js';
import { lugarLibre, cajaReal, MIN } from './geometria.js';

// puedePodar(): false while the saved board is still being restored (consoles come back one by one, so teams look empty).
export function crearEquipos({ externas = () => null, nodos = () => null, mundo, tablero, consolas, espacios, alCambiar, alGuardar, puedePodar = () => true, paraleloDe = () => false, alComparar = () => {} }) {
  const sel = new Set();                 // ids of the selected consoles (always of the active workspace)
  let suave = 0;
  const alCambiarSuave = () => { if (!suave) suave = setTimeout(() => { suave = 0; alCambiar(); }, 0); };   // barra() calls refrescar(): never re-enter it
  const marcos = new Map();              // team id → { el, etq, nombre, contadores }
  let menu = null, editando = false;
  const sueltos = new Set();             // keys ('c:<id>' / 'x:<id>') the user took out of an automatic team: they stay out
  // Automatic teams must not flicker: a session that drops out of the list for a moment, or whose sub-group changes for a moment,
  // would take its team apart and build it again, and every rebuild lays the cards out again (they jump under the pointer, a click misses).
  // So a member leaves (or a team comes apart) only after the reason has lasted ESPERA_SOLTAR ms, and nothing is moved while the
  // pointer is down or just after (the layout waits for the next quiet moment).
  const ESPERA_SOLTAR = 15000, QUIETO_MS = 1200;
  const soltarDesde = new Map();         // `${team}|${keys}|${disolver}` → first time the plan asked for it
  const porAcomodar = new Map();         // team id → workspace id, layouts waiting for a quiet moment
  let punteroAbajo = false, ultimoPuntero = 0, reintento = 0;
  addEventListener('pointerdown', () => { punteroAbajo = true; ultimoPuntero = Date.now(); }, true);
  addEventListener('pointerup', () => { punteroAbajo = false; ultimoPuntero = Date.now(); }, true);
  addEventListener('pointercancel', () => { punteroAbajo = false; ultimoPuntero = Date.now(); }, true);
  const quieto = () => !punteroAbajo && !document.body.classList.contains('arrastrando') && Date.now() - ultimoPuntero > QUIETO_MS;

  const actual = () => espacios.actual();
  const miembros = (t, espacioId = espacios.activo) => consolas.delEspacio(espacioId).filter((c) => c.equipo === t.id);
  // Outside cards (apps, shells) that belong to a team of the given workspace: they move with it and sit inside its frame.
  const todasExt = () => { const x = externas(); return x ? x.tarjetas() : []; };
  const miembrosExt = (t, espacioId = espacios.activo) => todasExt().filter((c) => c.equipo === t.id && c.espacio === espacioId && !c.fin);
  // Now playing cards (board nodes) that belong to a team: same idea, they move with it and sit inside its frame.
  const todosNodos = () => { const x = nodos(); return x ? x.lista().filter((n) => n.tipo === 'sonando' || n.tipo === 'vista') : []; };
  const nombreNodo = (n) => (n.tipo === 'vista' ? S.vista.nombre : S.equipos.musica);
  const miembrosNodo = (t, espacioId = espacios.activo) => todosNodos().filter((n) => n.equipo === t.id && n.espacio === espacioId);
  const mover = (c, x, y) => {
    if (todasExt().includes(c)) externas().mover(c, x, y);
    else if (todosNodos().includes(c)) { c.caja = { ...c.caja, x: Math.round(x), y: Math.round(y) }; nodos().colocar(c); }
    else consolas.mover(c, x, y);
  };
  const todasLasConsolas = () => consolas.ordenadas();
  const nombresUsados = (salvo) => [...todasLasConsolas().map((c) => c.nombre), ...espacios.todosLosEquipos().filter((q) => q.id !== salvo).map((q) => q.nombre)];

  // ---------- selection ----------
  const barra = h('div', { class: 'sel-barra', role: 'toolbar', hidden: true });
  const barraTxt = h('span', { class: 'sel-n' });
  const bGrupo = h('button', { class: 'boton prim chico', title: S.equipos.agruparTitulo, on: { click: () => agrupar({ renombrar: true }) } }, icono('equipo', 13), S.equipos.agrupar, h('kbd', {}, 'Ctrl G'));
  const bLimpiar = h('button', { class: 'boton chico', on: { click: () => limpiar() } }, S.equipos.limpiar);
  barra.append(barraTxt, bGrupo, bLimpiar);
  document.body.append(barra);

  function pintarSel() {
    for (const c of consolas.lista()) c.el.classList.toggle('sel', sel.has(c.id));
    barra.hidden = !sel.size;
    barraTxt.textContent = S.equipos.seleccionadas(sel.size);
    bGrupo.hidden = sel.size < 2;
  }
  function marcar(c) {
    if (!consolas.visible(c)) return;
    if (sel.has(c.id)) sel.delete(c.id); else sel.add(c.id);
    consolas.enfocar(null); pintarSel();
  }
  function limpiar() { if (!sel.size) return; sel.clear(); pintarSel(); }
  function seleccionar(ids, sumar = true) { if (!sumar) sel.clear(); for (const id of ids) { const c = consolas.porId(id); if (c && consolas.visible(c)) sel.add(id); } pintarSel(); }

  // Lasso: Shift + drag on the empty board selects the consoles the rectangle touches.
  function iniciarLazo(e) {
    const caja = h('div', { class: 'lazo' }); document.body.append(caja);
    const x0 = e.clientX, y0 = e.clientY;
    const el = e.currentTarget || document.getElementById('tablero');
    try { el.setPointerCapture(e.pointerId); } catch {}
    const dibujar = (x, y) => Object.assign(caja.style, { left: Math.min(x0, x) + 'px', top: Math.min(y0, y) + 'px', width: Math.abs(x - x0) + 'px', height: Math.abs(y - y0) + 'px' });
    dibujar(x0, y0);
    const mover = (m) => { if (m.pointerId === e.pointerId) dibujar(m.clientX, m.clientY); };
    const soltar = (u) => {
      if (u.pointerId !== e.pointerId) return;
      el.removeEventListener('pointermove', mover); el.removeEventListener('pointerup', soltar); el.removeEventListener('pointercancel', soltar);
      caja.remove();
      const a = tablero.aMundo(x0, y0), b = tablero.aMundo(u.clientX, u.clientY);
      if (Math.abs(u.clientX - x0) + Math.abs(u.clientY - y0) < 4) return;
      seleccionar(idsEnRect(consolas.delActivo().map((c) => ({ id: c.id, caja: c.caja })), { x0: a.x, y0: a.y, x1: b.x, y1: b.y }));
      consolas.enfocar(null);
    };
    el.addEventListener('pointermove', mover); el.addEventListener('pointerup', soltar); el.addEventListener('pointercancel', soltar);
  }

  // ---------- grouping ----------
  // ids default to the selection. Returns the team (or null when fewer than 2 consoles).
  function agrupar({ ids = [...sel], nombre, color, renombrar = false } = {}) {
    const lista = ids.map((id) => consolas.porId(id)).filter((c) => c && c.espacio === espacios.activo);
    if (lista.length < 2) return null;
    const esp = actual();
    const eq = agruparEn({
      consolas: consolas.delEspacio(esp.id), equipos: esp.equipos, ids: lista.map((c) => c.id),
      nuevoId: espacios.nuevoEquipoId(), nombre: nombreUnico(nombresUsados(), nombre || nombreEquipoLibre(nombresUsados())),
      color: Number.isInteger(color) ? color : colorLibre(esp.equipos),
    });
    sel.clear(); pintarSel(); refrescar(); alCambiar(); alGuardar();
    if (renombrar && eq) setTimeout(() => editarNombre(eq.id), 30);
    return eq;
  }
  function desagruparEquipo(id) {
    const esp = actual(), t = buscar(id);
    if (t && t.auto && t.proyecto) esp.sinAuto = [...new Set([...(esp.sinAuto || []), t.proyecto])];   // ungrouped by hand: it stays apart
    for (const c of miembrosExt({ id }, esp.id)) externas().asignarEquipo(c, null);
    for (const c of miembrosNodo({ id }, esp.id)) nodos().asignarEquipo(c, null);
    desagrupar(consolas.delEspacio(esp.id), esp.equipos, id);
    refrescar(); alCambiar(); alGuardar();
  }
  function renombrar(id, nombre) {
    const t = buscar(id), n = String(nombre || '').replace(/\s+/g, ' ').trim().slice(0, 20);
    if (!t || !n) return false;
    t.nombre = nombreUnico(nombresUsados(id), n); refrescar(); alCambiar(); alGuardar(); return true;
  }
  function colorear(id, i) { const t = buscar(id); if (!t || !(i >= 0 && i < COLORES_EQUIPO.length)) return false; t.color = i; refrescar(); alGuardar(); return true; }
  function buscar(id) { for (const e of espacios.lista) { const t = e.equipos.find((q) => q.id === id); if (t) return t; } return null; }

  // All teams of all workspaces with their consoles (for @team in the order bar).
  function lista() {
    return espacios.lista.flatMap((e) => e.equipos.map((t) => ({ ...t, espacio: e.id, miembros: miembros(t, e.id) }))).filter((t) => t.miembros.length);
  }

  // ---------- frames ----------
  function crearMarco(t) {
    const nombre = h('b', { class: 'eq-nombre' }, t.nombre), contadores = h('span', { class: 'eq-contadores' });
    // "Compare": only on the team of a parallel run (same task in N agents); shown by dibujar()
    const comparar = h('button', { class: 'eq-comparar', hidden: true, title: S.paralelo.compararTitulo, on: { pointerdown: (e) => e.stopPropagation(), click: (e) => { e.stopPropagation(); alComparar(t.id); } } }, S.paralelo.comparar);
    const etq = h('div', { class: 'equipo-etq', title: S.equipos.etiquetaTitulo }, h('i', { class: 'eq-punto' }), nombre, contadores, comparar);
    const asa = h('div', { class: 'equipo-asa', title: S.equipos.agrandarTitulo });
    const el = h('div', { class: 'equipo', 'data-eq': String(t.id) }, etq, asa);
    mundo.prepend(el);
    etq.style.touchAction = 'none'; etq.addEventListener('pointerdown', (e) => arrastrarEtiqueta(e, t));
    asa.style.touchAction = 'none'; asa.addEventListener('pointerdown', (e) => agrandarEquipo(e, t));
    etq.addEventListener('contextmenu', (e) => { e.preventDefault(); abrirMenu(e, t); });
    etq.addEventListener('dblclick', (e) => { e.stopPropagation(); editarNombre(t.id); });
    const m = { el, etq, nombre, contadores, comparar };
    marcos.set(t.id, m); return m;
  }
  // Redraws every frame of the active workspace (cheap: called on every move and state change).
  function dibujar() {
    const esp = actual(), vivos = new Set();
    for (const t of esp.equipos) {
      const ms = miembros(t), xs = [...miembrosExt(t), ...miembrosNodo(t)];
      if (!ms.length && !xs.length) continue;
      vivos.add(t.id);
      const m = marcos.get(t.id) || crearMarco(t);
      const r = marcoEquipo([...ms, ...xs].map(cajaReal));   // sub-agent squares sit inside the frame too
      Object.assign(m.el.style, { transform: `translate(${r.x}px, ${r.y}px)`, width: r.w + 'px', height: r.h + 'px' });
      m.el.style.setProperty('--eq', COLORES_EQUIPO[t.color % COLORES_EQUIPO.length][0]);
      if (!editando && m.nombre.textContent !== t.nombre) m.nombre.textContent = t.nombre;
      m.el.classList.toggle('auto', !!t.auto);
      m.comparar.hidden = !paraleloDe(t.id);
      m.etq.title = t.auto ? (String(t.proyecto).includes(SEP) ? S.equipos.autoTituloLazo : S.equipos.autoTitulo)(String(t.proyecto).split(SEP)[0]) : S.equipos.etiquetaTitulo;
      const n = contarEstados(ms.map((c) => c.estado));
      const firma = Object.entries(n).map(([k, v]) => `${k}${v}`).join();
      if (m.firma !== firma) {
        m.firma = firma;
        m.contadores.replaceChildren(...Object.entries(n).filter(([, v]) => v).map(([k, v]) => h('span', { class: 'eq-n', 'data-estado': k, title: ESTADOS[k] }, h('i'), String(v))));
      }
    }
    for (const [id, m] of marcos) if (!vivos.has(id)) { m.el.remove(); marcos.delete(id); }
  }
  // Prunes empty teams of every workspace and redraws.
  function refrescar() {
    if (puedePodar()) autoAgrupar();
    if (puedePodar()) for (const e of espacios.lista) podarEquipos([...consolas.delEspacio(e.id), ...todasExt().filter((c) => c.espacio === e.id && c.equipo), ...todosNodos().filter((c) => c.espacio === e.id && c.equipo)], e.equipos);
    for (const id of [...sel]) if (!consolas.porId(id)) sel.delete(id);
    dibujar(); pintarSel();
  }

  // ---------- automatic teams ----------
  // Live agents of a workspace with their project: Paddock consoles (not plain shells) and outside Claude sessions.
  function agentesDe(espacioId) {
    const cs = consolas.delEspacio(espacioId).filter((c) => c.agente && c.agente.id !== 'shell' && (!consolas.vivo || consolas.vivo(c)))
      .map((c) => ({ key: 'c:' + c.id, proyecto: c.proyecto || c.cwd || '', equipo: c.equipo || null, c, ext: false, nombres: [c.nombre].filter(Boolean) }));
    const xs = todasExt().filter((c) => c.espacio === espacioId && !c.fin && !c.tipo)
      .map((c) => ({ key: 'x:' + c.id, proyecto: c.proyecto || c.carpeta || '', equipo: c.equipo || null, c, ext: true,
        nombres: [c.tarea, c.titulo].filter(Boolean), contactos: (c.vista && c.vista.contactos) || [], editados: (c.vista && c.vista.editados) || [] }));
    return [...cs, ...xs];
  }
  function ponerEquipo(m, id) { if (m.ext) externas().asignarEquipo(m.c, id, { auto: true }); else m.c.equipo = id; }
  // Agents on the same project form a team by themselves (named after the project); inside a project, the ones that talk to each
  // other or edit the same files get a team of their own. Each team that forms, grows or shrinks is laid out once in a tidy grid.
  function autoAgrupar() {
    let cambio = false;
    for (const esp of espacios.lista) {
      const crudos = agentesDe(esp.id), { clave, nombre } = clavesAuto({ miembros: crudos, equipos: esp.equipos });
      const ms = crudos.map((m) => ({ ...m, proyecto: clave.get(m.key) ?? m.proyecto })), porKey = new Map(ms.map((m) => [m.key, m]));
      const plan = planAutoGrupos({ miembros: ms, equipos: esp.equipos, vetados: esp.sinAuto || [], sueltos: [...sueltos] });
      const acomodar = new Set(), ahora = Date.now(), vistos = new Set();
      for (const s of plan.soltar) {
        const k = `${esp.id}|${s.equipo}|${s.keys.join(',')}|${s.disolver ? 1 : 0}`; vistos.add(k);
        if (!soltarDesde.has(k)) soltarDesde.set(k, ahora);
        if (ahora - soltarDesde.get(k) < ESPERA_SOLTAR) continue;   // not yet: it may come back on the next poll
        soltarDesde.delete(k);
        for (const k of s.keys) ponerEquipo(porKey.get(k), null);
        if (s.disolver) {   // ended cards of that team leave it too
          for (const c of todasExt()) if (c.equipo === s.equipo) externas().asignarEquipo(c, null, { auto: true });
          for (const n of todosNodos()) if (n.equipo === s.equipo) nodos().asignarEquipo(n, null);
          const i = esp.equipos.findIndex((e) => e.id === s.equipo); if (i >= 0) esp.equipos.splice(i, 1);
        } else acomodar.add(s.equipo);
        cambio = true;
      }
      for (const a of plan.asignar) {
        for (const k of a.keys) ponerEquipo(porKey.get(k), a.equipo);
        acomodar.add(a.equipo); cambio = true;
      }
      for (const n of plan.crear) {
        const eq = { id: espacios.nuevoEquipoId(), nombre: nombreUnico(nombresUsados(), String(nombre.get(n.proyecto) || 'Team').slice(0, 28)), color: colorLibre(esp.equipos), auto: true, proyecto: n.proyecto };
        esp.equipos.push(eq);
        for (const k of n.keys) ponerEquipo(porKey.get(k), eq.id);
        acomodar.add(eq.id); cambio = true;
      }
      for (const k of [...soltarDesde.keys()]) if (k.startsWith(esp.id + '|') && !vistos.has(k)) soltarDesde.delete(k);   // the reason went away
      for (const id of acomodar) porAcomodar.set(id, esp.id);
    }
    if (porAcomodar.size && quieto()) { for (const [id, e] of porAcomodar) acomodarEquipo(e, id); porAcomodar.clear(); cambio = true; }
    else if (porAcomodar.size && !reintento) reintento = setTimeout(() => { reintento = 0; refrescar(); }, QUIETO_MS + 100);
    if (cambio) { alCambiarSuave(); alGuardar(); }
  }
  // Lays a team out in a grid of equal cells, as one block on a free spot near where it is now (other cards and team frames stay
  // clear). Runs only when the team changes (or from its menu): afterwards the user places the cards where they like.
  function acomodarEquipo(espacioId, id) {
    const t = espacios.lista.find((e) => e.id === espacioId)?.equipos.find((q) => q.id === id); if (!t) return;
    const ms = [...miembros(t, espacioId).map((c) => ({ c, tipo: 'c' })), ...miembrosExt(t, espacioId).map((c) => ({ c, tipo: 'x' })), ...miembrosNodo(t, espacioId).map((c) => ({ c, tipo: 'n' }))]
      .filter((m) => m.c.caja && !m.c.antes);   // an enlarged card stays as it is
    if (!ms.length) return;
    const quien = new Set(ms.map((m) => m.c));
    const ocupadas = [...consolas.delEspacio(espacioId), ...todasExt().filter((c) => c.espacio === espacioId && !c.fin), ...(nodos() ? nodos().lista().filter((n) => n.espacio === espacioId && n.caja) : [])]
      .filter((c) => !quien.has(c)).map((c) => c.antes || cajaReal(c));
    // Reading order: as they sit now, top to bottom, left to right (so the layout moves them as little as possible).
    ms.sort((a, b) => Math.round(a.c.caja.y / 200) - Math.round(b.c.caja.y / 200) || a.c.caja.x - b.c.caja.x);
    const cx = ms.reduce((s, m) => s + m.c.caja.x + m.c.caja.w / 2, 0) / ms.length, cy = ms.reduce((s, m) => s + m.c.caja.y + m.c.caja.h / 2, 0) / ms.length;
    const libre = (o, tam, cerca) => lugarLibre(o, tam, cerca, { margen: 72 });   // room for the frame and its label between teams
    const huella = ms.map((m) => cajaReal(m.c));   // each cell holds the card AND its sub-agent squares
    const pos = acomodar({ cajas: ms.map((m, i) => ({ key: i, w: huella[i].w, h: huella[i].h })), ocupadas, libre, ancla: { x: cx, y: cy } });
    for (const q of pos) {
      const m = ms[q.key], p = { x: q.x + m.c.caja.x - huella[q.key].x, y: q.y + m.c.caja.y - huella[q.key].y };
      if (m.tipo === 'x') { externas().mover(m.c, p.x, p.y); m.c.fijada = false; }   // moved by the team, not pinned: it still goes when its session ends
      else if (m.tipo === 'c') consolas.mover(m.c, p.x, p.y);
      else mover(m.c, p.x, p.y);
    }
  }
  // Lines between the members of each automatic team of the active workspace: [{ k, a: caja, b: caja }].
  function lineasAuto() {
    const out = [];
    const ahora = Date.now();
    for (const t of actual().equipos) {
      const items = [...miembros(t).filter((c) => consolas.visible(c)).map((c) => ({ key: 'c:' + c.id, caja: c.caja, editados: null })),
        ...miembrosExt(t).filter((c) => externas().visible(c)).map((c) => ({ key: 'x:' + c.id, caja: c.caja, editados: c.vista && c.vista.editados }))];
      const por = new Map(items.map((i) => [i.key, i])), ya = new Set();
      // Two members editing the same file: a red line between them with the file name (any team, not only automatic ones).
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
        const A = items[i], B = items[j];
        if (!A.editados || !B.editados) continue;
        const choque = archivosEnComun(A.editados, B.editados, ahora);
        if (!choque.length) continue;
        const k = [A.key, B.key].sort().join('|'); ya.add(k);
        out.push({ k, a: A.caja, b: B.caja, choque });
      }
      if (!t.auto) continue;
      for (const [a, b] of cadena(items)) { const k = [a, b].sort().join('|'); if (!ya.has(k)) out.push({ k, a: por.get(a).caja, b: por.get(b).caja }); }
    }
    return out;
  }

  // Dragging the label moves every console of the team by the same amount.
  function arrastrarEtiqueta(e, t) {
    if (e.button !== 0 || editando) return;
    e.preventDefault(); e.stopPropagation();
    consolas.enfocar(null);
    const ms = [...miembros(t), ...miembrosExt(t), ...miembrosNodo(t)], ini = ms.map((c) => ({ c, x: c.caja.x, y: c.caja.y })), x0 = e.clientX, y0 = e.clientY;
    const etq = e.currentTarget; try { etq.setPointerCapture(e.pointerId); } catch {} etq.classList.add('moviendo'); document.body.classList.add('arrastrando');
    let movio = false;
    const alMover = (m) => {
      if (m.pointerId !== e.pointerId) return;
      const dx = (m.clientX - x0) / tablero.z, dy = (m.clientY - y0) / tablero.z;
      if (!movio && Math.abs(dx) + Math.abs(dy) < 2) return;
      movio = true;
      for (const i of ini) mover(i.c, i.x + dx, i.y + dy);
      dibujar();
    };
    const soltar = (u) => {
      if (u.pointerId !== e.pointerId) return;
      etq.removeEventListener('pointermove', alMover); etq.removeEventListener('pointerup', soltar); etq.removeEventListener('pointercancel', soltar);
      etq.classList.remove('moviendo'); document.body.classList.remove('arrastrando');
      if (movio) alGuardar();
    };
    etq.addEventListener('pointermove', alMover); etq.addEventListener('pointerup', soltar); etq.addEventListener('pointercancel', soltar);
  }
  // Dragging the frame's corner grows or shrinks the whole team: every card keeps its place in the layout, scaled
  // (positions from the team's top-left corner, and sizes, never under the smallest card size).
  function agrandarEquipo(e, t) {
    if (e.button !== 0 || editando) return;
    e.preventDefault(); e.stopPropagation();
    consolas.enfocar(null);
    const ms = [...miembros(t), ...miembrosExt(t), ...miembrosNodo(t)]; if (!ms.length) return;
    const ini = ms.map((c) => ({ c, caja: { ...c.caja } }));
    const ox = Math.min(...ini.map((i) => i.caja.x)), oy = Math.min(...ini.map((i) => i.caja.y));
    const w0 = Math.max(...ini.map((i) => i.caja.x + i.caja.w)) - ox, h0 = Math.max(...ini.map((i) => i.caja.y + i.caja.h)) - oy;
    const asa = e.currentTarget, x0 = e.clientX, y0 = e.clientY;
    try { asa.setPointerCapture(e.pointerId); } catch {} document.body.classList.add('arrastrando');
    let movio = false;
    const alMover = (m) => {
      if (m.pointerId !== e.pointerId) return;
      const dx = (m.clientX - x0) / tablero.z, dy = (m.clientY - y0) / tablero.z;
      if (!movio && Math.abs(dx) + Math.abs(dy) < 2) return;
      movio = true;
      const sx = Math.max(0.2, (w0 + dx) / w0), sy = Math.max(0.2, (h0 + dy) / h0);
      for (const { c, caja } of ini) {
        const esNodo = todosNodos().includes(c);
        const w = esNodo ? caja.w : Math.max(MIN.w, caja.w * sx), hh = esNodo ? caja.h : Math.max(MIN.h, caja.h * sy);
        c.caja = { ...c.caja, w: Math.round(w), h: Math.round(hh) };
        mover(c, ox + (caja.x - ox) * sx, oy + (caja.y - oy) * sy);
      }
      dibujar();
    };
    const soltar = (u) => {
      if (u.pointerId !== e.pointerId) return;
      asa.removeEventListener('pointermove', alMover); asa.removeEventListener('pointerup', soltar); asa.removeEventListener('pointercancel', soltar);
      document.body.classList.remove('arrastrando');
      if (movio) { for (const { c } of ini) if (c.t && c.t.ajustar) c.t.ajustar(); alCambiar(); alGuardar(); }
    };
    asa.addEventListener('pointermove', alMover); asa.addEventListener('pointerup', soltar); asa.addEventListener('pointercancel', soltar);
  }
  // Programmatic block move (tests and tools).
  function moverBloque(id, dx, dy) {
    const t = buscar(id); if (!t) return false;
    for (const c of miembros(t)) consolas.mover(c, c.caja.x + dx, c.caja.y + dy);
    for (const c of miembrosExt(t)) externas().mover(c, c.caja.x + dx, c.caja.y + dy);
    for (const c of miembrosNodo(t)) mover(c, c.caja.x + dx, c.caja.y + dy);
    alGuardar(); return true;
  }

  // ---------- inline rename ----------
  function editarNombre(id) {
    const t = buscar(id), m = marcos.get(id);
    if (!t || !m || editando) return;
    editando = true;
    const inp = h('input', { class: 'nombre-edit eq-edit', value: t.nombre, maxlength: '20', spellcheck: 'false', 'aria-label': S.equipos.nombreAria });
    m.nombre.replaceWith(inp); inp.focus(); inp.select();
    let listo = false;
    const fin = (guardar) => {
      if (listo) return; listo = true; editando = false;
      inp.replaceWith(m.nombre);
      if (guardar && inp.value.trim()) renombrar(id, inp.value); else dibujar();
    };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') fin(true); else if (e.key === 'Escape') fin(false); });
    inp.addEventListener('blur', () => fin(true));
    inp.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  // ---------- label menu (right-click) ----------
  function asignarExt(c, equipoId) { externas().asignarEquipo(c, equipoId); refrescar(); alCambiar(); alGuardar(); }
  function asignarNodo(n, equipoId) { nodos().asignarEquipo(n, equipoId); refrescar(); alCambiar(); alGuardar(); }
  function cerrarMenu() { if (!menu) return; menu.remove(); menu = null; removeEventListener('pointerdown', fuera, true); removeEventListener('keydown', teclaMenu, true); }
  const fuera = (e) => { if (menu && !menu.contains(e.target)) cerrarMenu(); };
  const teclaMenu = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrarMenu(); } };
  // Two clicks on purpose: closing a group ends every session in it.
  function cerrarGrupoItem(t) {
    const n = miembros(t).length;
    const txt = h('b', {}, S.equipos.cerrarGrupo);
    const b = h('button', { class: 'fila', on: { click: () => {
      if (!b.dataset.seguro) { b.dataset.seguro = '1'; txt.textContent = S.equipos.cerrarGrupoSeguro(n); b.classList.add('peligro'); return; }
      cerrarMenu();
      for (const c of miembros(t)) consolas.cerrar(c, true);
      for (const c of miembrosExt(t)) asignarExt(c, null);
      refrescar(); alCambiar(); alGuardar();
    } } }, icono('cerrar', 14), h('span', { class: 'txt' }, txt));
    return b;
  }
  function abrirMenu(e, t) {
    cerrarMenu();
    const libres = externas() ? externas().delActivo().filter((c) => !c.equipo && !c.fin) : [];
    const musicas = todosNodos().filter((n) => n.espacio === espacios.activo);
    const item = (txt, ic, fn, extra = '') => h('button', { class: 'fila ' + extra, on: { click: () => { cerrarMenu(); fn(); } } }, icono(ic, 14), h('span', { class: 'txt' }, h('b', {}, txt)));
    menu = h('div', { class: 'flotante menu-equipo', role: 'menu' },
      item(S.equipos.renombrar, 'lapiz', () => editarNombre(t.id)),
      h('div', { class: 'muestras eq-colores', role: 'group', 'aria-label': S.equipos.color }, COLORES_EQUIPO.map(([c, nom], i) => h('button', {
        class: 'muestra' + (i === t.color ? ' activa' : ''), title: nom, 'aria-label': nom, style: { '--m': c }, on: { click: () => { cerrarMenu(); colorear(t.id, i); } } }))),
      item(S.equipos.acomodar, 'puntero', () => { acomodarEquipo(espacios.activo, t.id); dibujar(); alCambiar(); alGuardar(); }),
      item(S.equipos.seleccionarMiembros, 'puntero', () => seleccionar(miembros(t).map((c) => c.id), false)),
      ...libres.map((c) => item(S.equipos.anadir(c.nombre), 'mas', () => asignarExt(c, t.id))),
      ...miembrosExt(t).map((c) => item(S.equipos.quitarDe(c.nombre), 'cerrar', () => { if (t.auto) sueltos.add('x:' + c.id); asignarExt(c, null); })),
      ...musicas.filter((n) => !n.equipo).map((n) => item(S.equipos.anadir(nombreNodo(n)), n.tipo === 'vista' ? 'globo' : 'musica', () => asignarNodo(n, t.id))),
      ...miembrosNodo(t).map((n) => item(S.equipos.quitarDe(nombreNodo(n)), 'cerrar', () => asignarNodo(n, null))),
      item(S.equipos.desagrupar, 'cerrar', () => desagruparEquipo(t.id)),
      cerrarGrupoItem(t));
    document.body.append(menu);
    const w = menu.offsetWidth, hh = menu.offsetHeight;
    menu.style.left = Math.min(innerWidth - w - 8, e.clientX) + 'px'; menu.style.top = Math.min(innerHeight - hh - 8, e.clientY) + 'px';
    addEventListener('pointerdown', fuera, true); addEventListener('keydown', teclaMenu, true);
  }

  return {
    asignarExt, asignarNodo, lineasAuto, marcar, limpiar, seleccionar, iniciarLazo, agrupar, desagrupar: desagruparEquipo, renombrar, colorear, moverBloque, lista, dibujar, refrescar,
    // Sort (prioridad.js): the teams of the active space with every member that moves with them, and the move of one member.
    bloquesActivo: () => actual().equipos.map((t) => ({ id: t.id, miembros: [...miembros(t), ...miembrosExt(t), ...miembrosNodo(t)] })).filter((b) => b.miembros.length),
    moverMiembro: mover,
    get seleccion() { return [...sel]; }, get hayMenu() { return !!menu; }, cerrarMenu, buscar,
    marco: (id) => { const m = marcos.get(id); return m ? m.el.getBoundingClientRect() : null; },
    etiqueta: (id) => { const m = marcos.get(id); return m ? m.etq : null; },
    abrirMenuDe: (id) => { const m = marcos.get(id); if (!m) return; const r = m.etq.getBoundingClientRect(); abrirMenu({ clientX: r.left + 10, clientY: r.bottom + 4 }, buscar(id)); },
  };
}
