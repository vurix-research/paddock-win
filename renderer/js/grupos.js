// Automatic place of a NEW outside card, grouped by project (no DOM; the tests import this file). A card with a saved place never
// comes here (see cajaParaTarjeta in externas-core.js). The project of a card is its git root (or its folder).
import { lugarLibre, CENTRO, TAM } from './geometria.js';

// Order in which new groups take their side of the center cloud: right, left, then around (degrees, 0 = right, 90 = down).
const ANGULOS = [0, 180, 60, 240, 120, 300, 30, 210, 150, 330, 90, 270];

// Where the k-th group (0-based) wants its first card: a point on an ellipse around the center cloud, far enough for the card to clear it.
export function anclaGrupo(k, tam = TAM, centro = CENTRO, aire = 90) {
  const vuelta = Math.floor(k / ANGULOS.length), a = (ANGULOS[k % ANGULOS.length] * Math.PI) / 180;
  const rx = centro.w / 2 + tam.w / 2 + aire + vuelta * (tam.w + 60), ry = centro.h / 2 + tam.h / 2 + aire + vuelta * (tam.h + 60);
  return { x: Math.round(Math.cos(a) * rx), y: Math.round(Math.sin(a) * ry * 0.75) };
}

// Project key of a folder before its git root is known (sync): a known project root that contains it, else the folder itself.
// conocidos = project roots already resolved for the consoles/cards of the space.
export function claveProyecto(cwd, conocidos = []) {
  const c = String(cwd || '').replace(/\/+$/, '');
  if (!c) return '';
  let mejor = '';
  for (const r of conocidos) { if (r && (c === r || c.startsWith(r + '/')) && r.length > mejor.length) mejor = r; }
  return mejor || c;
}

const centroDe = (c) => ({ x: c.x + c.w / 2, y: c.y + c.h / 2 });

// A new card of `proyecto`. miembros = [{ proyecto, caja }] (the cards already on this space), ocupadas = every box of the space
// (consoles and cards). → a box that overlaps nothing (and not the center cloud), next to the cards of the same project when there are some;
// a project that has no card yet starts a new group on its own side of the center.
export function cajaAgrupada({ proyecto, miembros = [], ocupadas = [], tam = TAM, centro = CENTRO }) {
  const mios = proyecto ? miembros.filter((m) => m.proyecto === proyecto) : [];
  if (mios.length) {
    const cs = mios.map((m) => centroDe(m.caja));
    const cerca = { x: cs.reduce((a, c) => a + c.x, 0) / cs.length, y: cs.reduce((a, c) => a + c.y, 0) / cs.length };
    return lugarLibre(ocupadas, tam, cerca);
  }
  const grupos = new Set(miembros.map((m) => m.proyecto || `?${m.caja.x},${m.caja.y}`));   // a card with no project is a group of one
  return lugarLibre(ocupadas, tam, anclaGrupo(grupos.size, tam, centro));
}

// One project label per group (optional on the board): the name of the folder and where the group sits (center of its cards).
export function etiquetasGrupos(tarjetas) {
  const g = new Map();
  for (const t of tarjetas) { if (!t.proyecto || t.fin) continue; (g.get(t.proyecto) || g.set(t.proyecto, []).get(t.proyecto)).push(t.caja); }
  return [...g].filter(([, cajas]) => cajas.length > 1).map(([proyecto, cajas]) => {
    const x0 = Math.min(...cajas.map((c) => c.x)), x1 = Math.max(...cajas.map((c) => c.x + c.w)), y0 = Math.min(...cajas.map((c) => c.y));
    return { proyecto, x: Math.round((x0 + x1) / 2), y: y0 - 6 };
  });
}
