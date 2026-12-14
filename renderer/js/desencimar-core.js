// No card on top of another (no DOM; the tests import this file). The board is for watching every agent at a glance: a card covering
// another one hides what that agent is doing. This pass finds cards that overlap and moves them to the nearest free spot.
// Who stays: the card that changed last (you dragged it there, or it just grew) keeps its place; older cards come next;
// a card seen for the first time (just opened) is the one that moves.

import { solapan, lugarLibre, MARGEN } from './geometria.js';

// items = [{ key, caja }] in board order (oldest first) · antes = Map key → caja from the previous pass
// fijas = boxes that never move but must not be covered (notes, widgets…) · libre = free-spot search (geometria.lugarLibre)
// → [{ key, x, y }] cards to move.
export function desencimar(items, { antes = new Map(), fijas = [], libre = lugarLibre, margen = MARGEN, toque = 4 } = {}) {
  const igual = (a, b) => a && b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
  const rango = (it) => (!antes.has(it.key) ? 2 : igual(antes.get(it.key), it.caja) ? 1 : 0);   // 0 changed · 1 still · 2 new
  const orden = items.map((it, i) => ({ it, i, r: rango(it) })).sort((a, b) => a.r - b.r || a.i - b.i).map((o) => o.it);
  const puestas = [...fijas], out = [];
  for (const it of orden) {
    const c = it.caja;
    if (!puestas.some((o) => solapan(c, o, -toque))) { puestas.push(c); continue; }   // touching edges is fine; covering is not
    const p = libre(puestas, { w: c.w, h: c.h }, { x: c.x + c.w / 2, y: c.y + c.h / 2 }, { margen });
    out.push({ key: it.key, x: p.x, y: p.y });
    puestas.push({ ...c, x: p.x, y: p.y });
  }
  return out;
}
