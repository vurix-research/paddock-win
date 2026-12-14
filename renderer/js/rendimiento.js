// "Performance" panel (right rail): CPU and RAM per process the board knows, summed with all descendants (measured in the main process from /proc).
// Refreshes every 2 s only while open.
//
// Option `fuentes: () => [{ id, nombre, tipo, pid }]` (called on every refresh):
//   id     the board card id (string or number); handed back to `enfocar(id)` on click
//   nombre card name shown in the row
//   tipo   'claude' | 'shell' | 'app'  (anything else is shown as App)
//   pid    integer OS pid of the root process; entries without an integer pid are skipped
// Option `enfocar(id)`: optional, called when a row is clicked.
import { h } from './dom.js';
import { icono } from './iconos.js';
import { S } from './strings.js';
import { tiempoEncendida } from './widgets.js';

const INTERVALO = 2000;
export const bytes = (n) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : `${Math.round(n / 1024 ** 2)} MB`);
const pct = (c) => (c === null || c === undefined ? '—' : `${c.toFixed(1)}%`);

export function crearRendimiento({ fuentes = () => [], enfocar = () => {}, alAbrir = () => {} } = {}) {
  let abierto = false, reloj = null, midiendo = false;
  const total = h('span', { class: 'guardado ver mapa-total' });
  const sis = h('div', { class: 'rend-sistema' });
  const cuerpo = h('div', { class: 'mapa-cuerpo rend-cuerpo' });
  const el = h('aside', { class: 'mapa rendimiento', role: 'dialog', 'aria-label': S.rendimiento.aria, hidden: true },
    h('header', {}, h('b', {}, S.rendimiento.titulo), total, h('span', { class: 'hueco' }),
      h('button', { class: 'b-icono', title: S.rendimiento.cerrar, 'aria-label': S.rendimiento.cerrar, on: { click: () => cerrar() } }, icono('cerrar', 15))),
    sis, cuerpo);
  document.body.append(el);

  // The machine as a whole (what the old System card showed): CPU, memory, disk, battery and uptime, above the per-card list.
  function pintarMaquina(d) {
    if (!d) return;
    const W = S.widgets, f = (nombre, frac, txt, caliente = false) => h('div', { class: 'rend-maq' + (caliente ? ' caliente' : '') }, h('span', { class: 'rend-maq-n' }, nombre), h('b', {}, txt),
      h('span', { class: 'rend-barra' }, h('i', { style: { width: Math.max(0, Math.min(100, 100 * frac)) + '%' } })));
    const filas = [
      f(W.cpu, d.cpu !== null && d.cpu !== undefined ? d.cpu / 100 : 0, d.cpu !== null && d.cpu !== undefined ? `${d.cpu}%${d.temperatura ? ` · ${d.temperatura}°C` : ''}` : '—', !!(d.temperatura >= 85)),
      f(W.memoria, d.memoria ? d.memoria.usada / d.memoria.total : 0, d.memoria ? `${bytes(d.memoria.usada)} / ${bytes(d.memoria.total)}` : '—'),
      f(W.disco, d.disco ? d.disco.usado / d.disco.total : 0, d.disco ? `${bytes(d.disco.usado)} / ${bytes(d.disco.total)}` : '—'),
    ];
    if (d.bateria) filas.push(f(W.bateria, d.bateria.pct / 100, `${d.bateria.pct}%${d.bateria.cargando ? ' · ' + W.cargando : ''}`));
    if (d.encendido) filas.push(h('div', { class: 'rend-maq-pie' }, `${W.encendida} ${tiempoEncendida(d.encendido)}`));
    sis.replaceChildren(...filas);
  }

  function pintar(filas) {
    if (!filas.length) { total.textContent = ''; cuerpo.replaceChildren(h('p', { class: 'mapa-vacio' }, S.rendimiento.vacio)); return; }
    const ram = filas.reduce((a, f) => a + f.rss, 0), cpu = filas.reduce((a, f) => a + (f.cpu || 0), 0);
    total.textContent = S.rendimiento.resumen(filas.length, bytes(ram), pct(cpu));
    const max = Math.max(1, ...filas.map((f) => f.rss));
    cuerpo.replaceChildren(h('div', { class: 'rend-lista' }, filas.map((f) =>
      h('button', { class: 'rend-fila', title: S.rendimiento.enfocar, on: { click: () => enfocar(f.id) } },
        h('span', { class: 'rend-n' }, f.nombre), h('small', { class: 'rend-tipo' }, S.rendimiento.tipos[f.tipo] || S.rendimiento.tipos.app),
        h('span', { class: 'rend-cpu' }, pct(f.cpu)), h('b', { class: 'rend-ram' }, bytes(f.rss)),
        h('span', { class: 'rend-barra' }, h('i', { style: { width: (100 * f.rss / max) + '%' } }))))));
  }

  async function medir() {
    if (midiendo || !abierto) return;
    midiendo = true;
    try {
      const fu = (fuentes() || []).filter((x) => x && Number.isInteger(x.pid));
      const r = await window.paddock.rendimiento.medir(fu.map((x) => ({ id: x.id, pid: x.pid })));
      const porId = new Map(fu.map((x) => [x.id, x]));
      const filas = r.filas.filter((f) => f.vivo).map((f) => ({ ...porId.get(f.id), cpu: f.cpu, rss: f.rss })).sort((a, b) => b.rss - a.rss);
      const maq = await window.paddock.sistema.medir().catch(() => null);
      if (abierto) { pintarMaquina(maq); pintar(filas); }
    } catch { /* next tick tries again */ }
    midiendo = false;
  }
  const esc = (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.velo-dialogo')) { e.preventDefault(); cerrar(); } };
  function abrir() {
    alAbrir(); abierto = true; el.hidden = false; requestAnimationFrame(() => el.classList.add('abierto'));
    document.body.classList.add('rendimiento-abierto'); addEventListener('keydown', esc, true);
    cuerpo.replaceChildren(h('p', { class: 'mapa-vacio' }, S.rendimiento.medyendo));
    medir(); reloj = setInterval(medir, INTERVALO);
  }
  function cerrar() {
    abierto = false; clearInterval(reloj); reloj = null; el.classList.remove('abierto'); document.body.classList.remove('rendimiento-abierto'); removeEventListener('keydown', esc, true);
    setTimeout(() => { if (!abierto) el.hidden = true; }, 180);
  }
  return { abrir, cerrar, alternar: () => (abierto ? cerrar() : abrir()), get abierto() { return abierto; } };
}
