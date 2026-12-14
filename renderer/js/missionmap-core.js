// Mission map: pure grouping and filtering (no DOM; node --test imports this file).
// item = { id, nombre, agente, carpeta, equipo, espacio, estado, desde, mensaje }
import { S } from './strings.js';

// Fixed order of the groups; `error` is shown together with `detenida` under "Stopped".
export const GRUPOS = [
  { clave: 'necesita', estados: ['necesita'] },
  { clave: 'trabajando', estados: ['trabajando'] },
  { clave: 'pausada', estados: ['pausada'] },
  { clave: 'listo', estados: ['listo'] },
  { clave: 'detenida', estados: ['detenida', 'error'] },
];

// Every word of the filter must appear somewhere in the item (name, agent, folder, team, space, message, what you asked).
export function coincide(item, filtro) {
  const q = String(filtro || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!q.length) return true;
  const campos = [item.nombre, item.agente, item.carpeta, item.equipo, item.espacio, item.mensaje, item.pedido, S.estados[item.estado]].join(' ').toLowerCase();
  return q.every((w) => campos.includes(w));
}

// → [{ clave, titulo, items }] with empty groups left out. Inside a group, the longest in that state comes first.
export function agruparMapa(items, filtro = '') {
  const visibles = items.filter((i) => coincide(i, filtro));
  return GRUPOS.map((g) => ({
    clave: g.clave, titulo: S.mapa.grupos[g.clave],
    items: visibles.filter((i) => g.estados.includes(i.estado)).sort((a, b) => a.desde - b.desde || a.id - b.id),
  })).filter((g) => g.items.length);
}

// Same items grouped by folder (project) instead of state: the folder with more sessions first, its last part as the title.
// Inside a group they keep the state order (needs you, working, …), then the longest in that state.
export function agruparPorCarpeta(items, filtro = '') {
  const orden = (e) => GRUPOS.findIndex((g) => g.estados.includes(e));
  const m = new Map();
  for (const i of items.filter((x) => coincide(x, filtro))) {
    const k = String(i.carpeta || '').replace(/\/+$/, '');
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(i);
  }
  return [...m].map(([k, xs]) => ({
    clave: 'carpeta', carpeta: k, titulo: k.split('/').filter(Boolean).pop() || '/',
    items: xs.sort((a, b) => orden(a.estado) - orden(b.estado) || a.desde - b.desde || a.id - b.id),
  })).sort((a, b) => b.items.length - a.items.length || a.titulo.localeCompare(b.titulo));
}

// How many sessions share each folder (empty and the home folder do not count: those are not a project).
export function cuentaPorCarpeta(items, home = '') {
  const n = new Map();
  for (const i of items) {
    const k = String(i.carpeta || '').replace(/\/+$/, '');
    if (!k || k === String(home).replace(/\/+$/, '')) continue;
    n.set(k, (n.get(k) || 0) + 1);
  }
  return n;
}

// "Finished and you have not looked yet": a session that went from working (or needs you) to ready stays marked until
// you open it or it starts working again. `previo` and `sinVer` are kept by the caller between calls.
export function marcarSinVer(items, previo, sinVer) {
  for (const i of items) {
    const antes = previo.get(i.id);
    if (i.estado === 'listo' && (antes === 'trabajando' || antes === 'necesita')) sinVer.add(i.id);
    else if (i.estado !== 'listo') sinVer.delete(i.id);
    previo.set(i.id, i.estado);
  }
  const vivos = new Set(items.map((i) => i.id));
  for (const id of [...previo.keys()]) if (!vivos.has(id)) { previo.delete(id); sinVer.delete(id); }
  return sinVer;
}

// Last non-empty line of a text (the hook message or the end of the terminal).
export function ultimaLinea(texto) {
  const l = String(texto || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  return l.length ? l[l.length - 1] : '';
}
