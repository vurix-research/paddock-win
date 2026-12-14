// Outside sessions, the parts without DOM (the tests import this file): labels, the "needs you" cycle shared with the Paddock consoles.
import { S } from './strings.js';
import { lugarLibre, vecinaEn, nombreLibre, TAM } from './geometria.js';
import { cajaAgrupada } from './grupos.js';

// The state chip text of an outside session: Working / Ready / Needs you · permission|question.
export function etiquetaEstado(x) {
  if (x.fin) return S.externas.estado.terminada;
  if (x.tipo === 'shell') return S.externas.estado.shell;
  if (x.tipo === 'app') return x.ventana && x.ventana.oculta ? S.externas.estado.appOculta : S.externas.estado.app;
  if (x.tipo === 'pendiente') return x.confiar ? S.externas.estado.confiar : S.externas.estado.pendiente;
  if (x.estado === 'necesita') return S.externas.estado.necesita(x.necesita);
  if (x.estado === 'trabajando' && x.fondo) return S.externas.estado.fondo;
  return S.externas.estado[x.estado] || S.externas.estado.listo;
}

// Outside sessions come after every Paddock console in the "needs you" cycle: their order is OUTSIDE + their number.
export const ORDEN_EXTERNAS = 1e6;
export const candidatasExternas = (lista) => lista.filter((x) => x.estado === 'necesita').map((x) => ({ tipo: 'externa', id: x.id, orden: ORDEN_EXTERNAS + x.n }));

// One cycle over Paddock consoles and outside sessions. cands = [{ tipo, id, orden }]; the next one is the first with a bigger
// `orden` than the last one visited, and it wraps around (same rule as the Paddock-only cycle). null when nobody needs you.
export function siguienteNecesita(cands, ultimoOrden = 0) {
  const o = [...cands].sort((a, b) => a.orden - b.orden);
  return o.find((c) => c.orden > ultimoOrden) || o[0] || null;
}

// States that changed to "needs you" between two lists (matched by session id): to notify once per change, never on the first list.
export function nuevasQueNecesitan(antes, ahora) {
  if (antes === null) return [];
  const previo = new Map(antes.map((x) => [x.id, x.estado]));
  return ahora.filter((x) => x.estado === 'necesita' && x.tipo !== 'pendiente' && previo.get(x.id) !== 'necesita');   // a Claude you just opened is not news
}

// ---------- outside sessions as cards on the board ----------
export const GRACIA_MS = 10000;   // an ended session keeps its card (dimmed, "Ended") this long, unless the user moved or pinned it

// The state a card shows (same names as the Paddock consoles, so the header chip, border and cable colors are shared).
export const estadoTarjeta = (x, fin) => (fin ? 'detenida' : x.estado);
// Only real Claude sessions have a live view, a transcript and a name you can change; shell and pending cards do not.
export const esAgente = (x) => !x.tipo;

// Compares the cards on the board with the list from the main process.
//   tarjetas: [{ id, fin: ms | null, fijada: bool }]  ·  lista: [{ id, ... }]
// → { nuevas: [item of lista with no card], vivas: [ids that are in the list], terminan: [ids that just ended], quitar: [ids to remove] }
export function reconciliar(tarjetas, lista, ahora, gracia = GRACIA_MS) {
  const hay = new Set(lista.map((x) => x.id)), tienen = new Set(tarjetas.map((t) => t.id));
  const r = { nuevas: lista.filter((x) => !tienen.has(x.id)), vivas: tarjetas.filter((t) => hay.has(t.id)).map((t) => t.id), terminan: [], quitar: [] };
  for (const t of tarjetas) {
    if (hay.has(t.id)) continue;
    if (t.fin === null || t.fin === undefined) r.terminan.push(t.id);
    else if (!t.fijada && ahora - t.fin >= gracia) r.quitar.push(t.id);
  }
  return r;
}

// Where a new card goes: where the user left it last time (saved by session id), or the nearest free spot (same search as new consoles).
// ocupadas: boxes of this space (consoles and cards); cerca: wanted center.
// `grupo` = { proyecto, miembros: [{ proyecto, caja }] } puts a NEW card next to the cards of its project; a saved place always wins.
export function cajaParaTarjeta(guardada, ocupadas, cerca, grupo = null) {
  if (guardada && Number.isFinite(guardada.x) && Number.isFinite(guardada.y) && guardada.w >= 340 && guardada.h >= 200) return { x: guardada.x, y: guardada.y, w: guardada.w, h: guardada.h };
  if (grupo) return cajaAgrupada({ proyecto: grupo.proyecto, miembros: grupo.miembros, ocupadas });
  return lugarLibre(ocupadas, TAM, cerca);
}

// A plain click (the pointer did not travel): jump. A drag (5 px or more, in screen pixels) moves the card instead.
export const UMBRAL_CLIC = 5;
export const esClic = (ini, fin, umbral = UMBRAL_CLIC) => Math.hypot(fin.x - ini.x, fin.y - ini.y) < umbral;
// Does releasing the pointer count as a click that jumps? Not if it was ever dragged past the threshold (even if it came back),
// not if it was cancelled, and not on the name of an AGENT card (double click renames it); a Shell card's name does jump.
export const saltaAlSoltar = ({ ini, fin, arrastrado = false, tipoEvento = 'pointerup', enNombre = false, esShell = false }) =>
  !arrastrado && tipoEvento === 'pointerup' && esClic(ini, fin) && (!enNombre || esShell);
// Saved places worth keeping: shell and pending cards come and go with their windows, so their ids (sh-*, pend-*) never go to disk.
export const idEfimero = (id) => /^(sh|pend)-/.test(String(id));

// A pending card ("Starting…", id pend-<pid>) turns into the real session card: [{ de, a }] for the cards whose session has appeared.
export const renombrarPendientes = (tarjetas, lista) => {
  const ids = new Set(tarjetas.map((t) => t.id));
  return lista.filter((x) => x.pendId && ids.has(x.pendId) && !ids.has(x.id) && x.id !== x.pendId).map((x) => ({ de: x.pendId, a: x.id }));
};

// Board order of an item list that mixes consoles and cards: consoles by id first, then cards by their number.
// Returns the board number (1-based) of every card given how many consoles are visible.
export const numeroTarjeta = (nConsolas, indice) => nConsolas + indice + 1;

// One list for the keyboard: the consoles of the space by id, then the outside cards by session number. Item = { tipo, c, caja }.
export const itemsTablero = (consolas, tarjetas) => [
  ...[...consolas].sort((a, b) => a.id - b.id).map((c) => ({ tipo: 'consola', c, caja: c.caja })),
  ...[...tarjetas].sort((a, b) => a.n - b.n).map((c) => ({ tipo: 'externa', c, caja: c.caja })),
];
// Nearest item in a direction from `actual` (an item, or null = the first one). Works across consoles and outside cards.
export function vecinoItem(actual, items, dir) {
  if (!actual) return items[0] || null;
  const caja = actual.c.antes || actual.c.caja;
  return vecinaEn(caja, items.filter((x) => x.c !== actual.c).map((x) => ({ ...x, caja: x.c.caja })), dir) || null;
}

// ---------- short names, what it works on, orders ----------
// The short name of a session card: the one remembered for that session id if nobody uses it now, else a free one from the pool.
// ocupados = names in use (consoles, teams, the other cards).
export const elegirAlias = (recordado, ocupados) => {
  const r = String(recordado || '').trim();
  const u = new Set([...ocupados].map((n) => String(n).toLowerCase()));
  return r && !u.has(r.toLowerCase()) ? r : nombreLibre(ocupados);
};
// Header text: "Kira · fixing Acme checkout" (just the name when there is nothing to say).
export const rotuloTarjeta = (nombre, tarea) => (tarea ? `${nombre} · ${tarea}` : nombre);
// What happens to an order for a card: it needs the paddock-run socket.
export const puedeRecibir = (c) => !!(c && !c.fin && c.puedeOrdenes && !c.tipo);
// A starting Claude (pending card) already has its write line: what you write waits on the card and goes once the session is ready.
export const puedeEscribir = (c) => puedeRecibir(c) || !!(c && !c.fin && c.puedeOrdenes && c.tipo === 'pendiente');
// Is a message waiting on this card ready to go? The session is real, takes orders and is Ready (not starting, not asking).
export const listaParaCola = (c) => puedeRecibir(c) && c.estado === 'listo';
