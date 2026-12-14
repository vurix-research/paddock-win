// Infinite board: pan and zoom with mouse, touchpad and touchscreen.
// vista = { x, y, z }: where world 0,0 falls relative to the screen center, and the zoom.
import { encuadre } from './geometria.js';
import { sinMovimiento } from './dom.js';

export const Z_MIN = 0.15, Z_MAX = 3;
const PASO_GRILLA = 24;
const LEJOS = 0.25;
const ARRIBA = 118, ABAJO = 76, COSTADO = 60; // top bar + order bar, dock below and left rail

// lazo(e): Shift + drag on the empty board belongs to the lasso selection (teams), not to panning.
export function crearTablero({ tablero, mundo, pct, alVista, puedeRueda, lazo }) {
  const vista = { x: 0, y: 0, z: 0.8 };
  const limitar = (z) => Math.max(Z_MIN, Math.min(Z_MAX, z));

  // Gesture state: while the view changes, body.moviendo-vista (CSS pauses cable animations and drops blurs) and will-change on
  // the world are on; both are removed 150 ms after the last change.
  let gestoActivo = false, ultimoGesto = 0, relojGesto = 0, rafAplicar = 0;
  function marcarGesto() {
    ultimoGesto = performance.now();
    if (gestoActivo) return;
    gestoActivo = true; document.body.classList.add('moviendo-vista'); mundo.style.willChange = 'transform';
    const revisar = () => {
      const resto = 150 - (performance.now() - ultimoGesto);
      if (resto > 8) { relojGesto = setTimeout(revisar, resto); return; }
      gestoActivo = false; document.body.classList.remove('moviendo-vista'); mundo.style.willChange = '';
    };
    relojGesto = setTimeout(revisar, 150);
  }
  // Wheel / pointer events can come faster than the screen refreshes: the state (vista) updates at once, the DOM once per frame.
  function aplicarEnCuadro() { if (!rafAplicar) rafAplicar = requestAnimationFrame(() => { rafAplicar = 0; aplicar(); }); }
  function aplicar() {
    if (rafAplicar) { cancelAnimationFrame(rafAplicar); rafAplicar = 0; }
    marcarGesto();
    const W = tablero.clientWidth, H = tablero.clientHeight, ox = W / 2 + vista.x, oy = H / 2 + vista.y;
    mundo.style.transform = `translate(${ox}px, ${oy}px) scale(${vista.z})`;
    mundo.style.setProperty('--z', String(vista.z));   // lets world labels keep a readable size when zoomed out
    mundo.classList.toggle('lejos', vista.z < LEJOS);   // simple view: under 25 % ("more tolerant", terminals readable longer) a card shows only its name and state
    // The dot grid follows the zoom; when zoomed far out the step grows so it doesn't turn into a haze.
    const paso = PASO_GRILLA * vista.z * (vista.z < 0.35 ? 2 : 1);
    tablero.style.backgroundSize = `${paso}px ${paso}px`;
    tablero.style.backgroundPosition = `${ox}px ${oy}px`;
    if (pct) pct.textContent = Math.round(vista.z * 100) + '%';
    if (alVista) alVista(ox, oy, vista.z);
  }
  const desdeCentro = (x, y) => { const r = tablero.getBoundingClientRect(); return [x - r.left - r.width / 2, y - r.top - r.height / 2]; };
  // Screen point (clientX, clientY) in world coordinates.
  function aMundo(x, y) { const [cx, cy] = desdeCentro(x, y); return { x: (cx - vista.x) / vista.z, y: (cy - vista.y) / vista.z }; }
  // Center of the usable area (below the top bar), in world coordinates.
  function centroMundo() { return { x: -vista.x / vista.z, y: ((ARRIBA - ABAJO) / 2 - vista.y) / vista.z }; }

  // Zoom that keeps the screen point (cx, cy) fixed, measured from the board center.
  function zoomEn(cx, cy, z, enCuadro = false) {
    const wx = (cx - vista.x) / vista.z, wy = (cy - vista.y) / vista.z;
    vista.z = limitar(z); vista.x = cx - wx * vista.z; vista.y = cy - wy * vista.z; enCuadro ? aplicarEnCuadro() : aplicar();
  }
  let animando = 0;
  function animarA(dest, ms = 200) {
    cancelAnimationFrame(animando);
    if (sinMovimiento()) { Object.assign(vista, dest); aplicar(); return; }
    const ini = { ...vista }, t0 = performance.now();
    const paso = (t) => {
      const k = Math.min(1, (t - t0) / ms), s = 1 - (1 - k) ** 3;
      // zoom is interpolated on a log scale (it feels even)
      vista.z = Math.exp(Math.log(ini.z) + (Math.log(dest.z) - Math.log(ini.z)) * s);
      vista.x = ini.x + (dest.x - ini.x) * s; vista.y = ini.y + (dest.y - ini.y) * s; aplicar();
      if (k < 1) animando = requestAnimationFrame(paso);
    };
    animando = requestAnimationFrame(paso);
  }
  // Sets the view right now (no animation) and stops any animation in progress.
  function fijar(dest) { cancelAnimationFrame(animando); Object.assign(vista, dest); aplicar(); }
  // + and − buttons (and keys): smooth zoom toward the center of the usable area.
  function zoomPaso(f) {
    const z1 = limitar(vista.z * f), cy = (ARRIBA - ABAJO) / 2;
    const wx = (0 - vista.x) / vista.z, wy = (cy - vista.y) / vista.z;
    animarA({ z: z1, x: -wx * z1, y: cy - wy * z1 }, 180);
  }
  // Free area of the screen: what the floating chrome (top bar, rails, dock, order bar, zoom) really covers right now.
  function zonaUtil() {
    const r = tablero.getBoundingClientRect();
    const caja = (sel) => { const el = document.querySelector(sel); if (!el || el.hidden || !el.getClientRects().length) return null;
      if (getComputedStyle(el).visibility === 'hidden') return null; const b = el.getBoundingClientRect(); return b.width && b.height ? b : null; };
    const m = { arr: ARRIBA, aba: ABAJO, izq: COSTADO, der: COSTADO }, AIRE = 14;
    for (const s of ['.barra-orden', '.dock-apps', '.zoom']) { const b = caja(s); if (!b) continue;
      if (b.top + b.height / 2 < r.top + r.height / 2) m.arr = Math.max(m.arr, b.bottom - r.top + AIRE); else m.aba = Math.max(m.aba, r.bottom - b.top + AIRE); }
    // A rail is a column glued to a side, or (wide windows) a strip along the bottom: reserve space where it really is.
    for (const s of ['.riel:not(.der)', '.riel.der']) { const b = caja(s); if (!b) continue;
      if (b.width > b.height) { if (b.top + b.height / 2 < r.top + r.height / 2) m.arr = Math.max(m.arr, b.bottom - r.top + AIRE); else m.aba = Math.max(m.aba, r.bottom - b.top + AIRE); }
      else if (b.left + b.width / 2 < r.left + r.width / 2) m.izq = Math.max(m.izq, b.right - r.left + AIRE);
      else m.der = Math.max(m.der, r.right - b.left + AIRE); }
    return { ...m, W: Math.max(160, r.width - m.izq - m.der), H: Math.max(120, r.height - m.arr - m.aba) };
  }
  // Fits all boxes into the usable area (nothing ends up under the dock or the order bar).
  function encuadrar(cajas, animar = true) {
    if (!cajas.length) return;
    const u = zonaUtil(), e = encuadre(cajas, u.W, u.H, 28, 1);
    const dest = { z: e.z, x: e.x + (u.izq - u.der) / 2, y: e.y + (u.arr - u.aba) / 2 };
    if (animar) animarA(dest, 220); else { Object.assign(vista, dest); aplicar(); }
  }

  // Mouse wheel = zoom at the pointer. Touchpad: two fingers = pan; pinch (comes with Ctrl) = zoom.
  let ultimoTouchpad = 0;
  tablero.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && puedeRueda && puedeRueda(e)) return; // the focused console uses the wheel for its history
    e.preventDefault(); e.stopPropagation();
    cancelAnimationFrame(animando);
    const [cx, cy] = desdeCentro(e.clientX, e.clientY), ahora = performance.now();
    if (e.ctrlKey) return zoomEn(cx, cy, vista.z * Math.exp(-e.deltaY * 0.01), true);
    const touchpad = e.deltaMode === 0 && (e.deltaX !== 0 || !Number.isInteger(e.deltaY) || Math.abs(e.deltaY) < 40 || ahora - ultimoTouchpad < 200);
    if (touchpad) { ultimoTouchpad = ahora; vista.x -= e.deltaX; vista.y -= e.deltaY; aplicarEnCuadro(); return; }
    const d = Math.min(240, Math.abs(e.deltaY) * (e.deltaMode ? 40 : 1));
    zoomEn(cx, cy, vista.z * Math.exp(-Math.sign(e.deltaY) * d * 0.0018), true);
  }, { passive: false, capture: true });

  // Touchscreen: two fingers pinch (zoom) and drag at once.
  const toques = new Map(); let pellizco = null;
  const medio = () => { const [p, q] = [...toques.values()]; return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, d: Math.max(1, Math.hypot(p.x - q.x, p.y - q.y)) }; };
  tablero.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    toques.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (toques.size === 2) { pellizco = { ...medio(), z: vista.z, vx: vista.x, vy: vista.y }; tablero.classList.add('paneando'); }
  }, true);
  addEventListener('pointermove', (e) => {
    if (!toques.has(e.pointerId)) return;
    toques.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!pellizco || toques.size < 2) return;
    const c = medio(), [x0, y0] = desdeCentro(pellizco.x, pellizco.y), [x1, y1] = desdeCentro(c.x, c.y);
    const wx = (x0 - pellizco.vx) / pellizco.z, wy = (y0 - pellizco.vy) / pellizco.z;
    vista.z = limitar(pellizco.z * (c.d / pellizco.d)); vista.x = x1 - wx * vista.z; vista.y = y1 - wy * vista.z; aplicarEnCuadro();
  }, true);
  const finToque = (e) => { toques.delete(e.pointerId); if (toques.size < 2 && pellizco) { pellizco = null; tablero.classList.remove('paneando'); } };
  addEventListener('pointerup', finToque, true); addEventListener('pointercancel', finToque, true);

  // Dragging the background (left button or one finger) pans the board; with the middle button, from anywhere.
  tablero.addEventListener('pointerdown', (e) => {
    const medioBoton = e.button === 1;
    if ((e.button !== 0 && !medioBoton) || pellizco) return;
    if (!medioBoton && e.target.closest('.consola, button, input, .flotante, .panel, .vacio-boveda')) return;
    if (e.shiftKey && !medioBoton && e.pointerType !== 'touch' && lazo) { lazo(e); return; }
    if (medioBoton) e.preventDefault();
    cancelAnimationFrame(animando);
    const ini = { x: e.clientX, y: e.clientY, vx: vista.x, vy: vista.y };
    try { tablero.setPointerCapture(e.pointerId); } catch {} tablero.classList.add('paneando');
    const mover = (m) => {
      if (m.pointerId !== e.pointerId) return;
      if (pellizco) { Object.assign(ini, { x: m.clientX, y: m.clientY, vx: vista.x, vy: vista.y }); return; }
      vista.x = ini.vx + m.clientX - ini.x; vista.y = ini.vy + m.clientY - ini.y; aplicarEnCuadro();
    };
    const soltar = (u) => {
      if (u.pointerId !== e.pointerId) return;
      tablero.removeEventListener('pointermove', mover); tablero.removeEventListener('pointerup', soltar); tablero.removeEventListener('pointercancel', soltar);
      if (!pellizco) tablero.classList.remove('paneando');
    };
    tablero.addEventListener('pointermove', mover); tablero.addEventListener('pointerup', soltar); tablero.addEventListener('pointercancel', soltar);
  });
  new ResizeObserver(aplicar).observe(tablero);
  aplicar();

  return { ancho: () => tablero.clientWidth, alto: () => tablero.clientHeight, vista, aplicar, zoomPaso, encuadrar, zonaUtil, aMundo, centroMundo, animarA, fijar, get z() { return vista.z; } };
}
