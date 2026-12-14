// Prompt queues (UI side): the "Queue · n" badge in the header of a console or outside card, and the "Prompt queue…" dialog.
// The engine is in filas-core.js; the page ticks it every second. A target is { tipo: 'consola'|'externa', id }.
import { h, cadaSiVisible } from './dom.js';
import { S } from './strings.js';
import { icono } from './iconos.js';
import { crearFilas as crearMotorFilas, MAX_TEXTO } from './filas-core.js';
import { puedeRecibir } from './externas-core.js';

export function crearFilasUi({ consolas, externas, loopDe = () => null, avisar, notificar, alCambiar }) {
  const enVuelo = new Set();   // outside deliveries still travelling through the paddock-run socket
  const ext = () => externas();
  const tarjeta = (d) => (d.tipo === 'consola' ? consolas.porId(d.id) : ext() ? ext().porId(d.id) : null);
  const nombreDe = (d) => { const c = tarjeta(d); return c ? c.nombre : '?'; };
  const clave = (d) => `${d.tipo}:${d.id}`;
  const esperaLoop = (d) => { const c = d.tipo === 'consola' ? tarjeta(d) : null; const l = c ? loopDe(c) : null; return !!(l && l.estado === 'activo'); };

  const motor = crearMotorFilas({
    io: {
      estado: (d) => {
        const c = tarjeta(d);
        if (!c) return null;
        return d.tipo === 'externa' ? (c.fin ? 'detenida' : c.estado) : c.estado;
      },
      ocupada: (d) => {
        const c = tarjeta(d);
        if (!c) return true;
        if (d.tipo === 'externa') return !!c.enCola || enVuelo.has(clave(d));
        return c.cola.cantidad > 0 || !!c.congelada || !!c.briefing || esperaLoop(d);
      },
      enviar: (d, texto) => {
        const c = tarjeta(d);
        if (!c) return 'rechazada';
        if (d.tipo === 'consola') return consolas.enviar(c, texto);
        if (!puedeRecibir(c)) return 'rechazada';
        // Outside cards answer asynchronously: count it as sent now; if it fails, the prompt goes back to the head and the queue pauses.
        enVuelo.add(clave(d));
        ext().enviar(c, texto).then((r) => { if (r !== 'enviada' && r !== 'en cola') motor.fallo(d, texto); }, () => motor.fallo(d, texto)).finally(() => enVuelo.delete(clave(d)));
        return 'enviada';
      },
    },
    alCambiar: () => { pintarInsignias(); alCambiar(); refrescarDialogo(); },
    alEvento: (ev) => {
      const n = nombreDe(ev.destino);
      if (ev.tipo === 'rechazada') { avisar(S.filas.rechazada(n), 'mal'); notificar(S.filas.titulo, S.filas.rechazada(n)); }
      else if (ev.tipo === 'enviada') avisar(S.filas.enviada(n), '', 2000);
    },
  });
  setInterval(() => motor.tick(), 1000);   // the queue engine keeps running with the window hidden; only the badges wait for it to be seen
  cadaSiVisible(1000, pintarInsignias);

  // ---------- header badge ----------
  const estadoDe = (q, d) => (q.pausada ? 'pausada' : esperaLoop(d) ? 'espera' : 'activa');
  function pintarUna(c, d, anclar) {
    const q = motor.de(d), est = q ? estadoDe(q, d) : '';
    const firma = q ? JSON.stringify([q.items.length, est]) : '';
    if (c.filaFirma === firma && (!q || c.filaEl)) return;
    c.filaFirma = firma;
    if (c.filaEl) { c.filaEl.remove(); c.filaEl = null; }
    if (!q) return;
    const txt = est === 'pausada' ? S.filas.badgePausada(q.items.length) : est === 'espera' ? S.filas.badgeEspera(q.items.length) : S.filas.badge(q.items.length);
    const pausada = est === 'pausada';
    c.filaEl = h('span', { class: 'insignia-cab fila' + (est === 'activa' ? '' : ' pausado'), title: S.filas.badgeTitulo(q.items.length, S.filas.estado[est]), role: 'button', tabindex: '0',
      on: { click: (e) => { e.stopPropagation(); dialogo(d); }, keydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); dialogo(d); } } } },
      icono('lista', 12), h('span', { class: 'ib-t' }, txt),
      h('button', { class: 'ib-b', title: pausada ? S.filas.reanudar : S.filas.pausar, 'aria-label': pausada ? S.filas.reanudar : S.filas.pausar, on: { click: (e) => { e.stopPropagation(); motor.pausar(d, !pausada); } } }, icono(pausada ? 'play' : 'pausa', 12)));
    anclar(c, c.filaEl);
  }
  function pintarInsignias() {
    for (const c of consolas.lista()) pintarUna(c, { tipo: 'consola', id: c.id }, (x, el) => x.insignias.prepend(el));
    if (!ext()) return;
    for (const c of ext().tarjetas()) {
      if (c.tipo) continue;
      pintarUna(c, { tipo: 'externa', id: c.id }, (x, el) => { const hueco = x.cab.querySelector('.hueco'); x.cab.insertBefore(el, hueco); });
    }
  }

  // ---------- dialog ----------
  let abierto = null;   // { d, fin, pintar }
  function refrescarDialogo() { if (abierto) abierto.pintar(); }
  function dialogo(d) {
    if (abierto) return;
    const c = tarjeta(d);
    if (!c) { avisar(S.filas.sinDestino, 'mal'); return; }
    if (d.tipo === 'externa' && !puedeRecibir(c)) { avisar(S.filas.sinRecibir(c.nombre), 'mal'); return; }
    const previo = document.activeElement;
    const lista = h('div', { class: 'fila-lista', role: 'list' });
    const ta = h('textarea', { class: 'campo-t4 area', rows: '3', spellcheck: 'false', placeholder: S.filas.nuevoPh, maxlength: String(MAX_TEXTO), 'aria-label': S.filas.nuevo });
    const error = h('p', { class: 'loop-error', role: 'alert' });
    const estadoEl = h('small', { class: 'campo-ayuda' });
    const bAdd = h('button', { class: 'boton prim' }, S.filas.agregar);
    const bPausa = h('button', { class: 'boton' }), bYa = h('button', { class: 'boton' }, S.filas.enviarYa), bCerrar = h('button', { class: 'boton' }, S.filas.cerrar);
    const ib = (ic, titulo, fn, dis = false, extra = '') => h('button', { class: 'ib-b fila-b ' + extra, title: titulo, 'aria-label': titulo, disabled: dis, on: { click: fn } }, icono(ic, 14));
    function pintar() {
      const q = motor.de(d), n = q ? q.items.length : 0;
      lista.replaceChildren(...(n ? q.items.map((it, i) => h('div', { class: 'fila-item', role: 'listitem' },
        h('span', { class: 'fila-n' }, String(i + 1)), h('span', { class: 'fila-t', title: it.texto }, it.texto),
        ib('abajo', S.filas.subir, () => motor.mover(it.id, -1), i === 0, 'sube'),
        ib('abajo', S.filas.bajar, () => motor.mover(it.id, 1), i === n - 1), ib('basura', S.filas.borrar, () => motor.quitar(it.id)))) : [h('p', { class: 'fila-vacia' }, S.filas.vacia)]));
      const est = q ? estadoDe(q, d) : 'activa';
      estadoEl.textContent = q ? S.filas.estado[est] : '';
      bPausa.textContent = q && q.pausada ? S.filas.reanudar : S.filas.pausar;
      bPausa.disabled = !q; bYa.disabled = !n;
    }
    function agregar() {
      try { motor.agregar(d, ta.value); } catch (e) { error.textContent = e.message; ta.focus(); return; }
      if (d.tipo === 'externa') ext().fijar(c);   // a card with a queue is pinned: it stays when its session ends
      ta.value = ''; error.textContent = ''; ta.focus();
    }
    const caja = h('div', { class: 'dialogo loop fila', role: 'dialog', 'aria-modal': 'true', 'aria-label': S.filas.dialogoAria },
      h('b', {}, `${S.filas.titulo} · ${c.nombre}`), h('p', { class: 'campo-ayuda' }, S.filas.ayuda),
      lista, h('label', { class: 'loop-etq' }, S.filas.nuevo), ta, error, estadoEl,
      h('div', { class: 'acciones' }, bPausa, bYa, bCerrar, bAdd));
    const velo = h('div', { class: 'velo-dialogo' }, caja);
    const fin = () => {
      removeEventListener('keydown', tecla, true); abierto = null;
      velo.classList.add('saliendo'); setTimeout(() => velo.remove(), 140);
      if (previo && previo.focus) previo.focus();
    };
    const tecla = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fin(); }
      else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target === ta) { e.preventDefault(); e.stopPropagation(); agregar(); }
    };
    ta.addEventListener('keydown', (k) => k.stopPropagation());
    bAdd.addEventListener('click', agregar); bCerrar.addEventListener('click', fin);
    bPausa.addEventListener('click', () => { const q = motor.de(d); if (q) motor.pausar(d, !q.pausada); });
    bYa.addEventListener('click', () => { motor.enviarYa(d); });
    velo.addEventListener('pointerdown', (e) => { if (e.target === velo) fin(); });
    addEventListener('keydown', tecla, true);
    abierto = { d, fin, pintar };
    document.body.append(velo); pintar(); ta.focus();
  }

  return {
    motor, dialogo, pintarInsignias, get dialogoAbierto() { return !!abierto; },
    cantidad: (d) => motor.cantidad(d),
    serializar: () => motor.serializar(),
    restaurar: (lista) => { motor.restaurar(lista); return motor.lista().length; },
    olvidar: (d) => motor.olvidar(d),
  };
}
