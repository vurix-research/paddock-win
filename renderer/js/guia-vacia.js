// Empty board guide: while the current space has no terminal and no agent card, three big square buttons say how to start
// (Terminal, Agent, Open a page). It goes away as soon as something is on the board. It floats over the board without taking
// the pointer outside its buttons, and sits where it covers the least: the notes cloud and the cards (apps) stay usable.
// `mejorLugar` is pure (exported for the tests).
import { h } from './dom.js';
import { icono } from './iconos.js';
import { S } from './strings.js';
import { CENTRO } from './geometria.js';

const area = (a, b) => Math.max(0, Math.min(a.l + a.w, b.l + b.w) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.t + a.h, b.t + b.h) - Math.max(a.t, b.t));
// zona = usable area { l, t, w, h }; tam = { w, h } of the guide; obstaculos = screen rects. → { l, t } of the candidate that covers
// the least (middle first, then lower, then upper third).
export function mejorLugar(zona, tam, obstaculos = []) {
  const l = Math.round(zona.l + (zona.w - tam.w) / 2), libre = Math.max(0, zona.h - tam.h);
  const cands = [0.5, 0.8, 0.2, 1, 0].map((f) => ({ l, t: Math.round(zona.t + libre * f) }));
  let mejor = cands[0], menos = Infinity;
  for (const c of cands) {
    const r = { ...c, w: tam.w, h: tam.h }, tapa = obstaculos.reduce((s, o) => s + area(r, o), 0);
    if (tapa < menos - 1) { menos = tapa; mejor = c; }
  }
  return mejor;
}

export function crearGuiaVacia({ tablero, terminal, agente, vista }) {
  const G = S.guia;
  const boton = (ic, nombre, tecla, sub, fn, clase) => h('button', { class: 'guia-b ' + clase, type: 'button', on: { click: () => fn() } },
    h('span', { class: 'guia-ic' }, icono(ic, 26)), h('kbd', { class: 'guia-tecla' }, tecla), h('b', {}, nombre), h('small', {}, sub));
  const el = h('div', { class: 'guia-vacia', role: 'group', 'aria-label': G.aria, hidden: true },
    boton('nuevaConsola', G.terminal, 'T', G.terminalSub, terminal, 'g-terminal'),
    boton('chispa', G.agente, 'A', G.agenteSub, agente, 'g-agente'),
    boton('globo', G.vista, G.vistaTecla, G.vistaSub, vista, 'g-vista'));
  document.body.append(el);

  // What it should not cover: the cards on the screen and the core of the notes cloud.
  function obstaculos() {
    const rs = [...document.querySelectorAll('#mundo > .consola, #mundo > .nodo')].filter((e) => e.offsetParent !== null).map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0)
      .map((r) => ({ l: r.left, t: r.top, w: r.width, h: r.height }));
    const tb = document.querySelector('#tablero').getBoundingClientRect(), v = tablero.vista;
    const ox = tb.left + tb.width / 2 + v.x, oy = tb.top + tb.height / 2 + v.y, k = 0.7;   // the core of the cloud, not its faint edge
    rs.push({ l: ox + CENTRO.x * k * v.z, t: oy + CENTRO.y * k * v.z, w: CENTRO.w * k * v.z, h: CENTRO.h * k * v.z });
    return rs;
  }
  function colocar() {
    if (el.hidden) return;
    const u = tablero.zonaUtil(), tb = document.querySelector('#tablero').getBoundingClientRect();
    const zona = { l: tb.left + u.izq, t: tb.top + u.arr, w: u.W, h: u.H };
    const p = mejorLugar(zona, { w: el.offsetWidth, h: el.offsetHeight }, obstaculos());
    el.style.left = p.l + 'px'; el.style.top = p.t + 'px';
  }
  let cuadro = 0;
  const luego = () => { if (!cuadro && !el.hidden) cuadro = requestAnimationFrame(() => { cuadro = 0; colocar(); }); };
  addEventListener('resize', luego);
  function poner(vacio) {
    const ver = !!vacio;
    document.body.classList.toggle('con-guia', ver);
    if (el.hidden === !ver) { if (ver) luego(); return; }
    el.hidden = !ver;
    if (ver) colocar();
  }
  return { el, poner, recolocar: luego, get visible() { return !el.hidden; } };
}
