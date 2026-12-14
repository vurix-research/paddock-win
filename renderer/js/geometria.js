// Board geometry, no DOM (the tests exercise it with node --test).
// World coordinates: the center of the Obsidian cloud is 0,0.

export const NUBE = { h: 700 };                                  // height of the dense part of the cloud
export const CENTRO = { x: -360, y: -470, w: 720, h: 950 };      // space the board reserves for it (cloud + label)
export const TAM = { w: 600, h: 372 };                           // size of a new console
export const MIN = { w: 340, h: 200 };                           // smallest size it can get
export const MARGEN = 28;                                        // gap between consoles

export const solapan = (p, q, m = 0) => p.x < q.x + q.w + m && q.x < p.x + p.w + m && p.y < q.y + q.h + m && q.y < p.y + p.h + m;

// Free spot for a box of size `tam`, as close as possible to `cerca` (desired center, in world units),
// not covering any of `ocupadas` or the cloud's reserved area. Searches a 20 px grid.
export function lugarLibre(ocupadas, tam = TAM, cerca = { x: 0, y: 0 }, { reservada = CENTRO, margen = MARGEN, paso = 20, radio = 4000 } = {}) {
  const obst = reservada ? [...ocupadas, reservada] : [...ocupadas];
  const x0 = cerca.x - tam.w / 2, y0 = cerca.y - tam.h / 2;
  const libre = (c) => !obst.some((o) => solapan(c, o, margen));
  // At equal distance, the side (left/right of `cerca`) with fewer boxes wins, so the board stays balanced.
  const lado = (c) => Math.sign(c.x + c.w / 2 - cerca.x);
  const cuantos = { '-1': 0, '0': 0, '1': 0 };
  for (const o of ocupadas) cuantos[Math.sign(o.x + o.w / 2 - cerca.x)]++;
  const prueba = { x: Math.round(x0), y: Math.round(y0), w: tam.w, h: tam.h };
  if (libre(prueba)) return prueba;
  // Square rings of growing size; in each ring the nearest candidate wins.
  for (let r = paso; r <= radio; r += paso) {
    let mejor = null, dm = Infinity;
    for (let i = -r; i <= r; i += paso) {
      for (const [dx, dy] of [[i, -r], [i, r], [-r, i], [r, i]]) {
        const c = { x: Math.round(x0 + dx), y: Math.round(y0 + dy), w: tam.w, h: tam.h };
        const d = (dx * dx + dy * dy * 1.6) * (1 + 0.01 * cuantos[lado(c)]); // prefers the sides (the screen is wide)
        if (d < dm && libre(c)) { dm = d; mejor = c; }
      }
    }
    if (mejor) return mejor;
  }
  return { x: Math.round(x0), y: Math.round(y0 + radio), w: tam.w, h: tam.h };
}

// Nearest item in a direction ('izq' | 'der' | 'arriba' | 'abajo') from `actual` (a box) among `otras` ([{ caja }]); null when nothing lies that way.
// Distance along the direction counts once; sideways distance counts more, and much more when the two boxes do not overlap on that axis.
export function vecinaEn(actual, otras, dir) {
  const horiz = dir === 'izq' || dir === 'der', sg = dir === 'der' || dir === 'abajo' ? 1 : -1;
  const cx = actual.x + actual.w / 2, cy = actual.y + actual.h / 2;
  let mejor = null, ms = Infinity;
  for (const o of otras) {
    const b = o.caja, bx = b.x + b.w / 2, by = b.y + b.h / 2;
    const largo = (horiz ? bx - cx : by - cy) * sg;
    if (largo <= 1) continue;
    const cruz = Math.abs(horiz ? by - cy : bx - cx);
    const solapa = horiz ? Math.min(actual.y + actual.h, b.y + b.h) - Math.max(actual.y, b.y) : Math.min(actual.x + actual.w, b.x + b.w) - Math.max(actual.x, b.x);
    const puntos = largo + cruz * (solapa > 0 ? 0.5 : 2.5);
    if (puntos < ms) { ms = puntos; mejor = o; }
  }
  return mejor;
}

// Smooth curve between two points with horizontal tangents (like a cable).
export function curva(a, b) {
  const d = Math.max(50, Math.abs(b.x - a.x) * 0.5), s = b.x >= a.x ? 1 : -1;
  const f = (n) => n.toFixed(1);
  return `M${f(a.x)} ${f(a.y)} C${f(a.x + s * d)} ${f(a.y)} ${f(b.x - s * d)} ${f(b.y)} ${f(b.x)} ${f(b.y)}`;
}

// Cable from the cloud to a console: starts inside the cloud, on the side facing the console, and enters at the nearest edge.
// If the console is above or below the cloud, the cable leaves vertically.
export function cableNube(caja) {
  const cx = caja.x + caja.w / 2, cy = caja.y + caja.h / 2;
  if (Math.abs(cx) < CENTRO.w / 2 + 60) {
    const arriba = cy < 0;
    const a = { x: 0, y: (arriba ? -1 : 1) * NUBE.h * 0.36 }, b = { x: Math.max(caja.x + 24, Math.min(caja.x + caja.w - 24, 0)), y: arriba ? caja.y + caja.h : caja.y };
    const d = Math.max(50, Math.abs(b.y - a.y) * 0.5), s = arriba ? -1 : 1, n = (v) => v.toFixed(1);
    return `M${n(a.x)} ${n(a.y)} C${n(a.x)} ${n(a.y + s * d)} ${n(b.x)} ${n(b.y - s * d)} ${n(b.x)} ${n(b.y)}`;
  }
  const der = cx >= 0;
  const a = { x: (der ? 1 : -1) * CENTRO.w * 0.14, y: Math.max(-NUBE.h * 0.28, Math.min(NUBE.h * 0.28, cy * 0.3)) };
  const b = { x: der ? caja.x : caja.x + caja.w, y: Math.max(caja.y + 26, Math.min(caja.y + caja.h - 26, cy)) };
  return curva(a, b);
}

// View (zoom and pan from the screen center) that keeps all boxes inside a W x H area.
export function encuadre(cajas, W, H, margen = 40, zMax = 1) {
  const x0 = Math.min(...cajas.map((c) => c.x)) - margen, x1 = Math.max(...cajas.map((c) => c.x + c.w)) + margen;
  const y0 = Math.min(...cajas.map((c) => c.y)) - margen, y1 = Math.max(...cajas.map((c) => c.y + c.h)) + margen;
  const z = Math.max(0.15, Math.min(zMax, W / (x1 - x0), H / (y1 - y0)));
  return { z, x: -((x0 + x1) / 2) * z, y: -((y0 + y1) / 2) * z };
}

// Short names for consoles (used to address them). Numbered when they repeat.
// Short invented names (3-4 letters, none a real person's first name), easy to type after an "@".
export const NOMBRES = ['Kira', 'Vex', 'Nox', 'Ivo', 'Rax', 'Tali', 'Zed', 'Mio', 'Oru', 'Sela', 'Juno', 'Pax', 'Lyra', 'Taz', 'Eko', 'Rhea', 'Bix', 'Nyx', 'Odo', 'Kael', 'Dov', 'Fen', 'Ula', 'Wren'];
export function nombreLibre(usados, base) {
  const u = new Set([...usados].map((n) => n.toLowerCase()));
  if (base) { let n = base, k = 2; while (u.has(n.toLowerCase())) n = `${base} ${k++}`; return n; }
  for (const n of NOMBRES) if (!u.has(n.toLowerCase())) return n;
  for (let k = 2; ; k++) for (const n of NOMBRES) if (!u.has(`${n} ${k}`.toLowerCase())) return `${n} ${k}`;
}

// Cable between two boxes (orchestrator → connected console). Side by side: it leaves from the facing sides with horizontal
// tangents; stacked: bottom edge to top edge with vertical tangents. Returns { d, a, b } (path and both ends).
export function cableEntre(p, q) {
  const n = (v) => v.toFixed(1);
  const izq = q.x + q.w < p.x + 20, der = q.x > p.x + p.w - 20;
  if (izq || der) {
    const a = { x: der ? p.x + p.w : p.x, y: p.y + p.h / 2 }, b = { x: der ? q.x : q.x + q.w, y: q.y + q.h / 2 };
    return { d: curva(a, b), a, b };
  }
  const abajo = q.y + q.h / 2 >= p.y + p.h / 2;
  const a = { x: p.x + p.w / 2, y: abajo ? p.y + p.h : p.y }, b = { x: q.x + q.w / 2, y: abajo ? q.y : q.y + q.h };
  const k = Math.max(40, Math.abs(b.y - a.y) * 0.5) * (abajo ? 1 : -1);
  return { d: `M${n(a.x)} ${n(a.y)} C${n(a.x)} ${n(a.y + k)} ${n(b.x)} ${n(b.y - k)} ${n(b.x)} ${n(b.y)}`, a, b };
}

// Sub-agent squares around a session card (card-local coordinates): columns to the right of the card, as many rows as fit
// its height, centered on it; each with the curve from the card's right edge to the square's left side.
export const SUB = { lado: 276, hueco: 18, sep: 72 };   // 3x the first version: what a sub-agent is doing has to read at a glance
// The space a card really takes on the board: the card plus its sub-agent / task squares on the right (cajasSubs), so no other
// card ends up under them. Board coordinates; n = how many squares. → { x, y, w, h }
export function cajaConSubs(caja, n) {
  if (!caja || !(n > 0)) return caja;
  const k = cajasSubs(caja.w, caja.h, n);
  const der = Math.max(...k.map((b) => b.x + SUB.lado)), arr = Math.min(0, ...k.map((b) => b.y)), aba = Math.max(caja.h, ...k.map((b) => b.y + SUB.lado));
  return { x: caja.x, y: caja.y + arr, w: der, h: aba - arr };
}
// How many squares a card carries: sub-agents + background tasks of an outside Claude card (others carry none).
export const nSubs = (c) => (c && !c.tipo ? (Array.isArray(c.subagentes) ? c.subagentes.length : 0) + (Array.isArray(c.tareas) ? c.tareas.length : 0) : 0);
// The board footprint of any card: its box plus its squares.
export const cajaReal = (c) => cajaConSubs(c.caja, nSubs(c));
export function cajasSubs(w, h, n) {
  const paso = SUB.lado + SUB.hueco, filas = Math.max(1, Math.min(n, Math.floor((h + SUB.hueco) / paso)));
  const alto = filas * paso - SUB.hueco, y0 = Math.round((h - alto) / 2);
  const ori = { x: w, y: h / 2 };
  return Array.from({ length: n }, (_, i) => {
    const x = w + SUB.sep + Math.floor(i / filas) * (SUB.lado + SUB.hueco), y = y0 + (i % filas) * paso;
    return { x, y, d: curva(ori, { x, y: y + SUB.lado / 2 }) };
  });
}
