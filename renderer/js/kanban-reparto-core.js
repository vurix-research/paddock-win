// Kanban "Auto-assign", pure logic (no DOM). A board with `autoasignar` hands every card of its first column to a FREE agent.
//   Columns by position: first = To do, second = Doing, last = Done (the board needs at least 3 columns).
//   Agent snapshot: { clave: 'c:3' | 'x:abc', nombre, estado, espacio, fin, puedeOrdenes, ocupado }   (built by app.js)
//   A card taken by an agent carries t.reparto = { clave, nombre, vio, necesita }:
//     vio = the agent was seen 'trabajando' since the card was sent  ·  necesita = it is asking something right now (amber mark).
import { ordenDeTarjeta } from './nodos-core.js';

export const MIN_COLUMNAS = 3;
export const puedeRepartir = (k) => !!k && Array.isArray(k.columnas) && k.columnas.length >= MIN_COLUMNAS;
// → { pendiente, curso, hecha } columns, or null when the board is too small.
export const columnasDe = (k) => (puedeRepartir(k) ? { pendiente: k.columnas[0], curso: k.columnas[1], hecha: k.columnas[k.columnas.length - 1] } : null);

// Does the card have anything to send?
export const tieneTexto = (t) => !!((t.titulo || '').trim() || (t.nota || '').trim());

// Can this agent take a task now? Ready, takes orders, not queued/busy, not holding another card.
export const esLibre = (a, ocupadas = new Set()) =>
  !!a && a.estado === 'listo' && !a.fin && a.puedeOrdenes !== false && !a.ocupado && !ocupadas.has(a.clave);

// Best free agent for a board of workspace `espacio`: same workspace first, then the first one in list order.
export function elegirAgente(agentes, ocupadas, espacio) {
  const libres = agentes.filter((a) => esLibre(a, ocupadas));
  return libres.find((a) => a.espacio === espacio) || libres[0] || null;
}

// Keys of the agents that hold a card, across all boards (one task per agent at a time).
export function clavesOcupadas(kanbans) {
  const s = new Set();
  for (const k of kanbans) for (const c of k.columnas || []) for (const t of c.tarjetas || []) if (t.reparto) s.add(t.reparto.clave);
  return s;
}

function mover(k, t, destino, alInicio = false) {
  for (const c of k.columnas) { const i = c.tarjetas.indexOf(t); if (i >= 0) c.tarjetas.splice(i, 1); }
  if (alInicio) destino.tarjetas.unshift(t); else destino.tarjetas.push(t);
}

// Follows the cards an agent holds. Mutates the board; → list of changes [{ tipo: 'hecha' | 'devuelta' | 'soltada' | 'necesita' | 'sigue', t }].
export function seguir(k, agentes) {
  const cols = columnasDe(k), cambios = [];
  if (!cols) return cambios;
  const porClave = new Map(agentes.map((a) => [a.clave, a]));
  for (const col of k.columnas) {
    for (const t of [...col.tarjetas]) {
      const r = t.reparto; if (!r) continue;
      // Only a card in a middle column is "in progress"; if the person moved it to To do / Done by hand, the agent is released.
      if (col === cols.pendiente || col === cols.hecha) { delete t.reparto; cambios.push({ tipo: 'soltada', t }); continue; }
      const a = porClave.get(r.clave);
      if (!a || a.fin) { delete t.reparto; mover(k, t, cols.pendiente, true); cambios.push({ tipo: 'devuelta', t, nombre: r.nombre }); continue; }
      if (a.estado === 'trabajando') { if (!r.vio || r.necesita) { r.vio = true; r.necesita = false; cambios.push({ tipo: 'sigue', t }); } continue; }
      if (a.estado === 'necesita') { if (!r.necesita) { r.necesita = true; cambios.push({ tipo: 'necesita', t }); } continue; }
      if (r.necesita) { r.necesita = false; cambios.push({ tipo: 'sigue', t }); }
      if (a.estado === 'listo' && r.vio) { delete t.reparto; mover(k, t, cols.hecha); cambios.push({ tipo: 'hecha', t, nombre: r.nombre }); }
    }
  }
  return cambios;
}

// Gives the To do cards (in order) to free agents. Marks each card as taken and moves it to Doing right away, so nobody else
// can take the agent while the order is on its way. → [{ t, agente, texto }] for the caller to send; `ocupadas` is updated.
export function asignar(k, agentes, ocupadas) {
  const cols = columnasDe(k), tareas = [];
  if (!cols || !k.autoasignar) return tareas;
  for (const t of [...cols.pendiente.tarjetas]) {
    if (!tieneTexto(t)) continue;
    const a = elegirAgente(agentes, ocupadas, k.espacio);
    if (!a) break;
    ocupadas.add(a.clave);
    t.reparto = { clave: a.clave, nombre: a.nombre, vio: false, necesita: false };
    mover(k, t, cols.curso);
    tareas.push({ t, agente: a, texto: ordenDeTarjeta(t, k.titulo) });
  }
  return tareas;
}

// The order was not delivered: the card goes back to To do (top) with no agent.
export function deshacerAsignacion(k, t) {
  const cols = columnasDe(k); if (!cols || !t.reparto) return false;
  delete t.reparto; mover(k, t, cols.pendiente, true); return true;
}

// One round over all boards: follow the held cards, then hand out new ones.
// → { cambios: [{ k, tipo, t }], tareas: [{ k, t, agente, texto }] }
export function ronda(kanbans, agentes) {
  const cambios = [], tareas = [];
  for (const k of kanbans) for (const c of seguir(k, agentes)) cambios.push({ k, ...c });
  const ocupadas = clavesOcupadas(kanbans);
  for (const k of kanbans) if (k.autoasignar) for (const x of asignar(k, agentes, ocupadas)) tareas.push({ k, ...x });
  return { cambios, tareas };
}
