// Radio: one tray with everything the agents ask or wait for. S / N answer a permission, 1-9 pick an option of a question,
// R writes an answer, Enter opens the terminal; nothing here needs the terminal open. The list and the answers are in radio-core.js.
import { h } from './dom.js';
import { icono } from './iconos.js';
import { S, duracion } from './strings.js';
import { bolaAgente } from './color-agente.js';
import { pedidos, respuesta, teclaRadio, crearEnviados } from './radio-core.js';

// fuentes() → { consolas, externas } in the shape radio-core takes; enviar(item, pasos) writes to the terminal; abrir(item) jumps to it.
export function crearRadio({ fuentes, enviar, abrir, avisar = () => {} }) {
  const R = S.radio, enviados = crearEnviados();
  let items = [], sel = '', reloj = 0, cierre = 0, escribiendo = false;
  const lista = h('div', { class: 'radio-lista', role: 'listbox', 'aria-label': R.titulo });
  const detalle = h('div', { class: 'radio-detalle' });
  const cuenta = h('span', { class: 'radio-cuenta' });
  const pie = h('div', { class: 'radio-pie' });
  const el = h('section', { class: 'radio vidrio-panel', hidden: true, role: 'dialog', 'aria-label': R.titulo, tabindex: '-1' },
    h('header', { class: 'radio-cab' }, h('h2', {}, R.titulo), cuenta, h('span', { class: 'hueco' }),
      h('button', { class: 'b-icono', type: 'button', title: R.cerrar, 'aria-label': R.cerrar, on: { click: () => cerrar() } }, icono('cerrar', 16))),
    h('div', { class: 'radio-cuerpo' }, lista, detalle), pie);
  document.body.append(el);

  const actual = () => items.find((i) => i.clave === sel) || null;
  const tecla = (k, txt, fn, cls = '') => h('button', { class: 'radio-boton ' + cls, type: 'button', on: { click: fn } }, h('kbd', {}, k), h('span', {}, txt));

  function pintar() {
    const antes = actual() ? items.indexOf(actual()) : 0;
    items = pedidos(fuentes());
    enviados.limpiar(new Set(items.map((i) => i.clave)));
    if (!actual()) { sel = items.length ? items[Math.min(antes, items.length - 1)].clave : ''; escribiendo = false; }
    cuenta.textContent = items.length ? R.esperando(items.length) : '';
    el.classList.toggle('vacia', !items.length);
    if (!items.length) {
      lista.replaceChildren(); detalle.replaceChildren(h('div', { class: 'radio-nadie' }, icono('check', 22), h('b', {}, R.nadie), h('small', {}, R.nadieSub)));
      pie.replaceChildren(h('kbd', {}, 'Esc'), h('span', {}, R.pie.cerrar));
      return;
    }
    const ahora = Date.now();
    lista.replaceChildren(...items.map((i) => h('button', { class: 'radio-fila' + (i.clave === sel ? ' sel' : '') + (enviados.enviado(i) ? ' enviada' : ''), type: 'button', role: 'option', 'aria-selected': String(i.clave === sel), 'data-clave': i.clave,
      on: { click: () => { sel = i.clave; escribiendo = false; pintar(); el.focus(); } } },
      bolaAgente(i.color), h('span', { class: 'radio-quien' }, h('b', {}, i.nombre), h('small', {}, enviados.enviado(i) ? R.enviada : i.tipo === 'pregunta' ? R.pregunta : R.permiso)),
      h('time', { class: 'radio-hace' }, i.desde ? duracion(ahora - i.desde) : ''))));
    pintarDetalle();
    const i = actual(), ops = i && i.opciones.length;
    pie.replaceChildren(h('kbd', {}, 'J'), h('kbd', {}, 'K'), h('span', {}, R.pie.mover),
      ...(i && i.puede && i.tipo === 'permiso' ? [h('kbd', {}, 'S'), h('span', {}, R.pie.si), h('kbd', {}, 'N'), h('span', {}, R.pie.no)] : []),
      ...(ops ? [h('kbd', {}, `1-${i.opciones.length}`), h('span', {}, R.pie.opcion)] : []),
      ...(i && i.puede ? [h('kbd', {}, 'R'), h('span', {}, R.pie.escribir)] : []),
      h('kbd', {}, 'Enter'), h('span', {}, R.pie.abrir), h('kbd', {}, 'Esc'), h('span', {}, R.pie.cerrar));
  }

  function pintarDetalle() {
    const i = actual(); if (!i) return;
    // while you write an answer the detail is left alone (the field keeps its text and its cursor)
    if (escribiendo && detalle.dataset.clave === i.clave && detalle.querySelector('.radio-campo')) return;
    detalle.dataset.clave = i.clave;
    const ya = enviados.enviado(i);
    const cuerpo = [
      h('div', { class: 'radio-de' }, bolaAgente(i.color), h('b', {}, i.nombre), h('small', {}, [i.agente, i.proyecto].filter(Boolean).join(' · '))),
      h('div', { class: 'radio-tipo ' + i.tipo }, i.tipo === 'pregunta' ? R.pidePregunta : R.pidePermiso),
      i.texto ? h('p', { class: 'radio-texto' }, i.texto) : '',
      i.detalle ? h('pre', { class: 'radio-codigo' }, i.detalle) : '',
      i.opciones.length ? h('ol', { class: 'radio-ops' }, i.opciones.map((o) => h('li', {}, h('b', {}, o.texto), o.nota ? h('small', {}, ' — ' + o.nota) : ''))) : '',
      i.masPreguntas ? h('small', { class: 'radio-nota' }, R.masPreguntas(i.masPreguntas)) : '',
      i.lineas.length ? h('pre', { class: 'radio-codigo terminal', 'aria-label': R.ultimasLineas }, i.lineas.join('\n')) : '',
    ];
    let acciones;
    if (ya) acciones = [h('span', { class: 'radio-nota' }, R.enviadaLarga), tecla('Enter', R.abrir, () => hacer({ accion: 'abrir' }))];
    else if (!i.puede) acciones = [h('span', { class: 'radio-nota' }, R.soloLectura), tecla('Enter', R.abrir, () => hacer({ accion: 'abrir' }), 'principal')];
    else if (escribiendo) {
      const campo = h('input', { class: 'radio-campo', type: 'text', placeholder: i.conEsc ? R.campoEsc : R.campo, spellcheck: 'false', 'aria-label': R.escribir });
      campo.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') { e.preventDefault(); escribiendo = false; pintar(); el.focus(); }
        else if (e.key === 'Enter') { e.preventDefault(); if (campo.value.trim()) hacer({ accion: 'texto', valor: campo.value }); }
      });
      acciones = [campo, tecla('Enter', R.enviar, () => { if (campo.value.trim()) hacer({ accion: 'texto', valor: campo.value }); }, 'principal')];
      setTimeout(() => campo.focus(), 0);
    } else {
      acciones = [
        ...(i.tipo === 'permiso' ? [tecla('S', R.si, () => hacer({ accion: 'si' }), 'principal'), tecla('N', R.no, () => hacer({ accion: 'no' }))] : []),
        ...i.opciones.map((o) => tecla(o.tecla, o.texto, () => hacer({ accion: 'opcion', valor: o.tecla }))),
        tecla('R', R.escribir, () => hacer({ accion: 'escribir' })), tecla('Enter', R.abrir, () => hacer({ accion: 'abrir' })),
      ];
    }
    detalle.replaceChildren(...cuerpo, h('div', { class: 'radio-acciones' }, ...acciones));
  }

  async function hacer(a) {
    const i = actual();
    if (a.accion === 'cerrar') return cerrar();
    if (a.accion === 'bajar' || a.accion === 'subir') {
      if (!items.length) return;
      const k = Math.max(0, items.indexOf(i)), n = (k + (a.accion === 'bajar' ? 1 : -1) + items.length) % items.length;
      sel = items[n].clave; escribiendo = false; pintar(); const f = lista.querySelector('.sel'); if (f) f.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (!i) return;
    if (a.accion === 'abrir') { cerrar(); abrir(i); return; }
    if (a.accion === 'escribir') { escribiendo = true; pintar(); return; }
    if (enviados.enviado(i)) return;   // one answer per request: a second S must never land on the next prompt
    const pasos = respuesta(i, a.accion, a.valor);
    if (!pasos) return;
    enviados.marcar(i); escribiendo = false;
    const sig = items[items.indexOf(i) + 1] || items[items.indexOf(i) - 1];   // go on with the next one
    pintar();
    let ok = false;
    try { ok = await enviar(i, pasos); } catch (e) { console.error('radio', e); }
    if (!ok) avisar(R.fallo(i.nombre), 'mal');
    if (sig) sel = sig.clave;
    pintar(); el.focus();
  }

  el.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.target.closest && e.target.closest('.radio-campo')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter' && e.target.closest && e.target.closest('button')) return;   // Enter on a button presses that button
    const a = teclaRadio(actual(), e.key);
    if (a) { e.preventDefault(); hacer(a); }
  });

  function refrescar() {
    if (el.hidden) return;
    const habia = items.length;
    pintar();
    // answered the last one: say so for a moment and get out of the way
    if (habia && !items.length && !cierre) cierre = setTimeout(() => { cierre = 0; if (!pedidos(fuentes()).length) cerrar(); else pintar(); }, 1400);
  }
  let antesFoco = null;
  function abrirRadio() {
    if (!el.hidden) return;
    antesFoco = document.activeElement;
    el.hidden = false; escribiendo = false; pintar(); el.focus();
    reloj = setInterval(refrescar, 700);
  }
  function cerrar() {
    if (el.hidden) return;
    el.hidden = true; clearInterval(reloj); clearTimeout(cierre); cierre = 0; escribiendo = false;
    if (antesFoco && antesFoco.isConnected && antesFoco !== document.body) { try { antesFoco.focus(); } catch { /* gone */ } } else document.body.focus();
    antesFoco = null;
  }
  return {
    el, abrir: abrirRadio, cerrar, alternar: () => (el.hidden ? abrirRadio() : cerrar()), refrescar,
    get abierto() { return !el.hidden; }, items: () => pedidos(fuentes()), hacer, elegir: (clave) => { sel = clave; pintar(); },
  };
}
