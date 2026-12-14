// CI light: the result of the last GitHub Actions run of a folder's branch (read by the main process with `gh`).
// One shared store: the git chip of the cards and the Git widget show the same light. Each repo is read at most every 2 minutes, only while
// the window is visible, and at once after a Push from Paddock. No gh / no login / no GitHub remote never shows an error (grey light or none).
import { h, cadaSiVisible } from './dom.js';
import { S } from './strings.js';

const CADA_MS = 120000;
const estados = new Map();     // folder → state from the main process (or null)
const leyendo = new Set();
const fuentes = new Set();     // functions that return the folders to keep fresh
const oyentes = new Set();
let reloj = null;

const aviso = (cwd) => { for (const f of [...oyentes]) { try { f(cwd); } catch {} } };

export async function leerCi(cwd, forzar = false) {
  if (!cwd || leyendo.has(cwd) && !forzar) return;
  leyendo.add(cwd);
  let r = null; try { r = await window.paddock.ci.estado(cwd, forzar); } catch { r = null; }
  leyendo.delete(cwd);
  estados.set(cwd, r || null);
  aviso(cwd);
}
export const estadoCi = (cwd) => estados.get(cwd) || null;
export const conocidoCi = (cwd) => estados.has(cwd);
// Called after a Push: read now, and once more later (the run takes a moment to show up on GitHub).
export function refrescarTrasPush(cwd) { leerCi(cwd, true); setTimeout(() => leerCi(cwd, true), 10000); }
export function suscribirCi(fn) { oyentes.add(fn); return () => oyentes.delete(fn); }
// `fuente` → the folders whose light is on screen. Returns a function that stops watching them.
export function vigilarCi(fuente) {
  fuentes.add(fuente);
  if (!reloj) reloj = cadaSiVisible(CADA_MS, () => { for (const c of new Set([...fuentes].flatMap((f) => { try { return f() || []; } catch { return []; } }))) leerCi(c); });
  return () => { fuentes.delete(fuente); if (!fuentes.size && reloj) { reloj(); reloj = null; } };
}

// The light element, or null when there is nothing to show (not read yet, or the repo is not on GitHub).
export function luzCi(cwd) {
  const r = estadoCi(cwd);
  if (!r || r.motivo === 'sin-github') return null;
  const color = ['verde', 'roja', 'ambar', 'gris'].includes(r.color) ? r.color : 'gris';
  const l = h('span', { class: `ci-luz ci-${color}${r.url ? ' ci-enlace' : ''}`, title: S.ci.tip(r), 'aria-label': S.ci.tip(r), role: r.url ? 'link' : 'img' });
  if (r.url) l.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); window.paddock.ci.abrir(cwd).catch(() => {}); });
  l.addEventListener('pointerdown', (e) => e.stopPropagation());
  return l;
}
