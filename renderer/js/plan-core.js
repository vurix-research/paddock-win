// Plan meter and usage-limit detection (no DOM: the tests import this file).

// Epoch ms → "18:40" (local, 24 h).
export function horaCorta(ms) {
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
// '' | 'ambar' (≥ 75 %) | 'rojo' (≥ 90 %)
export const nivelPlan = (pct) => (pct >= 90 ? 'rojo' : pct >= 75 ? 'ambar' : '');

// Merge one statusline message into the per-profile table: Map<perfilKey, { cinco, semana, ms }>.
// Fields that are missing in the message keep their previous value (Claude sends rate_limits only after the first reply).
export function guardarUso(tabla, perfil, uso, ahora = Date.now()) {
  const previo = tabla.get(perfil) || {};
  const nuevo = { ...previo, ms: ahora };
  if (uso.cinco) nuevo.cinco = uso.cinco;
  if (uso.semana) nuevo.semana = uso.semana;
  tabla.set(perfil, nuevo);
  return nuevo;
}
// What can be shown now: windows whose renewal time already passed are stale (the figure no longer applies) and are dropped.
export function vigente(entrada, ahora = Date.now()) {
  const r = {};
  for (const k of ['cinco', 'semana']) { const v = entrada && entrada[k]; if (v && !(v.reinicia && v.reinicia <= ahora)) r[k] = v; }
  return r;
}
// True when the 5-hour figure just crossed 90 % in a window we have not warned about yet. `avisados`: Map<perfilKey, window id>.
export function cruzo90(avisados, perfil, cinco) {
  if (!cinco || cinco.pct < 90) return false;
  const ventana = cinco.reinicia || 'sin-hora';
  if (avisados.get(perfil) === ventana) return false;
  avisados.set(perfil, ventana);
  return true;
}

// ---------- usage limit reached (Claude Code, Codex…) in a hook message or in the terminal output ----------
const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[()][A-Za-z0-9]|\x1b[=>]/g;
export const sinAnsi = (t) => String(t).replace(ANSI, '');
const LIMITE = /\b(?:usage|rate|5-hour|five-hour|weekly|session)\s+limit\s+(?:reached|hit|exceeded)\b|\byou(?:'|’)ve\s+hit\s+your\s+(?:\w+\s+)?limit\b|\bout\s+of\s+(?:extra\s+)?usage\b/i;
const HORA = /\b(?:resets?|try\s+again|available\s+again|back)(?:\s+(?:at|on))?\s+(\d{1,2})(?::(\d{2}))?\s*([ap]\.?m\.?)?/i;
const EN = /\b(?:resets?|try\s+again|available\s+again|back)\s+in\s+(?:(\d+)\s*h(?:ours?|rs?)?)?\s*(?:(\d+)\s*m(?:in(?:ute)?s?)?)?/i;

// → null (no limit message) | { ms: renewal epoch or 0, hora: "18:40" or '' }
export function detectarLimite(texto, ahora = Date.now()) {
  const t = sinAnsi(texto).replace(/\s+/g, ' ');
  if (!LIMITE.test(t)) return null;
  const en = EN.exec(t);
  if (en && (en[1] || en[2])) { const ms = ahora + ((Number(en[1]) || 0) * 60 + (Number(en[2]) || 0)) * 60000; return { ms, hora: horaCorta(ms) }; }
  const m = HORA.exec(t);
  if (m) {
    let h = Number(m[1]); const min = Number(m[2] || 0), ap = (m[3] || '').toLowerCase().replace(/\./g, '');
    if (ap === 'pm' && h < 12) h += 12; else if (ap === 'am' && h === 12) h = 0;
    if (h < 24 && min < 60) {
      const d = new Date(ahora); d.setHours(h, min, 0, 0);
      if (d.getTime() <= ahora) d.setDate(d.getDate() + 1);
      return { ms: d.getTime(), hora: horaCorta(d.getTime()) };
    }
  }
  return { ms: 0, hora: '' };
}
