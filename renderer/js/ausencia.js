// "While you were away": when you come back to Paddock after a few minutes, a small floating card says, one line per agent, what
// happened meanwhile (finished, waits for you, failed, stuck, sub-agents done). Not modal: Esc or × closes it, and it goes away by
// itself after a while untouched. A click on a line jumps to that card. It only listens: it reads the consoles and the outside cards
// once a second (like the "needs you" strip) and records the state changes; nothing else changes.
import { h } from './dom.js';
import { icono, fichaAgente } from './iconos.js';
import { S } from './strings.js';
import { crearRegistro, crearAusencia, tiempoFuera, AUTOCIERRE_MS } from './ausencia-core.js';
import { estadoTarjeta, esAgente } from './externas-core.js';

export function crearAusenciaUi({ consolas, externas, alIr, minimo, autocierre = AUTOCIERRE_MS }) {
  const registro = crearRegistro(), ausencia = crearAusencia(minimo);
  let por = new Map();   // line id → card (rebuilt on every read)
  let el = null, reloj = 0;

  // The agents as plain items for the registry (consoles and outside Claude sessions).
  function leer() {
    por = new Map();
    const items = [];
    for (const c of consolas.ordenadas()) {
      por.set('c' + c.id, c);
      items.push({ id: 'c' + c.id, nombre: c.nombre, estado: c.estado, atascado: !!c.atascada, pregunta: '', subs: [] });
    }
    for (const c of externas.tarjetas().filter(esAgente)) {
      por.set('e' + c.id, c);
      const p = c.vista && c.vista.pedido;
      const pregunta = p ? (p.tipo === 'pregunta' ? ((p.preguntas || [])[0] || {}).pregunta : p.texto) || '' : '';
      items.push({ id: 'e' + c.id, nombre: c.nombre, estado: estadoTarjeta(c, c.fin), atascado: c.atascado === true && !c.fin, pregunta: String(pregunta || c.espera || '').trim(),
        subs: (c.subagentes || []).map((x) => ({ id: x.id, fin: !!x.fin })) });
    }
    return items;
  }
  function observar() { try { registro.observar(leer()); } catch {} }

  function cerrar() {
    if (!el) return;
    clearTimeout(reloj); reloj = 0;
    removeEventListener('keydown', tecla, true);
    const e = el; el = null; e.classList.add('saliendo'); setTimeout(() => e.remove(), 160);
  }
  function tecla(e) {
    if (e.key !== 'Escape' || e.defaultPrevented || (e.target && e.target.closest && e.target.closest('.xterm, input, textarea'))) return;
    e.preventDefault(); e.stopPropagation(); cerrar();
  }
  const armar = () => { clearTimeout(reloj); reloj = setTimeout(cerrar, autocierre); };   // 20 s without touching it

  function texto(l) {
    const s = l.subs ? S.ausencia.subs(l.subs) : '';
    if (l.tipo === 'necesita') return l.pregunta ? S.ausencia.esperaPregunta(l.pregunta) : S.ausencia.espera;
    if (l.tipo === 'termino') return S.ausencia.termino + (s ? ` · ${s}` : '');
    if (l.tipo === 'subs') return s;
    return l.tipo === 'error' ? S.ausencia.error : S.ausencia.atasco;
  }

  function mostrar(lineas, ms) {
    cerrar();
    el = h('aside', { class: 'ausencia', role: 'status', 'aria-label': S.ausencia.aria },
      h('header', {}, h('b', {}, S.ausencia.titulo(tiempoFuera(ms))), h('span', { class: 'hueco' }),
        h('button', { class: 'b-icono', type: 'button', title: S.ausencia.cerrar, 'aria-label': S.ausencia.cerrar, on: { click: () => cerrar() } }, icono('cerrar', 14))),
      h('div', { class: 'au-lista' }, ...lineas.map((l) => {
        const c = por.get(l.id);
        return h('button', { class: 'au-fila ' + l.tipo, type: 'button', title: S.ausencia.ir(l.nombre), on: { click: () => { if (c) alIr(c); cerrar(); } } },
          c && c.agente ? fichaAgente(c.agente, 16) : '', h('b', {}, l.nombre), h('span', { class: 'au-txt' }, texto(l)));
      })));
    el.addEventListener('pointerenter', () => clearTimeout(reloj));
    el.addEventListener('pointerleave', armar);
    el.addEventListener('focusin', () => clearTimeout(reloj));
    el.addEventListener('focusout', armar);
    document.body.append(el);
    addEventListener('keydown', tecla, true);
    armar();
  }

  function volver() {
    const r = ausencia.volver();
    observar();
    if (!r) return;
    const actual = new Map(leer().map((i) => [i.id, { estado: i.estado, atascado: i.atascado }]));
    const lineas = registro.resumir(r.desde, actual).filter((l) => por.has(l.id));
    registro.olvidarHasta(Date.now());
    if (lineas.length) mostrar(lineas, r.ms);
  }
  // Focus can pass to an iframe or a webview of the board: then the document still has focus, you did not leave.
  const salir = () => setTimeout(() => { if (!document.hasFocus() || document.hidden) ausencia.salir(); }, 60);
  const alVolver = () => { if (!document.hidden) volver(); };
  addEventListener('blur', salir);
  addEventListener('focus', alVolver);
  document.addEventListener('visibilitychange', () => { if (document.hidden) ausencia.salir(); else volver(); });
  const id = setInterval(observar, 1000);   // also while hidden: the changes of the time away are the point
  observar();

  return { cerrar, abierta: () => !!el, destruir: () => { clearInterval(id); cerrar(); removeEventListener('blur', salir); removeEventListener('focus', alVolver); } };
}
