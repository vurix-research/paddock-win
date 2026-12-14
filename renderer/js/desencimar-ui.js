// No card on top of another (desencimar-core.js): every second, cards of the active space that overlap come apart. Not while you
// drag or resize, and never the card in focus / full screen. The card that changed last stays; the other one glides to a free spot.
// externas, nodos and restaurado are getters: they are assigned after this starts.
import { desencimar } from './desencimar-core.js';
import { cajaConSubs } from './geometria.js';

// Outside Claude cards carry their sub-agent / task squares on the right: they count as part of the card.
const nSubs = (c) => (!c.tipo ? (Array.isArray(c.subagentes) ? c.subagentes.length : 0) + (Array.isArray(c.tareas) ? c.tareas.length : 0) : 0);

export function iniciarDesencimar({ consolas, espacios, externas, nodos, restaurado, guardarLuego }) {
  let antes = new Map();
  const relojesDeslizar = new WeakMap();   // one timer per element: a second move cancels the pending clear of the first
  const deslizar = (el) => { if (!el) return; el.style.transition = 'transform 240ms cubic-bezier(.2,.8,.2,1)'; clearTimeout(relojesDeslizar.get(el)); relojesDeslizar.set(el, setTimeout(() => { el.style.transition = ''; relojesDeslizar.delete(el); }, 260)); };
  setInterval(() => {
    if (document.hidden || !externas() || !nodos() || !restaurado() || document.body.classList.contains('arrastrando')) return;
    const cs = consolas.delActivo().filter((c) => !c.antes), xs = externas().delActivo().filter((c) => !c.antes);
    if (consolas.delActivo().length + externas().delActivo().length !== cs.length + xs.length) return;   // something in focus: leave the board alone
    const items = [...cs.map((c) => ({ key: 'c:' + c.id, caja: c.caja, c })), ...xs.map((c) => ({ key: 'x:' + c.id, caja: cajaConSubs(c.caja, nSubs(c)), c }))];
    const fijas = nodos().lista().filter((n) => n.espacio === espacios.activo && n.caja && n.tipo !== 'trazo' && n.tipo !== 'texto').map((n) => n.caja);
    const mov = desencimar(items, { antes, fijas });
    for (const m of mov) {
      const it = items.find((i) => i.key === m.key);
      deslizar(it.c.el);
      const x = m.x + (it.c.caja.x - it.caja.x), y = m.y + (it.c.caja.y - it.caja.y);   // the pass moved the whole footprint (card + squares): place the card inside it
      if (m.key[0] === 'c') consolas.mover(it.c, x, y);
      else { const fija = it.c.fijada; externas().mover(it.c, x, y); it.c.fijada = fija; }   // a move by the board is not a pin: an ended card still goes away by itself
    }
    if (mov.length) guardarLuego();
    antes = new Map(items.map((i) => [i.key, i.key[0] === 'x' ? cajaConSubs(i.c.caja, nSubs(i.c)) : { ...i.c.caja }]));
  }, 1000);
}
