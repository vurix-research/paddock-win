// Forward selection: select text in a terminal and a floating "Forward to @…" button sends it as an order to another console.
import { h } from './dom.js';
import { S } from './strings.js';
import { icono, fichaAgente } from './iconos.js';
import { ESTADOS } from './estados.js';

export function crearReenvio({ consolas, equipos, avisar, relay = null }) {
  let actual = null;                 // { c, texto }
  let boton = null, menu = null, presionado = false, punto = { x: 0, y: 0 };

  addEventListener('pointerdown', (e) => { presionado = true; punto = { x: e.clientX, y: e.clientY }; if (menu && !menu.contains(e.target) && !(boton && boton.contains(e.target))) cerrarMenu(); }, true);
  addEventListener('pointerup', (e) => { presionado = false; punto = { x: e.clientX, y: e.clientY }; setTimeout(mostrar, 30); }, true);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && (boton || menu)) { cerrarMenu(); ocultar(); } }, true);

  function cambio(c, texto) {
    if (!texto || !texto.trim()) { if (actual && actual.c === c) { actual = null; ocultar(); } return; }
    actual = { c, texto };
    if (!presionado) setTimeout(mostrar, 30);
  }
  function mostrar() {
    if (!actual || presionado || menu) return;
    if (!consolas.visible(actual.c)) return ocultar();
    if (!boton) {
      boton = h('button', { class: 'reenviar-flotante', title: S.reenvio.titulo, on: { pointerdown: (e) => { e.preventDefault(); e.stopPropagation(); }, click: (e) => { e.stopPropagation(); abrirMenu(); } } }, icono('reenviar', 13), S.reenvio.boton);
      document.body.append(boton);
    }
    const w = boton.offsetWidth, hh = boton.offsetHeight;
    boton.style.left = Math.max(8, Math.min(innerWidth - w - 8, punto.x + 10)) + 'px';
    // above the end of the selection, so it never covers the line below (the prompt); below only when there is no room
    const arriba = punto.y - hh - 12;
    boton.style.top = (arriba >= 8 ? arriba : Math.min(innerHeight - hh - 8, punto.y + 16)) + 'px';
  }
  function ocultar() { if (boton) { boton.remove(); boton = null; } }
  function cerrarMenu() { if (menu) { menu.remove(); menu = null; } }

  function enviarA(destinos) {
    const { c, texto } = actual;
    const res = destinos.map((d) => ({ d, r: consolas.enviar(d, texto) }));
    const ok = res.filter((x) => x.r !== 'rechazada').map((x) => x.d.nombre);
    if (relay) for (const x of res) if (x.r !== 'rechazada') relay.mostrar(c, x.d, 3500);
    avisar(ok.length ? S.reenvio.enviado(ok.join(', ')) : S.orden.detenida(res.map((x) => x.d.nombre).join(', '), res.length), ok.length ? '' : 'mal');
    try { c.t.term.clearSelection(); } catch {}
    actual = null; cerrarMenu(); ocultar();
  }
  function abrirMenu() {
    if (!actual) return;
    const origen = actual.c;
    const otras = consolas.ordenadas().filter((x) => x !== origen);
    const eqs = equipos().filter((q) => q.miembros.some((x) => x !== origen));
    const r = boton.getBoundingClientRect();
    cerrarMenu();
    menu = h('div', { class: 'flotante menu-reenvio', role: 'menu', 'aria-label': S.reenvio.boton },
      ...(otras.length ? otras.map((x) => h('button', { class: 'fila', role: 'menuitem', 'data-estado': x.estado, on: { click: () => enviarA([x]) } },
        fichaAgente(x.agente, 20), h('span', { class: 'txt' }, h('b', {}, '@' + x.nombre), h('small', {}, x.agente.nombre)), h('span', { class: 'mini-estado' }, h('i'), ESTADOS[x.estado])))
        : [h('p', { class: 'menu-vacio' }, S.reenvio.ninguna)]),
      ...eqs.map((q) => h('button', { class: 'fila', role: 'menuitem', on: { click: () => enviarA(q.miembros.filter((x) => x !== origen)) } },
        h('span', { class: 'ficha-eq' }, icono('equipo', 13)), h('span', { class: 'txt' }, h('b', {}, '@' + q.nombre), h('small', {}, S.orden.equipoDe(q.miembros.length))), h('span', { class: 'mini-estado' }, S.reenvio.equipo))));
    document.body.append(menu);
    const w = menu.offsetWidth, hh = menu.offsetHeight;
    menu.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
    menu.style.top = Math.max(8, r.bottom + hh + 8 > innerHeight ? r.top - hh - 6 : r.bottom + 6) + 'px';
  }
  return { cambio, ocultar, abrirMenu, get visible() { return !!boton; }, get menuAbierto() { return !!menu; }, get actual() { return actual; } };
}
