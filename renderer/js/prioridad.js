// What is urgent comes first, on screen:
// - the "needs you" strip under the top bar: every console and outside session waiting for you, longest first (click = jump);
// - N follows the same order (siguiente);
// - Sort (S, board menu, Pit wall): the cards of the space in a tidy grid by state, animated, saved, with Undo;
// - calm cards: done / idle for a while → slightly dimmed (Settings › Look › Dim idle cards).
// The data is the Pit wall's list (missionmap.js items), so there is one source of truth for states and times.
import { h, cadaSiVisible } from './dom.js';
import { fichaAgente } from './iconos.js';
import { S } from './strings.js';
import { marcoEquipo } from './teams-core.js';
import { CENTRO, cajaReal } from './geometria.js';
import { colaEspera, siguienteEnCola, claveItem, calma, ordenarUnidades, colocarEnGrilla } from './prioridad-core.js';

const MAX_CHIPS = 8;
const ANIMACION_MS = 280;

export function crearPrioridad({ items, alIr, consolas, externas, equipos, nodosActivos = () => [], tablero, contenedor, ajustes, avisar, alGuardar, antesDeOrdenar = () => {}, alMas = () => {}, sinMovimiento = () => false }) {
  // ---------- the strip ----------
  const lista = h('div', { class: 'ce-lista' });
  const el = h('div', { class: 'cola-espera', role: 'toolbar', 'aria-label': S.prioridad.colaAria, hidden: true },
    h('span', { class: 'ce-titulo' }, h('i', { class: 'ce-punto' }), S.prioridad.cola), lista);
  document.body.append(el);
  let firma = '', ultimaClave = null;

  const cola = () => colaEspera(items(), Date.now());
  function chip(i) {
    const t = S.prioridad.tiempo(i.espera);
    return h('button', { class: 'ce-chip' + (i.externa ? ' externa' : ''), 'data-clave': claveItem(i), title: S.prioridad.ir(i.nombre, t), on: { click: () => ir(i) } },
      fichaAgente(i.c && i.c.agente, 16), h('b', {}, i.nombre), h('time', {}, t));
  }
  // Under the top bar; when the order bar was moved up there too, under the order bar (the strip never covers it).
  function ubicar() {
    const r = cajaArriba('.barra-orden');
    const top = r ? Math.round(r.bottom + 8) : 58;
    if (el.style.top !== top + 'px') el.style.top = top + 'px';
  }
  // Box of a visible screen block that sits in the top part of the window (null otherwise).
  function cajaArriba(sel) {
    const e = document.querySelector(sel);
    if (!e || e.hidden || !e.getClientRects().length) return null;
    const r = e.getBoundingClientRect();
    return r.top < 140 && r.bottom > 0 ? r : null;
  }
  function pintarCola() {
    const q = cola();
    el.hidden = !q.length;
    if (q.length) ubicar();
    document.body.classList.toggle('hay-espera', q.length > 0);
    const vis = q.slice(0, MAX_CHIPS), resto = q.length - vis.length;
    const f = JSON.stringify([vis.map((i) => [claveItem(i), i.nombre, i.c && i.c.agente && i.c.agente.id]), resto]);
    if (f !== firma) {
      firma = f;
      lista.replaceChildren(...vis.map(chip), resto > 0 ? h('button', { class: 'ce-chip ce-mas', title: S.prioridad.masTitulo, on: { click: () => alMas() } }, S.prioridad.mas(resto)) : '');
      return;
    }
    for (const i of vis) { const t = lista.querySelector(`.ce-chip[data-clave="${claveItem(i)}"] time`); if (t) t.textContent = S.prioridad.tiempo(i.espera); }
  }
  function ir(i) { ultimaClave = claveItem(i); alIr(i.c); }
  // N: the head of the queue, then the next one each time (wrapping); false when nobody needs you.
  function siguiente() {
    const i = siguienteEnCola(cola(), ultimaClave);
    if (!i) return false;
    ir(i); return true;
  }

  // ---------- calm cards ----------
  function pintarCalma() {
    const on = ajustes().atenuar !== false, ahora = Date.now();
    for (const c of consolas.lista()) c.el.classList.toggle('calma', on && calma(c, ahora));
    for (const c of externas.tarjetas()) c.el.classList.toggle('calma', on && calma(c, ahora));
  }

  function refrescar() { pintarCola(); pintarCalma(); }
  const reloj = cadaSiVisible(1000, refrescar);

  // ---------- Sort ----------
  // Only terminal cards move: Paddock consoles and outside cards of sessions and shells. Notes, previews, app blocks and
  // starting cards stay where the user put them (the grid flows around them and around the notes cloud), except inside a team,
  // which always moves as one block (its app or music cards go with it). Enlarged cards are left alone.
  let deshacerUltimo = null;
  const terminalExterna = (c) => (!c.tipo || c.tipo === 'shell') && !c.fin;
  function unidades() {
    const ordenable = (c) => consolas.lista().includes(c) || (externas.tarjetas().includes(c) && terminalExterna(c));
    const bloques = equipos.bloquesActivo(), enEquipo = new Set(bloques.flatMap((b) => b.miembros));
    const us = [], quietas = [];
    for (const b of bloques) {
      const m = b.miembros.filter(ordenable), marco = marcoEquipo(b.miembros.map((c) => c.antes || cajaReal(c)));
      if (!m.length || b.miembros.some((c) => c.antes)) { quietas.push(marco); continue; }
      us.push({ clave: 't' + b.id, estados: m.map((c) => c.estado), desdes: m.map((c) => c.desde || 0), piezas: b.miembros.map((c) => ({ id: c, caja: c.caja })), marco });
    }
    const sueltas = [...consolas.delActivo().sort((a, b) => a.id - b.id), ...externas.delActivo().filter(terminalExterna).sort((a, b) => a.n - b.n)];
    sueltas.forEach((c, k) => {
      if (enEquipo.has(c)) return;
      if (c.antes) { quietas.push(c.antes); return; }
      us.push({ clave: 's' + String(k).padStart(4, '0'), estados: [c.estado], desdes: [c.desde || 0], piezas: [{ id: c, caja: c.caja }], marco: null });
    });
    // What stays: the other outside cards (apps, starting, ended) and the board nodes of this space that are not in a team.
    for (const c of externas.delActivo()) if (!enEquipo.has(c) && !terminalExterna(c)) quietas.push(c.caja);
    for (const n of nodosActivos()) if (!enEquipo.has(n) && n.caja) quietas.push(n.caja);
    return { us, quietas: [CENTRO, ...quietas] };
  }
  // Moves the cards from where they are to `destino` (Map card → { x, y }), animated unless reduced motion; saves at the end.
  function animar(destino, listo = () => {}) {
    const pasos = [...destino].map(([c, a]) => ({ c, de: { x: c.caja.x, y: c.caja.y }, a })).filter((p) => p.de.x !== p.a.x || p.de.y !== p.a.y);
    const poner = (t) => { for (const p of pasos) equipos.moverMiembro(p.c, p.de.x + (p.a.x - p.de.x) * t, p.de.y + (p.a.y - p.de.y) * t); };
    const fin = () => { poner(1); equipos.dibujar(); alGuardar(); listo(); };
    if (!pasos.length) { listo(); return; }
    if (sinMovimiento() || document.hidden) { fin(); return; }
    const t0 = performance.now();
    let hecho = false;
    const terminar = () => { if (!hecho) { hecho = true; fin(); } };
    const cuadro = (ahora) => {
      if (hecho) return;
      const t = Math.min(1, (ahora - t0) / ANIMACION_MS);
      if (t >= 1) { terminar(); return; }
      poner(1 - (1 - t) ** 3);   // ease-out cubic
      requestAnimationFrame(cuadro);
    };
    requestAnimationFrame(cuadro);
    setTimeout(terminar, ANIMACION_MS + 120);   // frames can stall (window hidden, busy): the cards still end in place
  }
  function ordenar() {
    antesDeOrdenar();
    const { us, quietas } = unidades();
    if (!us.length) { avisar(S.prioridad.nada); return 0; }
    // Top-left of the visible board (past the left rail and the top bar / strip), as wide as the view.
    const r = contenedor.getBoundingClientRect();
    const arriba = Math.max(r.top + 52, ...[cajaArriba('.barra-orden'), el.hidden ? null : el.getBoundingClientRect()].filter(Boolean).map((x) => x.bottom));
    const a = tablero.aMundo(r.left + 110, arriba + 32), b = tablero.aMundo(r.right - 40, r.top);
    const destino = colocarEnGrilla(ordenarUnidades(us), a, Math.max(400, b.x - a.x), 28, quietas);
    const antes = new Map([...destino.keys()].map((c) => [c, { x: c.caja.x, y: c.caja.y }]));
    const n = us.reduce((s, u) => s + u.piezas.length, 0);
    deshacerUltimo = () => { deshacerUltimo = null; animar(new Map([...antes].filter(([c]) => vive(c)))); };
    animar(destino);
    avisar(S.prioridad.ordenadas(n), '', 8000, { texto: S.prioridad.deshacer, fn: () => { if (deshacerUltimo) deshacerUltimo(); } });
    return n;
  }
  const vive = (c) => consolas.lista().includes(c) || externas.tarjetas().includes(c) || !!(c.el && c.el.isConnected);

  return {
    refrescar, siguiente, ordenar, cola,
    deshacer: () => { if (!deshacerUltimo) return false; deshacerUltimo(); return true; },
    destruir: () => reloj(),
  };
}
