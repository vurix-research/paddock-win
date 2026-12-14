// Relay lines: a dashed red line between two terminals while information passes from one to the other
// (a handoff in progress, or a forwarded selection for a few seconds). Drawn in the board's #cables layer.
import { cableEntre } from './geometria.js';
import { NS } from './dom.js';


export function crearRelay({ cables, consolas, texto = 'RELAY' }) {
  const lineas = new Map(); // key → { p, rect, t, origen, destino, hasta }
  let raf = 0;

  function dibujar() {
    raf = 0;
    const ahora = performance.now();
    for (const [k, l] of lineas) {
      if (l.hasta && ahora > l.hasta || !consolas.porId(l.origen.id) || !consolas.porId(l.destino.id)) { quitarLinea(k); continue; }
      const visible = consolas.visible(l.origen) && consolas.visible(l.destino);
      // Write attributes only when they change: each write is a DOM mutation (style recalc + the cloud's MutationObserver).
      if (l.visible !== visible) {
        l.visible = visible;
        l.p.setAttribute('class', 'cable-relay' + (visible ? '' : ' oculta'));
        l.g.setAttribute('class', 'relay-rotulo' + (visible ? '' : ' oculta'));
      }
      if (!visible) continue;
      const { d, a, b } = cableEntre(l.origen.caja, l.destino.caja);
      if (d !== l.d) { l.d = d; l.p.setAttribute('d', d); }
      const tr = `translate(${((a.x + b.x) / 2).toFixed(1)} ${((a.y + b.y) / 2).toFixed(1)})`;
      if (tr !== l.tr) { l.tr = tr; l.g.setAttribute('transform', tr); }
    }
    if (lineas.size) raf = requestAnimationFrame(dibujar);
  }
  function quitarLinea(k) { const l = lineas.get(k); if (!l) return; l.p.remove(); l.g.remove(); lineas.delete(k); }

  // ms = how long it stays; without ms it stays until quitar(origen).
  function mostrar(origen, destino, ms) {
    const k = `${origen.id}>${destino.id}`;
    let l = lineas.get(k);
    if (!l) {
      const p = document.createElementNS(NS, 'path'), g = document.createElementNS(NS, 'g');
      const rect = document.createElementNS(NS, 'rect'), t = document.createElementNS(NS, 'text');
      t.textContent = texto; t.setAttribute('text-anchor', 'middle'); t.setAttribute('y', '3.5');
      rect.setAttribute('x', '-26'); rect.setAttribute('y', '-8'); rect.setAttribute('width', '52'); rect.setAttribute('height', '16');
      g.append(rect, t); cables.append(p, g);
      l = { p, g, origen, destino, visible: null, d: '', tr: '' }; lineas.set(k, l);
    }
    l.hasta = ms ? performance.now() + ms : 0;
    if (!raf) raf = requestAnimationFrame(dibujar);
    return k;
  }
  function quitar(origen) { for (const k of [...lineas.keys()]) if (k.startsWith(`${origen.id}>`)) quitarLinea(k); }
  return { mostrar, quitar, cuantas: () => lineas.size };
}
