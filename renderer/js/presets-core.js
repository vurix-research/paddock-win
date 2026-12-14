// Layout presets: pure geometry (no DOM; node --test imports this file).
// Boxes are in board coordinates, around the Obsidian cloud (the reserved CENTRO zone) so they never cover it.
import { S } from './strings.js';
import { CENTRO, TAM, MARGEN, lugarLibre, solapan } from './geometria.js';

const IZQ = CENTRO.x - MARGEN;           // right edge of the left column
const DER = CENTRO.x + CENTRO.w + MARGEN; // left edge of the right column

// A column of `n` boxes of size w x h centered vertically on the cloud, starting at x.
function columna(x, n, w = TAM.w, h = TAM.h, rol) {
  const total = n * h + (n - 1) * MARGEN, y0 = Math.round(-total / 2);
  return Array.from({ length: n }, (_, i) => ({ x, y: y0 + i * (h + MARGEN), w, h, ...(rol ? { rol: Array.isArray(rol) ? rol[i] : rol } : {}) }));
}
const izq = (n, w = TAM.w, h = TAM.h, rol) => columna(IZQ - w, n, w, h, rol);
const der = (n, w = TAM.w, h = TAM.h, rol) => columna(DER, n, w, h, rol);

// Built-in presets: { id, nombre, huecos, equipo? }. Names come from strings.js.
export function presetsIntegrados() {
  const N = S.presets.integrado, R = S.presets.roles;
  const grande = { w: 760, h: TAM.h * 2 + MARGEN };
  return [
    { id: 'two', nombre: N.dos, huecos: [...izq(1), ...der(1)] },
    { id: 'four', nombre: N.cuatro, huecos: [...izq(2), ...der(2)] },
    { id: 'one-two', nombre: N.unoDos, huecos: [...izq(1, grande.w, grande.h), ...der(2)] },
    { id: 'six', nombre: N.seis, huecos: [...izq(3), ...der(3)] },
    { id: 'review', nombre: N.revision, equipo: S.presets.equipoRevision,
      huecos: [...izq(1, grande.w, grande.h, R.autor), ...der(3, TAM.w, TAM.h, [R.revisor, R.revisor, R.revisor])] },
  ];
}

// Boxes for a group of n consoles (2-8): ONE compact block (2 columns up to 4, then 3 and 4 columns) so the team frame stays tight,
// put in the free spot nearest to the right side of the cloud; `ocupadas` = every box already on the board (consoles and cards).
export function huecosParaN(n, ocupadas = []) {
  const m = Math.max(2, Math.min(8, Math.round(n) || 2));
  const cols = m <= 2 ? m : m <= 4 ? 2 : m <= 6 ? 3 : 4, filas = Math.ceil(m / cols);
  const w = cols * TAM.w + (cols - 1) * MARGEN, h = filas * TAM.h + (filas - 1) * MARGEN;
  const p = lugarLibre(ocupadas, { w, h }, { x: DER + w / 2, y: Math.round(CENTRO.y + CENTRO.h / 2) });
  return Array.from({ length: m }, (_, i) => ({ x: p.x + (i % cols) * (TAM.w + MARGEN), y: p.y + Math.floor(i / cols) * (TAM.h + MARGEN), w: TAM.w, h: TAM.h }));
}

// Places `huecos` without overlapping each other, the already-open consoles (`ocupadas`) or the cloud:
// a box that is free stays where it is; one that collides moves to the nearest free spot.
export function acomodar(huecos, ocupadas = []) {
  const puestas = [];
  for (const b of huecos) {
    const todas = [...ocupadas, ...puestas];
    const libre = !todas.some((o) => solapan(b, o, 12)) && !solapan(b, CENTRO, 12);
    const caja = libre ? { x: b.x, y: b.y, w: b.w, h: b.h } : lugarLibre(todas, { w: b.w, h: b.h }, { x: b.x + b.w / 2, y: b.y + b.h / 2 });
    puestas.push(caja);
  }
  return huecos.map((b, i) => ({ ...puestas[i], ...(b.rol ? { rol: b.rol } : {}) }));
}

// Preset boxes from the consoles of the active workspace ("Save current layout as preset").
export function huecosDeConsolas(consolas) {
  return consolas.slice(0, 12).map((c) => ({ x: Math.round(c.caja.x), y: Math.round(c.caja.y), w: Math.round(c.caja.w), h: Math.round(c.caja.h), ...(c.rol ? { rol: c.rol } : {}) }));
}

export const hayChoque = (cajas) => cajas.some((a, i) => cajas.some((b, j) => i < j && solapan(a, b)));
export const tocaLaNube = (cajas) => cajas.some((c) => solapan(c, CENTRO));
