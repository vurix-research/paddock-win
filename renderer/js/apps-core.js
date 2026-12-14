// App icons (the dock), the parts without DOM: badge, lit / dim, tooltip and the monogram.
import { S } from './strings.js';

// Lit when the app runs (also hidden in a scratchpad), dim when it does not.
export const claseIcono = (x) => (x && (x.estado === 'open' || x.estado === 'hidden') ? 'on' : 'off');
// The tiny workspace badge: the workspace number, "hidden" for a scratchpad, nothing for a closed app or one with no window.
export function etiquetaInsignia(x) {
  if (!x || x.tipo === 'proceso') return '';
  if (x.estado === 'hidden') return S.apps.insigniaOculta;
  return x.estado === 'open' && Number.isInteger(x.wsNum) ? String(x.wsNum) : '';
}
// Tooltip (and aria-label) of an icon.
export function tituloIcono(x) {
  if (!x) return '';
  if (x.auto) return S.apps.tituloAuto(x.nombre, x.estado, x.n);
  if (x.tipo === 'proceso') return S.apps.tituloProceso(x.nombre, x.estado === 'open');
  return S.apps.titulo(x.nombre, x.estado);
}
// The dock list in two groups: configured apps first, then the ones found automatically from the open windows.
export function partirDock(lista) {
  const l = Array.isArray(lista) ? lista : [];
  return { favoritas: l.filter((x) => !x.auto), automaticas: l.filter((x) => x.auto) };
}
// Window count badge: only when an app has more than one window.
export const conteoVentanas = (x) => (x && x.auto && Number.isInteger(x.n) && x.n > 1 ? String(Math.min(x.n, 99)) : '');
// "Google Chrome" → "GC", "Notes" → "N", "🎵 Música en casa" → "MC".
export function monograma(nombre) {
  const p = String(nombre || '').trim().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const ini = (w) => [...w][0];   // whole code points (a letter outside the BMP is two UTF-16 units)
  const m = p.length > 1 ? ini(p[0]) + ini(p[p.length - 1]) : (p[0] ? ini(p[0]) : '?');   // first and last word: "Música en casa" → "MC"
  return m.toUpperCase();
}
// Old board files saved a place for every app card (ids "app-…"): they are ignored now.
export const esIdTarjetaApp = (id) => typeof id === 'string' && id.startsWith('app-');
// What the "add app" form sends to ajustes.json `apps` (the main process cleans it again). nombre / tipo / texto / abrir are the form fields.
export function appDesdeForm({ nombre, tipo, texto, abrir }, existentes = []) {
  const n = String(nombre || '').trim(), t = String(texto || '').trim(), a = String(abrir || '').trim();
  if (!n || !t || !a) return { error: S.apps.faltaDato };
  if (tipo === 'navegador' && !/^https?:\/\/\S+$/i.test(a)) return { error: S.apps.urlMal };
  const base = n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'app';
  const usados = new Set(existentes.map((x) => x.id));
  let id = base, i = 2; while (usados.has(id)) id = `${base}-${i++}`;
  return { app: tipo === 'navegador' ? { id, nombre: n, tipo, titulo: t, abrir: a, activa: true } : { id, nombre: n, tipo: 'ventana', clases: [t.toLowerCase()], abrir: a, activa: true } };
}
