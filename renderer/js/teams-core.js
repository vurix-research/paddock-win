// Teams: pure helpers (no DOM; node --test imports this file).
// A team = { id, nombre, color } living inside a workspace; its consoles carry c.equipo = team id.
import { S } from './strings.js';
import { solapan } from './geometria.js';

// Six selectable colors: [hex, name].
export const COLORES_EQUIPO = ['#E5484D', '#F5A524', '#4CC38A', '#3E63DD', '#8E4EC6', '#D6409F'].map((c, i) => [c, S.equipos.colores[i]]);
export const PAD_EQUIPO = { lado: 14, abajo: 14, arriba: 42 }; // the top strip holds the label

// Frame around the boxes of a team's consoles.
export function marcoEquipo(cajas, pad = PAD_EQUIPO) {
  if (!cajas.length) return null;
  const x0 = Math.min(...cajas.map((c) => c.x)), y0 = Math.min(...cajas.map((c) => c.y));
  const x1 = Math.max(...cajas.map((c) => c.x + c.w)), y1 = Math.max(...cajas.map((c) => c.y + c.h));
  return { x: x0 - pad.lado, y: y0 - pad.arriba, w: x1 - x0 + 2 * pad.lado, h: y1 - y0 + pad.arriba + pad.abajo };
}

// Counter per state for the label: { trabajando, necesita, listo, error, detenida, pausada }.
export function contarEstados(estados) {
  const n = { trabajando: 0, necesita: 0, listo: 0, error: 0, detenida: 0, pausada: 0 };
  for (const e of estados) if (e in n) n[e]++;
  return n;
}

// Moving a team in block: every box shifts by the same amount.
export const moverCajas = (cajas, dx, dy) => cajas.map((c) => ({ ...c, x: Math.round(c.x + dx), y: Math.round(c.y + dy) }));

// Lasso: ids of the items [{ id, caja }] touched by the rectangle (all in board coordinates).
export function idsEnRect(items, rect) {
  const r = { x: Math.min(rect.x0, rect.x1), y: Math.min(rect.y0, rect.y1), w: Math.abs(rect.x1 - rect.x0), h: Math.abs(rect.y1 - rect.y0) };
  return items.filter((i) => solapan(i.caja, r)).map((i) => i.id);
}

// "Team 1", "Team 2"… skipping names already used (by teams or consoles, case-insensitive).
export function nombreEquipoLibre(usados, base = S.equipos.nombreBase) {
  const u = new Set([...usados].map((n) => n.toLowerCase()));
  for (let k = 1; ; k++) { const n = `${base} ${k}`; if (!u.has(n.toLowerCase())) return n; }
}
export function nombreUnico(usados, nombre) {
  const u = new Set([...usados].map((n) => n.toLowerCase()));
  let n = nombre, k = 2;
  while (u.has(n.toLowerCase())) n = `${nombre} ${k++}`;
  return n;
}

// Next color: the one used by the fewest teams (first wins ties).
export function colorLibre(equipos) {
  const usos = COLORES_EQUIPO.map((_, i) => equipos.filter((e) => e.color === i).length);
  return usos.indexOf(Math.min(...usos));
}

// Groups consoles (ids) into a new team inside a workspace store; each console leaves its previous team and
// teams left empty disappear. Returns the new team, or null if there is nothing to group.
// consolas: [{ id, equipo }] (mutated), equipos: the team list of the workspace (mutated).
export function agruparEn({ consolas, equipos, ids, nuevoId, nombre, color }) {
  const sel = consolas.filter((c) => ids.includes(c.id));
  if (!sel.length) return null;
  const eq = { id: nuevoId, nombre, color };
  equipos.push(eq);
  for (const c of sel) c.equipo = nuevoId;
  podarEquipos(consolas, equipos);
  return eq;
}
// Removes the teams that have no console left.
export function podarEquipos(consolas, equipos) {
  for (let i = equipos.length - 1; i >= 0; i--) if (!consolas.some((c) => c.equipo === equipos[i].id)) equipos.splice(i, 1);
}
export function desagrupar(consolas, equipos, equipoId) {
  for (const c of consolas) if (c.equipo === equipoId) c.equipo = null;
  podarEquipos(consolas, equipos);
}
