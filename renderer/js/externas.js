// Outside sessions on the board: every Claude Code session running in ANOTHER terminal gets a card like the Paddock consoles
// (same size, header with number, name, folder and state chip, movable, resizable, a cable to the cloud). Its body is a live,
// read-only view of the session built from its transcript (the main process tails the .jsonl): your prompts, Claude's text,
// one line per tool call, and a highlighted block when it needs you. A plain click on the card (no drag), Enter or the header button
// jump to the real terminal window and maximize it (Hyprland, done by the main process). Every other terminal window also gets a card
// (tipo 'shell': title, folder, workspace, no live view) and a Claude that is starting shows a pending card (tipo 'pendiente').
import { h, base, corta, NS, cadaSiVisible } from './dom.js';
import { icono, fichaAgente } from './iconos.js';
import { monograma } from './apps-core.js';
import { S, duracion } from './strings.js';
import { formatoUsd } from './uso-core.js';
import { confirmar } from './dialogo.js';
import { pedidoDe } from './missionmap.js';
import { desdeEstado } from './prioridad-core.js';
import { cableNube, nombreLibre, MIN, cajasSubs, curva, SUB } from './geometria.js';
import { darColor, soltarColor, colorCable, bolaAgente } from './color-agente.js';
import { puedeRetomar, recordarRetomada, heredar } from './retomar-core.js';
import { etiquetaEstado, nuevasQueNecesitan, reconciliar, cajaParaTarjeta, estadoTarjeta, numeroTarjeta, elegirAlias, puedeRecibir, puedeEscribir, listaParaCola, esClic, saltaAlSoltar, idEfimero, renombrarPendientes, esAgente, GRACIA_MS } from './externas-core.js';

const FOCO_ARRIBA = 50;                                      // focus mode: the card starts under the top bar (same as consoles)
const ZONA = { izq: 92, arriba: 58, der: 16, abajo: 84 };    // rail, top bar and order bar
const MAX_MOSTRADAS = 60;                                    // entries drawn per card

export function crearExternasTarjetas({ mundo, cables, tablero, home, ajustes, agentes, guardadas = [], espacioActivo = () => 1, ocupadas = () => [],
  z = () => 1, usados = () => [], alCambiar = () => {}, alGuardar = () => {}, alFoco = () => {}, avisar = () => {}, notificar = () => {}, alNueva = () => {}, alCaja = () => {}, alQuitada = () => {}, alFila = () => {}, dictar = () => {}, pararDictado = () => {} }) {
  const tarjetas = [];
  const memoria = new Map(guardadas.map((g) => [g.id, { caja: { ...g.caja }, espacio: g.espacio, nombre: g.nombre || '', fija: true, equipo: g.equipo || null }]));   // sessionId → where its card was left
  let items = [], previa = null, enfocada = null;
  let retomadas = [];   // cards just resumed: the new session of that folder takes their place and name (retomar-core.js)

  const visible = (c) => c.espacio === espacioActivo();
  const porId = (id) => tarjetas.find((c) => c.id === id) || null;
  const enFoco = () => tarjetas.find((c) => c.antes && c.total) || null;
  const delActivo = () => tarjetas.filter(visible);

  // ---------- cable and box ----------
  function dibujarCable(c) {
    if (!c.cable) { c.cable = document.createElementNS(NS, 'path'); cables.append(c.cable); }
    if (!c.pulso) { c.pulso = document.createElementNS(NS, 'path'); c.pulso.setAttribute('pathLength', '100'); c.pulso.style.animationDelay = (-Math.random() * 2.4).toFixed(2) + 's'; cables.append(c.pulso); }
    c.cable.setAttribute('d', cableNube(c.caja));
    c.pulso.setAttribute('d', c.cable.getAttribute('d')); // energy pulse running from the core to the card
    c.pulso.setAttribute('class', 'cable-pulso' + (visible(c) ? '' : ' oculta'));
    c.cable.setAttribute('class', `cable ${estadoTarjeta(c, c.fin)}` + (c === enfocada ? ' foco' : '') + (visible(c) ? '' : ' oculta'));
    colorCable(c);
  }
  function colocar(c) {
    c.el.classList.toggle('grande', c.caja.w >= 380 && c.caja.h >= 260);   // room for the Asked / Now lines
    c.el.style.transform = `translate(${c.caja.x}px, ${c.caja.y}px)`;
    c.el.style.width = c.caja.w + 'px'; c.el.style.height = c.caja.h + 'px';
    dibujarCable(c); alCaja(c); if (c.subsEl) pintarSubs(c);
    if (!c.antes && c.memorizar) recordar(c);   // the saved place follows every move
  }
  function recordar(c) { const o = c.antes || c.caja; memoria.delete(c.id); memoria.set(c.id, { caja: { x: o.x, y: o.y, w: o.w, h: o.h }, espacio: c.espacio, nombre: c.tipo ? '' : c.nombre, fija: !c.tipo || !!c.fijada, equipo: c.equipo || null }); }
  // Shell and pending cards come and go with their windows: only the ones YOU moved keep a saved place.
  const guardable = ([id, m]) => m.fija !== false && !idEfimero(id);

  // ---------- the live view ----------
  // A shell / pending card has no live view: its title, its folder and what it is.
  function pintarShell(c) {
    if (c.tipo === 'app') { pintarApp(c); return; }
    const pend = c.tipo === 'pendiente';
    const ayuda = pend && c.confiar ? S.externas.confiarAyuda : pend ? S.externas.pendienteAyuda : S.externas.shellAyuda;
    // Claude waits on "Do you trust this folder?": answer it from the card (main sends Down + Enter: "No, exit" comes first).
    const boton = pend && c.confiar && !c.fin ? h('button', { class: 'v-resp si sh-confiar', type: 'button', on: { click: (e) => { e.stopPropagation(); confiar(c); } } }, S.externas.confiarBoton) : '';
    const cola = pend && c.enCola ? h('div', { class: 'v-u sh-cola' }, h('span', { class: 'v-sig' }, '>'), h('span', { class: 'v-t' }, c.enCola)) : '';
    c.vivo.replaceChildren(h('span', { class: 'sh-ico', 'aria-hidden': 'true' }, icono(pend ? 'chispa' : 'prompt', 22)), h('div', { class: 'sh-titulo', title: c.titulo }, c.titulo || (pend ? 'Claude' : S.externas.shellEtiqueta)), h('div', { class: 'sh-carpeta', title: c.carpeta }, c.carpeta ? corta(c.carpeta, home) : S.externas.sinCarpeta),
      h('small', { class: 'sh-ayuda' }, ayuda), boton, cola);
  }
  // An app block: a live picture of its window, refreshed while the card is on screen; its icon until the first one arrives.
  function pintarApp(c) {
    if (!c.miniEl) {
      c.miniEl = h('img', { class: 'app-mini', alt: '', draggable: 'false', hidden: true });
      c.icoEl = h('img', { class: 'app-ico-grande', alt: '', draggable: 'false', hidden: true });
      c.monoEl = h('span', { class: 'app-mono-grande', 'aria-hidden': 'true' }, monograma(c.nombre));   // until (or instead of) the icon
      c.pieEl = h('small', { class: 'sh-ayuda app-pie' });
      c.vivo.replaceChildren(c.miniEl, c.icoEl, c.monoEl, c.pieEl);
      window.paddock.apps.icono(c.id).then((u) => { if (typeof u === 'string' && u.startsWith('data:image/')) { c.icoEl.src = u; c.icoEl.hidden = !c.miniEl.hidden; c.monoEl.hidden = true; } }).catch(() => {});
      refrescarMini(c);
    }
    c.pieEl.textContent = c.ventana && c.ventana.oculta ? S.externas.appOculta : c.ventana && c.ventana.cuantas > 1 ? S.externas.appVarias(c.ventana.cuantas) : S.externas.appAyuda;
  }
  async function refrescarMini(c) {
    if (c.pidiendo || c.fin || !porId(c.id)) return;
    c.pidiendo = true;
    const u = await window.paddock.externas.miniatura(c.id).catch(() => null);
    c.pidiendo = false;
    if (typeof u !== 'string' || !u.startsWith('data:image/') || porId(c.id) !== c) return;
    const f = firmaUrl(u);
    if (f === c.miniFirma && !c.miniEl.hidden) return;   // same picture: do not reassign src (no decode, no repaint)
    c.miniFirma = f;
    c.miniEl.src = u; c.miniEl.hidden = false; c.icoEl.hidden = true; c.monoEl.hidden = true; c.el.classList.add('con-mini');
  }
  // Length plus a sampled hash: cheap, enough to tell two screenshots apart.
  function firmaUrl(u) {
    let x = 2166136261; const paso = Math.max(1, Math.floor(u.length / 400));
    for (let i = 0; i < u.length; i += paso) x = Math.imul(x ^ u.charCodeAt(i), 16777619);
    return u.length + ':' + (x >>> 0);
  }
  // Is the card inside the window and at least ~60 px on screen? (off screen or tiny at a far zoom: no picture needed)
  function enPantalla(c) {
    const r = c.el.getBoundingClientRect();
    return r.width >= 60 && r.height >= 60 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
  }
  const MINI_MS = 8000;
  cadaSiVisible(MINI_MS, () => { for (const c of tarjetas) if (c.tipo === 'app' && visible(c) && enPantalla(c)) refrescarMini(c); });

  // Sub-agents this Claude launched (Agent tool): one square each outside the card, on its right, joined to it by a thin line.
  // Built again only when the list or the card size changes; the running times tick in the 1 s clock below.
  function pintarSubs(c) {
    const subs = !c.tipo && Array.isArray(c.subagentes) ? c.subagentes : [];
    const tareas = !c.tipo && Array.isArray(c.tareas) ? c.tareas : [];   // background shell tasks: smaller squares after the sub-agents
    const firma = [...subs, ...tareas].map((x) => x.id + (x.fin ? '1' : '0')).join(',') + `|${c.caja.w}x${c.caja.h}`;
    if (firma === c.subsFirma) return;
    c.subsFirma = firma;
    const n = subs.length + tareas.length;
    if (c.subsN !== n) { c.subsN = n; alCaja(c); }   // the card's footprint changed: its team frame grows / shrinks with it
    if (!subs.length && !tareas.length) { if (c.subsEl) { c.subsEl.remove(); c.subsEl = null; } return; }
    if (!c.subsEl) {
      c.subsEl = h('div', { class: 'ext-subs', role: 'list', 'aria-label': S.externas.subagentes(0, 0) });
      c.el.append(c.subsEl);
    }
    const cajas = cajasSubs(c.caja.w, c.caja.h, subs.length + tareas.length);
    const m = 0;   // task squares are the same size as sub-agent ones (dashed edge)
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'ext-subs-lineas'); svg.setAttribute('aria-hidden', 'true');
    const linea = (d, fin, extra = '') => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('class', 'sub-linea' + (fin ? ' fin' : '') + extra); svg.append(p); };
    subs.forEach((x, i) => linea(cajas[i].d, x.fin));
    tareas.forEach((x, j) => { const k = cajas[subs.length + j]; linea(curva({ x: c.caja.w, y: c.caja.h / 2 }, { x: k.x + m, y: k.y + SUB.lado / 2 }), x.fin, ' tarea'); });
    const vivos = subs.filter((x) => !x.fin).length;
    c.subsEl.setAttribute('aria-label', S.externas.subagentes(vivos, subs.length));
    const tiempo = (x) => h('time', { class: 'es-t', 'data-desde': String(x.desde) }, x.fin ? S.externas.subListo : duracion(Date.now() - x.desde));
    c.subsEl.replaceChildren(svg, ...subs.map((x, i) => h('div', { class: 'ext-sub' + (x.fin ? ' fin' : ''), role: 'listitem',
      style: { transform: `translate(${cajas[i].x}px, ${cajas[i].y}px)` }, title: [x.desc, x.tipo, x.modelo].filter(Boolean).join(' · ') },
      h('div', { class: 'es-cab' }, h('i', { class: 'es-punto', 'aria-hidden': 'true' }, x.fin ? '✓' : ''), h('span', { class: 'es-tipo' }, x.tipo || 'agent')),
      h('div', { class: 'es-desc' }, x.desc),
      h('div', { class: 'es-pie' }, x.modelo ? h('span', { class: 'es-mod' }, x.modelo) : '', tiempo(x)))),
    ...tareas.map((x, j) => { const k = cajas[subs.length + j]; return h('div', { class: 'ext-sub ext-tarea' + (x.fin ? ' fin' : '') + (x.mal ? ' mal' : ''), role: 'listitem',
      style: { transform: `translate(${k.x + m}px, ${k.y + m}px)` }, title: x.desc },
      h('div', { class: 'es-cab' }, h('i', { class: 'es-punto', 'aria-hidden': 'true' }, x.fin ? (x.mal ? '✗' : '✓') : ''), h('span', { class: 'es-tipo' }, 'task')),
      h('div', { class: 'es-desc' }, x.desc),
      h('div', { class: 'es-pie' }, tiempo(x))); }));
  }


  // One repaint per frame per card: several view events in a row draw once.
  function pintarVista(c) {
    if (c.tipo) { pintarShell(c); return; }
    if (c.rafVista) return;
    c.rafVista = requestAnimationFrame(() => { c.rafVista = 0; if (porId(c.id) === c) dibujarVista(c); });
  }
  const nodoEntrada = (e) => e.k === 'u' ? h('div', { class: 'v-u' }, h('span', { class: 'v-sig' }, '>'), h('span', { class: 'v-t' }, e.t))
    : e.k === 'a' ? h('div', { class: 'v-a' }, e.t)
    : h('div', { class: 'v-h' + (e.ok === false ? ' mal' : e.ok === true ? ' bien' : ' en-curso') }, h('span', { class: 'v-punto' }, '●'), h('span', { class: 'v-t' }, e.t));
  function dibujarVista(c) {
    const v = c.vista, cont = c.vivo;
    const abajo = c.pegado !== false;
    const es = v ? v.entradas.slice(-MAX_MOSTRADAS) : [];
    // Same view as the last drawing (same rev, request and buttons): nothing to rebuild.
    const sig = `${v ? v.rev : -1}|${v && v.pedido ? JSON.stringify(v.pedido) : ''}|${puedeRecibir(c) ? 1 : 0}|${es.length}`;
    if (sig === c.vistaSig) { pintarSubs(c); pintarResumen(c); return; }
    c.vistaSig = sig;
    // When the entries already drawn did not change, only the new ones at the end are added.
    const antes = c.entFirmas || [], firmas = es.map((e) => `${e.k}|${e.ok}|${e.t}`);
    const incremental = antes.length > 0 && antes.length <= firmas.length && antes.every((f, i) => f === firmas[i]) && c.entNodos && c.entNodos.length === antes.length;
    const nuevas = (incremental ? es.slice(antes.length) : es).map(nodoEntrada);
    c.entFirmas = firmas; c.entNodos = incremental ? [...c.entNodos, ...nuevas] : nuevas;
    const nodos = [];   // the tail after the entries: the empty note and the request
    if (!es.length) nodos.push(h('div', { class: 'v-vacio' }, S.externas.sinActividad));
    pintarSubs(c);
    const p = v && v.pedido;
    if (p) {
      const cuerpo = p.tipo === 'pregunta'
        ? p.preguntas.map((q) => h('div', { class: 'v-preg' }, h('div', { class: 'v-q' }, q.pregunta),
          q.opciones.length ? h('ol', { class: 'v-ops' }, q.opciones.map((o) => h('li', {}, h('b', {}, o.label), o.descripcion ? h('small', {}, ' — ' + o.descripcion) : ''))) : ''))
        : [h('div', { class: 'v-q' }, p.texto), p.detalle && p.detalle !== p.texto ? h('div', { class: 'v-det' }, p.detalle) : '', p.espera && p.espera !== p.texto ? h('div', { class: 'v-det' }, p.espera) : ''];
      // Buttons answer from the card (one key through paddock-run): Yes = 1, Always = 2 (on a two-option prompt 2 is No: still safe), No = Esc.
      // A single question: one button per option (its number). Several questions or none: jump to the terminal as before.
      const boton = (txt, dato, cls = '') => h('button', { class: 'v-resp ' + cls, type: 'button', on: { click: (e) => { e.stopPropagation(); responder(c, dato); } } }, txt);
      let botones = null;
      if (puedeRecibir(c)) {
        if (p.tipo === 'permiso') botones = [boton(S.externas.respSi, '1', 'si'), boton(S.externas.respSiempre, '2'), boton(S.externas.respNo, '\x1b', 'no')];
        else if (p.preguntas.length === 1 && p.preguntas[0].opciones.length && p.preguntas[0].opciones.length <= 9) botones = p.preguntas[0].opciones.map((o, i) => boton(`${i + 1} · ${o.label}`, String(i + 1)));
      }
      nodos.push(h('div', { class: 'v-pedido ' + p.tipo, role: 'alert' }, h('b', { class: 'v-pt' }, p.tipo === 'pregunta' ? S.externas.pidePregunta : S.externas.pidePermiso), ...cuerpo,
        botones ? h('div', { class: 'v-resps' }, ...botones) : '', h('small', { class: 'v-sal' }, botones ? S.externas.oSaltar : S.externas.saltarResponder)));
    }
    if (incremental) { for (const n of c.colaNodos || []) n.remove(); cont.append(...nuevas, ...nodos); }
    else cont.replaceChildren(...c.entNodos, ...nodos);
    c.colaNodos = nodos;
    pintarResumen(c);
    if (abajo) cont.scrollTop = cont.scrollHeight;
    c.sinVista = !v;
  }

  // How full its context is: "ctx 64%" (amber from 70%, a hint to /clear or /compact soon).
  function pintarCtx(c) {
    const v = c.vista, n = v && v.ctx, w = v && v.ventana;
    c.ctxEl.hidden = !n || !w;
    if (c.ctxEl.hidden) return;
    const p = Math.min(100, Math.round((n / w) * 100));
    c.ctxEl.textContent = S.externas.ctx(p); c.ctxEl.title = S.externas.ctxTitulo(Math.round(n / 1000), Math.round(w / 1000));
    c.ctxEl.classList.toggle('lleno', p >= 70);
  }
  // Estimated API-equivalent cost of the session ("$1.23"); "≥" when only the recent part of the log was counted.
  function pintarCosto(c) {
    const v = c.vista, usd = v && v.costo;
    c.costoEl.hidden = !(usd > 0);
    if (c.costoEl.hidden) return;
    c.costoEl.textContent = (v.costoParcial ? '≥' : '') + formatoUsd(usd); c.costoEl.title = S.externas.costoTitulo + (v.costoParcial ? ' ' + S.externas.costoParcial : '');
  }
  function pintarResumen(c) {
    if (!c.resEl) return;
    pintarCtx(c); pintarCosto(c);
    const ped = pedidoDe(c), ahora = lastLine(c);
    const linea = (el, rotulo, t) => { el.replaceChildren(h('b', {}, rotulo), t); el.title = t; el.hidden = !t; };
    linea(c.resPedEl, S.mapa.pedido, ped); linea(c.resAhoraEl, S.mapa.ahora, ahora);
    c.resEl.hidden = !ped && !ahora;
    c.el.classList.toggle('con-resumen', !c.resEl.hidden);
  }

  // ---------- the line to write ----------
  // Puts text at the cursor of the card's line, with a space before it when needed.
  function insertar(c, t) {
    const el = c.escEl, a = el.selectionStart ?? el.value.length, b = el.selectionEnd ?? a;
    const antes = el.value.slice(0, a), pre = antes && !/\s$/.test(antes) ? ' ' : '';
    el.value = antes + pre + t + el.value.slice(b);
    const p = a + pre.length + t.length; el.focus(); el.setSelectionRange(p, p); ajustarAlto(c);
  }
  // The line grows with what you write (Shift+Enter adds a line), up to 6 lines; the live view moves up with it.
  function ajustarAlto(c) {
    const el = c.escEl; el.style.height = 'auto';
    const alto = Math.min(Math.max(28, el.scrollHeight + 2), 120);
    el.style.height = alto + 'px'; c.el.style.setProperty('--linea-h', alto + 'px');
  }
  const citarRuta = (r) => (/[\s'"\\]/.test(r) ? "'" + r.replace(/'/g, "'\\''") + "'" : r);
  // A picture (pasted or dropped without a path) → PNG in a private temp folder → its path.
  async function rutaDeImagen(f) {
    if (!f || f.size > 25 * 1024 * 1024) throw new Error(S.externas.imagenGrande);
    const url = URL.createObjectURL(f);
    try {
      const im = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error('image')); i.src = url; });
      const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight;
      cv.getContext('2d').drawImage(im, 0, 0);
      const r = await window.paddock.imagenes.exportar(cv.toDataURL('image/png'));
      if (!r || !r.ruta) throw new Error('');
      return citarRuta(r.ruta);
    } finally { URL.revokeObjectURL(url); }
  }
  // Answer what the agent asks (permission / a question) with one key, without jumping to its terminal.
  async function responder(c, dato) {
    if (!puedeRecibir(c) || c.estado !== 'necesita') return;
    const r = await window.paddock.externas.enviar(c.id, dato, 'keys').catch((e) => ({ ok: false, error: String((e && e.message) || e) }));
    if (!r || !r.ok) avisar(S.externas.escribirFallo(r && r.error), 'mal');
  }

  // Trust the folder of a starting Claude (one Enter through paddock-run). Asked once per card.
  async function confiar(c) {
    if (!c.confiar || c.confiando) return true;
    c.confiando = true;
    const r = await window.paddock.externas.enviar(c.id, '\r', 'keys').catch((e) => ({ ok: false, error: String((e && e.message) || e) }));
    if (!r || !r.ok) { c.confiando = false; avisar(S.externas.escribirFallo(r && r.error), 'mal'); return false; }
    c.confiar = false; pintarEstado(c); pintarShell(c);
    return true;
  }
  // A message written while Claude was starting: it goes once the session is Ready (a short pause so its prompt is listening).
  function vaciarCola(c) {
    if (!c.enCola || c.colaReloj || !listaParaCola(c)) return;
    c.colaReloj = setTimeout(async () => {
      c.colaReloj = null;
      if (porId(c.id) !== c || !c.enCola || !listaParaCola(c)) return;   // the card was closed during the pause: nothing goes
      const texto = c.enCola; c.enCola = '';
      const r = await window.paddock.externas.enviar(c.id, texto).catch((e) => ({ ok: false, error: String((e && e.message) || e) }));
      if (r && r.ok) avisar(S.externas.colaEnviada(c.nombre), '', 2200);
      else { if (!c.escEl.value.trim()) { c.escEl.value = texto; ajustarAlto(c); } avisar(S.externas.escribirFallo(r && r.error), 'mal'); }
    }, 700);
  }

  // ---------- the chip, the header and the state ----------
  function pintarEstado(c) {
    const e = estadoTarjeta(c, c.fin);
    c.el.dataset.estado = e;
    c.el.classList.toggle('en-fondo', e === 'trabajando' && c.fondo === true);
    c.el.classList.toggle('terminada', !!c.fin);
    const atascada = c.atascado === true && !c.fin && e === 'trabajando';   // stuck?: set by the main process (no transcript growth)
    c.atascoEl.hidden = !atascada; c.el.classList.toggle('atascada', atascada);
    if (atascada) c.atascoEl.title = S.atasco.titulo(ajustes().atasco ?? 10);
    c.chip.lastChild.textContent = etiquetaEstado(c);
    c.tiempoEl.dataset.desde = String(c.desde || '');
    c.tiempoEl.textContent = !c.fin && c.desde ? duracion(Date.now() - c.desde) : '';
    c.chip.title = c.necesita && !c.fin ? (c.espera || etiquetaEstado(c)) : etiquetaEstado(c);
    c.wsEl.hidden = !(c.ventana && c.ventana.ws !== null && c.ventana.ws !== undefined);
    if (!c.wsEl.hidden) { c.wsEl.textContent = S.externas.espacio(c.ventana.wsNombre || c.ventana.ws); c.wsEl.title = S.externas.espacioTitulo(c.ventana.ws, c.ventana.wsNombre); }
    c.irEl.disabled = !c.ventana || !!c.fin;
    if (c.retomarEl) c.retomarEl.hidden = !puedeRetomar(c);
    c.irEl.title = c.irEl.ariaLabel = c.ventana ? (c.tipo === 'app' ? S.externas.irApp : S.externas.irBoton) : S.externas.sinVentana;
    // A terminal card (Shell, Claude, starting) can always be closed from its ✕: live, it closes the real window (asks first); ended, it just goes.
    c.cerrarEl.hidden = !(c.fin || (c.ventana && c.tipo !== 'app'));
    c.cerrarEl.title = c.cerrarEl.ariaLabel = c.fin ? S.externas.cerrarTarjeta : S.externas.cerrarVentanaBoton;
    c.nombreEl.textContent = c.tipo === 'shell' ? (c.titulo || S.externas.shellEtiqueta) : c.nombre; c.nombreEl.title = c.tipo ? (c.titulo || '') : S.externas.renombrar;
    if (c.tipo === 'app') { c.tareaEl.textContent = c.titulo && c.titulo !== c.nombre ? '· ' + c.titulo : ''; c.tareaEl.title = c.titulo; c.tareaEl.hidden = !c.tareaEl.textContent; }   // an app block: its window title
    else { c.tareaEl.textContent = c.tarea && c.tipo !== 'pendiente' ? '· ' + c.tarea : ''; c.tareaEl.title = c.tarea || ''; c.tareaEl.hidden = !c.tarea || c.tipo === 'pendiente'; }
    c.el.setAttribute('aria-label', `${c.tipo === 'shell' ? (c.titulo || S.externas.shellEtiqueta) : c.nombre} · ${etiquetaEstado(c)}`);
    c.fuera.hidden = !!c.tipo; c.el.classList.toggle('sin-vista', !!c.tipo); c.el.dataset.tipo = c.tipo || 'claude';
    c.ordEl.hidden = !puedeRecibir(c); c.filaBtn.hidden = !puedeRecibir(c); c.roEl.hidden = !!c.tipo || puedeRecibir(c) || !!c.fin;
    c.lineaEl.hidden = !puedeEscribir(c); c.escEl.setAttribute('aria-label', S.externas.escribirAria(c.nombre));
    c.escEl.placeholder = c.tipo === 'pendiente' && c.confiar ? S.externas.confiarEscribir : S.externas.escribir;
    c.el.classList.toggle('con-ordenes', puedeEscribir(c));
    c.sub.textContent = c.tipo === 'app' ? '' : base(c.carpeta) || '/'; c.sub.title = c.tipo === 'app' ? '' : corta(c.carpeta, home);
    c.el.title = '';
    dibujarCable(c);
  }

  async function saltar(c) {
    if (!c || c.fin || c.yendo) return;
    if (!c.ventana) { avisar(S.externas.sinVentana, 'mal'); return; }
    c.yendo = true; setTimeout(() => { c.yendo = false; }, 700);   // a double click is one jump
    c.irEl.classList.add('yendo');
    const r = await window.paddock.externas.ir(c.id).catch((e) => ({ ok: false, error: String((e && e.message) || e) }));
    c.irEl.classList.remove('yendo');
    if (!r || !r.ok) avisar(S.externas.fallo(r && r.error), 'mal');
  }

  // Resume: `claude --resume <id>` in a new background terminal (main process). The old card leaves; the new session takes its place and name.
  async function retomar(c) {
    if (!puedeRetomar(c) || c.retomando) return;
    c.retomando = true; c.retomarEl.disabled = true;
    const r = await window.paddock.externas.retomar(c.id, c.carpeta).catch((e) => ({ ok: false, error: String((e && e.message) || e) }));
    c.retomando = false; c.retomarEl.disabled = false;
    if (!r || !r.ok) { avisar(S.retomar.fallo(r && r.error), 'mal'); return; }
    avisar(S.retomar.abriendo(c.nombre), '', 3200);
    retomadas = recordarRetomada(retomadas, c);
    quitar(c);
  }

  // `paddock key close`: ask first, then close the REAL terminal window through the main process (it re-checks the window belongs to the session).
  async function cerrarVentana(c) {
    if (!c) return false;
    if (c.fin) { quitar(c); return true; }
    if (!c.ventana) { avisar(S.externas.sinVentana, 'mal'); return false; }
    const app = c.tipo === 'app';
    if (!(await confirmar({ titulo: app ? S.externas.cerrarTituloApp(c.nombre) : S.externas.cerrarTitulo(c.nombre), texto: S.externas.cerrarTexto, si: app ? S.externas.cerrarSiApp : S.externas.cerrarSi, peligro: true }))) return false;
    const r = await window.paddock.externas.cerrar(c.id).catch((e) => ({ ok: false, error: String((e && e.message) || e) }));
    if (!r || !r.ok) { avisar(S.externas.fallo(r && r.error), 'mal'); return false; }
    return true;
  }

  // ---------- focus, big, focus mode ----------
  function desenfocar() {
    if (!enfocada) return;
    const v = enfocada; enfocada = null; v.el.classList.remove('foco'); dibujarCable(v); alCambiar();
  }
  function enfocar(c, teclado = true) {
    if (!c) { desenfocar(); return; }
    if (enfocada && enfocada !== c) desenfocar();
    if (!tarjetas.includes(c)) return;   // a stale reference: the card is gone
    alFoco(c);                                   // the Paddock console that had the focus lets go of it
    enfocada = c; c.el.classList.add('foco'); c.el.style.zIndex = String(z());
    tarjetas.splice(tarjetas.indexOf(c), 1); tarjetas.push(c);
    dibujarCable(c);
    if (teclado) c.el.focus({ preventScroll: true });
    alCambiar();
  }
  const salirGrande = (c) => { c.antes = null; c.vistaAntes = null; c.total = false; c.el.classList.remove('grande', 'foco-total'); document.body.classList.remove('modo-foco'); };
  function restaurarGrande(c, animar = true) {
    c.caja = c.antes; const v = c.vistaAntes; salirGrande(c);
    if (v) { if (animar) tablero.animarA(v, 220); else tablero.fijar(v); }
  }
  function agrandar(c, total = false) {
    if (c.antes) {
      const eraTotal = c.total;
      restaurarGrande(c, !total || eraTotal);
      if (!total || eraTotal) { enfocar(c); colocar(c); alGuardar(); return; }
    }
    const W = tablero.ancho(), H = tablero.alto();
    c.antes = { ...c.caja }; c.vistaAntes = { ...tablero.vista }; c.el.classList.add('grande'); c.total = total;
    if (total) {
      document.body.classList.add('modo-foco'); c.el.classList.add('foco-total');
      c.caja = { x: Math.round(-W / 2), y: Math.round(-H / 2 + FOCO_ARRIBA), w: W, h: H - FOCO_ARRIBA };
      tablero.fijar({ x: 0, y: 0, z: 1 });
    } else {
      const a = tablero.aMundo(ZONA.izq, ZONA.arriba), b = tablero.aMundo(W - ZONA.der, H - ZONA.abajo);
      const w = Math.round(W - ZONA.izq - ZONA.der - 90), hh = Math.round(H - ZONA.arriba - ZONA.abajo - 90);
      c.caja = { x: Math.round((a.x + b.x) / 2 - w / 2), y: Math.round((a.y + b.y) / 2 - hh / 2), w, h: hh };
      tablero.encuadrar([c.caja]);
    }
    enfocar(c); colocar(c); pintarVista(c); alGuardar();
  }
  function salirFoco() { const f = enFoco(); if (!f) return false; restaurarGrande(f, false); colocar(f); alGuardar(); return true; }
  function irA(c) { if (!c) return; tablero.encuadrar([c.caja]); enfocar(c); }

  // ---------- move and resize (same gesture as the consoles) ----------
  // alClic: a plain click (the pointer travelled less than 5 px) on the dragged element (jump to the terminal).
  function arrastre(el, c, alMover, alClic = null) {
    el.style.touchAction = 'none';   // a finger drags the card instead of being taken by the browser for scrolling (pointercancel)
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button, input, textarea') || c.antes) return;
      e.preventDefault(); e.stopPropagation();
      enfocar(c, false);
      const ini = { x: e.clientX, y: e.clientY, caja: { ...c.caja } };
      try { el.setPointerCapture(e.pointerId); } catch {} c.el.classList.add('moviendo'); document.body.classList.add('arrastrando');
      // A click is not a move: the card stays still (and is not pinned) until the pointer travels 5 px.
      let arrastrado = false;   // once past the threshold it is a drag for good: coming back to the start is not a click
      const mover = (m) => { if (m.pointerId === e.pointerId && !(alClic && !arrastrado && esClic({ x: e.clientX, y: e.clientY }, { x: m.clientX, y: m.clientY }))) { arrastrado = true; alMover(ini, (m.clientX - ini.x) / tablero.z, (m.clientY - ini.y) / tablero.z); c.fijada = true; } };
      const soltar = (u) => {
        if (u.pointerId !== e.pointerId) return;
        el.removeEventListener('pointermove', mover); el.removeEventListener('pointerup', soltar); el.removeEventListener('pointercancel', soltar);
        c.el.classList.remove('moviendo'); document.body.classList.remove('arrastrando');
        recordar(c); alGuardar(); c.el.focus({ preventScroll: true });
        if (alClic && saltaAlSoltar({ ini: { x: e.clientX, y: e.clientY }, fin: { x: u.clientX, y: u.clientY }, arrastrado, tipoEvento: u.type, enNombre: !!e.target.closest('.nombre'), esShell: !!c.tipo })) alClic();
      };
      el.addEventListener('pointermove', mover); el.addEventListener('pointerup', soltar); el.addEventListener('pointercancel', soltar);
    });
  }

  // ---------- editable short name (double-click the name) ----------
  function editarNombre(c) {
    const inp = h('input', { class: 'nombre-edit', value: c.nombre, maxlength: '23', spellcheck: 'false', 'aria-label': S.consola.nombreAria });
    c.nombreEl.replaceWith(inp); inp.focus(); inp.select();
    let listo = false;
    const fin = (guardar) => {
      if (listo) return; listo = true;
      const v = inp.value.trim().replace(/\s+/g, ' ').slice(0, 23);
      if (guardar && v && v !== c.nombre) c.nombre = nombreLibre([...usados(), ...tarjetas.filter((t) => t !== c).map((t) => t.nombre)], v);
      inp.replaceWith(c.nombreEl); c.nombreEl.textContent = c.nombre; recordar(c); c.el.focus({ preventScroll: true }); alCambiar(); alGuardar();
    };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') fin(true); else if (e.key === 'Escape') fin(false); });
    inp.addEventListener('blur', () => fin(true));
  }
  const renombrar = (c, v) => { if (c) { c.nombre = nombreLibre([...usados(), ...tarjetas.filter((t) => t !== c).map((t) => t.nombre)], String(v).trim().slice(0, 23)); pintarEstado(c); recordar(c); alCambiar(); alGuardar(); } };

  // A plain click on the live view of an agent card jumps too (text selection and the scrollbar are not clicks).
  function clicEnCuerpo(c) {
    let ini = null;
    c.vivo.addEventListener('pointerdown', (e) => {
      const barra = e.offsetX > c.vivo.clientWidth || e.offsetY > c.vivo.clientHeight;
      ini = e.button === 0 && !barra && !e.target.closest('button, a, input') ? { x: e.clientX, y: e.clientY } : null;
    });
    c.vivo.addEventListener('pointerup', (e) => {
      const i = ini; ini = null;
      if (i && !c.antes && esClic(i, { x: e.clientX, y: e.clientY }) && !String(getSelection()).length) saltar(c);
    });
  }

  // ---------- create / remove a card ----------
  function crear(x) {
    let guardada = memoria.get(x.id);
    if (!guardada) { const he = heredar(retomadas, x); retomadas = he.lista; if (he.guardada) guardada = he.guardada; }   // after Resume
    const espacio = guardada && guardada.espacio ? guardada.espacio : espacioActivo();
    const proyecto = x.proyecto || x.carpeta || '';
    // A new card without a saved place goes next to the cards of its project; a saved place always wins.
    const caja = cajaParaTarjeta(guardada && guardada.caja, [...ocupadas(espacio)], tablero.centroMundo(),
      { proyecto, miembros: tarjetas.filter((t) => t.espacio === espacio && !t.fin).map((t) => ({ proyecto: t.proyecto, caja: t.caja })) });
    const tipo = x.tipo || '';
    const ag = tipo === 'shell' ? { nombre: 'Shell', color: '#8C8279' } : tipo === 'app' ? { nombre: x.nombre || 'App', color: '#6E8FB8' } : (agentes() || []).find((a) => a.id === 'claude') || { nombre: 'Claude Code', color: '#D97757' };
    const nombre = tipo === 'shell' ? (x.titulo || 'Shell') : tipo === 'app' ? (x.nombre || 'App') : tipo ? 'Claude' : elegirAlias(guardada && guardada.nombre, [...usados(), ...tarjetas.filter((t) => !t.tipo).map((t) => t.nombre)]);
    const c = { id: x.id, n: x.n, tipo, subagentes: x.subagentes || [], tareas: x.tareas || [], titulo: x.titulo || '', proyecto, nombre, tarea: x.tarea || '', puedeOrdenes: !!x.puedeOrdenes, carpeta: x.carpeta, estado: x.estado, fondo: x.fondo === true, atascado: x.atascado === true, necesita: x.necesita, desde: tipo ? x.desde : desdeEstado(null, x), ventana: x.ventana, espera: x.espera || '', confiar: !!x.confiar, enCola: '',
      fin: null, fijada: !!(guardada && guardada.fija && tipo), caja, espacio, antes: null, vistaAntes: null, total: false, vista: null, pegado: true, agente: ag, yendo: false };
    c.equipo = (guardada && guardada.equipo) || null;
    c.nombreHeredado = (guardada && guardada.nombre) || '';   // a starting card that took the place of a resumed one keeps its name   // team (group) this card belongs to, saved with the board
    c.numEl = h('span', { class: 'num-cab', hidden: true });
    c.nombreEl = h('b', { class: 'nombre' }, c.nombre);
    c.tareaEl = h('span', { class: 'ext-tarea', hidden: true });
    c.ordEl = h('span', { class: 'ext-ord', hidden: true, title: S.externas.recibeOrdenes, 'aria-label': S.externas.recibeOrdenes }, icono('enviar', 11), S.externas.ordenes);
    c.roEl = h('div', { class: 'ext-ro', title: S.externas.soloLecturaAyuda }, S.externas.soloLectura);
    // A line to write to the agent from the card itself (only when it takes orders: started with paddock-run). Enter sends, Esc leaves.
    c.escEl = h('textarea', { class: 'ext-escribir', rows: '1', spellcheck: 'false', autocomplete: 'off', placeholder: S.externas.escribir, 'aria-label': S.externas.escribirAria(c.nombre) });
    c.escEl.addEventListener('input', () => ajustarAlto(c));
    c.micEl = h('button', { class: 'ext-mic', type: 'button', title: S.externas.dictar, 'aria-label': S.externas.dictar, 'aria-pressed': 'false' }, icono('microfono', 14));
    c.lineaEl = h('div', { class: 'ext-linea', hidden: true }, c.escEl, c.micEl);
    c.hist = []; c.histI = -1; c.borrador = '';
    // Dictation into this line (hold the microphone): the text lands here, Enter is still yours.
    c.micEl.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); try { c.micEl.setPointerCapture(e.pointerId); } catch {}
      dictar({ boton: c.micEl, campo: c.escEl, placeholder: S.externas.escribir, alTexto: (t) => insertar(c, t) }); });
    c.micEl.addEventListener('pointerup', () => { pararDictado(); c.micEl.blur(); });
    c.micEl.addEventListener('pointercancel', () => pararDictado());
    // Paste a picture: it is saved as a PNG and its path goes into the line (Claude Code reads images by path).
    c.escEl.addEventListener('paste', async (e) => {
      const f = [...((e.clipboardData && e.clipboardData.items) || [])].find((i) => i.kind === 'file' && /^image\//.test(i.type));
      if (!f) return;
      e.preventDefault();
      try { insertar(c, await rutaDeImagen(f.getAsFile())); } catch (er) { avisar(S.externas.imagenFallo(er && er.message), 'mal'); }
    });
    // Drop files (from a file manager): their paths go into the line.
    c.escEl.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; } });
    c.escEl.addEventListener('drop', async (e) => {
      const fs = [...((e.dataTransfer && e.dataTransfer.files) || [])];
      if (!fs.length) return;
      e.preventDefault(); e.stopPropagation();
      const rutas = [];
      for (const f of fs) {
        let r = ''; try { r = window.paddock.rutaArchivo(f); } catch {}
        if (!r && /^image\//.test(f.type)) { try { r = await rutaDeImagen(f); } catch {} }
        if (r) rutas.push(r);
      }
      if (rutas.length) insertar(c, rutas.map(citarRuta).join(' ')); else avisar(S.externas.archivoFallo, 'mal');
    });
    c.escEl.addEventListener('keydown', async (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); c.escEl.blur(); c.el.focus(); return; }
      // Up / Down: what you sent to this agent before (like a shell)
      const v = c.escEl.value, enBorde = e.key === 'ArrowUp' ? !v.slice(0, c.escEl.selectionStart).includes('\n') : !v.slice(c.escEl.selectionEnd).includes('\n');
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && enBorde && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault(); e.stopPropagation();
        if (!c.hist.length) return;
        if (c.histI === -1) { if (e.key === 'ArrowDown') return; c.borrador = c.escEl.value; c.histI = c.hist.length; }
        c.histI += e.key === 'ArrowUp' ? -1 : 1;
        if (c.histI < 0) c.histI = 0;
        if (c.histI >= c.hist.length) { c.histI = -1; c.escEl.value = c.borrador; } else c.escEl.value = c.hist[c.histI];
        c.escEl.setSelectionRange(c.escEl.value.length, c.escEl.value.length); ajustarAlto(c);
        return;
      }
      if (e.key !== 'Enter' || e.isComposing || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
      e.preventDefault(); e.stopPropagation();
      const texto = c.escEl.value.trim();
      if (!texto || c.escEl.disabled) return;
      if (c.tipo === 'pendiente') {   // still starting: trust the folder if it asks, keep the message on the card until Claude is ready
        if (c.confiar && !(await confiar(c))) return;
        c.enCola = c.enCola ? c.enCola + '\n' + texto : texto;
        if (c.hist[c.hist.length - 1] !== texto) c.hist.push(texto);
        c.escEl.value = ''; ajustarAlto(c); pintarShell(c); avisar(S.externas.enEsperaCola(c.nombre), '', 2600);
        return;
      }
      c.escEl.disabled = true;
      const r = await window.paddock.externas.enviar(c.id, texto).catch((er) => ({ ok: false, error: String((er && er.message) || er) }));
      c.escEl.disabled = false;
      if (r && r.ok) { if (c.hist[c.hist.length - 1] !== texto) c.hist.push(texto); if (c.hist.length > 50) c.hist.shift(); c.histI = -1; c.borrador = ''; c.escEl.value = ''; ajustarAlto(c); if (r.enCola) avisar(S.externas.escribirCola(c.nombre), '', 3200); }
      else avisar(S.externas.escribirFallo(r && r.error), 'mal');
      c.escEl.focus();
    });
    c.sub = h('span', { class: 'sub' });
    c.wsEl = h('span', { class: 'ext-ws', hidden: true });
    c.ctxEl = h('span', { class: 'ext-ctx', hidden: true });
    c.atascoEl = h('span', { class: 'insignia-atasco', hidden: true, role: 'status' }, S.atasco.insignia);   // working but its transcript has not grown for a while
    c.costoEl = h('span', { class: 'ext-ctx ext-costo', hidden: true });
    c.tiempoEl = h('time', { class: 'ext-tiempo' });
    c.puertosEl = h('span', { class: 'puertos-chips', hidden: true });   // servers (ports) of this agent: see puertos.js
    c.chip = h('span', { class: 'chip' }, h('i'), h('span', {}, ''));
    c.irEl = h('button', { class: 'b-cab b-ir', on: { click: (e) => { e.stopPropagation(); saltar(c); } } }, icono('externa', 14));
    c.retomarEl = h('button', { class: 'b-cab b-retomar', type: 'button', hidden: true, title: S.retomar.titulo, 'aria-label': S.retomar.titulo, on: { click: (e) => { e.stopPropagation(); retomar(c); } } }, icono('play', 12), S.retomar.boton);   // a starting card becomes a session later: always built, shown only when it can resume
    c.cerrarEl = h('button', { class: 'b-cab', hidden: true, title: S.externas.cerrarTarjeta, 'aria-label': S.externas.cerrarTarjeta, on: { click: (e) => { e.stopPropagation(); if (c.fin) quitar(c); else cerrarVentana(c); } } }, icono('cerrar', 14));
    // An app card: Minimize hides the window (the app keeps running, e.g. music keeps playing); its dock icon brings it back.
    c.minEl = tipo === 'app' ? h('button', { class: 'b-cab b-min', title: S.externas.minimizar, 'aria-label': S.externas.minimizar, on: { click: async (e) => {
      e.stopPropagation();
      const r = await window.paddock.apps.minimizar(String(x.app || String(x.id).replace(/^ap-/, ''))).catch((er) => ({ ok: false, error: String((er && er.message) || er) }));
      if (!r || !r.ok) avisar(S.externas.fallo(r && r.error), 'mal'); else avisar(S.externas.minimizada(c.nombre), '', 3200);
    } } }, icono('minimizar', 14)) : '';
    c.filaBtn = h('button', { class: 'b-cab b-fila', hidden: true, title: S.filas.menu, 'aria-label': S.filas.menu, on: { click: (e) => { e.stopPropagation(); alFila(c); } } }, icono('lista', 14));
    c.fuera = h('span', { class: 'ext-insignia', title: tipo === 'app' ? S.externas.fueraApp : S.externas.fuera }, icono('externa', 11));
    c.cab = h('header', { class: 'cab' }, fichaAgente(ag, 18), tipo === 'app' ? '' : bolaAgente(), c.numEl, c.nombreEl, c.tareaEl, c.fuera, c.ordEl, c.wsEl, c.sub, h('span', { class: 'hueco' }), c.atascoEl, c.costoEl, c.ctxEl, c.tiempoEl, c.puertosEl, c.chip, h('span', { class: 'botones' }, c.retomarEl, c.filaBtn, c.minEl, c.irEl, c.cerrarEl));
    c.vivo = h('div', { class: 'ext-vivo', role: 'log', 'aria-live': 'off', 'aria-label': S.externas.aria });
    // Big cards: what you asked and what it does now (same as the Pit wall), right under the header.
    c.resPedEl = h('div', { class: 'r-linea' }); c.resAhoraEl = h('div', { class: 'r-linea' });
    c.resEl = h('div', { class: 'ext-resumen', hidden: true }, c.resPedEl, c.resAhoraEl);
    c.vivo.style.fontSize = `${ajustes().letra}px`;
    c.asa = h('div', { class: 'asa', title: S.consola.redimensionar });
    c.el = h('article', { class: 'consola externa entrando', tabindex: '0', 'data-estado': x.estado, 'data-id': 'ext:' + x.id, 'data-externa': x.id }, c.cab, h('div', { class: 'cuerpo' }, c.resEl, c.vivo, c.roEl, c.lineaEl), c.asa);
    if (tipo !== 'app') darColor(c, 'x' + x.id);   // its own color: ball, edge and thread
    c.el.style.zIndex = String(z());
    mundo.append(c.el);
    tarjetas.push(c);
    colocar(c);
    setTimeout(() => c.el.classList.remove('entrando'), 220);
    c.vivo.addEventListener('scroll', () => { c.pegado = c.vivo.scrollTop + c.vivo.clientHeight >= c.vivo.scrollHeight - 24; });
    c.el.addEventListener('pointerdown', () => { if (enfocada !== c) enfocar(c, false); }, true);
    c.el.addEventListener('focusin', () => { if (enfocada !== c) enfocar(c, false); });
    // A click jumps (the name is the exception: a double click on it renames an agent card); a double click anywhere else is just two clicks.
    c.cab.addEventListener('dblclick', (e) => { if (e.target.closest('.nombre') && !c.tipo) editarNombre(c); });
    const mover = (ini, dx, dy) => { c.caja = { ...ini.caja, x: Math.round(ini.caja.x + dx), y: Math.round(ini.caja.y + dy) }; colocar(c); };
    arrastre(c.cab, c, mover, () => saltar(c));
    if (tipo) arrastre(c.vivo, c, mover, () => saltar(c));          // a shell / pending card has nothing to select or scroll: the whole card is the handle
    else clicEnCuerpo(c);
    arrastre(c.asa, c, (ini, dx, dy) => { c.caja = { ...ini.caja, w: Math.round(Math.max(MIN.w, ini.caja.w + dx)), h: Math.round(Math.max(MIN.h, ini.caja.h + dy)) }; colocar(c); });
    c.el.addEventListener('keydown', (e) => tecla(c, e));
    c.el.classList.toggle('oculta', !visible(c));
    pintarEstado(c); pintarVista(c); recordar(c); c.memorizar = true;
    if (!tipo) window.paddock.externas.vista(c.id).then((v) => { if (v && porId(c.id) === c && !c.vista) { c.vista = v; pintarVista(c); } }).catch(() => {});
    alNueva(c);
    return c;
  }
  function quitar(c) {
    if (!tarjetas.includes(c)) return;
    if (c.el.classList.contains('moviendo')) document.body.classList.remove('arrastrando');   // its window closed mid-drag
    if (c.antes && c.total) restaurarGrande(c, false);
    if (enfocada === c) enfocada = null;
    tarjetas.splice(tarjetas.indexOf(c), 1);
    if (c.colaReloj) { clearTimeout(c.colaReloj); c.colaReloj = null; }
    if (c.rafVista) { cancelAnimationFrame(c.rafVista); c.rafVista = 0; }
    soltarColor(c);
    c.el.remove(); if (c.cable) c.cable.remove(); if (c.pulso) c.pulso.remove();
    if (c.tipo || !c.fijada || c.fin) memoria.delete(c.id);
    alQuitada(c);
    alCambiar(); alGuardar();
  }

  // Keys on a focused card: Enter jumps; PgUp/PgDn/Home/End scroll the live view. Arrows navigate the board, they no longer scroll.
  function desplazar(c, como) {
    const v = c.vivo, pagina = Math.max(40, v.clientHeight - 40);
    if (como === 'pgup') v.scrollTop -= pagina; else if (como === 'pgdn') v.scrollTop += pagina;
    else if (como === 'home') v.scrollTop = 0; else if (como === 'end') v.scrollTop = v.scrollHeight;
  }
  function tecla(c, e) {
    if (e.target !== c.el && e.target.closest('button, input, textarea')) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const como = { PageUp: 'pgup', PageDown: 'pgdn', Home: 'home', End: 'end' }[e.key];
    if (e.key === 'Enter') { e.preventDefault(); saltar(c); }
    else if (como) { e.preventDefault(); desplazar(c, como); }
  }

  // ---------- numbers: after the consoles of this space ----------
  function numerar(nConsolas) {
    delActivo().sort((a, b) => a.n - b.n).forEach((c, i) => {
      const k = numeroTarjeta(nConsolas, i);
      c.num = k; c.numEl.textContent = k <= 9 ? String(k) : ''; c.numEl.hidden = k > 9; c.numEl.title = S.teclado.numeroTitulo(k);
    });
  }

  // ---------- the list from the main process ----------
  function poner(lista) {
    if (previa) { const antes = new Map(previa.map((y) => [y.id, y.atascado === true])); for (const x of lista) if (x.atascado === true && antes.get(x.id) === false) notificar((porId(x.id) || x).nombre, S.atasco.aviso(ajustes().atasco ?? 10), x.id); }   // once per episode
    for (const x of nuevasQueNecesitan(previa, lista)) {
      const c = porId(x.id) || x;
      notificar(c.nombre, S.externas.avisoNecesita(x.necesita), x.id);   // system notification (only when Paddock is not focused)
      avisar(`${c.nombre} · ${S.externas.avisoNecesita(x.necesita)}`, 'necesita', 15000, { texto: S.externas.verAhora, fn: () => irA(porId(x.id)) });   // and inside Paddock, when you are looking at it
    }
    previa = lista; items = lista;
    for (const { de, a } of renombrarPendientes(tarjetas, lista)) {   // the pending card is the session now: same place, same card
      const c = porId(de); if (!c) continue;
      const g = memoria.get(de); memoria.delete(de);
      const real = !idEfimero(de);   // a session sent to the background (de = the interactive one): keep its name, load the new view
      if (real) { c.vista = null; c.subsFirma = ''; }
      c.id = a; c.tipo = ''; c.nombre = real ? c.nombre : elegirAlias((g && g.nombre) || c.nombreHeredado, [...usados(), ...tarjetas.filter((t) => t !== c && !t.tipo).map((t) => t.nombre)]);
      c.el.dataset.id = 'ext:' + a; c.el.dataset.externa = a; if (!real) c.fijada = false;
      recordar(c);
      window.paddock.externas.vista(a).then((v) => { if (v && porId(a) === c && !c.vista) { c.vista = v; pintarVista(c); } }).catch(() => {});
    }
    const r = reconciliar(tarjetas, lista, Date.now(), GRACIA_MS);
    for (const x of lista) {
      const c = porId(x.id);
      if (!c) continue;
      if (c.fin) { c.fin = null; c.el.classList.remove('terminada'); }   // the same session came back
      Object.assign(c, { n: x.n, subagentes: x.subagentes || [], tareas: x.tareas || [], titulo: x.titulo || '', proyecto: x.proyecto || x.carpeta || c.proyecto, tarea: x.tarea || '', puedeOrdenes: !!x.puedeOrdenes, carpeta: x.carpeta, estado: x.estado, fondo: x.fondo === true, atascado: x.atascado === true, necesita: x.necesita, desde: x.tipo ? x.desde : desdeEstado(c, x), ventana: x.ventana, espera: x.espera || '' });
      if (x.tipo === 'pendiente') { if (!x.confiar) c.confiando = false; c.confiar = !!x.confiar && !c.confiando; }
      pintarEstado(c); pintarSubs(c); if (c.tipo) pintarShell(c); else if (c.vista) { c.vista.pedido = c.vista.pedido && x.estado === 'necesita' ? c.vista.pedido : null; pintarVista(c); }
      vaciarCola(c);
    }
    for (const x of r.nuevas) crear(x);
    for (const id of r.terminan) { const c = porId(id); if (c && c.tipo) { quitar(c); continue; }   // its window closed: a shell / pending card just goes
      if (c) { c.fin = Date.now(); c.ventana = null; if (c.vista) c.vista.pedido = null; pintarEstado(c); pintarVista(c); } }
    for (const id of r.quitar) { const c = porId(id); if (c) quitar(c); }
    alCambiar(); alGuardar();
  }
  function alVista(v) {
    const c = v && porId(v.id);
    if (!c || c.fin) return;
    c.vista = v; pintarVista(c);
  }
  // Ended cards go away after the grace period; the "time in state" label ticks.
  const reloj = cadaSiVisible(1000, () => {
    const ahora = Date.now();
    for (const c of [...tarjetas]) {
      if (c.fin) { if (!c.fijada && ahora - c.fin >= GRACIA_MS) quitar(c); continue; }
      if (c.desde) { const t = duracion(ahora - c.desde); if (c.tiempoEl.textContent !== t) c.tiempoEl.textContent = t; }
      if (c.subsEl) for (const t of c.subsEl.querySelectorAll('.ext-sub:not(.fin) .es-t')) { const x = duracion(ahora - Number(t.dataset.desde)); if (t.textContent !== x) t.textContent = x; }
    }
  });
  window.paddock.externas.alCambiar(poner);
  window.paddock.externas.alVista(alVista);
  window.paddock.externas.lista().then((l) => { if (previa === null) poner(l); }).catch(() => {});

  return {
    poner, desplazar, lista: () => items, tarjetas: () => tarjetas, delActivo, porId, visible, irA, enfocar, desenfocar, agrandar, salirFoco, saltar, numerar, cerrarVentana,
    get enfocada() { return enfocada; }, get enFoco() { return enFoco(); },
    cajas: () => delActivo().map((c) => c.caja),
    // Spaces: a hidden space's cards are only made invisible.
    mostrarEspacio: () => { if (enfocada && !visible(enfocada)) desenfocar(); for (const c of tarjetas) { c.el.classList.toggle('oculta', !visible(c)); dibujarCable(c); } },
    necesitan: () => items.filter((x) => x.estado === 'necesita').length,
    // live outside agents (Claude sessions and ones still starting), for the "active" pill; shells and app blocks are not agents
    activas: () => items.filter((x) => !x.tipo || x.tipo === 'pendiente').length,
    serializar: () => [...memoria].filter(guardable).slice(-100).map(([id, m]) => ({ id, caja: { ...m.caja }, espacio: m.espacio, ...(m.nombre ? { nombre: m.nombre } : {}), ...(m.equipo ? { equipo: m.equipo } : {}) })),
    // auto: an automatic team (same project) does not pin the card, so it still goes away when its session ends.
    asignarEquipo: (c, equipoId, { auto = false } = {}) => { c.equipo = equipoId || null; if (c.equipo && !auto) c.fijada = true; recordar(c); alGuardar(); },
    // A card that has a prompt queue is pinned (and saved) so the queue survives.
    fijar: (c) => { c.fijada = true; recordar(c); alGuardar(); },
    mover: (c, x, y) => { c.caja = { ...c.caja, x: Math.round(x), y: Math.round(y) }; c.fijada = true; colocar(c); recordar(c); alGuardar(); },
    letra: (px) => tarjetas.forEach((c) => { c.vivo.style.fontSize = `${px}px`; }),
    ruedaPropia: (e) => !!(enfocada && e.target.closest && e.target.closest('.consola') === enfocada.el && e.target.closest('.ext-vivo')),
    // Orders: cards by short name (for the order bar and `paddock send`), and delivery through the paddock-run socket (main process).
    vivas: () => tarjetas.filter((c) => !c.fin && !c.tipo), renombrar,
    enviar: async (c, texto) => {
      if (!puedeRecibir(c)) return 'sin paddock-run';
      const r = await window.paddock.externas.enviar(c.id, texto).catch((e) => ({ ok: false, error: String((e && e.message) || e) }));
      return r && r.ok ? (r.enCola ? 'en cola' : 'enviada') : 'rechazada';
    },
    // Used by the "next that needs you" cycle: jump to a session by id (same path as the button).
    ir: async (id) => { const c = porId(id); if (c) await saltar(c); return !!c; },
    // For the mission map.
    paraMapa: () => tarjetas.filter(esAgente).map((c) => ({ id: 1e6 + c.n, nombre: c.nombre, agente: S.externas.titulo, carpeta: c.carpeta, rol: '', equipo: '', equipoColor: -1,
      espacio: '', espacioId: c.espacio, estado: estadoTarjeta(c, c.fin), desde: c.desde || Date.now(), mensaje: c.vista && c.vista.pedido ? (c.vista.pedido.texto || (c.vista.pedido.preguntas[0] || {}).pregunta || '') : lastLine(c), c })),
    destruir: () => clearInterval(reloj),
  };
}
function lastLine(c) {
  const e = c.vista && c.vista.entradas;
  if (!e) return '';
  for (let i = e.length - 1; i >= 0; i--) if (e[i].k === 'a' || e[i].k === 'u') return String(e[i].t).split('\n').filter(Boolean).pop() || '';
  return '';
}
