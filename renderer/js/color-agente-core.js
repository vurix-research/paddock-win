// Color per agent (no DOM; the tests import this file). Every terminal or agent on the board gets its own color: the ball next to
// its name, the edge of its card and its thread to the core. Red is left out on purpose: red is the accent of the app (focus, the
// primary action, "needs you"), so no agent may look like an alarm.
export const PALETA = Object.freeze(['#5B9DFF', '#A78BFA', '#3ECF8E', '#2CC9D6', '#F471B5', '#FF9F5A', '#B8D94A', '#8E9BFF']);

const hash = (s) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
// The color a name starts from (stable across restarts), and the least used one from there on, so neighbors never share while there are colors left.
export function elegirColor(nombre, enUso = [], paleta = PALETA) {
  const n = paleta.length, inicio = hash(nombre) % n, usos = new Map(paleta.map((c) => [c, 0]));
  for (const c of enUso) if (usos.has(c)) usos.set(c, usos.get(c) + 1);
  let mejor = paleta[inicio];
  for (let i = 0; i < n; i++) { const c = paleta[(inicio + i) % n]; if (usos.get(c) < usos.get(mejor)) mejor = c; }
  return mejor;
}
// Registry: one color per live agent id. `de(id, nombre)` assigns on first sight and then always answers the same; `soltar(id)` frees it.
export function crearColores(paleta = PALETA) {
  const porId = new Map();
  return {
    de(id, nombre = '') { const k = String(id); if (!porId.has(k)) porId.set(k, elegirColor(nombre || k, [...porId.values()], paleta)); return porId.get(k); },
    fijar(id, color) { if (paleta.includes(color)) porId.set(String(id), color); return porId.get(String(id)); },
    soltar(id) { porId.delete(String(id)); },
    tiene: (id) => porId.has(String(id)),
    todos: () => new Map(porId),
  };
}
