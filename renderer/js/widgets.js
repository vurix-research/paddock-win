// Board widgets (a node of tipo 'widget', `clase` says which): Clock, System, Network, Timer, Calendar, Agents, Git, Focus and Countdown.
// Every widget has the same frame: a small header (icon, name, options) and a body that is also the drag handle. Options live in the
// header button or a right click, and are saved in the node. Live numbers come from the main process (sistema:medir every 2 s,
// git:estado every 15 s), and only while a widget that needs them is visible.
import { h, base as nombreCarpeta, NS, cadaSiVisible } from './dom.js';
import { S } from './strings.js';
import { icono } from './iconos.js';
import { menuApp } from './apps.js';
import { pedir } from './dialogo.js';
import { luzCi, leerCi, conocidoCi, suscribirCi, vigilarCi } from './ci.js';

export const CLASES = Object.freeze(['reloj', 'sistema', 'red', 'temporizador', 'calendario', 'agentes', 'git', 'foco', 'cuenta']);
export const TAMANO = Object.freeze({
  reloj: { w: 250, h: 150 }, sistema: { w: 290, h: 268 }, red: { w: 270, h: 176 }, temporizador: { w: 310, h: 176 }, calendario: { w: 260, h: 270 },
  agentes: { w: 310, h: 250 }, git: { w: 330, h: 250 }, foco: { w: 420, h: 150 }, cuenta: { w: 280, h: 170 },
});
export const ICONO = Object.freeze({ reloj: 'reloj', sistema: 'rendimiento', red: 'red', temporizador: 'temporizador', calendario: 'calendario', agentes: 'pulso', git: 'rama', foco: 'estrella', cuenta: 'rayo' });
export const crearWidget = (id, espacio, clase, x, y) => {
  const t = TAMANO[clase] || TAMANO.reloj;
  const n = { id, tipo: 'widget', clase, espacio, caja: { x: Math.round(x - t.w / 2), y: Math.round(y - t.h / 2), w: t.w, h: t.h } };
  if (clase === 'temporizador') Object.assign(n, { dur: 25 * 60000, resto: 25 * 60000, fin: 0 });
  if (clase === 'reloj') Object.assign(n, { h12: false, seg: true });
  if (clase === 'foco') n.texto = '';
  if (clase === 'cuenta') Object.assign(n, { titulo: '', fecha: '' });
  return n;
};

// "Europe/Madrid" → true when this computer knows the zone.
export function zonaValida(z) {
  if (typeof z !== 'string' || !z) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: z }); return true; } catch { return false; }
}
// "America/New_York" → "New York"
export const ciudad = (z) => (z ? z.split('/').pop().replace(/_/g, ' ') : '');
// Countdown: "2026-12-24" (midnight, local) or "2026-12-24T18:30" → { dias, horas, pasado, hoy }. null for an empty or broken date.
export function faltan(fecha, ahora = Date.now()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(fecha || '');
  if (!m) return null;
  const meta = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)).getTime();
  if (!Number.isFinite(meta)) return null;
  const d = new Date(ahora), hoy = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diaMeta = new Date(+m[1], +m[2] - 1, +m[3]).getTime();
  const resto = meta - ahora, dias = Math.round((diaMeta - hoy) / 86400000);   // calendar days: a 23 h or 25 h day (DST) still counts as one
  if (resto <= 0) return { dias: -dias, horas: 0, pasado: true, hoy: hoy === diaMeta && !m[4] };
  return { dias, horas: dias === 0 ? Math.floor(resto / 3600000) : 0, pasado: false, hoy: hoy === diaMeta };
}
// Agents widget: consoles that need you first, then working, then the rest; ties by id.
const PESO = { necesita: 0, trabajando: 1, pausada: 2, error: 3, listo: 4, detenida: 5 };
export const ordenAgentes = (lista) => [...lista].sort((a, b) => (PESO[a.estado] ?? 5) - (PESO[b.estado] ?? 5) || a.id - b.id);

// 1536 → "1.5 KB"; speeds add "/s".
export function bytes(b) {
  const n = Number(b); if (!Number.isFinite(n) || n < 0) return '—';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0, v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${u[i]}`;
}
// Milliseconds → "24:59" or "1:02:03".
export function reloj(ms) {
  const s = Math.max(0, Math.ceil(Number(ms) / 1000)), hh = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = String(s % 60).padStart(2, '0');
  return hh ? `${hh}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
// What is left of a timer node now: running (fin > 0) counts to `fin`, paused keeps `resto`.
export const restante = (n, ahora = Date.now()) => (n.fin > 0 ? Math.max(0, n.fin - ahora) : Math.max(0, n.resto ?? n.dur));
// The weeks of a month for the calendar (Monday first): [[null, null, 1, 2…], …].
export function semanas(anio, mes) {
  const primero = (new Date(anio, mes, 1).getDay() + 6) % 7, dias = new Date(anio, mes + 1, 0).getDate();
  const celdas = [...Array(primero).fill(null), ...Array.from({ length: dias }, (_, i) => i + 1)];
  while (celdas.length % 7) celdas.push(null);
  return Array.from({ length: celdas.length / 7 }, (_, i) => celdas.slice(i * 7, i * 7 + 7));
}

// Seconds on → "3 d 4 h", "2 h 5 min", "12 min".
export function tiempoEncendida(seg) {
  const s = Math.max(0, Math.floor(Number(seg) || 0)), d = Math.floor(s / 86400), hh = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d} d ${hh} h` : hh ? `${hh} h ${m} min` : `${m} min`;
}

const PASO_MS = 2000, HISTORIA = 40, GIT_MS = 15000, MAX_FILAS = 5;

export function crearWidgetsUi({ refs, nodos, visible, borrar, guardar = () => {}, avisar = () => {}, consolas = null, agentesTablero = null, carpeta = () => '' }) {
  let datos = null, reloj1 = 0, relojSis = 0, relojGit = 0, pidiendo = false;
  const historia = { bajada: [], subida: [] };
  const W = S.widgets;
  const montados = (clases) => nodos().filter((n) => n.tipo === 'widget' && (!clases || clases.includes(n.clase)));
  const pintarTodos = (clases) => { for (const n of montados(clases)) { const r = refs.get(n.id); if (r && r.pintar) r.pintar(); } };
  const cambiar = (n, f) => { f(n); guardar(); const r = refs.get(n.id); if (r) r.pintar(true); vigilar(); };

  async function pedirSistema() {
    if (pidiendo) return; pidiendo = true;
    const d = await window.paddock.sistema.medir().catch(() => null);
    pidiendo = false; if (!d) return;
    datos = d;
    if (d.bajada !== null) { historia.bajada.push(d.bajada); historia.subida.push(d.subida); if (historia.bajada.length > HISTORIA) { historia.bajada.shift(); historia.subida.shift(); } }
    pintarTodos(['sistema', 'red']);
  }
  // One 1 s tick for clocks, timers, agents and countdowns; a 2 s poll for system numbers; a 15 s poll for git.
  // Each stops when nothing that needs it is visible (a running timer keeps the tick so it can ring off screen).
  const TIC = ['reloj', 'temporizador', 'calendario', 'agentes', 'cuenta'];
  function vigilar() {
    const vis = montados().filter(visible), hay = (c) => vis.some((n) => c.includes(n.clase));
    if (hay(TIC) && !reloj1) reloj1 = setInterval(() => { if (!document.hidden) pintarTodos(TIC); revisarTimers(); }, 1000);   // a timer still rings with the window hidden; only the painting waits
    else if (!hay(TIC) && reloj1 && !montados(['temporizador']).some((n) => n.fin > 0)) { clearInterval(reloj1); reloj1 = 0; }
    if (hay(['sistema', 'red']) && !relojSis) { pedirSistema(); relojSis = cadaSiVisible(PASO_MS, pedirSistema); }
    else if (!hay(['sistema', 'red']) && relojSis) { relojSis(); relojSis = 0; }
    if (hay(['git']) && !relojGit) relojGit = cadaSiVisible(GIT_MS, () => { for (const n of montados(['git']).filter(visible)) { const r = refs.get(n.id); if (r && r.leer) r.leer(); } });
    else if (!hay(['git']) && relojGit) { relojGit(); relojGit = 0; }
  }
  // A running timer ends even when it is off screen (another space): a notice and, if allowed, a desktop notification.
  function revisarTimers() {
    for (const n of montados(['temporizador'])) {
      if (n.fin > 0 && Date.now() >= n.fin) {
        n.fin = 0; n.resto = n.dur; guardar();
        avisar(W.terminado, '', 6000);
        try { if (Notification.permission !== 'denied') new Notification('Paddock', { body: W.terminado, icon: '../build/icon.png', silent: false }); } catch {}
        const r = refs.get(n.id); if (r) { r.el.classList.add('sonando-fin'); setTimeout(() => r.el.classList.remove('sonando-fin'), 4000); r.pintar(); }
      }
    }
  }

  // ---- Options of each kind (header button or right click). Every change is saved in the node.
  const OPCIONES = {
    reloj: (n) => [
      { txt: n.h12 ? W.h24 : W.h12, ic: 'reloj', fn: () => cambiar(n, (x) => { x.h12 = !x.h12; }) },
      { txt: n.seg === false ? W.conSeg : W.sinSeg, ic: 'temporizador', fn: () => cambiar(n, (x) => { x.seg = x.seg === false; }) },
      { txt: W.zona, sub: n.zona ? ciudad(n.zona) : W.local, ic: 'globo', fn: () => pedirZona(n) },
      ...(n.zona ? [{ txt: W.zonaLocal, ic: 'reiniciar', fn: () => cambiar(n, (x) => { delete x.zona; }) }] : []),
      { txt: W.renombrar, sub: n.etiqueta || '', ic: 'etiqueta', fn: () => renombrar(n) },
    ],
    temporizador: (n) => [{ txt: W.minutos, sub: reloj(n.dur), ic: 'temporizador', fn: () => pedirMinutos(n) }],
    agentes: (n) => [{ txt: n.todos ? W.soloEspacio : W.todosEspacios, ic: 'equipo', fn: () => cambiar(n, (x) => { x.todos = !x.todos; }) }],
    git: (n) => [
      { txt: W.gitCarpeta, sub: n.carpeta ? nombreCarpeta(n.carpeta) : '', ic: 'carpeta', fn: () => elegirCarpetaGit(n) },
      ...(n.carpeta ? [{ txt: W.gitEspacio, ic: 'reiniciar', fn: () => cambiar(n, (x) => { delete x.carpeta; }) }] : []),
    ],
    foco: (n) => [{ txt: W.focoEditar, ic: 'lapiz', fn: () => { const r = refs.get(n.id); if (r && r.editar) r.editar(); } }],
    cuenta: (n) => [{ txt: W.cuentaCambiar, ic: 'calendario', fn: () => pedirFecha(n) }],
  };
  const menuOpciones = (n, x, y) => { const f = OPCIONES[n.clase]; if (f) menuApp(x, y, f(n), { haciaAbajo: true }); };

  // ---- The shared frame: header (icon · name · options), body (drag handle) and the red X.
  const base = (n, ...cuerpo) => {
    const nombre = h('span', { class: 'wg-nombre' }, W.nombres[n.clase]);
    const op = OPCIONES[n.clase] ? h('button', { class: 'b-icono wg-op', type: 'button', title: W.opciones, 'aria-label': `${W.opciones}: ${W.nombres[n.clase]}`, 'aria-haspopup': 'menu',
      on: { pointerdown: (e) => e.stopPropagation(), click: (e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); menuOpciones(n, r.left, r.bottom + 4); } } }, icono('menu', 14)) : '';
    const cerrar = h('button', { class: 'n-btn wg-x', title: S.nodos.borrar, 'aria-label': S.nodos.borrar, on: { click: (e) => { e.stopPropagation(); borrar(n); } } }, icono('cerrar', 12));
    const el = h('article', { class: `nodo widget wg-${n.clase}`, role: 'group', 'aria-label': W.nombres[n.clase] },
      h('header', { class: 'wg-cab', 'data-arrastre': '' }, h('span', { class: 'wg-ico' }, icono(ICONO[n.clase] || 'reloj', 13)), nombre, h('span', { class: 'hueco' }), op),
      h('div', { class: 'wg-cuerpo', 'data-arrastre': '' }, ...cuerpo), cerrar);
    el.addEventListener('contextmenu', (e) => { if (!OPCIONES[n.clase]) return; e.preventDefault(); e.stopPropagation(); menuOpciones(n, e.clientX, e.clientY); });
    el.ponerNombre = (t) => { if (nombre.textContent !== t) { nombre.textContent = t; el.setAttribute('aria-label', t); } };
    return el;
  };
  const etiqueta = (t) => h('span', { class: 'wg-etq' }, t);
  const vacio = (t, sub = '') => h('div', { class: 'wg-vacio' }, h('b', {}, t), sub ? h('small', {}, sub) : '');

  async function pedirZona(n) {
    const r = await pedir({ titulo: W.zona, campos: [{ id: 'zona', etq: W.zonaPedir, ph: 'Europe/Madrid', valor: n.zona || Intl.DateTimeFormat().resolvedOptions().timeZone, max: 64 }],
      validar: (v) => (zonaValida(v.zona) ? '' : W.zonaMal) });
    if (r) cambiar(n, (x) => { x.zona = r.zona; });
  }
  async function renombrar(n) {
    const r = await pedir({ titulo: W.renombrar, campos: [{ id: 't', etq: W.etiquetaPedir, valor: n.etiqueta || '', ph: ciudad(n.zona) || W.nombres.reloj, max: 40 }] });
    if (r) cambiar(n, (x) => { if (r.t) x.etiqueta = r.t; else delete x.etiqueta; });
  }
  async function pedirMinutos(n) {
    const r = await pedir({ titulo: W.minutos, campos: [{ id: 'm', etq: W.minutosPedir, tipo: 'number', valor: String(Math.round(n.dur / 60000)), max: 3 }],
      validar: (v) => (Number(v.m) >= 1 && Number(v.m) <= 600 ? '' : W.minutosPedir) });
    if (r) cambiar(n, (x) => { x.dur = Math.round(Number(r.m)) * 60000; x.resto = x.dur; x.fin = 0; });
  }
  async function pedirFecha(n) {
    const r = await pedir({ titulo: W.nombres.cuenta, campos: [{ id: 't', etq: W.cuentaTitulo, valor: n.titulo || '', ph: W.cuentaTitulo, max: 60 }, { id: 'f', etq: W.cuentaFecha, tipo: 'date', valor: (n.fecha || '').slice(0, 10) }],
      validar: (v) => (faltan(v.f) ? '' : W.cuentaVacia) });
    if (r) cambiar(n, (x) => { x.titulo = r.t; x.fecha = r.f; });
  }
  async function elegirCarpetaGit(n) {
    const c = await window.paddock.ajustes.elegirCarpeta(W.gitDialogo).catch(() => null);
    if (c) cambiar(n, (x) => { x.carpeta = c; });
  }

  // ---- Clock: any time zone, 12/24 h, seconds on or off, its own name.
  function montarReloj(n) {
    const hora = h('b', { class: 'wg-hora' }), seg = h('span', { class: 'wg-seg' }), fecha = h('span', { class: 'wg-fecha' });
    const el = base(n, h('div', { class: 'wg-hora-fila' }, hora, seg), fecha);
    const pintar = () => {
      const d = new Date(), tz = n.zona && zonaValida(n.zona) ? n.zona : undefined;
      el.ponerNombre(n.etiqueta || (tz ? ciudad(tz) : W.nombres.reloj));
      const partes = new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: !!n.h12, timeZone: tz }).formatToParts(d);
      const p = (t) => (partes.find((x) => x.type === t) || {}).value || '';
      hora.textContent = `${n.h12 ? p('hour') : p('hour').padStart(2, '0')}:${p('minute')}`;
      seg.textContent = [n.seg === false ? '' : p('second'), n.h12 ? p('dayPeriod') : ''].filter(Boolean).join(' ');
      fecha.textContent = d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz });
    };
    pintar();
    return { el, pintar };
  }

  // ---- System
  function medidor(nombre) {
    const val = h('span', { class: 'wg-val' }, '—'), lleno = h('i', { class: 'wg-lleno' });
    const fila = h('div', { class: 'wg-medidor' }, h('div', { class: 'wg-med-cab' }, etiqueta(nombre), val), h('div', { class: 'wg-barra' }, lleno));
    return { fila, poner: (frac, txt) => { const f = Math.max(0, Math.min(1, Number(frac) || 0)); lleno.style.transform = `scaleX(${f})`; fila.classList.toggle('alto', f >= 0.85); val.textContent = txt; } };
  }
  function montarSistema(n) {
    const cpu = medidor(W.cpu), ram = medidor(W.memoria), disco = medidor(W.disco), bat = medidor(W.bateria);
    const pesado = h('b', { class: 'wg-dato-v' }, '—'), encendida = h('b', { class: 'wg-dato-v' }, '—');
    const datosEl = h('div', { class: 'wg-datos' }, h('div', { class: 'wg-dato' }, etiqueta(W.pesado), pesado), h('div', { class: 'wg-dato' }, etiqueta(W.encendida), encendida));
    const el = base(n, cpu.fila, ram.fila, disco.fila, bat.fila, datosEl);
    const pintar = () => {
      const d = datos;
      cpu.poner(d && d.cpu !== null ? d.cpu / 100 : 0, d && d.cpu !== null ? `${d.cpu}%${d.temperatura ? ` · ${d.temperatura}°C` : ''}` : '—');
      cpu.fila.classList.toggle('caliente', !!(d && d.temperatura >= 85));
      pesado.textContent = d && d.pesado ? `${d.pesado.nombre} · ${d.pesado.cpu}%` : '—'; pesado.title = pesado.textContent;
      encendida.textContent = d && d.encendido ? tiempoEncendida(d.encendido) : '—';
      ram.poner(d && d.memoria ? d.memoria.usada / d.memoria.total : 0, d && d.memoria ? `${bytes(d.memoria.usada)} / ${bytes(d.memoria.total)}` : '—');
      disco.poner(d && d.disco ? d.disco.usado / d.disco.total : 0, d && d.disco ? `${bytes(d.disco.usado)} / ${bytes(d.disco.total)}` : '—');
      bat.fila.hidden = !(d && d.bateria);
      if (d && d.bateria) bat.poner(d.bateria.pct / 100, `${d.bateria.pct}%${d.bateria.cargando ? ' · ' + W.cargando : ''}`);
    };
    pintar();
    return { el, pintar };
  }

  // ---- Network
  function montarRed(n) {
    const baja = h('b', { class: 'wg-vel' }, '—'), sube = h('b', { class: 'wg-vel sube' }, '—');
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'wg-grafico'); svg.setAttribute('viewBox', `0 0 ${HISTORIA - 1} 40`); svg.setAttribute('preserveAspectRatio', 'none');
    const lb = document.createElementNS(NS, 'polyline'), ls = document.createElementNS(NS, 'polyline'); lb.setAttribute('class', 'wg-l-baja'); ls.setAttribute('class', 'wg-l-sube'); svg.append(lb, ls);
    const el = base(n, h('div', { class: 'wg-red-fila' }, h('div', {}, etiqueta(W.bajada), baja), h('div', {}, etiqueta(W.subida), sube)), svg);
    const linea = (v, max) => v.map((x, i) => `${i + HISTORIA - v.length},${(40 - (x / max) * 36 - 2).toFixed(1)}`).join(' ');
    const pintar = () => {
      const d = datos;
      baja.textContent = d && d.bajada !== null ? `${bytes(d.bajada)}/s` : '—';
      sube.textContent = d && d.subida !== null ? `${bytes(d.subida)}/s` : '—';
      const max = Math.max(1024, ...historia.bajada, ...historia.subida);
      lb.setAttribute('points', linea(historia.bajada, max)); ls.setAttribute('points', linea(historia.subida, max));
    };
    pintar();
    return { el, pintar };
  }

  // ---- Timer: presets, or any length from Options.
  function montarTemporizador(n) {
    const tiempo = h('b', { class: 'wg-timer' });
    const play = h('button', { class: 'boton chico prim wg-play', type: 'button', on: { click: (e) => { e.stopPropagation(); alternar(); } } });
    const reset = h('button', { class: 'b-icono', type: 'button', title: W.reiniciar, 'aria-label': W.reiniciar, on: { click: (e) => { e.stopPropagation(); n.fin = 0; n.resto = n.dur; guardar(); pintar(); } } }, icono('reiniciar', 14));
    const presets = h('div', { class: 'segmentado wg-presets' }, ...[5, 15, 25, 50].map((m) => h('button', { type: 'button', 'data-min': String(m), on: { click: (e) => { e.stopPropagation(); n.dur = m * 60000; n.resto = n.dur; n.fin = 0; guardar(); pintar(); } } }, `${m}m`)));
    const barra = h('i', { class: 'wg-lleno' });
    const el = base(n, tiempo, h('div', { class: 'wg-barra fina' }, barra), h('div', { class: 'wg-timer-acc' }, presets, h('span', { class: 'hueco' }), reset, play));
    function alternar() {
      if (n.fin > 0) { n.resto = restante(n); n.fin = 0; } else { n.fin = Date.now() + (restante(n) || n.dur); }
      guardar(); pintar(); vigilar();
    }
    function pintar() {
      const r = restante(n), corre = n.fin > 0;
      tiempo.textContent = reloj(r);
      barra.style.transform = `scaleX(${n.dur ? 1 - r / n.dur : 0})`;
      play.replaceChildren(icono(corre ? 'pausa' : 'play', 13), corre ? W.pausa : r < n.dur ? W.seguir : W.empezar);
      el.classList.toggle('corriendo', corre);
      for (const b of presets.children) b.classList.toggle('on', Number(b.dataset.min) * 60000 === n.dur);
    }
    pintar();
    return { el, pintar };
  }

  // ---- Calendar
  function montarCalendario(n) {
    const titulo = h('b', { class: 'wg-mes' }), grilla = h('div', { class: 'wg-cal' });
    const el = base(n, titulo, grilla);
    let dia = '';
    const pintar = () => {
      const d = new Date(), k = d.toDateString(); if (k === dia) return; dia = k;
      titulo.textContent = d.toLocaleDateString([], { month: 'long', year: 'numeric' });
      const nombres = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString([], { weekday: 'narrow' }));   // 2024-01-01 was a Monday
      grilla.replaceChildren(...nombres.map((x) => h('span', { class: 'wg-dn' }, x)),
        ...semanas(d.getFullYear(), d.getMonth()).flat().map((x) => h('span', { class: 'wg-d' + (x === d.getDate() ? ' hoy' : '') + (x ? '' : ' vacio') }, x ? String(x) : '')));
    };
    pintar();
    return { el, pintar };
  }

  // ---- Agents: three counters and the consoles that matter most; a row jumps to its console (also in another space).
  function montarAgentes(n) {
    const num = (clase, txt) => { const b = h('b', {}, '0'); return { b, el: h('div', { class: 'wg-stat ' + clase }, b, etiqueta(txt)) }; };
    const nec = num('nec', W.necesitan), tra = num('tra', W.trabajando), lis = num('lis', W.listas), pau = num('pau', W.pausadas);   // Paused: only while there is one
    const filas = h('div', { class: 'wg-filas' });
    const el = base(n, h('div', { class: 'wg-stats' }, nec.el, tra.el, pau.el, lis.el), filas);
    let firma = null;
    const pintar = (forzar = false) => {
      // Same list as the Pit wall: consoles on the board AND agents in outside terminals (the default way agents open).
      const todas = agentesTablero ? agentesTablero(!!n.todos, n.espacio)
        : (consolas ? (n.todos ? consolas.lista() : consolas.delEspacio(n.espacio)) : []).map((c) => ({ id: c.id, nombre: c.nombre, estado: c.estado, cwd: c.cwd, ir: () => (consolas.saltarA || consolas.irA)(c) }));
      const k = [n.todos, ...todas.map((c) => `${c.id}:${c.estado}:${c.nombre}`)].join('|');
      if (k === firma && !forzar) return; firma = k;   // the tick is every second: only touch the DOM when something changed
      const cuenta = (e) => todas.filter((c) => c.estado === e).length, necesitan = cuenta('necesita');
      nec.b.textContent = necesitan; tra.b.textContent = cuenta('trabajando'); lis.b.textContent = cuenta('listo');
      nec.el.classList.toggle('on', necesitan > 0);
      const pausadas = cuenta('pausada'); pau.b.textContent = pausadas; pau.el.hidden = !pausadas; el.querySelector('.wg-stats').classList.toggle('con-pausa', pausadas > 0);
      if (!todas.length) { filas.replaceChildren(vacio(W.sinAgentes, W.sinAgentesSub)); return; }
      filas.replaceChildren(...ordenAgentes(todas).slice(0, MAX_FILAS).map((c) => h('button', { class: 'wg-fila', type: 'button', 'data-estado': c.estado, title: W.irA(c.nombre),
        on: { pointerdown: (e) => e.stopPropagation(), click: (e) => { e.stopPropagation(); c.ir(); } } },
        h('i', { class: 'wg-punto' }), h('b', {}, c.nombre), h('span', { class: 'wg-sub' }, nombreCarpeta(c.cwd)), h('span', { class: 'wg-est' }, S.estados[c.estado] || ''))));
    };
    pintar();
    return { el, pintar };
  }

  // ---- Git: branch, ahead/behind, changed files with +/−, last commits. Follows the space folder unless one is pinned.
  function montarGit(n) {
    const rama = h('b', { class: 'wg-rama' }), sync = h('span', { class: 'wg-sync' }), estado = h('div', { class: 'wg-git-estado' }), commits = h('div', { class: 'wg-commits' });
    const luz = h('span', { class: 'wg-ci' });   // CI light of the folder's branch (ci.js)
    const el = base(n, h('div', { class: 'wg-git-cab' }, rama, sync, luz), estado, commits);
    let leyendo = false, ultimo = null, cwdLeido = '';
    const cwd = () => n.carpeta || carpeta(n.espacio) || '';
    const pintarLuz = () => { const l = ultimo && ultimo.e ? luzCi(cwd()) : null; luz.replaceChildren(...(l ? [l] : [])); };
    const sigue = suscribirCi((c) => { if (!el.isConnected && ultimo) { sigue(); quitar(); return; } if (c === cwd()) pintarLuz(); });
    const quitar = vigilarCi(() => (el.isConnected && ultimo && ultimo.e && cwd() ? [cwd()] : []));
    async function leer() {
      const c = cwd(); if (leyendo || !c) return; leyendo = true;
      const [e, l] = await Promise.all([window.paddock.git.estado(c).catch(() => null), window.paddock.git.log(c).catch(() => [])]);
      leyendo = false; if (c !== cwd()) return leer();   // the folder changed while reading
      ultimo = { e, l: Array.isArray(l) ? l : [] }; cwdLeido = c; dibujar();
      if (e && !conocidoCi(c)) leerCi(c);
    }
    function dibujar() {
      el.ponerNombre(`${W.nombres.git} · ${nombreCarpeta(cwd()) || '—'}`);
      if (!ultimo) { rama.textContent = W.gitCargando; sync.textContent = ''; estado.replaceChildren(); commits.replaceChildren(); return; }
      const { e, l } = ultimo;
      if (!e) { rama.textContent = ''; sync.textContent = ''; luz.replaceChildren(); estado.replaceChildren(vacio(W.gitNoRepo, cwd())); commits.replaceChildren(); return; }
      rama.replaceChildren(icono('rama', 13), h('span', {}, e.rama || 'HEAD'));
      sync.textContent = [e.ahead ? W.gitAdelante(e.ahead) : '', e.behind ? W.gitAtras(e.behind) : ''].filter(Boolean).join(' · ');
      estado.replaceChildren(e.cambiados
        ? h('span', { class: 'wg-cambios' }, W.gitCambios(e.cambiados), h('span', { class: 'mas' }, ` +${e.mas || 0}`), h('span', { class: 'menos' }, ` −${e.menos || 0}`))
        : h('span', { class: 'wg-limpio' }, icono('check', 12), W.gitLimpio));
      commits.replaceChildren(...l.slice(0, MAX_FILAS).map((x) => h('div', { class: 'wg-commit', title: `${x.hash || ''} ${x.asunto || ''}` },
        h('code', {}, x.hash || ''), h('span', { class: 'wg-asunto' }, x.asunto || ''), h('span', { class: 'wg-cuando' }, x.cuando || ''))),
      ...(l.length ? [] : [h('div', { class: 'wg-nota' }, W.gitSinCommits)]));
      pintarLuz();
    }
    const pintar = (forzar = false) => { if (forzar === true || cwd() !== cwdLeido) { ultimo = null; dibujar(); leer(); } };
    dibujar(); leer();
    return { el, pintar, leer };
  }

  // ---- Focus: one sentence, as big as the card allows. Double click (or Options › Edit) to change it.
  function montarFoco(n) {
    const texto = h('p', { class: 'wg-foco-t' });
    const el = base(n, texto);
    const pintar = () => { texto.textContent = n.texto || W.focoVacio; texto.classList.toggle('vacio', !n.texto); };
    async function editar() {
      const r = await pedir({ titulo: W.nombres.foco, campos: [{ id: 't', etq: W.focoVacio, valor: n.texto || '', ph: W.focoVacio, max: 200 }] });
      if (r) cambiar(n, (x) => { x.texto = r.t; });
    }
    el.addEventListener('dblclick', (e) => { e.stopPropagation(); editar(); });
    pintar();
    return { el, pintar, editar };
  }

  // ---- Countdown: days to a date (hours on the last day). Double click (or Options) to set it.
  function montarCuenta(n) {
    const grande = h('b', { class: 'wg-cuenta-n' }), unidad = h('span', { class: 'wg-cuenta-u' }), pie = h('span', { class: 'wg-fecha' });
    const el = base(n, h('div', { class: 'wg-hora-fila' }, grande, unidad), pie);
    const pintar = () => {
      el.ponerNombre(n.titulo || W.nombres.cuenta);
      const f = faltan(n.fecha);
      el.classList.toggle('sin-fecha', !f);
      if (!f) { grande.textContent = '—'; unidad.textContent = ''; pie.textContent = W.cuentaVacia; return; }
      if (f.pasado && f.hoy) { grande.textContent = W.cuentaHoy; unidad.textContent = ''; }
      else if (f.pasado) { grande.textContent = String(f.dias); unidad.textContent = W.cuentaPaso(f.dias).replace(/^\d+\s*/, ''); }
      else if (f.dias === 0) { grande.textContent = String(f.horas); unidad.textContent = W.horas(f.horas); }
      else { grande.textContent = String(f.dias); unidad.textContent = W.dias(f.dias); }
      el.classList.toggle('cerca', !f.pasado && f.dias < 3);
      const [a, m, d] = n.fecha.slice(0, 10).split('-').map(Number);
      pie.textContent = new Date(a, m - 1, d).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    };
    el.addEventListener('dblclick', (e) => { e.stopPropagation(); pedirFecha(n); });
    pintar();
    return { el, pintar };
  }

  const MONTAR = { reloj: montarReloj, sistema: montarSistema, red: montarRed, temporizador: montarTemporizador, calendario: montarCalendario, agentes: montarAgentes, git: montarGit, foco: montarFoco, cuenta: montarCuenta };
  function montar(n) {
    const r = (MONTAR[n.clase] || montarReloj)(n);
    r.refrescar = () => { r.pintar(); vigilar(); };
    setTimeout(vigilar, 0);
    return r;
  }
  return { montar, vigilar, get datos() { return datos; } };
}
