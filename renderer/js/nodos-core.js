// Board nodes, pure logic: factories, kanban moves, checklist counts, the order text of a kanban card and
// what gets saved. No DOM: the tests import this file. (main/nodos.js validates the same shapes when they are read or saved.)
import { textoPlano, bloques } from './md-core.js';

export const COLORES_NOTA = ['#F4D35E', '#F4A259', '#EE8B8B', '#8FD0A8', '#8DB6EE', '#C3A3EE']; // paper colors of the 6 note colors
export const COLORES_LAPIZ = [null, '#F3EEE8', '#F5A524', '#4CC38A', '#5B9BFF', '#B58CFF']; // null = the accent color of the app
export const GROSORES = [2, 4, 8];                                                            // world units
export const PRIORIDADES = ['', 'low', 'med', 'high'];
export const NOMBRES_COLUMNAS = ['To do', 'Doing', 'Done'];

export const colorLapiz = (i, acento) => COLORES_LAPIZ[i] || acento;

const base = (id, tipo, espacio, x, y, w, h) => ({ id, tipo, espacio, caja: { x: Math.round(x), y: Math.round(y), w, h } });

// (x, y) = where the user clicked: the node is centered there.
const centrar = (x, y, w, h) => [x - w / 2, y - 16, w, h];
export const crearNota = (id, espacio, x, y, color = 0) => ({ ...base(id, 'nota', espacio, ...centrar(x, y, 320, 240)), texto: '', color });
export const crearLista = (id, espacio, x, y) => ({ ...base(id, 'lista', espacio, ...centrar(x, y, 340, 300)), titulo: 'Checklist', items: [] });
export const crearTexto = (id, espacio, x, y) => ({ ...base(id, 'texto', espacio, ...centrar(x, y, 360, 56)), texto: '' });
export function crearKanban(id, espacio, x, y, nombres = NOMBRES_COLUMNAS) {
  return { ...base(id, 'kanban', espacio, ...centrar(x, y, 760, 380)), titulo: 'Board', columnas: nombres.map((nombre, i) => ({ id: i + 1, nombre, tarjetas: [] })) };
}
export const crearImagen = (id, espacio, x, y, archivo, w, h) => ({ ...base(id, 'imagen', espacio, ...centrar(x, y, w, h)), archivo, base: { w, h } });
// base = size of the drawing (graph coordinates); w, h = size of the node on the board (the drawing scales to fit)
export const crearDiagrama = (id, espacio, x, y, grafo, base_, w, h, titulo = '') => ({ ...base(id, 'diagrama', espacio, x, y, w, h), titulo, grafo, base: { w: base_.w, h: base_.h } });
export const crearTrazo = (id, espacio, color, grosor, pts, padre = null) => ({ id, tipo: 'trazo', espacio, color, grosor, pts, padre });

// ---- kanban
export const siguienteIdKanban = (k) => 1 + Math.max(0, ...k.columnas.flatMap((c) => [c.id, ...c.tarjetas.map((t) => t.id)]));
export function nuevaTarjeta(k, colId, titulo = '') {
  const c = k.columnas.find((x) => x.id === colId); if (!c) return null;
  const t = { id: siguienteIdKanban(k), titulo, nota: '', prio: '', fecha: '' };
  c.tarjetas.push(t); return t;
}
export function nuevaColumna(k, nombre = 'New column') {
  if (k.columnas.length >= 8) return null;
  const c = { id: siguienteIdKanban(k), nombre, tarjetas: [] }; k.columnas.push(c); return c;
}
export const buscarTarjeta = (k, id) => { for (const c of k.columnas) { const t = c.tarjetas.find((x) => x.id === id); if (t) return { c, t }; } return null; };
// Moves a card to a column. indice = position among the OTHER cards of that column (the end when omitted). Returns true if something changed.
export function moverTarjeta(k, id, colDestino, indice) {
  const o = buscarTarjeta(k, id), d = k.columnas.find((c) => c.id === colDestino);
  if (!o || !d) return false;
  const desde = o.c.tarjetas.indexOf(o.t);
  o.c.tarjetas.splice(desde, 1);
  let i = indice === undefined ? d.tarjetas.length : Math.max(0, Math.min(d.tarjetas.length, indice));
  d.tarjetas.splice(i, 0, o.t);
  return !(o.c === d && desde === i);
}
export function borrarTarjeta(k, id) { const o = buscarTarjeta(k, id); if (!o) return false; o.c.tarjetas.splice(o.c.tarjetas.indexOf(o.t), 1); return true; }
export function borrarColumna(k, id) {
  if (k.columnas.length <= 1) return false;
  const i = k.columnas.findIndex((c) => c.id === id); if (i < 0) return false;
  k.columnas.splice(i, 1); return true;
}
// Index where a dragged card would land in a column, from the vertical middles of its cards (screen y).
export function indiceDeSoltado(mitades, y) { let i = 0; while (i < mitades.length && y > mitades[i]) i++; return i; }

// The text of a card as a one-line order for a console.
export function ordenDeTarjeta(t, tablero = '') {
  const nota = textoPlano(bloques(t.nota || '')).replace(/\s+/g, ' ').trim();
  const extra = [t.prio ? `priority ${t.prio === 'med' ? 'medium' : t.prio}` : '', t.fecha ? `due ${t.fecha}` : ''].filter(Boolean).join(', ');
  return `Please work on this task${tablero ? ` (from the board "${tablero}")` : ''}: ${t.titulo || 'Untitled'}.${nota ? ` Details: ${nota}` : ''}${extra ? ` (${extra})` : ''}`;
}

// ---- checklist
export const progresoLista = (n) => ({ hechos: n.items.filter((i) => i.hecho).length, total: n.items.length });

// ---- saving: only the fields that belong to each kind (no runtime state)
export function copiaNodo(n) {
  const c = JSON.parse(JSON.stringify(n));
  return c;
}
export const serializarNodos = (lista) => lista.map(copiaNodo);
export const siguienteIdNodo = (lista, actual = 1) => Math.max(actual, 1 + Math.max(0, ...lista.map((n) => n.id)));

// ---------- note text helpers (pure) ----------
// Is a mark like ** opened (an odd number of them) in this piece of a line?
export function abiertaAntes(trozo, marca) {
  if (!marca) return false;
  let n = 0, i = 0;
  for (;;) { const k = String(trozo).indexOf(marca, i); if (k < 0) break; n++; i = k + marca.length; }
  return n % 2 === 1;
}
// Tick / untick the i-th task (- [ ] / - [x], also * and +) of a note's markdown. → the new text, or null when there is no such task.
export function alternarTarea(texto, i) {
  const lineas = String(texto || '').split('\n');
  let k = -1;
  for (let j = 0; j < lineas.length; j++) {
    const m = /^(\s*[-*+] \[)([ xX])(\].*)$/.exec(lineas[j]);
    if (!m || ++k !== i) continue;
    lineas[j] = m[1] + (m[2] === ' ' ? 'x' : ' ') + m[3];
    return lineas.join('\n');
  }
  return null;
}
// Marks left empty by the format bar (Ctrl+B pressed and nothing typed) are dropped when the note is saved.
export function limpiarMarcas(texto) {
  return String(texto || '').replace(/(^|[^*])\*\*\*\*(?!\*)/g, '$1').replace(/(^|[^~])~~~~(?!~)/g, '$1');
}
