// "⋯" menu of a console header: Hand off to…, Loop…, Connect… (orchestrators). "Hand off to…" opens the destination picker
// in the same floating menu: other consoles first, then a new console of each installed agent.
import { h } from './dom.js';
import { S } from './strings.js';
import { ESTADOS } from './estados.js';
import { icono, fichaAgente } from './iconos.js';

export function crearMenuCab({ consolas, agentes, alTraspasar, alLoop, alFila = () => {}, filaDe = () => 0, alConectar, alDiagrama = () => {}, alDiagramaAgente = () => {}, alDiff = () => {}, loopDe = () => null }) {
  let el = null;

  function cerrar() {
    if (!el) return;
    const e = el; el = null; e.remove();
    removeEventListener('pointerdown', fuera, true); removeEventListener('keydown', tecla, true);
  }
  const fuera = (e) => { if (el && !el.contains(e.target)) cerrar(); };
  const tecla = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(); } };
  const item = (txt, ic, fn, sub = '') => h('button', { class: 'fila', role: 'menuitem', on: { click: fn } }, icono(ic, 14), h('span', { class: 'txt' }, h('b', {}, txt), sub ? h('small', {}, sub) : ''));

  function posicionar(ancla) {
    const r = ancla.getBoundingClientRect(), w = el.offsetWidth, hh = el.offsetHeight;
    el.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
    el.style.top = Math.max(8, Math.min(innerHeight - hh - 8, r.bottom + 6)) + 'px';
  }

  function raiz(c) {
    const l = loopDe(c);
    return [
      item(S.menuCab.traspasar, 'traspaso', () => destinos(c)),
      item(l ? S.menuCab.loopEditar(l.vueltas, l.tope) : S.menuCab.loop, 'bucle', () => { cerrar(); alLoop(c); }),
      item(S.filas.menu, 'lista', () => { cerrar(); alFila(c); }, S.filas.menuSub(filaDe(c))),
      item(S.menuCab.diagrama, 'diagrama', () => { cerrar(); alDiagrama(c); }),
      item(S.menuCab.diagramaAgente, 'diagrama', () => { cerrar(); alDiagramaAgente(c); }),
      c.git && c.git.worktree ? item(S.diff.revisar, 'rama', () => { cerrar(); alDiff(c); }) : '',
      c.orq ? item(S.menuCab.conectar, 'conectar', () => { cerrar(); alConectar(c); }) : '',
    ];
  }
  function destinos(origen) {
    const otras = consolas.ordenadas().filter((x) => x !== origen);
    const nuevas = agentes().filter((a) => a.instalado);
    el.replaceChildren(
      h('div', { class: 'titulo-sec' }, h('button', { class: 'atras', title: S.dialogo.atras, 'aria-label': S.dialogo.atras, on: { click: () => { el.replaceChildren(...raiz(origen).filter(Boolean)); el.classList.remove('destinos'); posicionar(el.__ancla); } } }, icono('derecha', 12)), S.traspaso.titulo),
      h('div', { class: 'titulo-sec sub' }, S.traspaso.consolaExistente),
      ...(otras.length ? otras.map((x) => h('button', { class: 'fila', role: 'menuitem', 'data-estado': x.estado, on: { click: () => { cerrar(); alTraspasar(origen, { consola: x }); } } },
        fichaAgente(x.agente, 20), h('span', { class: 'txt' }, h('b', {}, x.nombre), h('small', {}, x.agente.nombre + (x.rol ? ` · ${x.rol}` : ''))),
        h('span', { class: 'mini-estado' }, h('i'), ESTADOS[x.estado]))) : [h('p', { class: 'menu-vacio' }, S.traspaso.ninguna)]),
      h('div', { class: 'titulo-sec sub' }, S.traspaso.consolaNueva),
      ...nuevas.map((a) => h('button', { class: 'fila', role: 'menuitem', on: { click: () => { cerrar(); alTraspasar(origen, { agente: a }); } } },
        fichaAgente(a, 20), h('span', { class: 'txt' }, h('b', {}, a.nombre), h('small', {}, S.traspaso.consolaNueva)))));
    el.classList.add('destinos');
    posicionar(el.__ancla);
  }

  function abrir(c, ancla) {
    cerrar();
    el = h('div', { class: 'flotante menu-cab', role: 'menu', 'aria-label': S.menuCab.boton }, ...raiz(c));
    el.__ancla = ancla;
    document.body.append(el); posicionar(ancla);
    addEventListener('pointerdown', fuera, true); addEventListener('keydown', tecla, true);
  }
  return { abrir, cerrar, abrirDestinos: (c, ancla) => { abrir(c, ancla); destinos(c); }, get abierto() { return !!el; } };
}
