// Settings › General › "Notice on your phone": off by default. ntfy needs only a topic; the Discord webhook and the Telegram token are
// stored encrypted by the main process and can never be read back from here (the page only knows whether one is stored).
import { h } from './dom.js';
import { icono } from './iconos.js';
import { S } from './strings.js';

let est = { seguro: true, discord: false, telegram: false }, pedido = false;
const leer = async () => { const antes = JSON.stringify(est); try { est = await window.paddock.celular.estado(); } catch { /* keep the last one */ } return JSON.stringify(est) !== antes; };
// A random topic nobody can guess: whoever knows the topic can read the notices.
export const temaNuevo = () => 'paddock-' + [...crypto.getRandomValues(new Uint8Array(12))].map((b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 31]).join('');

// ui = { seccion, fila, interruptor, campoTexto, boton } of panel.js; guardar(cambios) saves and redraws; rearmar() only redraws.
export function seccionCelular({ a, ui, guardar, rearmar }) {
  const C = S.celular, v = a.avisoCelular || {}, { seccion, fila, interruptor, campoTexto, boton } = ui;
  if (!window.paddock.celular) return '';
  if (!pedido) { pedido = true; leer().then((cambio) => { if (cambio) rearmar(); }); }
  const cambiar = (parcial) => guardar({ avisoCelular: { ...v, ...parcial } });
  const filas = [fila(C.activar, C.activarAyuda, interruptor(!!v.activo, (on) => cambiar({ activo: on, ...(on && v.canal === 'ntfy' && !v.ntfyTema ? { ntfyTema: temaNuevo() } : {}) }), C.activar))];
  if (v.activo) {
    filas.push(fila(C.canal, C.canalAyuda, h('div', { class: 'segmentado', role: 'group', 'aria-label': C.canal },
      [['ntfy', 'ntfy'], ['discord', 'Discord'], ['telegram', 'Telegram']].map(([id, t]) => h('button', { class: v.canal === id ? 'on' : '', 'aria-pressed': String(v.canal === id), 'data-canal': id, on: { click: () => cambiar({ canal: id }) } }, t)))));
    const secreto = (cual, etiqueta, ayuda, placeholder) => {
      if (est[cual]) return fila(etiqueta, ayuda, h('div', { class: 'clave-puesta' }, h('span', { class: 'ok' }, icono('check', 13), C.guardado), boton(C.quitar, async () => { await window.paddock.celular.borrarSecreto(cual); await leer(); rearmar(); }, 'fantasma')));
      if (!est.seguro) return fila(etiqueta, ayuda, h('small', { class: 'error' }, C.sinAlmacen));
      const campo = h('input', { type: 'password', class: 'mono aj-campo', placeholder, 'aria-label': etiqueta, autocomplete: 'off', spellcheck: 'false', maxlength: '300' });
      const error = h('small', { class: 'error' });
      const guardarSecreto = async () => { error.textContent = ''; try { await window.paddock.celular.guardarSecreto(cual, campo.value.trim()); campo.value = ''; await leer(); rearmar(); } catch (e) { error.textContent = String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); } };
      campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); guardarSecreto(); } });
      return fila(etiqueta, ayuda, h('div', { class: 'clave-nueva' }, campo, boton(C.guardar, guardarSecreto, 'prim')), error);
    };
    if (v.canal === 'ntfy') {
      filas.push(fila(C.ntfyTema, C.ntfyTemaAyuda, campoTexto(v.ntfyTema || '', (t) => cambiar({ ntfyTema: t.trim() }), 'paddock-…', 64), boton(C.ntfyNuevo, () => cambiar({ ntfyTema: temaNuevo() }), 'fantasma')));
      filas.push(fila(C.ntfyServidor, C.ntfyServidorAyuda, campoTexto(v.ntfyServidor || '', (t) => cambiar({ ntfyServidor: t.trim() }), 'https://ntfy.sh', 200)));
    } else if (v.canal === 'discord') filas.push(secreto('discord', C.discord, C.discordAyuda, 'https://discord.com/api/webhooks/…'));
    else {
      filas.push(secreto('telegram', C.telegram, C.telegramAyuda, '123456789:AA…'));
      filas.push(fila(C.telegramChat, C.telegramChatAyuda, campoTexto(v.telegramChat || '', (t) => cambiar({ telegramChat: t.trim() }), '123456789', 42)));
    }
    const ev = v.eventos || {};
    filas.push(fila(C.eventos, C.eventosAyuda, h('div', { class: 'aj-chips cel-eventos' },
      ['necesita', 'error', 'listo', 'combustible'].map((id) => h('button', { class: 'aj-chip' + (ev[id] ? ' on' : ''), 'aria-pressed': String(!!ev[id]), 'data-evento': id, on: { click: () => cambiar({ eventos: { ...ev, [id]: !ev[id] } }) } }, C.evento[id])))));
    filas.push(fila(C.lejos, C.lejosAyuda, h('select', { class: 'aj-campo', 'aria-label': C.lejos, on: { change: (e) => { const n = Number(e.target.value); cambiar(n ? { soloLejos: true, lejosMin: n } : { soloLejos: false }); } } },
      [0, 1, 2, 5, 10, 30].map((n) => h('option', { value: String(n), selected: (v.soloLejos === false ? 0 : v.lejosMin || 2) === n }, n ? C.lejosMin(n) : C.lejosSiempre)))));
    const s = v.silencio || { activo: true, desde: '23:00', hasta: '08:00' };
    const hora = (k) => { const i = h('input', { type: 'time', class: 'mono aj-campo cel-hora', value: s[k], 'aria-label': C.silencioHora[k], disabled: !s.activo }); i.addEventListener('change', () => { if (i.value) cambiar({ silencio: { ...s, [k]: i.value } }); }); return i; };
    filas.push(fila(C.silencio, C.silencioAyuda, h('div', { class: 'cel-silencio' }, hora('desde'), h('span', {}, '–'), hora('hasta'), interruptor(!!s.activo, (on) => cambiar({ silencio: { ...s, activo: on } }), C.silencio))));
    filas.push(fila(C.detalle, C.detalleAyuda, interruptor(!!v.detalle, (on) => cambiar({ detalle: on }), C.detalle)));
    const resultado = h('small', { class: 'cel-resultado', role: 'status' });
    const probar = async (e) => {
      const b = e.currentTarget; b.disabled = true; resultado.className = 'cel-resultado'; resultado.textContent = C.probando;
      let r; try { r = await window.paddock.celular.probar(); } catch { r = { ok: false, error: C.probarFallo }; }
      b.disabled = false; resultado.classList.add(r && r.ok ? 'ok' : 'error'); resultado.textContent = r && r.ok ? C.probarOk : (r && r.error) || C.probarFallo;
    };
    filas.push(fila(C.probar, C.probarAyuda, boton(C.probarBoton, probar, ''), resultado));
  }
  return seccion(C.titulo, ...filas);
}
