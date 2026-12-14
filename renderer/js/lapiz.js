// Pencil and eraser: freehand strokes in board coordinates (so they follow the zoom), smoothed when the stroke ends.
// A stroke that starts on an image belongs to that image: it is stored in the image's own coordinates and moves with it.
// Undo / redo (Ctrl+Z / Ctrl+Shift+Z) work on strokes.
import { h, NS } from './dom.js';
import { S } from './strings.js';
import { icono } from './iconos.js';
import { COLORES_LAPIZ, GROSORES, colorLapiz, crearTrazo } from './nodos-core.js';
import { suavizar, espaciar, trazoD, cercaDeTrazo, crearHistorial } from './dibujo-core.js';

const svgEl = (tag, at = {}) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); return e; };

export function crearLapiz(ctx) {
  const { mundo, tablero, contenedor, datos, refs, agregar, borrar, espacioActivo, acento, alCambiar = () => {}, guardar } = ctx;
  const historial = crearHistorial();
  let modo = null, color = 0, grosor = 1, enSalir = () => {}, enModo = () => {};
  // free strokes live in one SVG layer of the world (above consoles and nodes)
  const capa = svgEl('svg', { id: 'dibujo', 'aria-hidden': 'true' });
  mundo.append(capa);
  const overlay = h('div', { id: 'capa-dibujo', hidden: true });
  contenedor.append(overlay);

  const sw = (g) => GROSORES[g] || GROSORES[1];
  function pintar(path, t) {
    path.setAttribute('d', trazoD(t.pts));
    path.setAttribute('stroke', colorLapiz(t.color, acento()));
    path.setAttribute('stroke-width', String(sw(t.grosor)));
  }
  // which SVG holds a stroke: the world layer, or the overlay of its image
  const destinoSvg = (padre) => (padre ? (refs.get(padre) && refs.get(padre).trazosSvg) || null : capa);
  function montarTrazo(t) {
    const svg = destinoSvg(t.padre); if (!svg) return;
    const p = svgEl('path', { class: 'trazo', fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'data-id': String(t.id) });
    pintar(p, t); svg.append(p);
    Object.defineProperty(t, '__el', { enumerable: false, writable: true, configurable: true, value: p }); // the DOM never reaches the saved data
  }
  const quitarTrazo = (t) => { if (t.__el) t.__el.remove(); };
  const mostrarTrazo = (t, v) => { if (t.__el) t.__el.style.display = v ? '' : 'none'; };
  // an image node was (re)built: put its strokes in its new overlay
  function remontarDe(imagenId) { for (const t of datos) if (t.tipo === 'trazo' && t.padre === imagenId) { if (t.__el) t.__el.remove(); montarTrazo(t); mostrarTrazo(t, t.espacio === espacioActivo()); } }
  const repintarTodos = () => { for (const t of datos) if (t.tipo === 'trazo' && t.__el) pintar(t.__el, t); };

  // ---------- coordinates ----------
  // topmost visible image under a world point
  function imagenEn(x, y) {
    let mejor = null, z = -1;
    for (const n of datos) {
      if (n.tipo !== 'imagen' || n.espacio !== espacioActivo()) continue;
      const c = n.caja;
      if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) { const r = refs.get(n.id), zz = Number(r && r.el.style.zIndex) || 0; if (zz >= z) { z = zz; mejor = n; } }
    }
    return mejor;
  }
  const aLocal = (img, x, y) => [(x - img.caja.x) * img.base.w / img.caja.w, (y - img.caja.y) * img.base.h / img.caja.h];

  // ---------- drawing ----------
  let actual = null; // { pts, padre, img, path }
  function empezar(e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault(); e.stopPropagation();
    try { overlay.setPointerCapture(e.pointerId); } catch {}
    const w = tablero.aMundo(e.clientX, e.clientY);
    if (modo === 'goma') { gomaSesion = { borrados: [], ultimo: w }; borrarEn(w); return; }
    const img = imagenEn(w.x, w.y);
    const p0 = img ? aLocal(img, w.x, w.y) : [w.x, w.y];
    const svg = destinoSvg(img ? img.id : null);
    const path = svgEl('path', { class: 'trazo en-curso', fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    const t = { color, grosor, pts: [p0] };
    pintar(path, t); svg.append(path);
    actual = { pts: [p0], img, path, t };
    actual.t.pts = actual.pts;
  }
  function seguir(e) {
    if (modo === 'goma' && gomaSesion) {
      // every point between the last position and this one, so a fast swipe never skips a stroke
      const w = tablero.aMundo(e.clientX, e.clientY), a = gomaSesion.ultimo, pasos = Math.max(1, Math.ceil(Math.hypot(w.x - a.x, w.y - a.y) / (8 / tablero.z)));
      for (let i = 1; i <= pasos; i++) borrarEn({ x: a.x + ((w.x - a.x) * i) / pasos, y: a.y + ((w.y - a.y) * i) / pasos });
      gomaSesion.ultimo = w; return;
    }
    if (!actual) return;
    const eventos = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of eventos.length ? eventos : [e]) {
      const w = tablero.aMundo(ev.clientX, ev.clientY);
      actual.pts.push(actual.img ? aLocal(actual.img, w.x, w.y) : [w.x, w.y]);
    }
    actual.path.setAttribute('d', trazoD(espaciar(actual.pts, 0.8 / tablero.z)));
  }
  function terminar() {
    if (modo === 'goma' && gomaSesion) {
      if (gomaSesion.borrados.length) historial.registrar({ tipo: 'borrar', trazos: gomaSesion.borrados });
      gomaSesion = null; refrescarBarra(); return;
    }
    if (!actual) return;
    const { img, path } = actual; path.remove();
    const pts = suavizar(actual.pts, { min: 1.2 / tablero.z, eps: 0.35 / tablero.z });
    actual = null;
    const t = crearTrazo(ctx.nuevoId(), img ? img.espacio : espacioActivo(), color, grosor, pts, img ? img.id : null);
    agregar(t);
    historial.registrar({ tipo: 'agregar', trazos: [t] });
    refrescarBarra();
  }
  overlay.addEventListener('pointerdown', empezar);
  overlay.addEventListener('pointermove', seguir);
  overlay.addEventListener('pointerup', terminar);
  overlay.addEventListener('pointercancel', terminar);

  // ---------- eraser ----------
  let gomaSesion = null;
  function borrarEn(w) {
    const r = 11 / tablero.z;
    for (const t of [...datos]) {
      if (t.tipo !== 'trazo' || t.espacio !== espacioActivo()) continue;
      let x = w.x, y = w.y, rr = r + sw(t.grosor) / 2;
      if (t.padre) { const img = ctx.porId(t.padre); if (!img) continue; [x, y] = aLocal(img, w.x, w.y); rr = (r + sw(t.grosor) / 2) * img.base.w / img.caja.w; }
      if (cercaDeTrazo(t.pts, x, y, rr)) { gomaSesion.borrados.push(t); quitarDeDatos(t); }
    }
  }
  function quitarDeDatos(t) { const i = datos.indexOf(t); if (i >= 0) datos.splice(i, 1); quitarTrazo(t); refs.delete(t.id); guardar(); alCambiar(); }
  function ponerDeNuevo(t) { agregar(t); }

  // ---------- undo / redo ----------
  function aplicar(a) {
    if (!a) return;
    if (a.tipo === 'agregar') for (const t of a.trazos) { if (t.padre && !ctx.porId(t.padre)) continue; ponerDeNuevo(t); }
    else for (const t of a.trazos) { const real = datos.find((x) => x.id === t.id); if (real) quitarDeDatos(real); }
    refrescarBarra();
  }
  const deshacer = () => aplicar(historial.deshacer());
  const rehacer = () => aplicar(historial.rehacer());

  // ---------- the pencil options bar (next to the left rail) ----------
  const colores = h('div', { class: 'lp-colores', role: 'group', 'aria-label': S.dibujo.colores }, COLORES_LAPIZ.map((c, i) => h('button', { class: 'lp-color', 'data-color': String(i), style: { '--c': c || 'var(--acento)' }, title: S.dibujo.color(i), 'aria-label': S.dibujo.color(i), on: { click: () => { color = i; if (modo === 'goma') ponerModo('lapiz'); refrescarBarra(); } } })));
  const grosores = h('div', { class: 'lp-grosores', role: 'group', 'aria-label': S.dibujo.grosores }, GROSORES.map((g, i) => h('button', { class: 'lp-grosor', 'data-grosor': String(i), title: S.dibujo.grosor[i], 'aria-label': S.dibujo.grosor[i], on: { click: () => { grosor = i; if (modo === 'goma') ponerModo('lapiz'); refrescarBarra(); } } }, h('i', { style: { height: Math.max(2, g) + 'px' } }))));
  const bLapiz = h('button', { class: 'lp-modo', 'data-modo': 'lapiz', title: S.dibujo.lapiz, 'aria-label': S.dibujo.lapiz, on: { click: () => ponerModo('lapiz') } }, icono('lapiz', 15));
  const bGoma = h('button', { class: 'lp-modo', 'data-modo': 'goma', title: S.dibujo.goma, 'aria-label': S.dibujo.goma, on: { click: () => ponerModo('goma') } }, icono('goma', 15));
  const bDes = h('button', { class: 'lp-accion', id: 'lp-deshacer', title: S.dibujo.deshacer, 'aria-label': S.dibujo.deshacer, on: { click: deshacer } }, icono('deshacer', 15));
  const bRe = h('button', { class: 'lp-accion', id: 'lp-rehacer', title: S.dibujo.rehacer, 'aria-label': S.dibujo.rehacer, on: { click: rehacer } }, icono('rehacer', 15));
  const barra = h('div', { class: 'barra-lapiz', role: 'toolbar', 'aria-label': S.dibujo.barra, hidden: true },
    h('div', { class: 'lp-fila' }, bLapiz, bGoma), h('hr'), colores, h('hr'), grosores, h('hr'), h('div', { class: 'lp-fila' }, bDes, bRe),
    h('button', { class: 'boton chico prim lp-listo', on: { click: () => enSalir() } }, S.dibujo.salir));
  document.body.append(barra);
  function refrescarBarra() {
    for (const b of colores.children) b.classList.toggle('on', Number(b.dataset.color) === color);
    for (const b of grosores.children) b.classList.toggle('on', Number(b.dataset.grosor) === grosor);
    bLapiz.classList.toggle('on', modo === 'lapiz'); bGoma.classList.toggle('on', modo === 'goma');
    bDes.disabled = !historial.puedeDeshacer; bRe.disabled = !historial.puedeRehacer;
    barra.style.setProperty('--acento-lp', colorLapiz(color, acento()));
  }
  function ponerModo(m) { modo = m; enModo(m); overlay.dataset.modo = m; refrescarBarra(); }
  function activar(m) {
    modo = m; overlay.hidden = !m; barra.hidden = !m; overlay.dataset.modo = m || '';
    if (!m) { actual = null; gomaSesion = null; }
    refrescarBarra();
  }
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && modo && !e.defaultPrevented && !document.activeElement.closest('input, textarea, .xterm')) { e.preventDefault(); enSalir(); } });

  return {
    montarTrazo, quitarTrazo, mostrarTrazo, remontarDe, repintarTodos, activar, deshacer, rehacer, refrescarBarra, historial,
    alSalir: (fn) => { enSalir = fn; }, alModo: (fn) => { enModo = fn; },
    get modo() { return modo; }, get color() { return color; }, get grosor() { return grosor; },
    ponerColor: (i) => { color = i; refrescarBarra(); }, ponerGrosor: (i) => { grosor = i; refrescarBarra(); },
  };
}
