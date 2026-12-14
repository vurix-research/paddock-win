// Board nodes: notes, checklists, big texts and the machinery shared by every node kind (create with a click, select, move,
// resize, delete with Del, save). Kanban, pencil, images and diagrams live in their own files and plug in through `ctx`.
import { h } from './dom.js';
import { S } from './strings.js';
import { icono } from './iconos.js';
import { pintarMd } from './md.js';
import { crearEditorNota } from './nota-rica.js';
import { pegadoAMd } from './md-core.js';
import { COLORES_NOTA, crearNota, crearLista, crearTexto, crearKanban, progresoLista, serializarNodos, siguienteIdNodo, alternarTarea } from './nodos-core.js';
import { crearKanbanUi } from './kanban.js';
import { crearLapiz } from './lapiz.js';
import { crearImagenes } from './imagenes.js';
import { crearDiagramasUi } from './diagramas-ui.js';
import { solapan } from './geometria.js';
import { crearSonando, crearSonandoUi } from './sonando.js';
import { crearWidget, crearWidgetsUi, TAMANO as TAM_WIDGET } from './widgets.js';
import { crearVista, crearVistasUi, TAMANO as TAM_VISTA } from './vista.js';

const MIN = { nota: { w: 160, h: 110 }, lista: { w: 220, h: 150 }, kanban: { w: 320, h: 200 }, imagen: { w: 60, h: 40 }, diagrama: { w: 120, h: 90 }, texto: { w: 60, h: 30 }, sonando: { w: 260, h: 120 }, widget: { w: 160, h: 100 }, vista: { w: 280, h: 180 } };
const TOPE_NODOS = 600;
const CREADORES = { nota: crearNota, lista: crearLista, kanban: crearKanban, texto: crearTexto };

export function crearNodos({ alCaja = () => {}, carpetaEspacio = () => '', cables = null, mundo, tablero, contenedor, consolas, espacioActivo, alGuardar, avisar, acento, elegirConsola, alCambiar = () => {}, agentesTablero = null }) {
  const datos = [];                 // every node and stroke of every space (plain data: this is what gets saved)
  const refs = new Map();           // id → { el, refrescar?, … } (DOM of the node)
  let siguiente = 1, zSig = 1, herramienta = 'seleccionar', seleccion = null;
  const porId = (id) => datos.find((n) => n.id === id) || null;
  const visible = (n) => n.espacio === espacioActivo();
  const nuevoId = () => siguiente++;
  const nodos = () => datos.filter((n) => n.tipo !== 'trazo');

  // ---------- helpers shared with the other node files ----------
  const boton = (ic, titulo, fn, clase = '') => h('button', { class: 'n-btn ' + clase, title: titulo, 'aria-label': titulo, on: { click: (e) => { e.stopPropagation(); fn(e.currentTarget, e); } } }, icono(ic, 13));
  const cabecera = (n, ...hijos) => h('header', { class: 'n-cab' }, ...hijos, h('span', { class: 'hueco' }), boton('cerrar', S.nodos.borrar, () => borrarConDeshacer(n), 'n-x'));
  // Swaps a text element for an input / textarea; Enter (Ctrl+Enter in a textarea) or leaving saves, Esc cancels (saves with escGuarda).
  function editar(mostrado, valor, { multilinea = false, max = 200, clase = '', alFin, placeholder = '', aria = '', escGuarda = false } = {}) {
    const inp = h(multilinea ? 'textarea' : 'input', { class: 'n-edit ' + clase, maxlength: String(max), spellcheck: 'false', placeholder, 'aria-label': aria });
    inp.value = valor;
    mostrado.replaceWith(inp); inp.focus(); inp.select();
    let hecho = false;
    const fin = (guardar) => { if (hecho) return; hecho = true; inp.replaceWith(mostrado); if (guardar) alFin(inp.value); };
    inp.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') fin(escGuarda);
      else if (e.key === 'Enter' && (!multilinea || e.ctrlKey || e.metaKey)) { e.preventDefault(); fin(true); }
    });
    inp.addEventListener('pointerdown', (e) => e.stopPropagation());
    inp.addEventListener('blur', () => fin(true));
    return inp;
  }
  const ctx = { mundo, tablero, consolas, avisar, boton, cabecera, editar, porId, refs, datos, nuevoId, guardar: () => alGuardar(), borrar: (n) => borrarConDeshacer(n), seleccionar: (n) => seleccionar(n), colocar: (n) => colocar(n),
    visible, espacioActivo, acento, elegirConsola, nodos, hueco: (c, w, hh) => hueco(c, w, hh), agregar: (n) => agregar(n), refrescar: (n) => { const r = refs.get(n.id); if (r && r.refrescar) r.refrescar(); }, get herramienta() { return herramienta; } };

  // ---------- notes ----------
  // Like Windows Sticky Notes: + on the left opens another note beside it; "…" opens the colors; × deletes. One click on the text and
  // you are typing in rich text (nota-rica.js); while typing a small bar at the bottom formats it (bold, italic, strike, list, task).
  const FORMATOS = ['negrita', 'cursiva', 'tachado', 'vinetas', 'tarea'];
  function montarNota(n) {
    const cuerpo = h('div', { class: 'n-cuerpo' });
    const colores = h('div', { class: 'n-colores', hidden: true }, COLORES_NOTA.map((c, i) => h('button', { class: 'n-punto', style: { '--c': c }, title: S.nodos.color(i), 'aria-label': S.nodos.color(i), 'data-color': String(i), on: { click: (e) => { e.stopPropagation(); n.color = i; colores.hidden = true; refrescar(); alGuardar(); } } })));
    const otra = boton('mas', S.nodos.otraNota, () => {
      const p = hueco({ x: n.caja.x + n.caja.w + 16, y: n.caja.y }, n.caja.w, n.caja.h);
      const nueva = agregar({ ...crearNota(nuevoId(), n.espacio, 0, 0, n.color), caja: { x: Math.round(p.x), y: Math.round(p.y), w: n.caja.w, h: n.caja.h } });
      if (nueva) { seleccionar(nueva); const r = refs.get(nueva.id); if (r && r.editar) r.editar(); }
    }, 'n-otra');
    const mas = boton('menu', S.nodos.colorNota, () => { colores.hidden = !colores.hidden; }, 'n-mas');
    const formato = h('div', { class: 'n-formato', hidden: true }, FORMATOS.map((f) => h('button', { class: 'n-btn', type: 'button', title: S.nodos.formato[f], 'aria-label': S.nodos.formato[f], 'data-formato': f,
      on: { pointerdown: (e) => { e.preventDefault(); e.stopPropagation(); }, click: (e) => { e.stopPropagation(); if (editor) { editor.el.focus(); editor.formatear(f); } } } }, icono(f, 14))));
    // the puntos of the old header stay as the color row (tests and older code look for .n-puntos)
    colores.classList.add('n-puntos');
    const el = h('article', { class: 'nodo nota' }, h('header', { class: 'n-cab' }, otra, h('span', { class: 'hueco' }), mas, boton('cerrar', S.nodos.borrar, () => borrarConDeshacer(n), 'n-x')), colores, cuerpo, formato, h('div', { class: 'asa', title: S.nodos.redimensionar }));
    let editor = null;
    function refrescar() {
      el.style.setProperty('--papel', COLORES_NOTA[n.color] || COLORES_NOTA[0]);
      if (!editor) cuerpo.replaceChildren(n.texto.trim() ? pintarMd(pegadoAMd(n.texto)) : h('p', { class: 'n-vacia' }, S.nodos.notaVacia));
      for (const b of colores.children) b.classList.toggle('on', Number(b.dataset.color) === n.color);
    }
    const editarNota = () => {
      if (editor) { editor.el.focus(); return; }
      colores.hidden = true;
      editor = crearEditorNota({ texto: n.texto, placeholder: S.nodos.notaPlaceholder, aria: S.nodos.notaAria, alFin: (v) => {
        const ed = editor; editor = null; formato.hidden = true; el.classList.remove('escribiendo');
        if (ed && ed.el.isConnected) ed.el.replaceWith(cuerpo);
        if (v !== n.texto) { n.texto = v; alGuardar(); }
        refrescar();
      } });
      cuerpo.replaceWith(editor.el); editor.enfocar();
      formato.hidden = false; el.classList.add('escribiendo');
    };
    // one click on the text writes (a click on a link or a task box inside the text keeps doing its own thing)
    cuerpo.addEventListener('click', (e) => {
      const chk = e.target.closest('.md-check');
      if (chk && !editor) { const i = [...cuerpo.querySelectorAll('.md-check')].indexOf(chk); const t = alternarTarea(n.texto, i); if (t !== null) { n.texto = t; refrescar(); alGuardar(); } return; }
      if (e.target.closest('a, input, button')) return;
      editarNota();
    });
    el.addEventListener('dblclick', (e) => { if (e.target.closest('.n-cab, .asa, .n-edit, .n-formato, .n-colores')) return; editarNota(); });
    refrescar();
    return { el, refrescar, editar: editarNota };
  }

  // ---------- checklists ----------
  function montarLista(n) {
    const filas = h('div', { class: 'n-items' });
    const tit = h('b', { class: 'n-titulo', title: S.nodos.tituloLista }, n.titulo);
    const cuenta = h('span', { class: 'n-cuenta' });
    const nuevo = h('input', { class: 'n-nuevo', placeholder: S.nodos.itemNuevo, maxlength: '300', spellcheck: 'false', 'aria-label': S.nodos.itemNuevo });
    nuevo.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && nuevo.value.trim()) { n.items.push({ t: nuevo.value.trim().slice(0, 300), hecho: false }); nuevo.value = ''; refrescar(); alGuardar(); nuevo.focus(); } else if (e.key === 'Escape') nuevo.blur(); });
    nuevo.addEventListener('pointerdown', (e) => e.stopPropagation());
    const el = h('article', { class: 'nodo lista' }, cabecera(n, icono('lista', 13), tit, cuenta), filas, h('div', { class: 'n-pie' }, icono('mas', 12), nuevo), h('div', { class: 'asa', title: S.nodos.redimensionar }));
    tit.addEventListener('dblclick', (e) => { e.stopPropagation(); editar(tit, n.titulo, { max: 60, aria: S.nodos.tituloLista, alFin: (v) => { n.titulo = v.trim() || n.titulo; tit.textContent = n.titulo; alGuardar(); } }); });
    function refrescar() {
      const p = progresoLista(n);
      cuenta.textContent = n.items.length ? S.nodos.hechos(p.hechos, p.total) : '';
      filas.replaceChildren(...n.items.map((it, i) => {
        const t = h('span', { class: 'it-t' }, it.t);
        t.addEventListener('dblclick', (e) => { e.stopPropagation(); editar(t, it.t, { max: 300, aria: S.nodos.itemAria, alFin: (v) => { if (v.trim()) it.t = v.trim(); else n.items.splice(i, 1); refrescar(); alGuardar(); } }); });
        return h('div', { class: 'n-item' + (it.hecho ? ' hecho' : '') },
          h('button', { class: 'chk', role: 'checkbox', 'aria-checked': String(it.hecho), 'aria-label': it.t, on: { click: (e) => { e.stopPropagation(); it.hecho = !it.hecho; refrescar(); alGuardar(); } } }, it.hecho ? icono('check', 11) : ''),
          t, h('button', { class: 'n-btn rm', title: S.nodos.itemBorrar, 'aria-label': S.nodos.itemBorrar, on: { click: (e) => { e.stopPropagation(); n.items.splice(i, 1); refrescar(); alGuardar(); } } }, icono('cerrar', 11)));
      }));
    }
    refrescar();
    return { el, refrescar, enfocar: () => nuevo.focus() };
  }

  // ---------- big text ----------
  function montarTexto(n) {
    const t = h('div', { class: 'tx-grande' }, n.texto);
    const el = h('article', { class: 'nodo texto' }, t);
    function refrescar() { t.textContent = n.texto || S.nodos.textoPlaceholder; t.classList.toggle('vacio', !n.texto); }
    const editarT = () => editar(t, n.texto, { max: 200, clase: 'n-texto-edit', placeholder: S.nodos.textoPlaceholder, aria: S.nodos.textoAria, alFin: (v) => { n.texto = v.trim(); if (!n.texto) borrar(n); else { refrescar(); alGuardar(); } } });
    el.addEventListener('dblclick', (e) => { if (!e.target.closest('.n-edit')) editarT(); });
    refrescar();
    return { el, refrescar, editar: editarT };
  }

  // ---------- plug-ins: the other kinds ----------
  const kanbanUi = crearKanbanUi(ctx);
  const lapiz = crearLapiz({ ...ctx, contenedor, alCambiar });
  const imagenes = crearImagenes({ ...ctx, contenedor, lapiz });
  const diagramas = crearDiagramasUi(ctx);
  const sonando = crearSonandoUi({ refs, nodos, visible, borrar: (n) => borrarConDeshacer(n), avisar });
  const widgets = crearWidgetsUi({ refs, nodos, visible, borrar: (n) => borrarConDeshacer(n), guardar: () => alGuardar(), avisar, consolas, agentesTablero, carpeta: carpetaEspacio });
  const vistas = crearVistasUi({ refs, nodos, visible, borrar: (n) => borrarConDeshacer(n), guardar: () => alGuardar(), avisar, consolas, cables, elegirConsola });
  const montadores = { vista: vistas.montar, widget: widgets.montar, nota: montarNota, lista: montarLista, texto: montarTexto, kanban: kanbanUi.montar, imagen: imagenes.montar, diagrama: diagramas.montar, sonando: sonando.montar };

  // A spot for a box of w × h near `c` ({ x, y }) that does not cover a console or a node of the active space: slides down past whatever is in the way.
  function hueco(c, w, hh) {
    const estorbos = () => [...(consolas.cajasOcupadas ? consolas.cajasOcupadas() : consolas.delEspacio(espacioActivo()).map((x) => x.caja)), ...nodos().filter(visible).map((n) => n.caja)];
    let y = c.y;
    for (let i = 0; i < 40; i++) {
      const tope = estorbos().filter((o) => solapan({ x: c.x - 24, y, w: w + 48, h: hh + 48 }, o)).reduce((m, o) => Math.max(m, o.y + o.h), -Infinity);
      if (tope === -Infinity) break;
      y = tope + 60;
    }
    return { x: c.x, y };
  }

  // ---------- layout, selection, moving, resizing ----------
  function colocar(n) {
    const r = refs.get(n.id); if (!r || n.tipo === 'trazo') return;
    const e = r.el;
    e.style.transform = `translate(${n.caja.x}px, ${n.caja.y}px)`;
    if (n.equipo) alCaja();   // a team frame follows its Now playing card
    if (n.tipo === 'texto') { e.style.minWidth = '0'; return; }
    e.style.width = n.caja.w + 'px'; e.style.height = n.caja.h + 'px';
  }
  function seleccionar(n) {
    if (seleccion === (n ? n.id : null)) { if (n) { const r = refs.get(n.id); if (r) r.el.style.zIndex = String(++zSig); } return; }
    if (seleccion !== null) { const r = refs.get(seleccion); if (r) r.el.classList.remove('sel'); }
    seleccion = n ? n.id : null;
    if (n) { const r = refs.get(n.id); if (r) { r.el.classList.add('sel'); r.el.style.zIndex = String(++zSig); } }
    alCambiar();
  }
  function aplicarVisibilidad(n) {
    const r = refs.get(n.id); if (!r) return;
    if (n.tipo === 'trazo') lapiz.mostrarTrazo(n, visible(n)); else r.el.classList.toggle('oculta', !visible(n));
  }
  function armar(n, r) {
    const e = r.el;
    if (n.tipo !== 'texto') for (const l of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) e.append(h('div', { class: `borde b-${l}`, 'data-lado': l }));   // any edge or corner resizes
    e.classList.add('nodo'); e.dataset.id = String(n.id); e.dataset.tipo = n.tipo; e.style.zIndex = String(++zSig);
    e.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      if (herramienta === 'lapiz' || herramienta === 'goma') return;
      if (ev.target.closest('input, textarea, select')) { ev.stopPropagation(); seleccionar(n); return; }
      ev.stopPropagation();
      consolas.enfocar(null);
      seleccionar(n);
      const borde = ev.target.closest('.borde, .asa');
      if (borde) { arrastrar(ev, n, 'tam', borde.dataset.lado || 'se'); return; }
      if (ev.target.closest('button, .k-tarjeta, .n-item, .n-cuerpo.editando')) return;
      if (n.tipo === 'vista' && !ev.target.closest('[data-arrastre]')) return;   // a preview moves by its header only
      if (ev.target.closest('.n-cab') || ['texto', 'imagen', 'diagrama', 'sonando', 'widget'].includes(n.tipo) || ev.target.closest('[data-arrastre]')) arrastrar(ev, n, 'mover');
    });
  }
  function arrastrar(ev, n, modo, lado = 'se') {
    ev.preventDefault();
    const e = refs.get(n.id).el, ini = { x: ev.clientX, y: ev.clientY, caja: { ...n.caja } };
    const prop = ini.caja.w / ini.caja.h, minimo = MIN[n.tipo] || MIN.nota;
    try { e.setPointerCapture(ev.pointerId); } catch {} document.body.classList.add('arrastrando'); e.classList.add('moviendo');
    const mover = (m) => {
      if (m.pointerId !== ev.pointerId) return;
      const dx = (m.clientX - ini.x) / tablero.z, dy = (m.clientY - ini.y) / tablero.z;
      if (modo === 'mover') n.caja = { ...ini.caja, x: Math.round(ini.caja.x + dx), y: Math.round(ini.caja.y + dy) };
      else {
        const O = lado.includes('w'), E = lado.includes('e'), N = lado.includes('n'), S_ = lado.includes('s');
        let w = ini.caja.w, hh = ini.caja.h;
        if (n.tipo === 'imagen' || n.tipo === 'diagrama') {   // keeps its proportion
          w = Math.max(minimo.w, E ? ini.caja.w + dx : O ? ini.caja.w - dx : (ini.caja.h + (S_ ? dy : -dy)) * prop); hh = w / prop;
        } else {
          if (E) w = Math.max(minimo.w, ini.caja.w + dx); if (O) w = Math.max(minimo.w, ini.caja.w - dx);
          if (S_) hh = Math.max(minimo.h, ini.caja.h + dy); if (N) hh = Math.max(minimo.h, ini.caja.h - dy);
        }
        n.caja = { x: Math.round(O ? ini.caja.x + ini.caja.w - w : ini.caja.x), y: Math.round(N ? ini.caja.y + ini.caja.h - hh : ini.caja.y), w: Math.round(w), h: Math.round(hh) };
      }
      colocar(n);
    };
    const soltar = (u) => {
      if (u.pointerId !== ev.pointerId) return;
      e.removeEventListener('pointermove', mover); e.removeEventListener('pointerup', soltar); e.removeEventListener('pointercancel', soltar);
      document.body.classList.remove('arrastrando'); e.classList.remove('moviendo'); alGuardar();
    };
    e.addEventListener('pointermove', mover); e.addEventListener('pointerup', soltar); e.addEventListener('pointercancel', soltar);
  }

  // ---------- add / remove ----------
  function agregar(n, { sinGuardar = false } = {}) {
    if (n.tipo !== 'trazo' && nodos().length >= TOPE_NODOS) { avisar(S.nodos.limite, 'mal'); return null; }
    datos.push(n);
    siguiente = Math.max(siguiente, n.id + 1);
    if (n.tipo === 'trazo') { lapiz.montarTrazo(n); refs.set(n.id, { el: null }); aplicarVisibilidad(n); }
    else {
      const r = montadores[n.tipo](n);
      refs.set(n.id, r); armar(n, r);
      mundo.append(r.el); colocar(n); aplicarVisibilidad(n);
      if (n.tipo === 'imagen') lapiz.remontarDe(n.id);   // strokes that were waiting for their image
    }
    if (!sinGuardar) alGuardar();
    if (n.tipo === 'sonando') sonando.vigilar();
    if (n.tipo === 'widget') widgets.vigilar();
    alCambiar();
    return n;
  }
  function borrar(n) {
    const i = datos.indexOf(n); if (i < 0) return;
    if (n.tipo === 'imagen' || n.tipo === 'diagrama') for (const t of datos.filter((x) => x.tipo === 'trazo' && x.padre === n.id)) quitar(t);
    quitar(n);
    if (n.tipo === 'sonando') sonando.vigilar();
    if (n.tipo === 'widget') widgets.vigilar();
    if (seleccion === n.id) seleccion = null;
    alGuardar(); alCambiar();
  }
  // The × of a card and the Delete key: the card goes, and the notice offers Undo for a few seconds (it comes back where it was,
  // with the strokes drawn on it).
  function borrarConDeshacer(n) {
    if (datos.indexOf(n) < 0) return;
    const hijos = n.tipo === 'imagen' || n.tipo === 'diagrama' ? datos.filter((x) => x.tipo === 'trazo' && x.padre === n.id) : [];
    const copia = JSON.parse(JSON.stringify(n)), copiasHijos = JSON.parse(JSON.stringify(hijos));
    borrar(n);
    avisar(S.nodos.borrado(n.tipo), '', 6000, { texto: S.nodos.deshacer, fn: () => {
      if (porId(copia.id)) return;
      const v = agregar(copia); if (!v) return;
      for (const t of copiasHijos) if (!porId(t.id)) agregar(t);
      if (v.tipo === 'sonando') sonando.vigilar();
      if (v.tipo === 'widget') widgets.vigilar();
      lapiz.refrescarBarra(); seleccionar(v); alGuardar(); alCambiar();
    } });
  }
  function quitar(n) {
    const i = datos.indexOf(n); if (i < 0) return;
    datos.splice(i, 1);
    const r = refs.get(n.id); refs.delete(n.id);
    if (n.tipo === 'trazo') lapiz.quitarTrazo(n, r); else if (r && r.el) r.el.remove();
  }

  // ---------- tools (left rail) ----------
  const BOTONES = { nota: '#b-nota', lapiz: '#b-lapiz' };   // Select has no button: Esc or a click on the empty board
  function usar(nombre) {
    if (nombre === herramienta) nombre = 'seleccionar';
    herramienta = nombre;
    for (const [k, sel] of Object.entries(BOTONES)) { const b = document.querySelector(sel); if (b) b.classList.toggle('activo', k === (nombre === 'goma' ? 'lapiz' : nombre)); }
    document.body.dataset.herramienta = nombre;
    lapiz.activar(nombre === 'lapiz' || nombre === 'goma' ? nombre : null);
    if (CREADORES[nombre]) avisar(S.nodos[nombre], '', 2600);
    alCambiar();
  }
  const usarSolo = (nombre) => { if (herramienta !== nombre) usar(nombre); };
  for (const [k, sel] of Object.entries(BOTONES)) { const b = document.querySelector(sel); if (b) b.addEventListener('click', () => usar(k)); }
  lapiz.alSalir(() => usarSolo('seleccionar'));
  lapiz.alModo((m) => { herramienta = m; document.body.dataset.herramienta = m; });

  // Click on the empty board with a creation tool → the node is created there (and the tool goes back to Select).
  contenedor.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !CREADORES[herramienta]) return;
    if (e.target.closest('.consola, .nodo, button, input, .flotante, .panel, .mapa, .vacio-boveda')) return;
    e.preventDefault(); e.stopPropagation();
    const p = tablero.aMundo(e.clientX, e.clientY), tipo = herramienta;
    usar('seleccionar');
    const n = agregar(CREADORES[tipo](nuevoId(), espacioActivo(), p.x, p.y)); if (!n) return;
    consolas.enfocar(null); seleccionar(n);
    const r = refs.get(n.id);
    setTimeout(() => { if (r.editar) r.editar(); else if (r.enfocar) r.enfocar(); }, 30);
  }, true);
  // Click on the board background / on a console → no selected node
  contenedor.addEventListener('pointerdown', (e) => { if (e.button === 0 && (e.target.id === 'tablero' || e.target.id === 'mundo' || e.target.closest('.consola'))) seleccionar(null); });

  const escribiendo = () => { const a = document.activeElement; return !!(a && a.closest('input, textarea, [contenteditable], .xterm, .flotante, .panel, .dialogo, .velo-dialogo')) || !!document.querySelector('.velo-dialogo'); };
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || escribiendo() || e.altKey) return;
    if ((e.key === 'Delete' || e.key === 'Supr') && !e.ctrlKey && !e.metaKey && seleccion !== null) { e.preventDefault(); const n = porId(seleccion); if (n) borrarConDeshacer(n); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) lapiz.rehacer(); else lapiz.deshacer(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); lapiz.rehacer(); return; }
    // P (Draw) is a changeable shortcut now: app.js runs it (atajos.js 'dibujar')
  });

  // ---------- save / restore ----------
  function restaurar(lista, sig) {
    for (const n of lista || []) agregar(n, { sinGuardar: true });
    siguiente = Math.max(siguiente, sig || 1, siguienteIdNodo(datos, 1));
    for (const n of datos) aplicarVisibilidad(n);
  }
  function cerrarEspacio(id) { for (const n of datos.filter((x) => x.espacio === id)) quitar(n); if (seleccion !== null && !porId(seleccion)) seleccion = null; alGuardar(); }
  function mostrarEspacio() { seleccionar(null); for (const n of datos) aplicarVisibilidad(n); lapiz.refrescarBarra(); sonando.vigilar(); widgets.vigilar(); vistas.dibujar(); }
  // A Preview card. With a console (the Open preview action on its header, or `paddock preview` run inside it): the preview already
  // linked to that console loads the new address, or a new one opens beside the console. Without: a new one near the center (or
  // where the board was right-clicked), with the address field ready. → { n, nueva } or null.
  // quieto: opened by itself (a team member started a local server): no selection, no camera move.
  function vista(url = '', { consola = null, donde = null, quieto = false } = {}) {
    const ya = consola ? vistas.deConsola(consola) : null;
    if (ya) {
      const r = refs.get(ya.id); if (r && url) r.cargar(url);
      if (ya.espacio === espacioActivo() && !quieto) { seleccionar(ya); tablero.encuadrar([ya.caja, consola.caja]); }
      return { n: ya, nueva: false };
    }
    const t = TAM_VISTA, c = consola ? { x: consola.caja.x + consola.caja.w + 80, y: consola.caja.y } : (donde ? { x: donde.x - t.w / 2, y: donde.y - t.h / 2 } : (() => { const m = tablero.centroMundo(); return { x: m.x - t.w / 2, y: m.y - t.h / 2 }; })());
    const p = hueco(c, t.w, t.h);
    const n = agregar(crearVista(nuevoId(), consola ? consola.espacio : espacioActivo(), url, p.x, p.y, consola ? consola.id : null)); if (!n) return null;
    if (n.espacio === espacioActivo() && !quieto) {
      consolas.enfocar(null); seleccionar(n);
      if (!donde) tablero.encuadrar(consola ? [n.caja, consola.caja] : [n.caja]);
      if (!n.url) { const r = refs.get(n.id); setTimeout(() => r && r.enfocar(), 30); }
    }
    return { n, nueva: true };
  }
  // Widgets drawer › Now playing (or a click on the dock's small player): brings the card of this space into view, or puts a new one in a free spot near the center.
  function musica() {
    let n = nodos().find((x) => x.tipo === 'sonando' && visible(x));
    if (!n) { const c = tablero.centroMundo(), p = hueco({ x: c.x - 230, y: c.y - 90 }, 460, 180); n = agregar({ ...crearSonando(nuevoId(), espacioActivo(), 0, 0), caja: { x: Math.round(p.x), y: Math.round(p.y), w: 460, h: 180 } }); if (!n) return; }
    consolas.enfocar(null); seleccionar(n); tablero.encuadrar([n.caja]);
  }
  // Right rail › widgets: a new one in a free spot near the center of the view (or where the board was right-clicked).
  function widget(clase, donde = null) {
    const t = TAM_WIDGET[clase]; if (!t) return null;
    const c = donde || tablero.centroMundo(), p = hueco({ x: c.x - t.w / 2, y: c.y - t.h / 2 }, t.w, t.h);
    const n = agregar({ ...crearWidget(nuevoId(), espacioActivo(), clase, 0, 0), caja: { x: Math.round(p.x), y: Math.round(p.y), w: t.w, h: t.h } }); if (!n) return null;
    consolas.enfocar(null); seleccionar(n); if (!donde) tablero.encuadrar([n.caja]);
    return n;
  }
  // Left rail › a pinned widget: the one of that class already on this space (selected and framed), or a new one.
  function verWidget(clase) {
    const n = nodos().find((x) => x.tipo === 'widget' && x.clase === clase && visible(x));
    if (!n) return widget(clase);
    consolas.enfocar(null); seleccionar(n); tablero.encuadrar([n.caja]);
    return n;
  }
  // Widgets drawer › Note / Checklist: a new card in a free spot near the center of the view.
  function nuevo(tipo) {
    const t = tipo === 'lista' ? { w: 340, h: 300 } : { w: 320, h: 240 }, c = tablero.centroMundo(), p = hueco({ x: c.x - t.w / 2, y: c.y - t.h / 2 }, t.w, t.h);
    const base = tipo === 'lista' ? crearLista(nuevoId(), espacioActivo(), 0, 0) : crearNota(nuevoId(), espacioActivo(), 0, 0);
    const n = agregar({ ...base, caja: { x: Math.round(p.x), y: Math.round(p.y), w: t.w, h: t.h } }); if (!n) return null;
    consolas.enfocar(null); seleccionar(n); tablero.encuadrar([n.caja]);
    return n;
  }
  imagenes.activar();

  return {
    agregar, borrar, restaurar, mostrarEspacio, cerrarEspacio, usar, seleccionar, musica, sonando, widget, verWidget, widgets, nuevo, vista, vistas,
    asignarEquipo: (n, id) => { if (id) n.equipo = id; else delete n.equipo; alGuardar(); },
    serializar: () => serializarNodos(datos), siguienteId: () => siguiente,
    lista: () => datos, porId, ref: (id) => refs.get(id) || null, get seleccion() { return seleccion; }, get herramienta() { return herramienta; },
    lapiz, imagenes, diagramas, kanban: kanbanUi, nuevoId, colocar,
  };
}
