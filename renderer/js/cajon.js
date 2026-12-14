// Widgets drawer: an arrow on the right edge opens a catalog of the cards you can put on the board (notes, checklist, Now playing, clock…).
// Each row adds one in a free spot near the center and closes the drawer. Esc or a click outside closes it too.
// Customize mode (abrir({ editar: true })): the drawer stays open next to the edit screen and each row toggles "on the left toolbar":
// a click pins/unpins it, and a row can be dragged onto the left toolbar to drop it at that place.
import { h } from './dom.js';
import { icono } from './iconos.js';
import { S } from './strings.js';
import { ICONO } from './widgets.js';

export function crearCajon({ agregar, enRiel = () => false, alternarRiel = () => {} }) {
  const C = S.cajon;
  const filas = [
    // Checklist: added only (not a left toolbar tool, so it is left out of Customize). Now playing can be pinned like any widget.
    { sec: C.herramientas, items: [['nota', 'nota', () => agregar('nota')], ['lista', 'lista', () => agregar('lista'), true], ['musica', 'musica', () => agregar('musica')]] },
    { sec: C.trabajo, items: [['vista', 'globo', () => agregar('vista')], ...['agentes', 'git', 'foco', 'cuenta'].map((c) => [c, ICONO[c], () => agregar(c)])] },
    { sec: C.relojes, items: ['reloj', 'temporizador', 'calendario', 'sistema', 'red'].map((c) => [c, ICONO[c], () => agregar(c)]) },
  ];
  const tab = h('button', { id: 'b-widgets', class: 'cajon-tab', type: 'button', title: C.titulo, 'aria-label': C.titulo, 'aria-expanded': 'false' }, icono('derecha', 16));
  let panel = null, editar = false;
  const fuera = (e) => { if (panel && !editar && !panel.contains(e.target) && !tab.contains(e.target)) cerrar(); };
  const tecla = (e) => { if (e.key === 'Escape' && panel && !editar) { e.preventDefault(); e.stopPropagation(); cerrar(); } };
  function cerrar() { if (!panel) return; panel.remove(); panel = null; editar = false; tab.classList.remove('abierto'); tab.setAttribute('aria-expanded', 'false'); removeEventListener('pointerdown', fuera, true); removeEventListener('keydown', tecla, true); }

  // Drag a row onto the left toolbar: a ghost follows the pointer, a line shows where it lands; released elsewhere = nothing happens.
  function arrastrarFila(e, id, ic, fila) {
    if (e.button !== 0) return;
    const x0 = e.clientX, y0 = e.clientY;
    let fantasma = null, guia = null, antes = undefined;
    const riel = document.querySelector('nav.riel');
    const sobreRiel = (ev) => { if (!riel) return false; const r = riel.getBoundingClientRect(); return ev.clientX >= r.left - 24 && ev.clientX <= r.right + 24 && ev.clientY >= r.top - 24 && ev.clientY <= r.bottom + 24; };
    const mover = (ev) => {
      if (!fantasma) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
        fantasma = h('div', { class: 'cajon-fantasma' }, icono(ic, 16), C.nombres[id]);
        guia = h('i', { class: 'cajon-guia', hidden: true }); document.body.append(fantasma, guia); fila.classList.add('arrastrando');
      }
      fantasma.style.left = ev.clientX + 12 + 'px'; fantasma.style.top = ev.clientY + 12 + 'px';
      const en = sobreRiel(ev); riel.classList.toggle('soltar-aqui', en); guia.hidden = !en; antes = undefined;
      if (!en) return;
      // the first visible tool of the rail whose middle is below the pointer: the widget goes right before it
      const tools = [...riel.querySelectorAll(':scope > button')].filter((b) => !b.classList.contains('bloque-oculto') && b.id !== 'b-pincel');
      const sig = tools.find((b) => { const r = b.getBoundingClientRect(); return r.top + r.height / 2 > ev.clientY; });
      const rr = riel.getBoundingClientRect(), ref = sig ? sig.getBoundingClientRect() : (tools.length ? tools[tools.length - 1].getBoundingClientRect() : rr);
      Object.assign(guia.style, { left: rr.left + 6 + 'px', width: rr.width - 12 + 'px', top: (sig ? ref.top - 3 : ref.bottom + 1) + 'px' });
      antes = sig ? (sig.id.startsWith('bw-') ? 'w-' + sig.id.slice(3) : sig.id === 'b-ayuda' ? 'atajos' : sig.id.replace(/^b-/, '')) : null;
    };
    const soltar = (ev) => {
      removeEventListener('pointermove', mover, true); removeEventListener('pointerup', soltar, true); removeEventListener('pointercancel', soltar, true);
      if (!fantasma) return;
      fantasma.remove(); guia.remove(); fila.classList.remove('arrastrando'); if (riel) riel.classList.remove('soltar-aqui');
      fila.dataset.recienArrastrada = '1';   // the click that follows a drag must not toggle the row
      if (ev.type === 'pointerup' && antes !== undefined) alternarRiel(id, true, antes);
    };
    addEventListener('pointermove', mover, true); addEventListener('pointerup', soltar, true); addEventListener('pointercancel', soltar, true);
  }

  function filaDe([id, ic, fn]) {
    if (!editar) return h('button', { class: 'cajon-fila', type: 'button', on: { click: () => { cerrar(); fn(); } } },
      h('span', { class: 'cajon-ico' }, icono(ic, 18)), h('span', { class: 'txt' }, h('b', {}, C.nombres[id]), h('small', {}, C.desc[id])), h('span', { class: 'cajon-mas' }, icono('mas', 14)));
    const on = enRiel(id);
    const f = h('button', { class: 'cajon-fila editar' + (on ? ' en-riel' : ''), type: 'button', 'aria-pressed': String(on), title: on ? C.quitarRiel(C.nombres[id]) : C.ponerRiel(C.nombres[id]),
      on: { click: () => { if (f.dataset.recienArrastrada) { delete f.dataset.recienArrastrada; return; } alternarRiel(id, !on); }, pointerdown: (e) => arrastrarFila(e, id, ic, f) } },
      h('span', { class: 'cajon-ico' }, icono(ic, 18)), h('span', { class: 'txt' }, h('b', {}, C.nombres[id]), h('small', {}, C.desc[id])),
      h('span', { class: 'cajon-riel' }, icono(on ? 'check' : 'mas', 12), on ? C.enRiel : C.alRiel));
    return f;
  }
  function pintar() {
    if (!panel) return;
    const foco = document.activeElement && panel.contains(document.activeElement) ? [...panel.querySelectorAll('button')].indexOf(document.activeElement) : -1;
    panel.replaceChildren(h('div', { class: 'cajon-titulo' }, C.titulo, h('small', {}, editar ? C.ayudaEditar : C.ayuda)),
      ...filas.flatMap((g) => [h('div', { class: 'titulo-sec' }, g.sec), ...g.items.filter((i) => !(editar && i[3])).map(filaDe)]));
    if (foco >= 0) { const b = panel.querySelectorAll('button')[foco]; if (b) b.focus({ preventScroll: true }); }
  }
  function abrir(op = {}) {
    if (panel) cerrar();
    editar = !!op.editar;
    panel = h('aside', { class: 'cajon' + (editar ? ' modo-editar-cajon' : ''), role: editar ? 'region' : 'dialog', 'aria-label': C.titulo });
    pintar();
    document.body.append(panel); tab.classList.add('abierto'); tab.setAttribute('aria-expanded', 'true');
    addEventListener('pointerdown', fuera, true); addEventListener('keydown', tecla, true);
    if (!editar) { const b = panel.querySelector('button'); if (b) b.focus({ preventScroll: true }); }
  }
  tab.addEventListener('click', () => (panel && !editar ? cerrar() : abrir()));
  document.body.append(tab);
  return { abrir, cerrar, repintar: pintar, get abierto() { return !!panel; } };
}
