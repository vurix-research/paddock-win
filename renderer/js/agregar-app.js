// "Add an app": a small searchable picker with every app installed on the computer, plus the user's own command or a website.
// Used by the + at the end of the dock (the app goes to the dock) and by Left rail › App › "Other app…" (it goes on the board).
import { h } from './dom.js';
import { icono } from './iconos.js';
import { S } from './strings.js';
import { monograma } from './apps-core.js';

let abierto = null;
const iconos = new Map();   // desktop id → data URL | null

export function abrirAgregarApp({ x, y, haciaArriba = false, bloque = false, avisar = () => {}, alAjustes = () => {} } = {}) {
  if (abierto) abierto();
  const buscar = h('input', { class: 'aa-buscar', type: 'search', placeholder: S.agregarApp.buscar, 'aria-label': S.agregarApp.buscar, spellcheck: 'false' });
  const lista = h('div', { class: 'aa-lista', role: 'listbox', 'aria-label': S.agregarApp.titulo });
  const pie = h('div', { class: 'aa-pie' },
    h('button', { class: 'boton chico', type: 'button', on: { click: () => formulario('comando') } }, icono('nuevaConsola', 13), S.agregarApp.comando),
    h('button', { class: 'boton chico', type: 'button', on: { click: () => formulario('web') } }, icono('globo', 13), S.agregarApp.web));
  const cuerpo = h('div', { class: 'aa-cuerpo' }, buscar, lista, pie);
  const el = h('div', { class: 'flotante agregar-app', role: 'dialog', 'aria-label': S.agregarApp.titulo },
    h('header', { class: 'aa-cab' }, h('b', {}, bloque ? S.agregarApp.tituloTablero : S.agregarApp.titulo), h('small', {}, bloque ? S.agregarApp.subTablero : S.agregarApp.sub)), cuerpo);
  let todas = [], filas = [], sel = 0;

  const listo = (r, nombre) => {
    if (!r || !r.ok) { if (!(r && r.cancelado)) avisar((r && r.error) || S.apps.fallo(), 'mal'); return false; }
    alAjustes(r.ajustes); avisar(bloque ? S.apps.enTablero(nombre) : S.agregarApp.agregada(nombre), '', 2500); cerrar(); return true;
  };
  async function elegir(a) {
    const r = await window.paddock.apps.agregar(a.id, bloque).catch((e) => ({ ok: false, error: String((e && e.message) || e) }));
    listo(r, a.nombre);
  }
  function pintar() {
    const q = buscar.value.trim().toLowerCase();
    const vis = todas.filter((a) => !q || a.nombre.toLowerCase().includes(q) || a.id.toLowerCase().includes(q)).slice(0, 80);
    sel = Math.min(sel, Math.max(0, vis.length - 1));
    filas = vis.map((a, i) => {
      const img = h('img', { class: 'aa-img', alt: '', draggable: 'false', hidden: true });
      const mono = h('span', { class: 'aa-mono', 'aria-hidden': 'true' }, monograma(a.nombre));
      const u = iconos.get(a.id);
      if (u) { img.src = u; img.hidden = false; mono.hidden = true; }
      else if (!iconos.has(a.id)) {
        iconos.set(a.id, null);
        window.paddock.apps.iconoInstalada(a.id).then((d) => { if (typeof d === 'string' && d.startsWith('data:image/')) { iconos.set(a.id, d); img.src = d; img.hidden = false; mono.hidden = true; } }).catch(() => {});
      }
      return h('button', { class: 'aa-fila' + (i === sel ? ' sel' : ''), type: 'button', role: 'option', 'aria-selected': String(i === sel), on: { click: () => elegir(a), pointermove: () => marcar(i) } }, h('span', { class: 'aa-cara' }, img, mono), h('span', { class: 'aa-nom' }, a.nombre));
    });
    lista.replaceChildren(...(filas.length ? filas : [h('p', { class: 'aa-vacio' }, todas.length ? S.agregarApp.nada : S.agregarApp.cargando)]));
  }
  function marcar(i) { sel = i; filas.forEach((f, k) => { f.classList.toggle('sel', k === i); f.setAttribute('aria-selected', String(k === i)); }); }
  buscar.addEventListener('input', () => { sel = 0; pintar(); });
  buscar.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (filas.length) { marcar((sel + (e.key === 'ArrowDown' ? 1 : -1) + filas.length) % filas.length); filas[sel].scrollIntoView({ block: 'nearest' }); } }
    else if (e.key === 'Enter') { e.preventDefault(); if (filas[sel]) filas[sel].click(); }
  });

  // Own command or website: a two-field form in the same popover.
  function formulario(tipo) {
    const nombre = h('input', { class: 'aa-campo', placeholder: S.agregarApp.nombre, 'aria-label': S.agregarApp.nombre, maxlength: '30', spellcheck: 'false' });
    const valor = h('input', { class: 'aa-campo', placeholder: tipo === 'web' ? 'https://…' : S.agregarApp.comandoEj, 'aria-label': tipo === 'web' ? S.agregarApp.web : S.agregarApp.comando, maxlength: '300', spellcheck: 'false' });
    const enviar = async () => {
      const r = await window.paddock.apps.agregarPropia({ nombre: nombre.value, ...(tipo === 'web' ? { url: valor.value } : { comando: valor.value }) }).catch((e) => ({ ok: false, error: String((e && e.message) || e) }));
      listo(r, nombre.value.trim());
    };
    const f = h('form', { class: 'aa-form', on: { submit: (e) => { e.preventDefault(); enviar(); } } },
      h('label', {}, h('span', {}, S.agregarApp.nombre), nombre), h('label', {}, h('span', {}, tipo === 'web' ? S.agregarApp.web : S.agregarApp.comando), valor),
      h('small', { class: 'aa-ayuda' }, tipo === 'web' ? S.agregarApp.webAyuda : S.agregarApp.comandoAyuda),
      h('div', { class: 'aa-acc' }, h('button', { class: 'boton chico', type: 'button', on: { click: () => { f.replaceWith(cuerpo); buscar.focus(); } } }, S.dialogo.cancelar), h('button', { class: 'boton chico prim', type: 'submit' }, S.agregarApp.agregar)));
    cuerpo.replaceWith(f); nombre.focus();
  }

  const fuera = (e) => { if (!el.contains(e.target)) cerrar(); };
  const tecla = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(); } };
  function cerrar() { el.remove(); removeEventListener('pointerdown', fuera, true); removeEventListener('keydown', tecla, true); if (abierto === cerrar) abierto = null; }
  document.body.append(el);
  const colocar = () => {
    el.style.left = Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, x - el.offsetWidth / 2)) + 'px';
    el.style.top = Math.max(8, Math.min(innerHeight - el.offsetHeight - 8, haciaArriba ? y - el.offsetHeight - 8 : y)) + 'px';
  };
  pintar(); colocar();
  addEventListener('pointerdown', fuera, true); addEventListener('keydown', tecla, true);
  abierto = cerrar;
  buscar.focus();
  window.paddock.apps.instaladas().then((l) => { todas = Array.isArray(l) ? l : []; pintar(); colocar(); }).catch(() => { todas = []; pintar(); });
  return { el, cerrar };
}
