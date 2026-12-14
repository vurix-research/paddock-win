// Guided tour: a few steps that light up a real part of the screen (the rest goes dark) with a short card next to it.
// Steps whose block is hidden (Customize) or missing are skipped. Esc / Skip ends it; ← → and Enter move. Shown after the
// welcome, and again from Shortcuts › Guide › Take the tour.
import { h } from './dom.js';
import { S } from './strings.js';

// Where the card goes next to a target rect in a view: the side with the most room. Pure, for the tests.
export function ladoTarjeta(r, v, tw, th, gap = 14) {
  const espacio = { derecha: v.w - (r.l + r.w), izquierda: r.l, abajo: v.h - (r.t + r.h), arriba: r.t };
  const lado = Object.entries(espacio).filter(([k, e]) => e >= (k === 'derecha' || k === 'izquierda' ? tw : th) + gap * 2).sort((a, b) => b[1] - a[1])[0]?.[0] || 'abajo';
  const cx = r.l + r.w / 2 - tw / 2, cy = r.t + r.h / 2 - th / 2;
  const pos = { derecha: { l: r.l + r.w + gap, t: cy }, izquierda: { l: r.l - tw - gap, t: cy }, abajo: { l: cx, t: r.t + r.h + gap }, arriba: { l: cx, t: r.t - th - gap } }[lado];
  return { lado, l: Math.round(Math.min(Math.max(12, pos.l), v.w - tw - 12)), t: Math.round(Math.min(Math.max(12, pos.t), v.h - th - 12)) };
}

export function crearRecorrido({ pasos = () => S.recorrido.pasos } = {}) {
  let capa = null, i = 0, lista = [];
  const visible = (sel) => { const e = document.querySelector(sel); if (!e || e.closest('.bloque-oculto') || e.hidden) return null; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? r : null; };
  function dibujar() {
    const p = lista[i], r = visible(p.sel); if (!r) { siguiente(); return; }
    const pad = 6, hueco = { l: r.left - pad, t: r.top - pad, w: r.width + pad * 2, h: r.height + pad * 2 };
    const ultimo = i === lista.length - 1;
    const tarjeta = h('div', { class: 'tour-tarjeta', role: 'dialog', 'aria-modal': 'true', 'aria-label': p.titulo },
      h('small', { class: 'tour-paso' }, S.recorrido.paso(i + 1, lista.length)), h('b', {}, p.titulo), h('p', {}, p.texto),
      h('div', { class: 'acciones' }, h('button', { class: 'boton fantasma chico', type: 'button', on: { click: cerrar } }, S.recorrido.saltar), h('span', { class: 'hueco' }),
        i ? h('button', { class: 'boton chico', type: 'button', on: { click: atras } }, S.recorrido.atras) : '',
        h('button', { class: 'boton chico prim', type: 'button', id: 'tour-sig', on: { click: siguiente } }, ultimo ? S.recorrido.listo : S.recorrido.siguiente)));
    const foco = h('div', { class: 'tour-foco', style: { left: hueco.l + 'px', top: hueco.t + 'px', width: hueco.w + 'px', height: hueco.h + 'px' } });
    capa.replaceChildren(foco, tarjeta);
    const pos = ladoTarjeta(hueco, { w: innerWidth, h: innerHeight }, tarjeta.offsetWidth, tarjeta.offsetHeight);
    tarjeta.style.left = pos.l + 'px'; tarjeta.style.top = pos.t + 'px'; tarjeta.dataset.lado = pos.lado;
    tarjeta.querySelector('#tour-sig').focus({ preventScroll: true });
  }
  // Back goes to the previous step that is still on screen (a block can hide while the tour is open).
  function atras() { let j = i - 1; while (j >= 0 && !visible(lista[j].sel)) j--; if (j >= 0) { i = j; dibujar(); } }
  function siguiente() { if (i >= lista.length - 1) { cerrar(); return; } i++; dibujar(); }
  const tecla = (e) => {
    if (!capa) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); siguiente(); }
    else if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); e.stopPropagation(); atras(); }
    else if (e.key === 'Tab') { e.preventDefault(); const bs = [...capa.querySelectorAll('button')], k = bs.indexOf(document.activeElement); bs[(k + (e.shiftKey ? -1 : 1) + bs.length) % bs.length].focus(); }
  };
  const repintar = () => { if (capa) dibujar(); };
  function abrir() {
    cerrar();
    lista = pasos().filter((p) => visible(p.sel)); i = 0;
    if (!lista.length) return false;
    capa = h('div', { class: 'tour-capa', on: { pointerdown: (e) => { if (e.target === capa) e.stopPropagation(); } } });
    document.body.append(capa); addEventListener('keydown', tecla, true); addEventListener('resize', repintar);
    dibujar();
    return true;
  }
  function cerrar() {
    if (!capa) return;
    const c = capa; capa = null; removeEventListener('keydown', tecla, true); removeEventListener('resize', repintar);
    c.classList.add('saliendo'); setTimeout(() => c.remove(), 160);
  }
  return { abrir, cerrar, get abierto() { return !!capa; } };
}
