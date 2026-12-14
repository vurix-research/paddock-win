// What is urgent comes first: the "needs you" queue, the Sort action and calm (dimmed) cards. No DOM here (node --test imports it).
// item = the Pit wall item (missionmap.js): { id, nombre, estado, desde, externa?, c }.

// Sort order of the states: needs you, then error, then working (paused counts as working), then done / idle.
export const RANGO = { necesita: 0, error: 1, trabajando: 2, pausada: 2, listo: 3, detenida: 3 };
export const rango = (estado) => (estado in RANGO ? RANGO[estado] : 3);

// Stable key of an item across Paddock consoles and outside cards (their ids live in different ranges).
export const claveItem = (i) => (i.externa ? 'e' : 'c') + i.id;

// The queue: everyone that needs you, the one waiting longest first (ties: lower id). `espera` = ms waited so far.
export function colaEspera(items, ahora = Date.now()) {
  return items.filter((i) => i.estado === 'necesita')
    .map((i) => ({ ...i, espera: Math.max(0, ahora - (Number.isFinite(i.desde) ? i.desde : ahora)) }))
    .sort((a, b) => b.espera - a.espera || (a.externa ? 1 : 0) - (b.externa ? 1 : 0) || a.id - b.id);
}

// N: the head of the queue, or the one after the last visited (wrapping). A visited one that left the queue (answered) → the head again.
export function siguienteEnCola(cola, ultimaClave = null) {
  if (!cola.length) return null;
  const i = ultimaClave === null ? -1 : cola.findIndex((x) => claveItem(x) === ultimaClave);
  return cola[(i + 1) % cola.length];
}

// Since when an outside session is in its state. The session file may rewrite its time without a state change, so an
// unchanged state keeps the earliest time; a new state without a time from the file starts now.
export function desdeEstado(previo, nuevo, ahora = Date.now()) {
  if (!previo) return Number.isFinite(nuevo.desde) ? nuevo.desde : ahora;
  if (previo.estado === nuevo.estado) {
    const a = Number.isFinite(previo.desde) ? previo.desde : null, b = Number.isFinite(nuevo.desde) ? nuevo.desde : null;
    return a !== null && b !== null ? Math.min(a, b) : (a ?? b ?? ahora);
  }
  return Number.isFinite(nuevo.desde) && nuevo.desde > (previo.desde || 0) ? nuevo.desde : ahora;
}

// Calm cards: done / stopped for a while (and not an app, shell or pending card). Needs you, error, working and paused never dim.
export const CALMA_MS = 2 * 60 * 1000;
export function calma(x, ahora = Date.now(), umbral = CALMA_MS) {
  if (!x || x.tipo || x.fin) return false;
  if (x.estado !== 'listo' && x.estado !== 'detenida') return false;
  return Number.isFinite(x.desde) && ahora - x.desde >= umbral;
}

// Bounding box of a list of boxes.
export function envolvente(cajas) {
  const x0 = Math.min(...cajas.map((c) => c.x)), y0 = Math.min(...cajas.map((c) => c.y));
  return { x: x0, y: y0, w: Math.max(...cajas.map((c) => c.x + c.w)) - x0, h: Math.max(...cajas.map((c) => c.y + c.h)) - y0 };
}

// Units to sort: a single card, or a team that moves as one block (its members keep their places inside it).
//   unidad = { clave, estados: [state of each sortable member], desdes: [ms], piezas: [{ id, caja }], marco: box | null }
// `marco` is the team frame (with its label strip); single cards use their own box.
// → the units in order: best state first, then the one in that state longest, then the clave (stable).
export function ordenarUnidades(unidades) {
  const resumen = (u) => {
    const r = Math.min(...u.estados.map(rango));
    const ds = u.estados.map((e, k) => (rango(e) === r ? u.desdes[k] : Infinity)).filter(Number.isFinite);
    return { r, d: ds.length ? Math.min(...ds) : Infinity };
  };
  return unidades.map((u) => ({ u, ...resumen(u) }))
    .sort((a, b) => a.r - b.r || a.d - b.d || String(a.u.clave).localeCompare(String(b.u.clave)))
    .map((x) => x.u);
}

// Places the units (already in order) left to right, row after row, from `origen` (top-left, board units), wrapping at `ancho`.
// `obstaculos` = boxes that stay where they are (notes, app blocks, the notes cloud): a unit never lands on one, it skips past it.
// Single cards start on columns as wide as the widest single card, so the grid stays aligned even where it skips an obstacle.
// → Map id → { x, y } (new top-left of every piece). Members of a team shift together, so the block keeps its shape.
export function colocarEnGrilla(unidades, origen, ancho, hueco = 28, obstaculos = []) {
  const pos = new Map();
  const sueltas = unidades.filter((u) => !u.marco).map((u) => envolvente(u.piezas.map((p) => p.caja)).w);
  const paso = (sueltas.length ? Math.max(...sueltas) : 1) + hueco;
  const columna = (v) => origen.x + Math.ceil((v - origen.x) / paso - 1e-9) * paso;   // first column start at or after v
  const choca = (b) => obstaculos.find((o) => b.x < o.x + o.w + hueco && o.x < b.x + b.w + hueco && b.y < o.y + o.h + hueco && o.y < b.y + b.h + hueco);
  let x = origen.x, y = origen.y, alto = 0;
  for (const u of unidades) {
    const caja = u.marco || envolvente(u.piezas.map((p) => p.caja));
    for (let intento = 0; intento < 500; intento++) {
      if (x > origen.x && x + caja.w > origen.x + ancho) { x = origen.x; y += alto + hueco; alto = 0; }
      const o = choca({ x, y, w: caja.w, h: caja.h });
      if (!o) break;
      // skip past the obstacle; on an empty row that cannot fit beside it, go below it instead
      if (x === origen.x && columna(o.x + o.w + hueco) + caja.w > origen.x + ancho) { y = Math.max(y + hueco, o.y + o.h + hueco); alto = 0; } else x = columna(o.x + o.w + hueco);
    }
    const dx = x - caja.x, dy = y - caja.y;
    for (const p of u.piezas) pos.set(p.id, { x: Math.round(p.caja.x + dx), y: Math.round(p.caja.y + dy) });
    x = columna(x + caja.w + hueco); alto = Math.max(alto, caja.h);
  }
  return pos;
}
