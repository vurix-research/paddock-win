// Workspace tabs in the top bar: switch, create (+), rename (double-click), close (x) and reorder by dragging.
// Each tab shows its console counter and an amber dot when any of its consoles needs you.
import { h } from './dom.js';
import { icono } from './iconos.js';
import { S } from './strings.js';

export function crearPestanas({ contenedor, espacios, alActivar, alCrear, alCerrar, alRenombrar, alReordenar }) {
  let firma = '', editando = false, arrastrando = false;
  const botonMas = h('button', { class: 'b-icono', id: 'b-mas', title: S.espacios.nuevo, 'aria-label': S.espacios.nuevo, on: { click: () => alCrear() } }, icono('mas', 14));
  contenedor.setAttribute('role', 'tablist'); contenedor.setAttribute('aria-label', S.espacios.espaciosAria);

  function editar(tab, e) {
    if (editando) return;
    editando = true;
    const nombreEl = tab.querySelector('.p-nombre');
    const inp = h('input', { class: 'nombre-edit p-edit', value: e.nombre, maxlength: '24', spellcheck: 'false', 'aria-label': S.espacios.nombreAria });
    nombreEl.replaceWith(inp); inp.focus(); inp.select();
    let listo = false;
    const fin = (guardar) => {
      if (listo) return; listo = true; editando = false;
      if (guardar && inp.value.trim()) alRenombrar(e.id, inp.value);
      firma = ''; refrescar(ultimosConteos);
    };
    inp.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') fin(true); else if (ev.key === 'Escape') fin(false); });
    inp.addEventListener('blur', () => fin(true));
    inp.addEventListener('pointerdown', (ev) => ev.stopPropagation());
  }

  // Drag to reorder: the tab follows the pointer; on release it lands where its center is.
  function arrastrar(tab, e, ev) {
    if (ev.button !== 0 || ev.target.closest('button, input') || editando) return;
    const x0 = ev.clientX, otras = [...contenedor.querySelectorAll('.pestana')].filter((t) => t !== tab);
    const centros = otras.map((t) => { const r = t.getBoundingClientRect(); return r.left + r.width / 2; });
    const r0 = tab.getBoundingClientRect(), c0 = r0.left + r0.width / 2;
    let movio = false;
    const mover = (m) => {
      const dx = m.clientX - x0;
      if (!movio && Math.abs(dx) < 5) return;
      movio = true; arrastrando = true; tab.classList.add('arrastrada'); tab.style.transform = `translateX(${dx}px)`;
    };
    const soltar = (u) => {
      removeEventListener('pointermove', mover); removeEventListener('pointerup', soltar); removeEventListener('pointercancel', soltar);
      tab.classList.remove('arrastrada'); tab.style.transform = '';
      if (movio) {
        const centro = c0 + (u.clientX - x0);
        alReordenar(e.id, centros.filter((c) => c < centro).length);
        setTimeout(() => { arrastrando = false; }, 0);
      }
    };
    addEventListener('pointermove', mover); addEventListener('pointerup', soltar); addEventListener('pointercancel', soltar);
  }

  let ultimosConteos = new Map();
  // conteos: Map(id → { n, necesita }). The tabs are rebuilt only when the structure changes.
  function refrescar(conteos) {
    ultimosConteos = conteos || new Map();
    const nueva = espacios.lista.map((e) => `${e.id}:${e.nombre}`).join('|') + '#' + espacios.activo;
    if (nueva !== firma && !editando) {
      firma = nueva;
      const solo = espacios.lista.length < 2;
      contenedor.replaceChildren(...espacios.lista.map((e) => {
        const tab = h('div', { class: 'pestana' + (e.id === espacios.activo ? ' activa' : ''), role: 'tab', 'aria-selected': String(e.id === espacios.activo), 'data-id': String(e.id), title: S.espacios.renombrar },
          h('span', { class: 'p-nombre' }, e.nombre), h('span', { class: 'contador', hidden: true }), h('i', { class: 'p-necesita', hidden: true, title: S.espacios.necesitaPunto }),
          solo ? '' : h('button', { class: 'p-x', title: S.espacios.cerrarEspacio, 'aria-label': `${S.espacios.cerrarEspacio}: ${e.nombre}`, on: { click: (ev) => { ev.stopPropagation(); alCerrar(e.id); } } }, icono('cerrar', 10)));
        tab.addEventListener('click', () => { if (!arrastrando && e.id !== espacios.activo) alActivar(e.id); });
        tab.addEventListener('dblclick', (ev) => { if (!ev.target.closest('button')) editar(tab, e); });
        tab.addEventListener('pointerdown', (ev) => arrastrar(tab, e, ev));
        return tab;
      }), botonMas);
    }
    for (const tab of contenedor.querySelectorAll('.pestana')) {
      const c = ultimosConteos.get(Number(tab.dataset.id)) || { n: 0, necesita: 0 };
      const cont = tab.querySelector('.contador'), punto = tab.querySelector('.p-necesita');
      cont.hidden = !c.n; cont.textContent = c.n; cont.title = S.espacios.consolas(c.n);
      punto.hidden = !c.necesita;
    }
  }
  return { refrescar, get editando() { return editando; } };
}
