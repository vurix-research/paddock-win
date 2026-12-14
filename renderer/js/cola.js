import { S } from './strings.js';
// An order to a console that "needs you" (a permission or a question) is the ANSWER to it and goes right away:
// a single digit 1-9 or y/n is one key (no Enter); any other text is typed + Enter. (The queue below still exists for `encolar`.)

// → 'enviar' | 'responder' | 'rechazar'
// `deEquipo`: the text goes to several consoles at once (an @team mention). A one-key answer ("1", "y", "n") must never be fanned out
// to all of them blind (it would approve permission prompts in consoles the user has not looked at): it is queued instead.
export function decidirEntrega({ vivo, estado, deEquipo = false, texto = '' }) {
  if (!vivo || estado === 'detenida' || estado === 'error') return 'rechazar';
  if (estado !== 'necesita') return 'enviar';
  return deEquipo && respuestaPara(texto).tipo === 'tecla' ? 'encolar' : 'responder';
}
// What goes to a console that needs you: { tipo: 'tecla', dato } (one key, no Enter) or { tipo: 'texto', dato } (text + Enter).
export function respuestaPara(texto) {
  const t = String(texto ?? '').trim();
  return /^[1-9]$/.test(t) || /^[yn]$/i.test(t) ? { tipo: 'tecla', dato: t } : { tipo: 'texto', dato: String(texto ?? '') };
}

export function crearCola() {
  const items = [];
  return {
    // tipo 'tecla' = a one-key answer (1-9, y, n) to a permission prompt: only valid while the console still "needs you".
    encolar(texto, tipo = 'texto') { items.push({ texto: String(texto), tipo: tipo === 'tecla' ? 'tecla' : 'texto' }); return items.length; },
    get cantidad() { return items.length; },
    // Can delivery happen in this state?
    puedeSalir: (estado) => estado === 'listo' || estado === 'trabajando',
    // Drain everything pending, in order.
    vaciar() { return items.splice(0, items.length).map((x) => x.texto); },
    // Same, with the kind of each order: [{ texto, tipo }].
    vaciarItems() { return items.splice(0, items.length); },
    pendientes: () => items.map((x) => x.texto),
  };
}

export const textoCola = (n) => S.consola.colaOrden(n);

// Number of lines in a pasted text (not counting trailing line breaks).
export const lineasDe = (t) => { const s = String(t ?? '').replace(/\r\n?/g, '\n').replace(/\n+$/, ''); return s ? s.split('\n').length : 0; };

// Text of an order as it goes into the terminal. Control characters are dropped (nobody can smuggle an escape sequence
// in). A multi-line text goes as one bracketed paste when the program asked for it (agents do); otherwise it is flattened
// into a single line so the first line break does not submit half of it.
export function prepararOrden(texto, pegado) {
  const t = String(texto ?? '').replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').replace(/\n+$/, '');
  if (!t.includes('\n')) return t;
  return pegado ? `\x1b[200~${t}\x1b[201~` : t.replace(/\s*\n\s*/g, ' ');
}

// Orders leaving the queue for a console in `estado`: a queued key is a stale answer unless the console still needs you, and it is
// never delivered as a prompt. → [{ texto, tipo }] to deliver ('tecla' items only when estado === 'necesita').
export function entregables(items, estado) {
  return items.filter((x) => x.tipo !== 'tecla' || estado === 'necesita');
}
