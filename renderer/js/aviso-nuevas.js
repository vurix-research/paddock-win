// A small pill when a new card appears outside the view: it sits on the edge of the board facing the card, with an arrow that points
// at it; one click takes you there. Several new cards → the latest one is offered, with a count. It goes away by itself when the card
// comes into view, when the card is gone, or after a while.
import { h } from './dom.js';
import { S } from './strings.js';
import { icono } from './iconos.js';

// Pure: where a box of the world falls on screen. vista = { x, y, z }, (W, H) = size of the board element.
export const aPantalla = (caja, vista, W, H) => ({ x: W / 2 + vista.x + caja.x * vista.z, y: H / 2 + vista.y + caja.y * vista.z, w: caja.w * vista.z, h: caja.h * vista.z });
// Pure: is enough of the box (a strip of `min` px both ways) inside the free area u = { izq, der, arr, aba, W, H } of a board W × H?
export function seVe(r, u, ancho, alto, min = 48) {
  const x0 = Math.max(r.x, u.izq), x1 = Math.min(r.x + r.w, ancho - u.der), y0 = Math.max(r.y, u.arr), y1 = Math.min(r.y + r.h, alto - u.aba);
  return x1 - x0 >= Math.min(min, r.w) && y1 - y0 >= Math.min(min, r.h);
}
// Pure: the pill's spot on the edge of the free area, on the line from its center to the card's center, and the arrow's angle (degrees).
export function lugarPastilla(r, u, ancho, alto, pw = 200, ph = 34, margen = 10) {
  const cx = u.izq + (ancho - u.izq - u.der) / 2, cy = u.arr + (alto - u.arr - u.aba) / 2;
  const tx = r.x + r.w / 2, ty = r.y + r.h / 2, dx = tx - cx, dy = ty - cy;
  const angulo = Math.atan2(dy, dx) * 180 / Math.PI;
  const mx = (ancho - u.izq - u.der) / 2 - pw / 2 - margen, my = (alto - u.arr - u.aba) / 2 - ph / 2 - margen;
  const k = Math.min(dx ? Math.abs(mx / dx) : Infinity, dy ? Math.abs(my / dy) : Infinity, 1);
  return { x: Math.round(cx + dx * k - pw / 2), y: Math.round(cy + dy * k - ph / 2), angulo: Math.round(angulo) };
}

const VIDA_MS = 12000;

export function crearAvisoNuevas({ tablero, el: tab = document.querySelector('#tablero') }) {
  const pendientes = [];   // { caja: () => box | null, nombre, ir }
  let reloj = 0;
  const flecha = h('span', { class: 'an-flecha', 'aria-hidden': 'true' }, icono('flecha', 13));
  const texto = h('span', { class: 'an-txt' });
  const cuenta = h('i', { class: 'an-n', hidden: true });
  const el = h('button', { class: 'aviso-nuevas', type: 'button', hidden: true, on: { click: () => ir() } }, flecha, texto, cuenta);
  document.body.append(el);

  const medir = (p) => {
    const c = p.caja(); if (!c) return null;
    const W = tab.clientWidth, H = tab.clientHeight;
    return { r: aPantalla(c, tablero.vista, W, H), W, H };
  };
  function revisar() {
    const u = tablero.zonaUtil();
    for (let i = pendientes.length - 1; i >= 0; i--) {
      const m = medir(pendientes[i]);
      if (!m || seVe(m.r, u, m.W, m.H)) pendientes.splice(i, 1);
    }
    pintar(u);
  }
  function pintar(u = tablero.zonaUtil()) {
    const p = pendientes[pendientes.length - 1];
    if (!p) { el.hidden = true; clearTimeout(reloj); return; }
    const m = medir(p); if (!m) { pendientes.pop(); pintar(u); return; }
    texto.textContent = S.avisoNuevas.texto(p.nombre);
    cuenta.hidden = pendientes.length < 2; cuenta.textContent = '+' + (pendientes.length - 1);
    el.title = el.ariaLabel = S.avisoNuevas.ir(p.nombre);
    el.hidden = false;
    const b = el.getBoundingClientRect(), l = lugarPastilla(m.r, u, m.W, m.H, b.width || 200, b.height || 34);
    el.style.transform = `translate(${l.x}px, ${l.y}px)`;
    flecha.style.transform = `rotate(${l.angulo}deg)`;
  }
  function ir() {
    const p = pendientes.pop();
    pintar();
    if (p) p.ir();
  }
  // A new card: caja() gives its current box (null once it is gone), ir() takes you to it.
  function nueva(caja, nombre, alIr) {
    const p = { caja, nombre: String(nombre || '').slice(0, 40), ir: alIr };
    requestAnimationFrame(() => {
      const m = medir(p); if (!m || seVe(m.r, tablero.zonaUtil(), m.W, m.H)) return;
      pendientes.push(p); if (pendientes.length > 20) pendientes.shift();
      el.classList.remove('entra'); void el.offsetWidth; el.classList.add('entra');
      pintar();
      clearTimeout(reloj); reloj = setTimeout(() => { pendientes.length = 0; pintar(); }, VIDA_MS);
    });
  }
  return { nueva, revisar, el, get pendientes() { return pendientes.length; } };
}
