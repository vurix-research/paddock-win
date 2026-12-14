// Console states and the rules that decide them (no DOM; the tests import this file).
import { S } from './strings.js';
export const ESTADOS = Object.freeze({ ...S.estados });
export const SILENCIO_MS = 2000; // agents without hooks: output in the last ~2 s = working; silence = ready

// Agents without hooks: state based on when the last PTY output arrived. `vivo` = the process is still open.
export function estadoPorSalida({ ultimaSalida, ahora, vivo, previo = 'listo' }) {
  if (!vivo) return previo === 'error' ? 'error' : 'detenida';
  return ultimaSalida != null && ahora - ultimaSalida < SILENCIO_MS ? 'trabajando' : 'listo';
}

// When the process closes: exit code ≠ 0 without a signal = error; otherwise stopped.
export const estadoAlSalir = ({ codigo, senal }) => (codigo && !senal ? 'error' : 'detenida');

// A hook event already parsed ({ estado }) applied to the current state. No estado = no change.
export function estadoPorHook(actual, evento) {
  if (!evento || !evento.estado) return actual;
  if (actual === 'detenida' || actual === 'error') return actual; // process closed: a late hook does not revive it
  return evento.estado;
}

// Next console that needs you, one at a time and in order: the first with an id greater than the last visited one (wraps around).
// consolas = [{ id, estado }]
export function proximaQueNecesita(consolas, ultimoId = 0) {
  const n = consolas.filter((c) => c.estado === 'necesita').sort((a, b) => a.id - b.id);
  return n.find((c) => c.id > ultimoId) || n[0] || null;
}
