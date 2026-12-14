export const NS = 'http://www.w3.org/2000/svg';

// Safe node constructor: text always goes in as text (never innerHTML).
export function h(tag, attrs, ...hijos) {
  const e = document.createElement(tag);
  for (const [a, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (a === 'class') e.className = v;
    else if (a === 'on') for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn);
    else if (a === 'style' && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (k.startsWith('--')) e.style.setProperty(k, x); else e.style[k] = x; }
    else e.setAttribute(a, v === true ? '' : v);
  }
  for (const x of hijos.flat(Infinity)) if (x !== null && x !== undefined && x !== false && x !== '') e.append(x.nodeType ? x : document.createTextNode(String(x)));
  return e;
}
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
// "<home>/projects/web" → "~/projects/web"
export const corta = (ruta, home) => (home && ruta && (ruta === home || ruta.startsWith(home + '/')) ? '~' + ruta.slice(home.length) : ruta || '');
// Long path trimmed from the left (the end matters most): "…/projects/web"
export const recortar = (s, max = 40) => (s && s.length > max ? '…' + s.slice(s.length - max + 1) : s || '');
export const base = (ruta) => (ruta ? ruta.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || ruta : '');
export const sinMovimiento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// setInterval that does not run while the window is hidden, and runs once as soon as it is visible again. → stop function.
export function cadaSiVisible(ms, fn) {
  let atrasado = false;
  const id = setInterval(() => { if (document.hidden) { atrasado = true; return; } atrasado = false; fn(); }, ms);
  const volver = () => { if (!document.hidden && atrasado) { atrasado = false; fn(); } };
  document.addEventListener('visibilitychange', volver);
  return () => { clearInterval(id); document.removeEventListener('visibilitychange', volver); };
}
