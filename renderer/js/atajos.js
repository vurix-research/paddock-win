// Shortcuts the person can change (Shortcuts › Change). One list of actions, each with its factory keys; the settings keep only what
// was changed (`atajos`: { action: ['Ctrl+Shift+T', 'T'] }), so "Reset" = drop the entry and "Reset all" = an empty object.
// No DOM here: app.js asks `accionDe(combo(e), mapa)` and runs the action; terminal.js asks `tomaEnTerminal(e, mapa)`.
//
// Where a key works (the same rules as before the keys could change):
//   plain keys (or Shift+key) → only when the board has the keyboard (not in a terminal, input, dialog…)
//   Ctrl+Shift+key → also inside a terminal; Ctrl+key → outside a terminal only (readline and vim use Ctrl+letter)
//   actions marked `siempre` also work while typing in a field (Ctrl+T, Ctrl+Shift+A, Ctrl+, …)
// A few key families never change (arrows, H J K L, 1…9, Tab, Enter, Esc, copy/paste…): they are RESERVADAS.

export const ACCIONES = [
  // grupo: section of the editor (names in strings.js S.atajos.grupos)
  { id: 'nuevaClaude', grupo: 'consolas', defecto: ['Ctrl+T'], siempre: true },
  { id: 'panelTerminal', grupo: 'consolas', defecto: ['T', 'Ctrl+Shift+T'], siempre: true },
  { id: 'shell', grupo: 'consolas', defecto: ['Shift+T'] },
  { id: 'panelAgente', grupo: 'consolas', defecto: ['A', 'Ctrl+Shift+A'], siempre: true },
  { id: 'panelGrupo', grupo: 'consolas', defecto: ['G'] },
  { id: 'cerrarConsola', grupo: 'consolas', defecto: ['Ctrl+W', 'Ctrl+Shift+W'] },
  { id: 'modoFoco', grupo: 'consolas', defecto: ['Ctrl+Shift+F'] },
  { id: 'siguiente', grupo: 'consolas', defecto: ['N', 'Ctrl+Shift+N'] },
  { id: 'externa', grupo: 'consolas', defecto: ['O', 'Ctrl+Shift+O'] },
  { id: 'pausa', grupo: 'consolas', defecto: ['Ctrl+Shift+P'] },
  { id: 'agrupar', grupo: 'consolas', defecto: ['Ctrl+G', 'Ctrl+Shift+G'] },
  { id: 'cerrarTarjeta', grupo: 'tablero', defecto: ['Q'] },
  { id: 'expandir', grupo: 'tablero', defecto: ['D'] },
  { id: 'achicar', grupo: 'tablero', defecto: ['F'] },
  { id: 'agrandar', grupo: 'tablero', defecto: ['Shift+F'] },
  { id: 'ordenar', grupo: 'tablero', defecto: ['S'] },
  { id: 'dibujar', grupo: 'tablero', defecto: ['P'] },
  { id: 'encuadrar', grupo: 'tablero', defecto: ['0'] },
  { id: 'zoomMas', grupo: 'tablero', defecto: ['+', '='] },
  { id: 'zoomMenos', grupo: 'tablero', defecto: ['-'] },
  { id: 'mapa', grupo: 'tablero', defecto: ['M', 'Ctrl+Shift+M'] },
  { id: 'barraOrden', grupo: 'app', defecto: ['/', 'Ctrl+Shift+B'] },
  { id: 'paleta', grupo: 'app', defecto: ['Ctrl+K', 'Ctrl+Shift+E'], siempre: true },
  { id: 'ajustes', grupo: 'app', defecto: ['Ctrl+,'], siempre: true },
  { id: 'radio', grupo: 'app', defecto: ['I', 'Ctrl+I', 'Ctrl+Shift+I'] },
  { id: 'ayuda', grupo: 'app', defecto: ['?'] },
];
export const IDS = ACCIONES.map((a) => a.id);
const POR_ID = Object.fromEntries(ACCIONES.map((a) => [a.id, a]));
export const MAX_POR_ACCION = 3;
// Inside a terminal plain Ctrl+letter belongs to the program, except these two that always were Paddock's.
const CTRL_EN_TERMINAL = ['Ctrl+T', 'Ctrl+,'];

// ---------- a key press as text: 'Ctrl+Shift+T', 'Shift+F', '?', 'Ctrl+,' ----------
const MODS = ['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'OS', 'Super', 'Hyper', 'Fn'];
const NOMBRES = { ' ': 'Space', Esc: 'Escape', Left: 'ArrowLeft', Right: 'ArrowRight', Up: 'ArrowUp', Down: 'ArrowDown', Del: 'Delete' };
// null for a lone modifier or a dead key (nothing to save yet)
export function combo(e) {
  if (!e || typeof e.key !== 'string' || MODS.includes(e.key) || e.key === 'Dead' || e.key === 'Unidentified') return null;
  const dig = /^Digit([0-9])$/.exec(e.code || '');
  let k = dig ? dig[1] : (NOMBRES[e.key] || e.key);
  const letra = k.length === 1 && k.toLowerCase() !== k.toUpperCase();
  if (letra) k = k.toUpperCase();
  // Shift is part of the name only for letters, digits and named keys ('?' already says Shift; so do '+' and '!')
  const conShift = !!e.shiftKey && (letra || !!dig || k.length > 1);
  return [(e.ctrlKey || e.metaKey) && 'Ctrl', e.altKey && 'Alt', conShift && 'Shift', k].filter(Boolean).join('+');
}
// 'Ctrl+Shift+T' → { ctrl, alt, shift, tecla }; 'Ctrl++' keeps '+' as the key
export function partes(c) {
  const s = String(c || '');
  const mas = s === '+' || s.endsWith('++');   // the key itself is '+'
  const fin = mas ? '+' : s.split('+').pop();
  const mods = (mas ? s.slice(0, -1) : s.slice(0, s.length - fin.length)).split('+').filter(Boolean);
  return { ctrl: mods.includes('Ctrl'), alt: mods.includes('Alt'), shift: mods.includes('Shift'), tecla: fin };
}
// For the screen: ['Ctrl', 'Shift', 'T'] (arrows as arrows)
const VISTA = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc', Space: 'Space' };
export const teclas = (c) => { const p = partes(c); return [p.ctrl && 'Ctrl', p.alt && 'Alt', p.shift && 'Shift', VISTA[p.tecla] || p.tecla].filter(Boolean); };
export const texto = (c) => teclas(c).join(' ');

// ---------- keys that never change ----------
const DIRS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
const HJKL = ['H', 'J', 'K', 'L'];
const DIGITOS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
export const RESERVADAS = new Set([
  'Escape', 'Enter', 'Shift+Enter', 'Tab', 'Shift+Tab', 'Space', 'Shift+Space', 'Delete', 'Backspace', 'PageUp', 'PageDown', 'Home', 'End',
  ...[...DIRS, ...HJKL].flatMap((k) => [k, 'Shift+' + k, 'Ctrl+Shift+' + k]),
  ...DIGITOS.flatMap((d) => [d, 'Ctrl+' + d, 'Ctrl+Shift+' + d]),
  'Ctrl+Tab', 'Ctrl+Shift+Tab', 'Ctrl+Shift+Escape', 'Ctrl+C', 'Ctrl+V', 'Ctrl+Shift+C', 'Ctrl+Shift+V', 'Ctrl+Z', 'Ctrl+Shift+Z', 'Ctrl+Y', 'Ctrl+A', 'Ctrl+X',
]);
// Why a key cannot be used: 'reservada' | 'sinTecla' | 'alt' | '' (it can)
export function motivoInvalida(c) {
  if (!c) return 'sinTecla';
  if (RESERVADAS.has(c)) return 'reservada';
  const p = partes(c);
  if (p.alt) return 'alt';   // Alt+key is the window manager's and the shell's (Alt+B, Alt+F)
  if (/^F([1-9]|1[0-2])$/.test(p.tecla) || p.tecla.length === 1 || p.tecla === 'Insert') return '';
  return 'sinTecla';
}

// ---------- the map in use: factory keys + what the person changed ----------
// Cleans what comes from the settings file: known actions, valid keys, no repeats, at most MAX_POR_ACCION, and an action that equals
// its factory keys is dropped (so it shows as "default").
export function limpiar(o) {
  const r = {};
  if (!o || typeof o !== 'object' || Array.isArray(o)) return r;
  for (const id of IDS) {
    if (!Array.isArray(o[id])) continue;
    const l = [...new Set(o[id].filter((c) => typeof c === 'string' && c.length <= 40 && !motivoInvalida(c)))].slice(0, MAX_POR_ACCION);
    if (!esDefecto(id, l)) r[id] = l;
  }
  return r;
}
export const esDefecto = (id, l) => { const d = POR_ID[id] ? POR_ID[id].defecto : []; return l.length === d.length && l.every((c, i) => c === d[i]); };
// { id: [combos] } for every action (an empty list = the action has no key)
export function mapa(personal = {}) {
  const r = {};
  for (const a of ACCIONES) r[a.id] = Array.isArray(personal[a.id]) ? personal[a.id] : a.defecto;
  return r;
}
// The map in use right now (app.js sets it at start-up and after every change; terminal.js and the board read it)
let vivo = mapa();
export const fijar = (personal) => { vivo = mapa(limpiar(personal)); return vivo; };
export const vigente = () => vivo;
// The action of a key, or null
export function accionDe(c, m) {
  if (!c || !m) return null;
  for (const id of IDS) if ((m[id] || []).includes(c)) return id;
  return null;
}
// Other actions that already use this key (to warn before taking it)
export const usadaPor = (c, m, salvo) => IDS.filter((id) => id !== salvo && (m[id] || []).includes(c));
// The settings after giving `id` the keys `l` (a key taken from another action leaves that one)
export function asignar(personal, id, l) {
  const m = mapa(personal), r = { ...personal };
  for (const c of l) for (const otra of usadaPor(c, m, id)) r[otra] = m[otra].filter((x) => x !== c);
  r[id] = l;
  return limpiar(r);
}
export function restablecer(personal, id) { const r = { ...personal }; delete r[id]; return r; }
export const cambiadas = (personal) => Object.keys(limpiar(personal));

// ---------- may this key fire here? ----------
// ctx: { dialogo, enTerminal, escribiendo, enBoton } (teclas-tablero contexto). Plain keys need the board; Ctrl keys see the rules above.
export function puedeAqui(id, c, ctx) {
  if (!ctx || ctx.dialogo) return false;
  const p = partes(c), a = POR_ID[id];
  if (!p.ctrl) return !ctx.enTerminal && !ctx.escribiendo && !(ctx.enBoton && p.tecla === 'Enter');
  if (ctx.enTerminal) return p.shift || CTRL_EN_TERMINAL.includes(c);
  if (ctx.escribiendo) return !!(a && a.siempre);
  return true;
}
// terminal.js: true = the xterm must NOT handle this key (it is a Paddock shortcut here)
export function tomaEnTerminal(e, m) {
  const c = combo(e);
  if (!c || !c.startsWith('Ctrl')) return false;
  const id = accionDe(c, m);
  return !!id && puedeAqui(id, c, { enTerminal: true });
}
// The first key of an action, for hints ('' when it has none)
export const primera = (id, m) => ((m && m[id]) || [])[0] || '';
export const primeraSimple = (id, m) => ((m && m[id]) || []).find((c) => !partes(c).ctrl && !partes(c).shift) || '';
