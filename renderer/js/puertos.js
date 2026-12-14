// "Servers per agent": chips ":5173" in the header of a card for each port its agent listens on (max 3 + "+N"). A click opens a small
// menu: Open preview, Open in browser, Stop. Main sends { cardId: [{ puerto, pid, comando }] } (see main/puertos.js) and re-checks on Stop
// that the process belongs to that agent; this file only draws.
import { h } from './dom.js';
import { S } from './strings.js';

export const MAX_CHIPS = 3;
// Pure: what to draw for a list of servers → { chips: [port...], mas: n }
export const resumirPuertos = (lista, max = MAX_CHIPS) => { const l = Array.isArray(lista) ? lista : []; return { chips: l.slice(0, max), mas: Math.max(0, l.length - max) }; };

export function crearPuertosUi({ confirmar, avisar = () => {}, abrirVista = () => {}, mapa = {}, tarjetas = () => [] } = {}) {
  let actual = mapa, menu = null;
  // tarjetas() → [{ el, id, consola }]: the chips container of every card now on the board (read fresh: an outside card can change its id)

  function cerrarMenu() {
    if (!menu) return;
    const m = menu; menu = null; m.remove();
    removeEventListener('pointerdown', fuera, true); removeEventListener('keydown', tecla, true);
  }
  const fuera = (e) => { if (menu && !menu.contains(e.target)) cerrarMenu(); };
  const tecla = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrarMenu(); } };

  async function parar(id, s) {
    if (!(await confirmar({ titulo: S.puertos.pararTitulo(s.puerto), texto: S.puertos.pararTexto(s.comando || 'process', s.pid), si: S.puertos.parar, peligro: true }))) return;
    try {
      const r = await window.paddock.puertos.parar(id, s.pid, s.puerto);
      avisar(r && r.ok ? S.puertos.parado(s.puerto) : S.puertos.noParado, r && r.ok ? 'ok' : 'mal');
    } catch { avisar(S.puertos.noParado, 'mal'); }
  }

  function abrirMenu(ancla, id, consola, s) {
    cerrarMenu();
    const url = `http://localhost:${s.puerto}`;
    const fila = (txt, sub, fn, peligro = false) => h('button', { class: 'fila' + (peligro ? ' peligro' : ''), role: 'menuitem', on: { click: (e) => { e.stopPropagation(); cerrarMenu(); fn(); } } }, h('span', { class: 'txt' }, h('b', {}, txt), sub ? h('small', {}, sub) : ''));
    menu = h('div', { class: 'flotante menu-cab puertos-menu', role: 'menu', 'aria-label': S.puertos.menu(s.puerto) },
      h('div', { class: 'titulo-sec' }, `:${s.puerto}`, s.comando ? h('small', { class: 'pm-cmd' }, ` ${s.comando}`) : ''),
      fila(S.puertos.vista, url, () => abrirVista(consola, url)),
      fila(S.puertos.navegador, '', () => { window.paddock.vista.abrirFuera(url).catch(() => avisar(S.puertos.noAbrio, 'mal')); }),
      fila(S.puertos.parar, `pid ${s.pid}`, () => parar(id, s), true));
    menu.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.body.append(menu);
    const r = ancla.getBoundingClientRect(), w = menu.offsetWidth, hh = menu.offsetHeight;
    menu.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
    menu.style.top = Math.max(8, Math.min(innerHeight - hh - 8, r.bottom + 6)) + 'px';
    addEventListener('pointerdown', fuera, true); addEventListener('keydown', tecla, true);
  }

  // The container of a card header (a <span class="puertos-chips">): draws the chips for the card `id` (a console passes its own object as `consola`).
  function pintar(el, id, consola = null) {
    const lista = actual[String(id)] || [];
    const firma = JSON.stringify(lista);
    if (el.__firma === firma) return;
    el.__firma = firma;
    const { chips, mas } = resumirPuertos(lista);
    el.replaceChildren(...chips.map((s) => h('button', { class: 'puerto-chip', type: 'button', title: S.puertos.chipTitulo(s.puerto, s.comando), 'aria-label': S.puertos.chipTitulo(s.puerto, s.comando), 'aria-haspopup': 'menu',
      on: { pointerdown: (e) => e.stopPropagation(), click: (e) => { e.stopPropagation(); abrirMenu(e.currentTarget, String(id), consola, s); } } }, `:${s.puerto}`)),
      ...(mas ? [h('button', { class: 'puerto-chip mas', type: 'button', title: lista.slice(MAX_CHIPS).map((s) => `:${s.puerto}`).join(' '), 'aria-label': S.puertos.mas(mas),
        on: { pointerdown: (e) => e.stopPropagation(), click: (e) => { e.stopPropagation(); abrirMenu(e.currentTarget, String(id), consola, lista[MAX_CHIPS]); } } }, `+${mas}`)] : []));
    el.hidden = !lista.length;
  }
  function reaplicar() {
    for (const t of tarjetas()) if (t.el) pintar(t.el, t.id, t.consola || null);
    if (menu && !document.body.contains(menu)) menu = null;
  }
  function poner(m) { actual = m && typeof m === 'object' ? m : {}; reaplicar(); }
  return { pintar, poner, reaplicar, cerrar: cerrarMenu };
}
