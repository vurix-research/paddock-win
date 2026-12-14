// Liquid Glass, the part with no DOM (the tests import this file): the displacement map of a pane and the numbers of its lens.
// The lens bends what is behind the pane only along its rim. The map is an SVG the size of the pane: red runs 255 → 128 on the left rim and
// 128 → 0 on the right one, green does the same from top to bottom, both mixed with `screen`. The middle is #808000 = no shift.
export const CANTO_MAX = 18;     // px of rim that bends
export const ESCALA_MAX = 48;    // feDisplacementMap scale
export const PASO = 2;           // pane sizes are rounded to this, so a pane that grows by a pixel does not need a new filter
export const LADO_MIN = 24;      // smaller than this there is no room for a rim: plain blur
export const AREA_MAX = 1400 * 1000;   // bigger panes keep the plain blur (the lens re-samples everything behind it on every frame)

export const medida = (n) => Math.max(0, Math.round(Number(n) / PASO) * PASO);
export const canto = (w, h) => Math.min(CANTO_MAX, h / 2.5, w / 2.5);
export const escala = (w, h) => Math.min(ESCALA_MAX, Math.floor(canto(w, h) * 3));
export const clave = (w, h) => `lg-${medida(w)}x${medida(h)}`;
// Does a pane of this size get a lens at all?
export const conLente = (w, h) => Number.isFinite(w) && Number.isFinite(h) && w >= LADO_MIN && h >= LADO_MIN && w * h <= AREA_MAX;

const pct = (n) => (Math.round(n * 10) / 10) + '%';
export function mapaSvg(w, h) {
  const c = canto(w, h), fx = (c / w) * 100, fy = (c / h) * 100;
  return `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'>`
    + `<linearGradient id='a'><stop offset='0' stop-color='#f00'/><stop offset='${pct(fx)}' stop-color='#800000'/><stop offset='${pct(100 - fx)}' stop-color='#800000'/><stop offset='1' stop-color='#000'/></linearGradient>`
    + `<linearGradient id='b' x2='0' y2='1'><stop offset='0' stop-color='#0f0'/><stop offset='${pct(fy)}' stop-color='#008000'/><stop offset='${pct(100 - fy)}' stop-color='#008000'/><stop offset='1' stop-color='#000'/></linearGradient>`
    + `<rect width='100%' height='100%' fill='url(#a)'/><rect width='100%' height='100%' fill='url(#b)' style='mix-blend-mode:screen'/></svg>`;
}
export const mapaUri = (w, h) => 'data:image/svg+xml,' + mapaSvg(w, h).replace(/%/g, '%25').replace(/</g, '%3C').replace(/>/g, '%3E').replace(/#/g, '%23');

// Which filters to drop once more than `max` exist: the ones nobody uses, oldest first. usos = Map(clave → count), in insertion order.
export function sobrantes(usos, max) {
  const libres = [...usos].filter(([, n]) => n <= 0).map(([k]) => k);
  return libres.slice(0, Math.max(0, usos.size - max));
}
