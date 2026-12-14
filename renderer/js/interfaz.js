// "Customize" (the brush at the bottom of the left rail): every block of the screen can be hidden or shown, one by one.
// What is hidden is saved in the settings (`oculto`, a list of block ids). Settings itself and the brush can never be hidden.
// Pure helpers are exported for the tests; the DOM part only toggles the class `bloque-oculto`.
import { h } from './dom.js';
import { icono } from './iconos.js';
import { S } from './strings.js';
import { pedir, confirmar } from './dialogo.js';
import { filaFondo } from './fondo-fila.js';

// grupo: where the block lives (names come from strings.js). `sel` can match several elements.
export const BLOQUES = [
  // left rail, three groups: add work (Terminal, Agent, Group) · board tools (Note, Preview, Draw) · arrange and help (Layouts, Shortcuts)
  { id: 'terminal', grupo: 'izq', sel: '#b-terminal' }, { id: 'nueva', grupo: 'izq', sel: '#b-nueva' }, { id: 'grupo', grupo: 'izq', sel: '#b-grupo' },
  { id: 'nota', grupo: 'izq', sel: '#b-nota' }, { id: 'vista', grupo: 'izq', sel: '#b-vista' }, { id: 'lapiz', grupo: 'izq', sel: '#b-lapiz' },
  { id: 'presets', grupo: 'izq', sel: '#b-presets' }, { id: 'atajos', grupo: 'izq', sel: '#b-ayuda' },
  { id: 'carpeta', grupo: 'arriba', sel: '#proyecto' }, { id: 'memoria', grupo: 'arriba', sel: '#b-memoria' }, { id: 'espacios', grupo: 'arriba', sel: '#espacios' },
  { id: 'widgets', grupo: 'arriba', sel: '#b-widgets' }, { id: 'sistema', grupo: 'arriba', sel: '#b-rendimiento' }, { id: 'uso', grupo: 'arriba', sel: '#b-uso' }, { id: 'activas', grupo: 'arriba', sel: '#activas' }, { id: 'pausa', grupo: 'arriba', sel: '#b-pausa' },
  { id: 'dock', grupo: 'abajo', sel: '.dock-apps' }, { id: 'orden', grupo: 'abajo', sel: '.barra-orden' }, { id: 'zoom', grupo: 'abajo', sel: '.zoom' },
];
export const IDS = BLOQUES.map((b) => b.id);
// A widget pinned to the left toolbar (Customize › Widgets) is one more tool of the rail: block id 'w-<class>', button #bw-<class>.
export const idFijado = (c) => 'w-' + c;
export const bloqueFijado = (c) => ({ id: idFijado(c), grupo: 'izq', sel: '#bw-' + c, widget: c });
// Only known ids, no repeats.
export const limpiarOcultos = (l) => (Array.isArray(l) ? [...new Set(l.filter((x) => IDS.includes(x)))] : []);
// Screen layout version. 2 = the rail in three groups, music in the dock, Shortcuts as the "?" of the rail.
export const VERSION_INTERFAZ = 2;
// Blocks that left the rail in version 2 (Select, Music, Checklist, Image, Delete): their saved ids are simply dropped.
export const RETIRADOS = ['seleccionar', 'musica', 'lista', 'imagen', 'borrar', 'reproductor'];   // reproductor: the top bar player, removed (it covered the spaces; the Now playing card is enough)
const esDelRiel = (id) => RETIRADOS.includes(id) || id.startsWith('w-') || BLOQUES.some((b) => b.grupo === 'izq' && b.id === id);
// Saved Customize values of an older layout → version 2. The rail order is forgotten (its tools changed groups), ids of removed
// blocks are dropped, and on the current screen Note and Draw come back (they now make the middle group). Profiles keep what they hid.
export function migrarInterfaz({ oculto = [], orden = [], pantallas = [] } = {}) {
  const sinRiel = (l) => (Array.isArray(l) ? l.filter((x) => typeof x === 'string' && !esDelRiel(x)) : []);
  const sinRetirados = (l) => (Array.isArray(l) ? l.filter((x) => typeof x === 'string' && !RETIRADOS.includes(x)) : []);
  return {
    oculto: sinRetirados(oculto).filter((x) => x !== 'nota' && x !== 'lapiz'),
    orden: sinRiel(orden),
    pantallas: (Array.isArray(pantallas) ? pantallas : []).map((p) => ({ ...p, oculto: sinRetirados(p.oculto), orden: sinRiel(p.orden) })),
  };
}
// Separators of a row: shown only between two visible items (never first, last or twice in a row). items = [{ sep, visible }] → [bool] shown per item.
export function separadores(items) {
  const ultimo = items.reduce((u, it, i) => (!it.sep && it.visible ? i : u), -1);
  let visto = false, antesSep = true;
  return items.map((it, i) => {
    if (it.sep) { const ver = visto && !antesSep && i < ultimo; if (ver) antesSep = true; return ver; }
    if (it.visible) { visto = true; antesSep = false; }
    return it.visible;
  });
}

// Floating blocks can go anywhere on the screen (Customize › drag). The place is saved as a fraction of the free room
// ({ x, y } in 0..1: 0 = touching the left/top edge, 1 = the right/bottom edge), so it stays on screen when the window changes size.
export const LIBRES = ['espacios', 'dock', 'orden', 'zoom'];
export const MARGEN = 8;
export function limpiarPosiciones(o) {
  const r = {};
  if (!o || typeof o !== 'object' || Array.isArray(o)) return r;
  for (const id of LIBRES) {
    const p = o[id];
    if (p && typeof p === 'object' && Number.isFinite(p.x) && Number.isFinite(p.y)) r[id] = { x: Math.round(Math.min(1, Math.max(0, p.x)) * 1e4) / 1e4, y: Math.round(Math.min(1, Math.max(0, p.y)) * 1e4) / 1e4 };
  }
  return r;
}
// rect { l, t, w, h } in a view { w, h } → fraction, and back.
export const aFraccion = (r, v) => ({ x: v.w - r.w > 0 ? (r.l - MARGEN) / Math.max(1, v.w - r.w - MARGEN * 2) : 0.5, y: v.h - r.h > 0 ? (r.t - MARGEN) / Math.max(1, v.h - r.h - MARGEN * 2) : 0.5 });
export const deFraccion = (p, w, hh, v) => ({ l: Math.round(MARGEN + Math.min(1, Math.max(0, p.x)) * Math.max(0, v.w - w - MARGEN * 2)), t: Math.round(MARGEN + Math.min(1, Math.max(0, p.y)) * Math.max(0, v.h - hh - MARGEN * 2)), w, h: hh });
const choca = (a, b, g) => a.l < b.l + b.w + g && b.l < a.l + a.w + g && a.t < b.t + b.h + g && b.t < a.t + a.h + g;
// The free spot nearest to `r` inside the view that does not touch any of `otros` (with a small gap). Searches in rings of 8 px.
export function sinChoque(r, otros, v, gap = 6) {
  const dentro = (x) => ({ ...x, l: Math.min(Math.max(MARGEN, x.l), Math.max(MARGEN, v.w - x.w - MARGEN)), t: Math.min(Math.max(MARGEN, x.t), Math.max(MARGEN, v.h - x.h - MARGEN)) });
  const libre = (x) => !otros.some((o) => choca(x, o, gap));
  const r0 = dentro(r);
  if (libre(r0)) return r0;
  const paso = 8, max = 40;   // up to 320 px away: enough to step off a neighbour, cheap on every pointer move
  for (let k = 1; k <= max; k++) {
    let mejor = null, dMejor = Infinity;
    for (let i = -k; i <= k; i++) for (const [dx, dy] of [[i, -k], [i, k], [-k, i], [k, i]]) {
      const c = dentro({ ...r0, l: r0.l + dx * paso, t: r0.t + dy * paso });
      if (!libre(c)) continue;
      const d = Math.hypot(c.l - r0.l, c.t - r0.t); if (d < dMejor) { dMejor = d; mejor = c; }
    }
    if (mejor) return mejor;
  }
  return r0;
}

export function crearInterfaz({ fijados = () => [], quitarFijado = async () => {}, alAbrir = () => {}, alCerrar = () => {}, ocultos = () => [], guardar = async () => [], orden = () => [], guardarOrden = async () => [], posiciones = () => ({}), guardarPos = async () => ({}), pantallas = () => [], pantalla = () => '', guardarVarios = async () => ({}), fondo = null }) {
  let menu = null;
  const todos = () => [...BLOQUES, ...fijados().map(bloqueFijado)];
  const el = (b) => [...document.querySelectorAll(b.sel)];
  // Blocks that share a parent (the rail tools, the pills) can change places; the order is saved whole per group.
  const defecto = new Map();   // parent → its children as they were born
  const padres = () => {
    const m = new Map();
    for (const b of todos()) { const es = el(b); if (es.length !== 1) continue; const p = es[0].parentElement; if (!p || p === document.body) continue; if (!m.has(p)) m.set(p, []); m.get(p).push(b); }
    return [...m].filter(([, bs]) => bs.length > 1);
  };
  const enDom = (p, bs) => bs.slice().sort((a, b) => [...p.children].indexOf(el(a)[0]) - [...p.children].indexOf(el(b)[0]));
  function ordenar(lista) {
    const pos = (id) => { const i = lista.indexOf(id); return i < 0 ? 1e6 : i; };
    for (const [p, bs] of padres()) {
      if (!defecto.has(p)) defecto.set(p, [...p.children]);
      const base = defecto.get(p), conE = bs.map((b) => ({ b, e: el(b)[0] }));
      const porDef = conE.slice().sort((x, y) => base.indexOf(x.e) - base.indexOf(y.e));
      const deseado = porDef.slice().sort((x, y) => pos(x.b.id) - pos(y.b.id));
      const kids = [...p.children], slots = porDef.map((x) => kids.indexOf(x.e)).sort((a, b) => a - b), nuevo = kids.slice();
      slots.forEach((sl, k) => { nuevo[sl] = deseado[k].e; });
      if (nuevo.some((n, i) => n !== kids[i])) p.append(...nuevo);
    }
  }
  // Floating blocks with a saved place: fixed at left/top (the CSS centering is switched off), never on top of another block.
  const vista = () => ({ w: innerWidth, h: innerHeight });
  const rectEl = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; };
  const fijos = () => [...document.querySelectorAll('.barra .bandeja, .barra .controles, nav.riel, .cajon-tab')].filter((e) => !e.closest('.bloque-oculto')).map(rectEl).filter((r) => r.w > 0);
  function soltarLibre(e) { e.classList.remove('bloque-libre'); for (const k of ['left', 'top', 'right', 'bottom', 'transform']) e.style[k] = ''; }
  function aplicarPos(pos = posiciones()) {
    const p = limpiarPosiciones(pos), libres = LIBRES.map((id) => ({ id, e: el(todos().find((b) => b.id === id))[0] })).filter((x) => x.e);
    for (const x of libres) if (!p[x.id]) soltarLibre(x.e);
    const puestos = [];
    for (const x of libres) {
      if (!p[x.id] || x.e.classList.contains('bloque-oculto') || x.e.hidden) continue;
      Object.assign(x.e.style, { right: 'auto', bottom: 'auto', transform: 'none' }); x.e.classList.add('bloque-libre');
      const t = rectEl(x.e), r = deFraccion(p[x.id], t.w, t.h, vista());
      const otros = [...fijos(), ...puestos, ...libres.filter((y) => y !== x && !p[y.id] && !y.e.classList.contains('bloque-oculto') && !y.e.hidden).map((y) => rectEl(y.e)).filter((q) => q.w > 0)];
      const f = sinChoque(r, otros, vista());
      x.e.style.left = f.l + 'px'; x.e.style.top = f.t + 'px'; puestos.push(f);
    }
  }
  // Re-place when the window or a floating block changes size (Spaces grows with each new space, the dock with each app).
  let cuadro = 0;
  const luego = () => { if (!cuadro) cuadro = requestAnimationFrame(() => { cuadro = 0; aplicarPos(); }); };
  addEventListener('resize', luego);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(luego) : null, vistos = new WeakSet();
  const observar = () => { if (ro) for (const id of LIBRES) { const e = el(todos().find((b) => b.id === id))[0]; if (e && !vistos.has(e)) { vistos.add(e); ro.observe(e); } } };
  function aplicar(lista = ocultos(), ord = orden()) {
    ordenar(Array.isArray(ord) ? ord : []);
    const set = new Set(limpiarOcultos(lista));
    for (const b of todos()) for (const e of el(b)) e.classList.toggle('bloque-oculto', set.has(b.id));
    // rows with separators: the rail (hr), the two pills (.sep)
    for (const fila of document.querySelectorAll('nav.riel, .bandeja')) {
      const hijos = [...fila.children], items = hijos.map((c) => ({ sep: c.matches('hr, .sep'), visible: !c.classList.contains('bloque-oculto') && !c.hidden }));   // hidden = gone for now (Pause all with nothing running)
      const ver = separadores(items);
      hijos.forEach((c, i) => { if (items[i].sep) c.classList.toggle('bloque-oculto', !ver[i]); });
      fila.classList.toggle('bloque-oculto', !items.some((it) => !it.sep && it.visible) && fila.classList.contains('bandeja'));
    }
    observar(); aplicarPos();
  }
  // Customize = an edit mode: the screen goes grey, every block gets a frame with a red dot to remove it, removed blocks wait in a tray to come back.
  // The tools on the left are one block with a switch. Esc or Done leaves the mode.
  const izqIds = () => BLOQUES.filter((b) => b.grupo === 'izq').map((b) => b.id);
  const rectDe = (nodos) => {
    const rs = nodos.filter((n) => n.isConnected && !n.closest('.bloque-oculto')).map((n) => n.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
    if (!rs.length) return null;
    const l = Math.min(...rs.map((r) => r.left)), t = Math.min(...rs.map((r) => r.top)), rr = Math.max(...rs.map((r) => r.right)), b = Math.max(...rs.map((r) => r.bottom));
    return { l, t, w: rr - l, h: b - t };
  };
  const fijar = (m, r, pad = 4) => { m.style.left = r.l - pad + 'px'; m.style.top = r.t - pad + 'px'; m.style.width = r.w + pad * 2 + 'px'; m.style.height = r.h + pad * 2 + 'px'; };
  function pintar() {
    if (!menu) return;
    const N = S.interfaz, set = new Set(limpiarOcultos(ocultos()));
    const izqOculta = izqIds().every((id) => set.has(id));
    marcos.replaceChildren();
    for (const b of todos()) {
      if (set.has(b.id)) continue;
      const r = rectDe(el(b)); if (!r) continue;
      const nom = b.widget ? S.cajon.nombres[b.widget] : N.nombres[b.id];   // a pinned widget: its red dot unpins it
      const m = h('div', { class: 'edit-marco' + (r.t < 20 ? ' arriba' : '') + (b.grupo === 'izq' ? ' en-riel' : ''), 'data-bloque': b.id }, h('span', { class: 'edit-nombre' }, nom),
        h('button', { class: 'edit-quitar', type: 'button', title: N.quitar(nom), 'aria-label': N.quitar(nom), on: { click: () => (b.widget ? quitarFijado(b.widget) : cambiar(b.id)) } }, icono('cerrar', 9)));
      fijar(m, r);
      const gr = padres().find(([, bs]) => bs.some((x) => x.id === b.id));
      if (LIBRES.includes(b.id)) { m.classList.add('mov', 'libre'); m.tabIndex = 0; m.title = N.moverLibre;
        m.addEventListener('pointerdown', (e) => arrastrarLibre(e, b, m)); m.addEventListener('keydown', (e) => teclaLibre(e, b)); }
      else if (gr) { m.classList.add('mov'); m.tabIndex = 0; m.dataset.grupo = String(padres().indexOf(gr)); m.title = N.mover;
        m.addEventListener('pointerdown', (e) => arrastrar(e, b, m, gr)); m.addEventListener('keydown', (e) => teclaMover(e, b, gr)); }
      marcos.append(m);
    }
    const riel = document.querySelector('nav.riel');
    if (riel && !izqOculta) { const r = rectDe([riel]); if (r) { const m = h('div', { class: 'edit-marco edit-riel' }, h('span', { class: 'edit-nombre' }, N.grupos.izq)); fijar(m, r, 6); marcos.append(m); } }
    pintarPerfiles();
    const quitados = BLOQUES.filter((b) => set.has(b.id));
    bandeja.replaceChildren(
      h('label', { class: 'edit-switch' }, h('input', { type: 'checkbox', checked: !izqOculta, on: { change: () => cambiarIzq(izqOculta) } }), h('i', {}), h('span', {}, N.grupos.izq)),
      quitados.length ? h('span', { class: 'edit-sep' }) : '',
      ...quitados.map((b) => h('button', { class: 'edit-volver', type: 'button', title: N.volver(N.nombres[b.id]), on: { click: () => cambiar(b.id) } }, icono('mas', 12), N.nombres[b.id])),
      h('span', { class: 'edit-sep' }),
      Object.keys(limpiarPosiciones(posiciones())).length ? h('button', { class: 'boton chico', type: 'button', on: { click: async () => { await guardarPos({}); aplicar(); pintar(); } } }, N.lugaresDefecto) : '',
      (set.size || (orden() || []).length) ? h('button', { class: 'boton chico', type: 'button', on: { click: async () => { const o = await guardarOrden([]); aplicar(await guardar([]), o); pintar(); } } }, N.mostrarTodo) : '',
      h('button', { class: 'boton chico prim', type: 'button', on: { click: () => cerrar() } }, N.hecho));
  }
  // Drag a frame along its row or column; on release the block takes the place under it. Arrows move it one step (keyboard).
  async function colocar(b, p, bs, antesDe, despuesDe) {
    const otros = enDom(p, bs).filter((x) => x.id !== b.id), ids = otros.map((x) => x.id);
    const i = antesDe ? ids.indexOf(antesDe.id) : ids.indexOf(despuesDe.id) + 1;
    ids.splice(Math.max(0, i), 0, b.id);
    const grupo = new Set(bs.map((x) => x.id)), resto = (orden() || []).filter((x) => !grupo.has(x));
    const nuevo = await guardarOrden([...resto, ...ids]); aplicar(ocultos(), nuevo); pintar();
    const m = marcos.querySelector(`[data-bloque="${b.id}"]`); if (m) m.focus({ preventScroll: true });
  }
  function visibles(p, bs, quitar) { const set = new Set(limpiarOcultos(ocultos())); return enDom(p, bs).filter((x) => !set.has(x.id) && x.id !== quitar); }
  function teclaMover(e, b, [p, bs]) {
    const k = e.key, atras = k === 'ArrowUp' || k === 'ArrowLeft', alante = k === 'ArrowDown' || k === 'ArrowRight';
    if (!atras && !alante) return;
    e.preventDefault(); e.stopPropagation();
    const v = visibles(p, bs, null), i = v.findIndex((x) => x.id === b.id), j = i + (atras ? -1 : 1);
    if (j < 0 || j >= v.length) return;
    if (atras) colocar(b, p, bs, v[j], null); else colocar(b, p, bs, null, v[j]);
  }
  function arrastrar(e, b, m, [p, bs]) {
    if (e.button !== 0 || e.target.closest('.edit-quitar')) return;
    e.preventDefault(); m.setPointerCapture(e.pointerId);
    const vertical = p.matches('.riel'), x0 = e.clientX, y0 = e.clientY, hermanos = visibles(p, bs, b.id).map((x) => ({ b: x, r: marcos.querySelector(`[data-bloque="${x.id}"]`).getBoundingClientRect() }));
    const yo = m.getBoundingClientRect(), guia = h('i', { class: 'edit-guia' }); marcos.append(guia);
    let idx = 0, movio = false;
    const mover = (ev) => {
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (!movio && Math.hypot(dx, dy) < 5) return;
      movio = true; m.classList.add('arrastrando'); m.style.transform = `translate(${vertical ? 0 : dx}px, ${vertical ? dy : 0}px)`;
      const c = vertical ? yo.top + yo.height / 2 + dy : yo.left + yo.width / 2 + dx;
      idx = hermanos.filter((x) => (vertical ? x.r.top + x.r.height / 2 : x.r.left + x.r.width / 2) < c).length;
      const ref = idx < hermanos.length ? hermanos[idx].r : null, ult = hermanos.length ? hermanos[hermanos.length - 1].r : yo;
      const pt = ref ? (vertical ? ref.top - 3 : ref.left - 3) : (vertical ? ult.bottom + 1 : ult.right + 1);
      Object.assign(guia.style, vertical ? { left: yo.left + 'px', width: yo.width + 'px', top: pt + 'px', height: '3px' } : { top: yo.top + 'px', height: yo.height + 'px', left: pt + 'px', width: '3px' });
    };
    const soltar = () => {
      m.removeEventListener('pointermove', mover); m.removeEventListener('pointerup', soltar); m.removeEventListener('pointercancel', soltar);
      guia.remove(); m.classList.remove('arrastrando'); m.style.transform = '';
      if (!movio) return;
      if (idx < hermanos.length) colocar(b, p, bs, hermanos[idx].b, null); else if (hermanos.length) colocar(b, p, bs, null, hermanos[hermanos.length - 1].b);
    };
    m.addEventListener('pointermove', mover); m.addEventListener('pointerup', soltar); m.addEventListener('pointercancel', soltar);
  }
  // Free move: the frame follows the pointer in 2D, snaps to the middle of the screen, and lands on the nearest spot where it touches nothing.
  async function guardarLugar(b, r) {
    const e = el(b)[0]; if (!e) return;
    await guardarPos({ ...limpiarPosiciones(posiciones()), [b.id]: aFraccion(r, vista()) });
    aplicar(); pintar();
    const m = marcos.querySelector(`[data-bloque="${b.id}"]`); if (m) m.focus({ preventScroll: true });
  }
  const obstaculos = (b) => [...fijos(), ...LIBRES.filter((id) => id !== b.id).map((id) => el(todos().find((x) => x.id === id))[0]).filter((e) => e && !e.classList.contains('bloque-oculto') && !e.hidden).map(rectEl).filter((r) => r.w > 0)];
  function teclaLibre(e, b) {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return;
    e.preventDefault(); e.stopPropagation();
    const paso = e.shiftKey ? 48 : 12, r = rectEl(el(b)[0]);
    guardarLugar(b, sinChoque({ ...r, l: r.l + d[0] * paso, t: r.t + d[1] * paso }, obstaculos(b), vista()));
  }
  function arrastrarLibre(e, b, m) {
    if (e.button !== 0 || e.target.closest('.edit-quitar')) return;
    e.preventDefault(); m.setPointerCapture(e.pointerId);
    const x0 = e.clientX, y0 = e.clientY, yo = rectEl(el(b)[0]), otros = obstaculos(b), v = vista();
    const sombra = h('div', { class: 'edit-destino' }), centro = h('i', { class: 'edit-guia vertical' }); marcos.append(sombra, centro); centro.hidden = true;
    let movio = false, destino = yo;
    const mover = (ev) => {
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (!movio && Math.hypot(dx, dy) < 5) return;
      movio = true; m.classList.add('arrastrando'); m.style.transform = `translate(${dx}px, ${dy}px)`;
      let l = yo.l + dx; const mitad = v.w / 2 - yo.w / 2, pegado = Math.abs(l - mitad) < 14 && !ev.altKey;
      if (pegado) l = mitad;
      centro.hidden = !pegado; Object.assign(centro.style, { left: v.w / 2 - 1 + 'px', top: '0px', width: '2px', height: v.h + 'px' });
      destino = sinChoque({ ...yo, l, t: yo.t + dy }, otros, v);
      Object.assign(sombra.style, { left: destino.l - 4 + 'px', top: destino.t - 4 + 'px', width: destino.w + 8 + 'px', height: destino.h + 8 + 'px' });
    };
    const soltar = () => {
      m.removeEventListener('pointermove', mover); m.removeEventListener('pointerup', soltar); m.removeEventListener('pointercancel', soltar);
      sombra.remove(); centro.remove(); m.classList.remove('arrastrando'); m.style.transform = '';
      if (movio) guardarLugar(b, destino);
    };
    m.addEventListener('pointermove', mover); m.addEventListener('pointerup', soltar); m.addEventListener('pointercancel', soltar);
  }
  // Screen profiles ("Code", "Study"…): each keeps what is hidden, the order and the places. A chip applies it; Save keeps the screen as it is now.
  function pintarPerfiles() {
    const N = S.interfaz, lista = pantallas() || [], actual = pantalla();
    perfiles.replaceChildren(h('span', { class: 'edit-perf-t' }, N.perfiles),
      ...lista.map((p) => h('span', { class: 'edit-perf' + (p.nombre === actual ? ' on' : '') },
        h('button', { type: 'button', class: 'edit-perf-b', 'aria-pressed': String(p.nombre === actual), title: N.usarPerfil(p.nombre), on: { click: () => usarPerfil(p) } }, p.nombre),
        h('button', { type: 'button', class: 'edit-perf-x', title: N.borrarPerfil(p.nombre), 'aria-label': N.borrarPerfil(p.nombre), on: { click: () => borrarPerfil(p) } }, icono('cerrar', 9)))),
      lista.length < 8 ? h('button', { type: 'button', class: 'edit-volver', title: N.guardarPerfilAyuda, on: { click: () => guardarPerfil() } }, icono('mas', 12), lista.length ? N.guardarPerfil : N.guardarPerfilPrimero) : '');
  }
  async function usarPerfil(p) {
    await guardarVarios({ oculto: p.oculto, orden: p.orden, posiciones: p.posiciones, pantalla: p.nombre, ...(Array.isArray(p.rielWidgets) ? { rielWidgets: p.rielWidgets } : {}) });
    aplicar(); pintar();
  }
  async function guardarPerfil() {
    const N = S.interfaz, r = await pedir({ titulo: N.guardarPerfil, campos: [{ id: 'n', etq: N.nombrePerfil, valor: pantalla() || '', ph: N.nombrePerfilEj, max: 24 }], validar: (v) => (v.n ? '' : N.nombrePerfil) });
    if (!r) return;
    r.n = r.n.replace(/\s+/g, ' ').trim();   // same as the main process keeps it, so it shows as the one in use
    const nuevo = { nombre: r.n, oculto: limpiarOcultos(ocultos()), orden: orden() || [], posiciones: limpiarPosiciones(posiciones()), rielWidgets: [...fijados()] };
    const otros = (pantallas() || []).filter((x) => x.nombre.toLowerCase() !== r.n.toLowerCase());
    await guardarVarios({ pantallas: [...otros, nuevo], pantalla: r.n }); pintar();
  }
  async function borrarPerfil(p) {
    if (!(await confirmar({ titulo: S.interfaz.borrarPerfil(p.nombre), texto: S.interfaz.borrarPerfilTexto, si: S.interfaz.borrar, peligro: true }))) return;
    await guardarVarios({ pantallas: (pantallas() || []).filter((x) => x.nombre !== p.nombre), ...(pantalla() === p.nombre ? { pantalla: '' } : {}) }); pintar();
  }
  async function cambiarIzq(mostrar) {
    const set = new Set(limpiarOcultos(ocultos()));
    for (const id of izqIds()) { if (mostrar) set.delete(id); else set.add(id); }
    const nuevo = await guardar([...set]); aplicar(nuevo); pintar();
  }
  let marcos = null, bandeja = null, perfiles = null;
  const repintar = () => pintar();
  function cerrar() {
    if (!menu) return; menu.remove(); menu = null; document.body.classList.remove('modo-editar'); alCerrar();
    removeEventListener('keydown', tecla, true); removeEventListener('resize', repintar);
  }
  const tecla = (e) => { if (e.key === 'Escape' && !document.querySelector('.velo-dialogo')) { e.preventDefault(); e.stopPropagation(); cerrar(); } };
  async function cambiar(id) {
    const set = new Set(limpiarOcultos(ocultos()));
    if (set.has(id)) set.delete(id); else set.add(id);
    const nuevo = await guardar([...set]); aplicar(nuevo); repintar();
  }
  function abrir() {
    cerrar();
    marcos = h('div', { class: 'edit-marcos' }); bandeja = h('div', { class: 'edit-bandeja', role: 'toolbar', 'aria-label': S.interfaz.titulo });
    perfiles = h('div', { class: 'edit-perfiles', role: 'group', 'aria-label': S.interfaz.perfiles });
    menu = h('div', { class: 'edit-capa', role: 'dialog', 'aria-label': S.interfaz.titulo },
      h('div', { class: 'edit-cab' }, h('b', {}, S.interfaz.titulo), h('span', {}, S.interfaz.editarAyuda), perfiles,
        // Wallpaper here too (same picker as Settings > Look): changing the look of the screen belongs to Customize as well
        fondo ? h('div', { class: 'edit-fondo', role: 'group', 'aria-label': S.ajustes.fondo }, h('span', { class: 'edit-perf-t' }, S.ajustes.fondo), filaFondo({ actual: fondo.actual, guardar: fondo.guardar, clase: 'fila-fondo edit-fondo-f' })) : ''),
      marcos, bandeja);
    document.body.append(menu); document.body.classList.add('modo-editar'); pintar(); alAbrir();
    addEventListener('keydown', tecla, true); addEventListener('resize', repintar);
  }
  // The rail goes back to the order its tools were born in and forgets it (before pinned widget buttons are added or removed).
  function olvidarRiel() {
    const p = document.querySelector('nav.riel'), base = p && defecto.get(p);
    if (!base) return;
    p.append(...base.filter((e) => e.parentElement === p)); defecto.delete(p);
  }
  // Puts a rail tool (a pinned widget) right before another one (`antesDe` id; null = at the end of the rail tools).
  async function ponerEnRiel(id, antesDe) {
    const gr = padres().find(([p]) => p.matches('nav.riel'));
    if (!gr) return;
    const [p, bs] = gr, ids = enDom(p, bs).map((b) => b.id).filter((x) => x !== id);
    const i = antesDe ? ids.indexOf(antesDe) : -1; ids.splice(i < 0 ? ids.length : i, 0, id);
    const grupo = new Set([...bs.map((b) => b.id), id]), resto = (orden() || []).filter((x) => !grupo.has(x));
    const nuevo = await guardarOrden([...resto, ...ids]); aplicar(ocultos(), nuevo); pintar();
  }
  const alternarOculto = (id) => cambiar(id);
  return { aplicar, aplicarPos, usarPerfil, abrir, cerrar, olvidarRiel, ponerEnRiel, alternarOculto, repintar: () => pintar(), alternar: (b) => (menu ? cerrar() : abrir(b)), get abierto() { return !!menu; } };
}
