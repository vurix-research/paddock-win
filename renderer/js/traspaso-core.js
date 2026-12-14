// Handoff: the origin console writes a summary file; when it is Ready the summary becomes the first order of the target.
// No DOM: the page gives the I/O (io), the tests give a fake console that writes the file.

// The instruction sent to the origin console. Fixed text, in English: it is an order for the agent.
export const instruccionTraspaso = (ruta) =>
  `Write a handoff summary to the file ${ruta} (create it with your file-writing tool). ` +
  'Include these sections: Goal, What was done, Files touched, What is left, Next steps. ' +
  'Write it so another agent can continue the work without your context. Do nothing else when you are done.';

// First order for the target console.
export const ordenDeTraspaso = (resumen, origen) =>
  `Continue this work. It is a handoff from ${origen}; read the summary and continue from "Next steps":\n\n${String(resumen).trim()}`;

export const MAX_RESUMEN = 60000;

// What to do on each poll → 'esperar' | 'listo' | 'timeout' | 'detenida'.
export function decidirTraspaso({ existe, estado, huboTrabajo, transcurrido, timeoutMs, graceMs = 8000 }) {
  if (estado === null || estado === 'detenida' || estado === 'error') return 'detenida';
  if (existe && estado === 'listo' && (huboTrabajo || transcurrido >= graceMs)) return 'listo';
  if (transcurrido > timeoutMs) return 'timeout';
  return 'esperar';
}

// io: { enviar(c, texto), estado(c), existe(ruta), leer(ruta), borrar(ruta), crearDestino() → Promise<consola>, destinoListo(c) → boolean,
//       ahora(), dormir(ms), cancelado() }. origen/destino: whatever the page uses to name a console ({ nombre }).
// → { ok: true, destino } | { ok: false, motivo: 'cancelado' | 'detenida' | 'timeout' | 'vacio' | 'rechazada' | 'destino', mensaje }
export async function ejecutarTraspaso({ io, origen, ruta, timeoutMs = 180000, sondeoMs = 500, graceMs = 8000, esperaDestinoMs = 25000 }) {
  const fin = (r) => { try { io.borrar(ruta); } catch {} return r; };
  const r0 = io.enviar(origen, instruccionTraspaso(ruta));
  if (r0 === 'rechazada') return fin({ ok: false, motivo: 'rechazada', mensaje: `${origen.nombre} is stopped: nothing was sent.` });
  const t0 = io.ahora();
  let huboTrabajo = false;
  for (;;) {
    if (io.cancelado()) return fin({ ok: false, motivo: 'cancelado', mensaje: 'Handoff cancelled.' });
    const estado = io.estado(origen);
    if (estado === 'trabajando') huboTrabajo = true;
    const d = decidirTraspaso({ existe: await io.existe(ruta), estado, huboTrabajo, transcurrido: io.ahora() - t0, timeoutMs, graceMs });
    if (d === 'detenida') return fin({ ok: false, motivo: 'detenida', mensaje: `${origen.nombre} stopped before writing the summary.` });
    if (d === 'timeout') return fin({ ok: false, motivo: 'timeout', mensaje: `${origen.nombre} did not write the summary in time. Nothing was sent.` });
    if (d === 'listo') break;
    await io.dormir(sondeoMs);
  }
  let resumen = String(await io.leer(ruta)).slice(0, MAX_RESUMEN);
  if (!resumen.trim()) return fin({ ok: false, motivo: 'vacio', mensaje: 'The summary file is empty. Nothing was sent.' });
  let destino;
  try { destino = await io.crearDestino(); } catch (e) { return fin({ ok: false, motivo: 'destino', mensaje: String(e && e.message || e) }); }
  // A console that was just opened needs a moment before it accepts text (until it is quiet and Ready).
  const t1 = io.ahora();
  while (!io.destinoListo(destino) && io.ahora() - t1 < esperaDestinoMs) { if (io.cancelado()) return fin({ ok: false, motivo: 'cancelado', mensaje: 'Handoff cancelled.' }); await io.dormir(sondeoMs); }
  const r = io.enviar(destino, ordenDeTraspaso(resumen, origen.nombre));
  if (r === 'rechazada') return fin({ ok: false, motivo: 'rechazada', mensaje: `${destino.nombre} is stopped: the summary was not delivered.` });
  return fin({ ok: true, destino, resultado: r });
}
