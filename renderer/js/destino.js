// "Send to @console…" picker: a small floating menu with the open consoles; resolves with the console the user picks, or null.
// Used to send an image with marks, to push memory, and to push a vault note. Nothing is ever sent by this file: the caller decides.
import { h } from './dom.js';
import { S } from './strings.js';
import { ESTADOS } from './estados.js';
import { fichaAgente } from './iconos.js';

export function crearDestino({ consolas }) {
  let menu = null, fin = null;
  function cerrar(valor = null) {
    if (!menu) return;
    const m = menu, f = fin; menu = null; fin = null;
    m.remove(); removeEventListener('pointerdown', fuera, true); removeEventListener('keydown', tecla, true);
    if (f) f(valor);
  }
  const fuera = (e) => { if (menu && !menu.contains(e.target)) cerrar(null); };
  const tecla = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(null); } };
  // anchor: an element, or { x, y }
  function elegir(ancla, titulo) {
    cerrar(null);
    return new Promise((ok) => {
      fin = ok;
      const lista = consolas.ordenadas();
      menu = h('div', { class: 'flotante menu-reenvio menu-destino', role: 'menu', 'aria-label': titulo },
        h('div', { class: 'titulo-sec' }, titulo),
        ...(lista.length ? lista.map((x) => h('button', { class: 'fila', role: 'menuitem', 'data-estado': x.estado, 'data-id': String(x.id), on: { click: () => cerrar(x) } },
          fichaAgente(x.agente, 20), h('span', { class: 'txt' }, h('b', {}, '@' + x.nombre), h('small', {}, x.agente.nombre)), h('span', { class: 'mini-estado' }, h('i'), ESTADOS[x.estado])))
          : [h('p', { class: 'menu-vacio' }, S.memoria.ninguna)]));
      document.body.append(menu);
      const r = ancla && ancla.getBoundingClientRect ? ancla.getBoundingClientRect() : { left: ancla.x, right: ancla.x, top: ancla.y, bottom: ancla.y };
      const w = menu.offsetWidth, hh = menu.offsetHeight;
      menu.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
      menu.style.top = Math.max(8, r.bottom + hh + 8 > innerHeight ? r.top - hh - 6 : r.bottom + 6) + 'px';
      addEventListener('pointerdown', fuera, true); addEventListener('keydown', tecla, true);
    });
  }
  return { elegir, cerrar: () => cerrar(null), get abierto() { return !!menu; } };
}
