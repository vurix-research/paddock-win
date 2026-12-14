// Own confirmation dialog (not the system confirm()): title, text and two buttons. Enter confirms, Esc cancels.
import { h } from './dom.js';
import { S } from './strings.js';

// Open dialogs, the newest last: only the newest one answers keys (two stacked dialogs must not both take one Enter).
const pila = [];
const arriba = (t) => pila[pila.length - 1] === t;
const soltar = (t) => { const i = pila.indexOf(t); if (i >= 0) pila.splice(i, 1); };

export function confirmar({ titulo, texto, si = S.dialogo.aceptar, no = S.dialogo.cancelar, peligro = false }) {
  return new Promise((ok) => {
    const previo = document.activeElement;
    const bSi = h('button', { class: 'boton ' + (peligro ? 'peligro' : 'prim') }, si);
    const bNo = h('button', { class: 'boton' }, no);
    const caja = h('div', { class: 'dialogo', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': titulo },
      h('b', {}, titulo), texto ? h('p', {}, texto) : '', h('div', { class: 'acciones' }, bNo, bSi));
    const velo = h('div', { class: 'velo-dialogo' }, caja);
    const fin = (r) => { removeEventListener('keydown', tecla, true); soltar(tecla); velo.classList.add('saliendo'); setTimeout(() => velo.remove(), 140); if (previo && previo.focus) previo.focus(); ok(r); };
    const tecla = (e) => {
      if (!arriba(tecla)) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fin(false); }
      else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); fin(document.activeElement !== bNo); }
      else if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === bSi ? bNo : bSi).focus(); }
    };
    bSi.addEventListener('click', () => fin(true)); bNo.addEventListener('click', () => fin(false));
    velo.addEventListener('pointerdown', (e) => { if (e.target === velo) fin(false); });
    pila.push(tecla); addEventListener('keydown', tecla, true);
    document.body.append(velo); bSi.focus();
  });
}

// Confirmation when pasting several lines: short preview and a "don't ask again" checkbox.
// Returns { ok, noPreguntar }.
export function confirmarPegado({ texto, lineas }) {
  return new Promise((listo) => {
    const todas = String(texto).replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
    const vista = todas.slice(0, 6).map((l) => (l.length > 90 ? l.slice(0, 89) + '…' : l));
    const casilla = h('input', { type: 'checkbox', id: 'no-preguntar-pegado' });
    const bSi = h('button', { class: 'boton prim' }, S.dialogo.pegar);
    const bNo = h('button', { class: 'boton' }, S.dialogo.cancelar);
    const caja = h('div', { class: 'dialogo pegado', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': S.dialogo.pegarTitulo(lineas) },
      h('b', {}, S.dialogo.pegarTitulo(lineas)),
      h('pre', { class: 'vista-pegado' }, vista.join('\n') + (todas.length > 6 ? '\n' + S.dialogo.masLineas(todas.length - 6) : '')),
      h('label', { class: 'no-preguntar', for: 'no-preguntar-pegado' }, casilla, S.dialogo.noPreguntar),
      h('div', { class: 'acciones' }, bNo, bSi));
    const velo = h('div', { class: 'velo-dialogo' }, caja);
    const fin = (ok) => { removeEventListener('keydown', tecla, true); soltar(tecla); velo.classList.add('saliendo'); setTimeout(() => velo.remove(), 140); listo({ ok, noPreguntar: casilla.checked }); };
    const tecla = (e) => {
      if (!arriba(tecla)) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fin(false); }
      else if (e.key === 'Enter' && document.activeElement !== casilla) { e.preventDefault(); e.stopPropagation(); fin(document.activeElement !== bNo); }
      else if (e.key === 'Tab') { e.preventDefault(); const o = [bSi, bNo, casilla]; o[(o.indexOf(document.activeElement) + 1) % o.length].focus(); }
    };
    bSi.addEventListener('click', () => fin(true)); bNo.addEventListener('click', () => fin(false));
    velo.addEventListener('pointerdown', (e) => { if (e.target === velo) fin(false); });
    pila.push(tecla); addEventListener('keydown', tecla, true);
    document.body.append(velo); bSi.focus();
  });
}

// A small form in the same dialog: campos = [{ id, etq, tipo = 'text', valor, ph, max }]. Enter saves, Esc cancels.
// Resolves to { id: value } (trimmed strings) or null when cancelled. `validar(r)` may return an error text to keep it open.
export function pedir({ titulo, campos, si = S.dialogo.aceptar, no = S.dialogo.cancelar, validar = () => '' }) {
  return new Promise((ok) => {
    const previo = document.activeElement;
    const ins = campos.map((c) => h('input', { class: 'campo-t4', type: c.tipo || 'text', value: c.valor || '', placeholder: c.ph || '', maxlength: c.max || 200, 'aria-label': c.etq, spellcheck: 'false' }));
    const error = h('p', { class: 'dialogo-error', role: 'alert', hidden: true });
    const bSi = h('button', { class: 'boton prim' }, si), bNo = h('button', { class: 'boton' }, no);
    const caja = h('div', { class: 'dialogo pedir', role: 'dialog', 'aria-modal': 'true', 'aria-label': titulo }, h('b', {}, titulo),
      ...campos.map((c, i) => h('label', { class: 'dialogo-campo' }, campos.length > 1 ? h('span', {}, c.etq) : '', ins[i])), error, h('div', { class: 'acciones' }, bNo, bSi));
    const velo = h('div', { class: 'velo-dialogo' }, caja);
    const valores = () => Object.fromEntries(campos.map((c, i) => [c.id, ins[i].value.trim()]));
    const fin = (r) => { removeEventListener('keydown', tecla, true); soltar(tecla); velo.classList.add('saliendo'); setTimeout(() => velo.remove(), 140); if (previo && previo.focus) previo.focus({ preventScroll: true }); ok(r); };
    const aceptar = () => { const r = valores(), e = validar(r); if (e) { error.textContent = e; error.hidden = false; return; } fin(r); };
    const tecla = (e) => {
      if (!arriba(tecla)) return;
      e.stopPropagation();   // typing here never reaches the board shortcuts
      if (e.key === 'Escape') { e.preventDefault(); fin(null); }
      else if (e.key === 'Enter') { e.preventDefault(); if (document.activeElement === bNo) fin(null); else aceptar(); }
      else if (e.key === 'Tab') { e.preventDefault(); const o = [...ins, bNo, bSi], k = o.indexOf(document.activeElement); o[(k + (e.shiftKey ? -1 : 1) + o.length) % o.length].focus(); }
    };
    bSi.addEventListener('click', aceptar); bNo.addEventListener('click', () => fin(null));
    velo.addEventListener('pointerdown', (e) => { if (e.target === velo) fin(null); });
    pila.push(tecla); addEventListener('keydown', tecla, true);
    document.body.append(velo); ins[0].focus(); ins[0].select();
  });
}
