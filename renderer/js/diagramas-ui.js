// Diagram node: a figure drawn by hand ("ink" style) from a graph, movable and resizable, with export to PNG and .excalidraw.
import { h, NS } from './dom.js';
import { S } from './strings.js';
import { icono } from './iconos.js';
import { crearDiagrama } from './nodos-core.js';
import { figurasTinta, aSvg, aExcalidraw } from './diagrama-core.js';

const MARGEN = 16, CAB = 34, ANCHO_MAX = 1300;
const se = (tag, at = {}) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); return e; };
const cargar = (src) => new Promise((ok, mal) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => mal(new Error('The diagram could not be drawn.')); im.src = src; });
const limpio = (e) => String(e && e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

export function crearDiagramasUi(ctx) {
  const { avisar, boton, cabecera, editar, nuevoId, espacioActivo } = ctx;

  function dibujar(svg, n) {
    svg.replaceChildren();
    for (const f of figurasTinta(n.grafo)) {
      if (f.k === 'path') svg.append(se('path', { d: f.d, class: 'd-trazo' + (f.tenue ? ' tenue' : '') + (f.relleno ? ' caja' : ''), 'stroke-width': f.ancho }));
      else { const t = se('text', { x: f.x, y: f.y, 'font-size': f.tam, 'text-anchor': f.ancla, class: 'd-texto' + (f.tenue ? ' tenue' : '') }); t.textContent = f.t; svg.append(t); }
    }
  }
  function montar(n) {
    const svg = se('svg', { class: 'd-svg', viewBox: `${-MARGEN} ${-MARGEN} ${n.base.w + 2 * MARGEN} ${n.base.h + 2 * MARGEN}`, preserveAspectRatio: 'xMidYMid meet', role: 'img', 'aria-label': n.titulo || S.diagrama.menu });
    const tit = h('b', { class: 'n-titulo d-titulo', title: S.nodos.tituloKanban }, n.titulo || S.diagrama.menu);
    const txtBtn = (txt, titulo, fn, clase) => h('button', { class: 'n-txtbtn ' + clase, title: titulo, 'aria-label': titulo, on: { click: (e) => { e.stopPropagation(); fn(); } } }, txt);
    const el = h('article', { class: 'nodo diagrama' },
      cabecera(n, icono('diagrama', 13), tit, txtBtn('PNG', S.diagrama.exportarPng, () => exportarPng(n), 'd-png'), txtBtn('.excalidraw', S.diagrama.exportarEx, () => exportarExcalidraw(n), 'd-ex')),
      svg, h('div', { class: 'asa', title: S.nodos.redimensionar }));
    tit.addEventListener('dblclick', (e) => { e.stopPropagation(); editar(tit, n.titulo, { max: 60, aria: S.nodos.tituloKanban, alFin: (v) => { n.titulo = v.trim(); tit.textContent = n.titulo || S.diagrama.menu; ctx.guardar(); } }); });
    dibujar(svg, n);
    return { el, refrescar: () => dibujar(svg, n) };
  }

  // Puts a diagram (from armarDiagrama: { grafo, base }) on the board, top-left at (x, y) in board coordinates.
  function crear(spec, pos, titulo = '') {
    const ancho = Math.min(ANCHO_MAX, spec.base.w + 2 * MARGEN), k = ancho / (spec.base.w + 2 * MARGEN);
    const alto = Math.round((spec.base.h + 2 * MARGEN) * k) + CAB;
    const sitio = ctx.hueco(pos, Math.round(ancho), alto);
    const n = ctx.agregar(crearDiagrama(nuevoId(), espacioActivo(), Math.round(sitio.x), Math.round(sitio.y), spec.grafo, spec.base, Math.round(ancho), alto, titulo));
    if (n) ctx.seleccionar(n);
    return n;
  }

  async function pngBase64(n) {
    const { svg, w, h: hh } = aSvg(n.grafo, { titulo: n.titulo });
    const im = await cargar('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
    const k = Math.min(2, 4096 / Math.max(w, hh)), lienzo = document.createElement('canvas');
    lienzo.width = Math.round(w * k); lienzo.height = Math.round(hh * k);
    lienzo.getContext('2d').drawImage(im, 0, 0, lienzo.width, lienzo.height);
    return lienzo.toDataURL('image/png').split(',')[1];
  }
  const nombreDe = (n) => (n.titulo || 'diagram').replace(/[\\/:*?"<>|]/g, '-').slice(0, 40);
  async function guardarComo(n, tipo, contenido) {
    try {
      const r = await window.paddock.exportar.guardar(nombreDe(n), tipo, contenido);
      avisar(r ? S.diagrama.guardado(r.ruta) : S.diagrama.cancelado, r ? '' : 'mal', 4000);
      return r ? r.ruta : null;
    } catch (e) { avisar(limpio(e), 'mal'); return null; }
  }
  const exportarPng = async (n) => { try { return await guardarComo(n, 'png', await pngBase64(n)); } catch (e) { avisar(limpio(e), 'mal'); return null; } };
  const exportarExcalidraw = (n) => guardarComo(n, 'excalidraw', JSON.stringify(aExcalidraw(n.grafo, { titulo: n.titulo }), null, 2));

  return { montar, crear, exportarPng, exportarExcalidraw, pngBase64 };
}
