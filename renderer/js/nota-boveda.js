// Click on a dot of the cloud: a small card with the title of the note and a preview of it (simple markdown),
// with "Open in Obsidian" and "Push to @console…". The text only goes to a console when the user pushes it.
import { h } from './dom.js';
import { S } from './strings.js';
import { icono } from './iconos.js';
import { pintarMd } from './md.js';

export function crearNotaBoveda({ elegirConsola, consolas, avisar, notasApp = () => 'obsidian' }) {
  let el = null, actual = null;
  function cerrar() {
    if (!el) return;
    el.remove(); el = null; actual = null;
    removeEventListener('pointerdown', fuera, true); removeEventListener('keydown', tecla, true);
  }
  const fuera = (e) => { if (el && !el.contains(e.target)) cerrar(); };
  const tecla = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(); } };

  async function abrir(nota, punto) {
    cerrar();
    const N = S.nota_boveda, vista = h('div', { class: 'nb-vista' }, h('p', { class: 'menu-vacio' }, '…'));
    actual = { nota, texto: '' };
    const empujar = h('button', { class: 'boton chico', 'data-accion': 'empujar', on: { click: async () => {
      if (!actual || !actual.texto.trim()) return avisar(S.memoria.vacio, 'mal');
      const texto = actual.texto, t = actual.nota.t, c = await elegirConsola(empujar, S.memoria.empujarTitulo);
      if (!c) return;
      const r = consolas.enviar(c, S.memoria.orden(`${t}\n${texto}`));
      avisar(r === 'rechazada' ? S.nodos.rechazada(c.nombre) : S.memoria.enviada(c.nombre), r === 'rechazada' ? 'mal' : '');
    } } }, icono('enviar', 13), N.empujar);
    const abrirObs = h('button', { class: 'boton chico prim', 'data-accion': 'obsidian', on: { click: () => window.paddock.boveda.abrir(nota.r).catch((e) => avisar(String(e && e.message || e), 'mal')) } }, icono('nube', 13), S.abrirCon(notasApp()));
    el = h('div', { class: 'flotante nota-boveda', role: 'dialog', 'aria-label': nota.t },
      h('header', {}, h('div', { class: 'nb-t' }, h('b', {}, nota.t), nota.c ? h('small', {}, nota.c) : ''),
        h('button', { class: 'b-icono', title: N.cerrar, 'aria-label': N.cerrar, on: { click: cerrar } }, icono('cerrar', 14))),
      vista, h('div', { class: 'nb-acc' }, abrirObs, empujar));
    document.body.append(el);
    const w = el.offsetWidth, hh = el.offsetHeight;
    el.style.left = Math.max(8, Math.min(innerWidth - w - 80, punto.x + 14)) + 'px';
    el.style.top = Math.max(60, Math.min(innerHeight - hh - 80, punto.y - 20)) + 'px';
    addEventListener('pointerdown', fuera, true); addEventListener('keydown', tecla, true);
    try {
      const r = await window.paddock.boveda.nota(nota.r);
      if (!el || !actual || actual.nota !== nota) return;
      actual.texto = r.texto;
      vista.replaceChildren(r.texto.trim() ? pintarMd(r.texto) : h('p', { class: 'menu-vacio' }, N.vacia));
    } catch { if (el) vista.replaceChildren(h('p', { class: 'menu-vacio' }, N.error)); }
  }
  return { abrir, cerrar, get abierta() { return !!el; }, get actual() { return actual ? actual.nota : null; } };
}
