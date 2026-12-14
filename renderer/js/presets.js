// Layout presets menu: ready-made layouts + the ones the user saved (presets.json). Picking one opens the agent/folder
// picker and creates the consoles already placed around the cloud, never covering it.
import { h, NS } from './dom.js';
import { icono } from './iconos.js';
import { S } from './strings.js';
import { CENTRO } from './geometria.js';
import { presetsIntegrados, acomodar, huecosDeConsolas, huecosParaN } from './presets-core.js';


// Tiny drawing of a layout: the cloud in the middle and one rectangle per console.
function miniatura(huecos) {
  const todos = [...huecos, CENTRO];
  const x0 = Math.min(...todos.map((b) => b.x)), x1 = Math.max(...todos.map((b) => b.x + b.w));
  const y0 = Math.min(...todos.map((b) => b.y)), y1 = Math.max(...todos.map((b) => b.y + b.h));
  const k = Math.min(52 / (x1 - x0), 34 / (y1 - y0)), W = (x1 - x0) * k, H = (y1 - y0) * k;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', 56); svg.setAttribute('height', 36); svg.setAttribute('viewBox', '0 0 56 36'); svg.setAttribute('class', 'mini-layout'); svg.setAttribute('aria-hidden', 'true');
  const ox = (56 - W) / 2, oy = (36 - H) / 2;
  const el = (t, a) => { const e = document.createElementNS(NS, t); for (const [n, v] of Object.entries(a)) e.setAttribute(n, v); svg.append(e); };
  el('ellipse', { cx: ox + (-x0) * k, cy: oy + (-y0) * k, rx: 6, ry: Math.min(11, H / 2.4), class: 'mini-nube' });
  for (const b of huecos) el('rect', { x: (ox + (b.x - x0) * k).toFixed(1), y: (oy + (b.y - y0) * k).toFixed(1), width: (b.w * k).toFixed(1), height: (b.h * k).toFixed(1), rx: 1.5, class: 'mini-caja' });
  return svg;
}

export function crearPresets({ consolas, espacios, tablero, selector, equipos, encuadrar }) {
  let el = null, guardados = [], ancla = null;
  window.paddock.presets.leer().then((l) => { guardados = l; });

  function cerrar() {
    if (!el) return;
    const e = el; el = null; e.classList.add('saliendo'); setTimeout(() => e.remove(), 140);
    removeEventListener('pointerdown', fuera, true); removeEventListener('keydown', tecla, true);
  }
  const fuera = (e) => { if (el && !el.contains(e.target) && !e.target.closest('[data-abre-presets]')) cerrar(); };
  const tecla = (e) => { if (el && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(); } };

  // Creates the consoles of a preset with the chosen agent and folder, placed so nothing overlaps.
  function aplicar(preset, agente, cwd) {
    const cajas = acomodar(preset.huecos, consolas.cajas());
    const creadas = cajas.map((b) => consolas.crear(agente, cwd, null, { caja: { x: b.x, y: b.y, w: b.w, h: b.h }, rol: b.rol }));
    if (preset.equipo && creadas.length > 1) equipos.agrupar({ ids: creadas.map((c) => c.id), nombre: preset.equipo });
    encuadrar();
    return creadas;
  }
  // "Group" button: n consoles with the chosen agent, placed around the cloud and grouped at once (the name is asked inline).
  // cada (optional): one { cwd, preparar } per console, e.g. each in its own worktree.
  function aplicarGrupo(n, agente, cwd, cada = null) {
    let cajas = (() => { const oc = consolas.cajasOcupadas(); return acomodar(huecosParaN(n, oc), oc); })();
    if (cada) cajas = cajas.slice(0, cada.length);
    const creadas = cajas.map((b, i) => consolas.crear(agente, cada ? cada[i].cwd : cwd, null, { caja: { x: b.x, y: b.y, w: b.w, h: b.h }, ...(cada ? { preparar: cada[i].preparar } : {}) }));
    if (creadas.length > 1) equipos.agrupar({ ids: creadas.map((c) => c.id), renombrar: true });
    encuadrar();
    return creadas;
  }
  function elegir(preset) {
    cerrar();
    selector.abrir(ancla, { titulo: S.selector.paraPreset(preset.huecos.length), explica: S.selector.explicaPreset, alElegir: (ag, cwd) => aplicar(preset, ag, cwd) });
  }

  async function guardarActual(nombre) {
    const cs = consolas.delActivo().sort((a, b) => a.id - b.id);
    const n = String(nombre || '').trim();
    if (!cs.length || !n) return null;
    const eqs = new Set(cs.map((c) => c.equipo).filter(Boolean));
    const t = eqs.size === 1 && cs.every((c) => c.equipo) ? equipos.buscar([...eqs][0]) : null;
    const nuevo = { id: '', nombre: n, huecos: huecosDeConsolas(cs), ...(t ? { equipo: t.nombre } : {}) };
    guardados = await window.paddock.presets.guardar([...guardados, nuevo]);
    return guardados[guardados.length - 1] || null;
  }
  async function borrar(id) { guardados = await window.paddock.presets.guardar(guardados.filter((p) => p.id !== id)); }

  function fila(p, borrable) {
    const b = h('button', { class: 'fila preset-fila', title: p.nombre, on: { click: () => elegir(p) } },
      miniatura(p.huecos), h('span', { class: 'txt' }, h('b', {}, p.nombre), h('small', {}, S.presets.consolas(p.huecos.length))));
    if (!borrable) return b;
    return h('div', { class: 'preset-cont' }, b, h('button', { class: 'b-icono preset-x', title: S.presets.borrar, 'aria-label': `${S.presets.borrar}: ${p.nombre}`, on: { click: async () => { await borrar(p.id); pintar(); } } }, icono('basura', 13)));
  }
  function pintar() {
    if (!el) return;
    const inp = h('input', { class: 'preset-nombre', placeholder: S.presets.nombrePlaceholder, maxlength: '40', spellcheck: 'false', 'aria-label': S.presets.nombrePlaceholder });
    const msg = h('small', { class: 'error' });
    const ok = async () => {
      if (!consolas.delActivo().length) { msg.textContent = S.presets.vacioActual; return; }
      if (!inp.value.trim()) { inp.focus(); return; }
      await guardarActual(inp.value); inp.value = ''; pintar();
    };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') ok(); else if (e.key === 'Escape') cerrar(); });
    const guardar = h('div', { class: 'preset-guardar' }, inp, h('button', { class: 'boton chico prim', on: { click: ok } }, S.presets.guardar));
    el.replaceChildren(
      h('p', { class: 'sel-explica' }, S.presets.explica),
      h('div', { class: 'titulo-sec' }, S.presets.integrados),
      ...presetsIntegrados().map((p) => fila(p, false)),
      guardados.length ? h('div', { class: 'titulo-sec' }, S.presets.guardados) : '',
      ...guardados.map((p) => fila(p, true)),
      h('div', { class: 'preset-sep' }),
      h('button', { class: 'fila', id: 'preset-guardar-btn', on: { click: () => { guardar.classList.add('abierto'); inp.focus(); } } }, icono('mas', 14), h('span', { class: 'txt' }, h('b', {}, S.presets.guardarActual))),
      guardar, msg);
  }

  function abrir(boton) {
    if (el) { cerrar(); return; }
    ancla = boton;
    el = h('div', { class: 'flotante menu-presets', role: 'dialog', 'aria-label': S.presets.aria });
    document.body.append(el); pintar();
    const r = boton.getBoundingClientRect(), w = el.offsetWidth, hh = el.offsetHeight;
    const derecha = !!boton.closest('.riel.der');
    const abajo = !!boton.closest('.barra');   // the top-left pill: the panel opens below it
    const x = abajo ? r.left : derecha ? r.left - w - 10 : r.right + 10;
    el.style.left = Math.max(8, Math.min(innerWidth - w - 8, x)) + 'px';
    el.style.top = abajo ? Math.min(innerHeight - hh - 12, r.bottom + 8) + 'px' : Math.min(innerHeight - hh - 12, Math.max(56, r.top - 12)) + 'px';
    addEventListener('pointerdown', fuera, true); addEventListener('keydown', tecla, true);
  }
  return { abrir, cerrar, aplicar, aplicarGrupo, guardarActual, get abierto() { return !!el; }, guardados: () => guardados, integrados: presetsIntegrados };
}
