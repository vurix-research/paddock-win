// Pencil, pure logic: stroke smoothing, SVG path, eraser hit test, undo/redo history.
// Points are [x, y] in board coordinates (so strokes follow the zoom); strokes on an image use the image's own coordinates.

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const redondear = (n) => Math.round(n * 10) / 10;

// Drops points closer than `min` to the previous kept one (the last point is always kept).
export function espaciar(pts, min = 1.2) {
  if (pts.length < 3) return pts.map((p) => [p[0], p[1]]);
  const out = [[pts[0][0], pts[0][1]]];
  for (let i = 1; i < pts.length - 1; i++) if (dist(out[out.length - 1], pts[i]) >= min) out.push([pts[i][0], pts[i][1]]);
  out.push([pts[pts.length - 1][0], pts[pts.length - 1][1]]);
  return out;
}

// Ramer–Douglas–Peucker: fewer points, same shape.
export function simplificar(pts, eps = 0.5) {
  if (pts.length < 3) return pts;
  const mantener = new Array(pts.length).fill(false); mantener[0] = mantener[pts.length - 1] = true;
  const pila = [[0, pts.length - 1]];
  while (pila.length) {
    const [a, b] = pila.pop();
    let dmax = 0, im = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const t = l2 ? Math.max(0, Math.min(1, ((pts[i][0] - ax) * dx + (pts[i][1] - ay) * dy) / l2)) : 0;
      const d = Math.hypot(pts[i][0] - (ax + t * dx), pts[i][1] - (ay + t * dy));
      if (d > dmax) { dmax = d; im = i; }
    }
    if (dmax > eps && im > 0) { mantener[im] = true; pila.push([a, im], [im, b]); }
  }
  return pts.filter((_, i) => mantener[i]);
}

// Hand jitter out: a few passes of (p[i-1] + 2 p[i] + p[i+1]) / 4 with the ends fixed, then fewer points, rounded to 0.1.
export function suavizar(pts, { pasadas = 2, min = 1.2, eps = 0.35 } = {}) {
  let p = espaciar(pts, min);
  for (let k = 0; k < pasadas && p.length > 2; k++) {
    p = p.map((q, i) => (i === 0 || i === p.length - 1 ? q : [(p[i - 1][0] + 2 * q[0] + p[i + 1][0]) / 4, (p[i - 1][1] + 2 * q[1] + p[i + 1][1]) / 4]));
  }
  return simplificar(p, eps).map(([x, y]) => [redondear(x), redondear(y)]);
}

// SVG path: quadratic curves through the midpoints of the points (smooth, passes near every point).
export function trazoD(pts) {
  if (!pts.length) return '';
  const f = (n) => String(redondear(n));
  if (pts.length === 1) { const [x, y] = pts[0]; return `M${f(x)} ${f(y)}l0.01 0`; } // a dot
  if (pts.length === 2) return `M${f(pts[0][0])} ${f(pts[0][1])}L${f(pts[1][0])} ${f(pts[1][1])}`;
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
    d += `Q${f(pts[i][0])} ${f(pts[i][1])} ${f(mx)} ${f(my)}`;
  }
  const u = pts[pts.length - 1];
  return d + `L${f(u[0])} ${f(u[1])}`;
}

// Is the point (x, y) within r of the stroke?
export function cercaDeTrazo(pts, x, y, r) {
  if (pts.length === 1) return Math.hypot(pts[0][0] - x, pts[0][1] - y) <= r;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
    if (Math.hypot(ax + t * dx - x, ay + t * dy - y) <= r) return true;
  }
  return false;
}

// Undo / redo of pencil actions. An action is { tipo: 'agregar' | 'borrar', trazos: [stroke…] }.
// deshacer() / rehacer() return the action the page has to APPLY (the inverse for undo), or null.
export function crearHistorial(limite = 200) {
  const pasado = [], futuro = [];
  const inversa = (a) => ({ tipo: a.tipo === 'agregar' ? 'borrar' : 'agregar', trazos: a.trazos });
  return {
    registrar(a) { pasado.push(a); if (pasado.length > limite) pasado.shift(); futuro.length = 0; },
    deshacer() { const a = pasado.pop(); if (!a) return null; futuro.push(a); return inversa(a); },
    rehacer() { const a = futuro.pop(); if (!a) return null; pasado.push(a); return a; },
    get puedeDeshacer() { return pasado.length > 0; },
    get puedeRehacer() { return futuro.length > 0; },
    vaciar() { pasado.length = 0; futuro.length = 0; },
  };
}
