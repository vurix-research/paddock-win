// Mission map: a right-hand panel listing every console of every workspace grouped by state
// (Needs you / Working / Ready / Stopped), with a text filter. Click a row to jump to that console.
import { h, base, corta, cadaSiVisible } from './dom.js';
import { icono, fichaAgente } from './iconos.js';
import { S, duracion } from './strings.js';
import { agruparMapa, agruparPorCarpeta, cuentaPorCarpeta, marcarSinVer, ultimaLinea } from './missionmap-core.js';
import { COLORES_EQUIPO } from './teams-core.js';
import { textoDisparador, textoVueltas } from './loops-core.js';

// What you asked: the last user prompt worth reading (skips short replies like "yes"), first line only.
export function pedidoDe(c) {
  const e = c && c.vista && c.vista.entradas;
  if (!e) return '';
  let corto = '';
  for (let i = e.length - 1; i >= 0; i--) {
    if (e[i].k !== 'u') continue;
    const t = String(e[i].t).split('\n').map((x) => x.trim()).filter(Boolean)[0] || '';
    if (t.length >= 20) return t;
    if (!corto) corto = t;
  }
  return corto;
}

// Last meaningful line: hook message first, then the end of the terminal.
function mensajeDe(c) {
  if (c.mensaje) return ultimaLinea(c.mensaje);
  if (c.ultimoMensaje) return ultimaLinea(c.ultimoMensaje);
  try {
    const b = c.t.term.buffer.active;
    for (let i = b.length - 1; i >= Math.max(0, b.length - 60); i--) { const t = b.getLine(i).translateToString(true).trim(); if (t) return t; }
  } catch {}
  return '';
}

export function crearMapa({ consolas, espacios, equipos, home, alIr, loops = null, externas = null, alOrdenar = null }) {
  let abierto = false, reloj = 0, filtro = '';
  let porCarpeta = false; try { porCarpeta = localStorage.getItem('paddock-mapa-carpeta') === '1'; } catch {}
  const previo = new Map(), sinVer = new Set();
  let porCarpetaN = new Map();
  const vista = h('button', { class: 'boton chico mapa-vista', on: { click: () => { porCarpeta = !porCarpeta; try { localStorage.setItem('paddock-mapa-carpeta', porCarpeta ? '1' : '0'); } catch {} pintarVista(); firma = ''; pintar(); } } });
  function pintarVista() { vista.textContent = porCarpeta ? S.mapa.porEstado : S.mapa.porCarpeta; vista.title = porCarpeta ? S.mapa.porEstadoTitulo : S.mapa.porCarpetaTitulo; }
  pintarVista();
  const campo = h('input', { class: 'mapa-filtro', type: 'search', placeholder: S.mapa.filtro, spellcheck: 'false', autocomplete: 'off', 'aria-label': S.mapa.filtroAria });
  const total = h('span', { class: 'guardado ver mapa-total' });
  const cuerpo = h('div', { class: 'mapa-cuerpo' });
  const el = h('aside', { class: 'mapa', role: 'dialog', 'aria-label': S.mapa.titulo, hidden: true },
    h('header', {}, h('b', {}, S.mapa.titulo), total, h('span', { class: 'hueco' }), vista,
      alOrdenar ? h('button', { class: 'boton chico mapa-ordenar', title: S.mapa.ordenarTitulo, on: { click: () => alOrdenar() } }, icono('presets', 13), S.mapa.ordenar) : '',
      h('button', { class: 'b-icono', title: S.mapa.cerrar, 'aria-label': S.mapa.cerrar, on: { click: () => cerrar() } }, icono('cerrar', 15))),
    h('div', { class: 'mapa-buscar' }, campo), cuerpo);
  document.body.append(el);

  // Items for the core grouping function (also used by the tests through __paddock). The "needs you" strip reads the same
  // list every second, without the last message (`mensajes: false`), which is the only costly part.
  function items({ mensajes = true } = {}) {
    const eqPorId = new Map(espacios.todosLosEquipos().map((q) => [q.id, q]));
    const fuera = externas ? externas.paraMapa().map((i) => ({ ...i, pedido: pedidoDe(i.c), espacio: (espacios.porId(i.espacioId) || { nombre: '' }).nombre, externa: true })) : [];
    const todos = [...consolas.ordenadas().map((c) => ({
      id: c.id, nombre: c.nombre, agente: c.agente.nombre, carpeta: c.cwd || '', rol: c.rol || '',
      equipo: c.equipo && eqPorId.get(c.equipo) ? eqPorId.get(c.equipo).nombre : '', equipoColor: c.equipo && eqPorId.get(c.equipo) ? eqPorId.get(c.equipo).color : -1,
      espacio: (espacios.porId(c.espacio) || { nombre: '' }).nombre, estado: c.estado, desde: c.desde, mensaje: mensajes ? mensajeDe(c) : '', pedido: mensajes ? pedidoDe(c) : '', c,
    })), ...fuera];
    marcarSinVer(todos, previo, sinVer);
    // The card that has the focus is the one you are looking at: it never stays marked as unread.
    const ef = externas && externas.enfocada, cf = consolas.enfocada;
    if (ef && ef.n != null) sinVer.delete(1e6 + ef.n);
    if (cf) sinVer.delete(cf.id);
    for (const i of todos) i.sinVer = sinVer.has(i.id);
    return todos;
  }
  const visto = (id) => sinVer.delete(id);

  // One-sentence summaries (outside sessions with a conversation): what you asked and what it answered. Asked again only
  // when the conversation changes; the answer only once the agent stopped working, so a running turn costs nothing.
  const resumenes = new Map();   // id → { clave, claveP, p, r }
  function datosResumen(i) {
    const e = i.c && i.c.vista && i.c.vista.entradas;
    if (!e) return null;
    const pedidos = e.filter((x) => x.k === 'u').slice(-3).map((x) => String(x.t));
    if (!pedidos.length) return null;
    let respuesta = '';
    if (i.estado !== 'trabajando') for (let j = e.length - 1; j >= 0 && e[j].k !== 'u'; j--) if (e[j].k === 'a') { respuesta = String(e[j].t); break; }
    return { titulo: (i.c && i.c.tarea) || '', pedidos, respuesta };
  }
  function resumir(i) {
    if (!i.externa || typeof window === 'undefined' || !window.paddock || !window.paddock.resumen) return;
    const d = datosResumen(i);
    if (!d) return;
    const clave = JSON.stringify(d), claveP = JSON.stringify(d.pedidos), viejo = resumenes.get(i.id);
    if (viejo && viejo.clave === clave) return;
    const nuevo = { clave, claveP, p: viejo && viejo.claveP === claveP ? viejo.p : '', r: '' };
    resumenes.set(i.id, nuevo);
    window.paddock.resumen(d).then((x) => {
      if (resumenes.get(i.id) !== nuevo || !x) return;
      nuevo.p = x.p; nuevo.r = x.r; firma = ''; pintar();
    }).catch(() => {});
  }
  const agrupar = (xs) => (porCarpeta ? agruparPorCarpeta(xs, filtro) : agruparMapa(xs, filtro));
  const grupos = () => agrupar(items());

  function fila(i, ahora) {
    // Outside sessions: the session's own title and the project instead of "Outside · <home folder>".
    const enCasa = String(i.carpeta || '').replace(/\/+$/, '') === String(home || '').replace(/\/+$/, '');
    const sub = (i.externa ? [i.c && i.c.tarea, enCasa ? '' : base(i.carpeta), espacios.lista.length > 1 ? i.espacio : '']
      : [i.agente + (i.rol ? ` · ${i.rol}` : ''), base(i.carpeta) || '/', espacios.lista.length > 1 ? i.espacio : '']).filter(Boolean).join(' · ') || S.mapa.sinTitulo;
    const rs = resumenes.get(i.id) || {};
    const pedido = rs.p || i.pedido, respuesta = i.estado !== 'trabajando' && rs.r;
    const juntas = porCarpetaN.get(String(i.carpeta || '').replace(/\/+$/, '')) || 0;
    return h('button', { class: 'mapa-fila' + (i.externa ? ' externa' : '') + (i.sinVer ? ' sin-ver' : ''), 'data-id': String(i.id), 'data-estado': i.estado, title: `${S.mapa.ir(i.nombre)} — ${corta(i.carpeta, home)}`, on: { click: () => { visto(i.id); firma = ''; alIr(i.c); } } },
      fichaAgente(i.c.agente, 20),
      h('span', { class: 'mapa-txt' },
        h('span', { class: 'mapa-l1' }, h('b', {}, i.nombre),
          i.c && i.c.fondo && i.estado === 'trabajando' ? h('span', { class: 'mapa-fondo', title: S.mapa.fondoTitulo }, S.mapa.fondo) : '',
          i.sinVer ? h('span', { class: 'mapa-sinver', title: S.mapa.sinVerTitulo }, S.mapa.sinVer) : '',
          juntas > 1 ? h('span', { class: 'mapa-juntas', title: S.mapa.juntasTitulo(juntas) }, S.mapa.juntas(juntas)) : '',
          i.equipo ? h('span', { class: 'mapa-eq', style: { '--eq': COLORES_EQUIPO[i.equipoColor % COLORES_EQUIPO.length][0] } }, h('i'), i.equipo) : '',
          h('span', { class: 'hueco' }), h('time', {}, duracion(ahora - i.desde))),
        h('small', { class: 'mapa-l2' }, sub),
        pedido ? h('small', { class: 'mapa-pedido', title: i.pedido }, h('b', {}, S.mapa.pedido), pedido) : '',
        respuesta ? h('small', { class: 'mapa-respuesta', title: i.mensaje || '' }, h('b', {}, S.mapa.respuesta), respuesta)
          : h('small', { class: 'mapa-l3' + (i.mensaje ? '' : ' vacio'), title: i.mensaje || '' }, i.mensaje ? [h('b', {}, S.mapa.ahora), i.mensaje] : (i.estado === 'listo' && !i.pedido ? S.mapa.libre : S.mapa.sinMensaje))));
  }
  // Loops section: active and paused loops, plus the ones that ended in the last minutes (dimmed, with the outcome).
  const RECIENTE = 10 * 60 * 1000;
  function filasLoops() {
    if (!loops) return [];
    const t = Date.now();
    return loops.motor.lista().filter((l) => l.estado !== 'terminado' || t - l.fin < RECIENTE).map((l) => ({ l, c: consolas.porId(l.consola) }))
      .sort((a, b) => (a.l.estado === 'terminado') - (b.l.estado === 'terminado') || a.l.id - b.l.id);
  }
  function filaLoop({ l, c }) {
    const fin = l.estado === 'terminado', pausado = l.estado === 'pausado';
    const estado = fin ? S.loops.resultado[l.motivo] || l.motivo : loops.estadoTexto(l);
    const btn = (ic, titulo, fn) => h('button', { class: 'b-cab', title: titulo, 'aria-label': titulo, on: { click: (e) => { e.stopPropagation(); fn(); } } }, icono(ic, 13));
    return h('div', { class: 'mapa-loop' + (fin ? ' fin' : '') + (pausado ? ' pausado' : ''), 'data-loop': String(l.id), 'data-estado-loop': fin ? 'fin' : l.estado },
      h('span', { class: 'mapa-loop-ic' }, icono('bucle', 14)),
      h('span', { class: 'mapa-txt' },
        h('span', { class: 'mapa-l1' }, h('b', {}, c ? c.nombre : '—'), h('span', { class: 'loop-pildora' }, textoVueltas(l)), h('span', { class: 'hueco' }), h('em', { class: 'loop-estado' }, estado)),
        h('small', { class: 'mapa-l2' }, `${textoDisparador(l)} · ${l.instruccion}`),
        l.objetivo ? h('small', { class: 'mapa-l3' }, `Goal: ${l.objetivo}` + (l.ultimoObjetivo === null || l.ultimoObjetivo === undefined ? '' : ` · ${l.ultimoObjetivo === 0 ? S.loops.resultado.objetivo : S.loops.objetivoNo(l.ultimoObjetivo)}`)) : ''),
      fin ? '' : h('span', { class: 'mapa-loop-acc' }, btn(pausado ? 'play' : 'pausa', pausado ? S.loops.reanudar : S.loops.pausar, () => (pausado ? loops.motor.reanudar(l.id) : loops.motor.pausar(l.id))), btn('parar', S.loops.detener, () => loops.motor.detener(l.id))));
  }
  let firma = '';
  function pintar() {
    if (!abierto) return;
    const ahora = Date.now(), todos = items(), gs = agrupar(todos);
    porCarpetaN = cuentaPorCarpeta(todos, home);
    for (const i of todos) resumir(i);
    total.textContent = S.mapa.total(todos.length, espacios.lista.length);
    // Rows are rebuilt only when something changed; otherwise just the "time in state" labels tick (so clicks never get lost).
    const ls = filasLoops();
    const f = JSON.stringify([filtro, porCarpeta, ls.map(({ l, c }) => [l.id, l.estado, l.fase, l.vueltas, l.tope, l.motivo, l.ultimoObjetivo, c ? c.nombre : '']), gs.map((g) => g.items.map((i) => [i.id, i.estado, i.nombre, i.rol, i.equipo, i.espacio, i.mensaje, i.pedido, i.carpeta, i.sinVer, (resumenes.get(i.id) || {}).p, (resumenes.get(i.id) || {}).r, i.c && i.c.tarea, porCarpetaN.get(String(i.carpeta || '').replace(/\/+$/, '')) || 0]))]);
    if (f === firma) { for (const g of gs) for (const i of g.items) { const t = cuerpo.querySelector(`.mapa-fila[data-id="${i.id}"] time`); if (t) t.textContent = duracion(ahora - i.desde); } return; }
    firma = f;
    const seccionLoops = ls.length ? h('section', { class: 'mapa-grupo mapa-loops', 'data-grupo': 'loops' },
      h('div', { class: 'mapa-grupo-t' }, h('i', { class: 'mapa-punto' }), h('span', {}, S.loops.mapaTitulo), h('em', {}, String(ls.filter((x) => x.l.estado !== 'terminado').length))), ...ls.map(filaLoop)) : '';
    if (!todos.length) cuerpo.replaceChildren(seccionLoops, h('p', { class: 'mapa-vacio' }, S.mapa.vacio));
    else if (!gs.length) cuerpo.replaceChildren(seccionLoops, h('p', { class: 'mapa-vacio' }, S.mapa.sinResultados));
    else cuerpo.replaceChildren(seccionLoops, ...gs.map((g) => h('section', { class: 'mapa-grupo', 'data-grupo': g.clave },
      h('div', { class: 'mapa-grupo-t', title: g.carpeta ? corta(g.carpeta, home) : '' }, h('i', { class: 'mapa-punto' }), h('span', {}, g.titulo), h('em', {}, String(g.items.length))),
      ...g.items.map((i) => fila(i, ahora)))));
  }
  // The filter keeps its focus while rows are redrawn: only the body is replaced.
  campo.addEventListener('input', () => { filtro = campo.value; pintar(); });
  campo.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); if (campo.value) { campo.value = ''; filtro = ''; pintar(); } else cerrar(); } });

  function abrir() {
    if (abierto) return;
    abierto = true; firma = ''; el.hidden = false; pintar();
    requestAnimationFrame(() => el.classList.add('abierto'));
    reloj = cadaSiVisible(1000, pintar);
    document.body.classList.add('mapa-abierto');
  }
  function cerrar() {
    if (!abierto) return;
    abierto = false; if (reloj) reloj(); reloj = 0; el.classList.remove('abierto'); document.body.classList.remove('mapa-abierto');
    setTimeout(() => { if (!abierto) el.hidden = true; }, 180);
  }
  return {
    abrir, cerrar, alternar: () => (abierto ? cerrar() : abrir()), refrescar: pintar, grupos, items,
    // Called when you open a session some other way (its card), so it stops showing as finished-unread.
    marcarVisto: (id) => { if (sinVer.delete(id)) firma = ''; },
    enfocarFiltro: () => campo.focus(),
    get abierto() { return abierto; },
  };
}
