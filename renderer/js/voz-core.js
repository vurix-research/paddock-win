// Dictation helpers with no DOM (the tests import them).

export const HOLD_MS = 220;        // Space must be held this long before recording starts (a tap does nothing)
export const MIN_GRABACION_MS = 400;  // shorter than this is treated as an accident
export const MAX_GRABACION_MS = 120000;
export const MIMES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];

// Text already in the bar + what was dictated: one space between them, nothing doubled.
export function unirTexto(actual, dictado) {
  const d = String(dictado ?? '').replace(/\s+/g, ' ').trim();
  const a = String(actual ?? '').replace(/\s+$/, '');
  if (!d) return a;
  return a ? `${a} ${d}` : d;
}

// Can a Space press start dictation? `el` is document.activeElement (or the event target) as a plain description:
// { tag, editable, enXterm, enDialogo, interactivo }. Only when nothing wants the Space key.
export function esperaDictado({ code, repeat, ctrl, alt, meta, shift }, el) {
  if (code !== 'Space' || repeat || ctrl || alt || meta || shift) return false;
  if (!el) return true;
  if (el.editable || el.enXterm || el.enDialogo || el.interactivo) return false;
  return true;
}

// First recorder format this browser supports.
export function elegirMime(soporta) { return MIMES.find((m) => { try { return soporta(m); } catch { return false; } }) || ''; }

// getUserMedia errors → a short sentence.
export function mensajeMicrofono(err, S) {
  const n = err && err.name;
  if (n === 'NotAllowedError' || n === 'SecurityError') return S.sinPermiso;
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return S.sinMicrofono;
  return S.errorMicrofono;
}
