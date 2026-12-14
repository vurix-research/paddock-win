// Board center: the Obsidian cloud (each dot is a real note), its label, and the tag with the note's name
// under the pointer, and the empty state when no vault is picked yet.
import { crearNube } from './nube.js';
import { NUBE } from './geometria.js';
import { h } from './dom.js';
import { icono } from './iconos.js';
import { S } from './strings.js';

export function crearObsidian({ lienzo, mundo, tablero, tip, quieto, alElegir, alNota = () => {}, fuente = () => 'carpeta', alAjustes = () => {} }) {
  let nube = null, cerebro = null;
  try { nube = crearNube({ lienzo, quieto }); } catch (e) { console.warn('No WebGL for the cloud:', e); lienzo.hidden = true; }

  const cuenta = h('span', { class: 'cuenta' });
  const rotulo = h('div', { class: 'rotulo-nube', style: { transform: `translate(-50%, ${NUBE.h / 2 + 34}px)` } }, h('span', { class: 'marca' }, S.obsidian.marca), h('span', { class: 'sep' }, '·'), cuenta);
  const titulo = h('b', {}), texto = h('p', {});
  const vacio = h('div', { class: 'vacio-boveda' },
    h('div', { class: 'ilustra' }, icono('nube', 28)), titulo, texto,
    h('button', { class: 'boton prim', on: { click: () => (fuente() === 'notion' ? alAjustes() : alElegir()) } }, icono('carpeta', 14), h('span', { class: 'b-txt' }, S.obsidian.elegirCarpeta)));
  mundo.prepend(rotulo, vacio);

  function poner(datos) {
    cerebro = datos && datos.notas ? datos : null;
    const n = cerebro ? cerebro.notas.length : 0;
    if (nube) nube.poner(cerebro);
    cuenta.textContent = `${n} ${S.obsidian.nota(n)}`;
    rotulo.dataset.notas = String(n);
    rotulo.hidden = true;   // the cloud says nothing under it (the count stays in data-notas for the checks)
    vacio.hidden = !!n;
    const notion = fuente() === 'notion';
    vacio.querySelector('.b-txt').textContent = notion ? S.obsidian.abrirAjustes : S.obsidian.elegirCarpeta;
    if (notion) { titulo.textContent = S.obsidian.notionTitulo; texto.textContent = S.obsidian.notionTexto; }
    else if (!datos) { titulo.textContent = S.obsidian.elegirTitulo; texto.textContent = S.obsidian.elegirTexto; }
    else { titulo.textContent = S.obsidian.vacioTitulo; texto.textContent = S.obsidian.vacioTexto(datos.nombre); }
  }

  // Tag: shown only while the pointer is over the board background.
  let espera = 0;
  tablero.addEventListener('pointermove', (e) => {
    if (nube && e.pointerType !== 'touch') { const r = lienzo.getBoundingClientRect(); nube.puntero(e.clientX - r.left, e.clientY - r.top); }
    if (!nube || !cerebro || e.pointerType === 'touch' || tablero.classList.contains('paneando')) return void (tip.hidden = true);
    if (e.target !== tablero && e.target !== mundo && !e.target.closest('#cables')) return void (tip.hidden = true);
    cancelAnimationFrame(espera);
    espera = requestAnimationFrame(() => {
      const r = lienzo.getBoundingClientRect(), i = nube.notaEn(e.clientX - r.left, e.clientY - r.top);
      if (i == null) { tip.hidden = true; return; }
      const n = cerebro.notas[i];
      tip.replaceChildren(h('b', {}, n.t), n.c ? h('span', {}, n.c) : '');
      tip.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 14}px)`; tip.hidden = false;
    });
  });
  tablero.addEventListener('pointerleave', () => { tip.hidden = true; if (nube) nube.puntero(null); });

  // A click (not a drag) on a dot opens its note card.
  let abajo = null;
  tablero.addEventListener('pointerdown', (e) => {
    abajo = e.button === 0 && !e.shiftKey && (e.target === tablero || e.target === mundo || e.target.closest('#cables')) ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
  }, true);
  tablero.addEventListener('pointerup', (e) => {
    const a = abajo; abajo = null;
    if (!a || !nube || !cerebro || Math.hypot(e.clientX - a.x, e.clientY - a.y) > 5 || performance.now() - a.t > 700) return;
    const r = lienzo.getBoundingClientRect(), i = nube.notaEn(e.clientX - r.left, e.clientY - r.top);
    nube.pulso();
    if (i != null && cerebro.notas[i] && cerebro.notas[i].r) alNota(cerebro.notas[i], { x: e.clientX, y: e.clientY });
  });

  const porTitulo = () => { const m = new Map(); (cerebro ? cerebro.notas : []).forEach((n, i) => { const k = String(n.t).toLowerCase(); if (!m.has(k)) m.set(k, []); m.get(k).push(i); }); return m; };
  let indiceTitulos = null; const _poner = poner;
  return { poner: (d) => { indiceTitulos = null; _poner(d); }, buscar: (titulo) => { if (!indiceTitulos) indiceTitulos = porTitulo(); return indiceTitulos.get(String(titulo).toLowerCase()) || []; }, encender: (s) => nube && nube.encender(s), mundoDe: (i) => (nube ? nube.mundoDe(i) : null), ponerVista: (ox, oy, z) => nube && nube.ponerVista(ox, oy, z), get notas() { return cerebro ? cerebro.notas.length : 0; }, posicionDe: (i) => (nube ? nube.posicionDe(i) : null), nota: (i) => (cerebro ? cerebro.notas[i] : null) };
}
