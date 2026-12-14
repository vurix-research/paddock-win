// Prompt queues (no DOM, no timers of its own: the page calls tick() every second; the tests drive a fake clock).
// One queue per target (a console or an outside paddock-run card). The head item goes out only when the agent has been
// Ready for a short grace period, nothing else is about to send to it (cola.js queue, frozen console, active laps), and the
// agent was seen working since the last send (or ecoMs passed: the Ready right after a send is just an echo).
export const MAX_ITEMS = 50;
export const MAX_TEXTO = 4000;
export const MAX_FILAS = 100;
const SIN_ENVIO = new Set(['necesita', 'error', 'detenida']);
const clave = (d) => `${d.tipo}:${d.id}`;

// io: { estado(destino) → state | null, ocupada(destino) → bool, enviar(destino, texto) → 'enviada' | 'en cola' | 'rechazada' }
export function crearFilas({ io, ahora = Date.now, graceMs = 2500, ecoMs = 60000, alCambiar = () => {}, alEvento = () => {} }) {
  const filas = new Map();
  let sig = 1;
  const nueva = (destino) => ({ destino: { tipo: destino.tipo, id: destino.id }, pausada: false, motivo: '', items: [], listoDesde: 0, enviadoEn: 0, vioTrabajo: true });
  const de = (destino) => filas.get(clave(destino)) || null;
  const itemDe = (id) => { for (const f of filas.values()) { const i = f.items.findIndex((x) => x.id === id); if (i >= 0) return { f, i }; } return null; };
  const limpia = (f) => { if (!f.items.length) filas.delete(clave(f.destino)); };

  function agregar(destino, texto) {
    const t = String(texto ?? '').trim();
    if (!t) throw new Error('Write the prompt to queue.');
    if (t.length > MAX_TEXTO) throw new Error(`The prompt is too long (${MAX_TEXTO} characters max).`);
    let f = de(destino);
    if (!f) { if (filas.size >= MAX_FILAS) throw new Error('Too many queues.'); f = nueva(destino); filas.set(clave(destino), f); }
    if (f.items.length >= MAX_ITEMS) throw new Error(`A queue holds ${MAX_ITEMS} prompts at most.`);
    const item = { id: sig++, texto: t };
    f.items.push(item);
    alCambiar();
    return item;
  }
  function quitar(itemId) {
    const r = itemDe(itemId);
    if (!r) return false;
    r.f.items.splice(r.i, 1); limpia(r.f); alCambiar();
    return true;
  }
  function mover(itemId, dir) {
    const r = itemDe(itemId), j = r ? r.i + (dir < 0 ? -1 : 1) : -1;
    if (!r || j < 0 || j >= r.f.items.length) return false;
    [r.f.items[r.i], r.f.items[j]] = [r.f.items[j], r.f.items[r.i]];
    alCambiar();
    return true;
  }
  function pausar(destino, valor = true) {
    const f = de(destino);
    if (!f) return false;
    f.pausada = !!valor; f.motivo = ''; if (!valor) f.listoDesde = 0;
    alCambiar();
    return true;
  }
  // Delivers the head item and applies the result. Returns the io answer, or null when there was nothing to send.
  function entregar(f) {
    const it = f.items[0];
    if (!it) return null;
    let r;
    try { r = io.enviar(f.destino, it.texto); } catch { r = 'rechazada'; }
    if (r === 'enviada' || r === 'en cola') {
      f.items.shift(); f.enviadoEn = ahora(); f.vioTrabajo = false; f.listoDesde = 0; limpia(f);
      alEvento({ tipo: 'enviada', destino: f.destino, texto: it.texto, resultado: r });
    } else {
      f.pausada = true; f.motivo = 'rechazada';
      alEvento({ tipo: 'rechazada', destino: f.destino, texto: it.texto });
    }
    alCambiar();
    return r;
  }
  // An asynchronous delivery (outside card) failed after the item was taken: put it back first and pause.
  function fallo(destino, texto) {
    let f = de(destino);
    if (!f) { f = nueva(destino); filas.set(clave(destino), f); }
    f.items.unshift({ id: sig++, texto: String(texto) }); f.pausada = true; f.motivo = 'rechazada';
    alEvento({ tipo: 'rechazada', destino: f.destino, texto: String(texto) });
    alCambiar();
  }
  // "Send next now": skips the grace and the echo wait, still never to an agent that needs you, failed or stopped.
  function enviarYa(destino) {
    const f = de(destino), s = io.estado(destino);
    if (!f || !f.items.length || s === null || SIN_ENVIO.has(s)) return null;
    return entregar(f);
  }
  function tick() {
    const t = ahora();
    for (const f of [...filas.values()]) {
      const s = io.estado(f.destino);
      if (s === 'trabajando') f.vioTrabajo = true;
      if (s === 'listo') { if (!f.listoDesde) f.listoDesde = t; } else f.listoDesde = 0;
      if (f.pausada || !f.items.length || s !== 'listo') continue;
      if (t - f.listoDesde < graceMs) continue;
      if (io.ocupada(f.destino)) continue;
      if (!f.vioTrabajo && t - f.enviadoEn < ecoMs) continue;
      entregar(f);
    }
  }
  const copia = (f) => ({ destino: { ...f.destino }, pausada: f.pausada, motivo: f.motivo, items: f.items.map((i) => ({ ...i })) });
  // After a restart every queue comes back paused (nothing goes out by itself on a cold start).
  function restaurar(lista) {
    filas.clear();
    for (const g of Array.isArray(lista) ? lista : []) {
      if (!g || !g.destino || !Array.isArray(g.items) || !g.items.length) continue;
      const f = nueva(g.destino); f.pausada = true;
      for (const it of g.items) { const id = Number(it.id); f.items.push({ id: id >= 1 ? id : sig, texto: String(it.texto) }); sig = Math.max(sig, f.items[f.items.length - 1].id + 1); }
      filas.set(clave(f.destino), f);
    }
    alCambiar();
  }
  return {
    agregar, quitar, mover, pausar, enviarYa, tick, restaurar, fallo,
    de: (d) => { const f = de(d); return f ? copia(f) : null; },
    lista: () => [...filas.values()].map(copia),
    cantidad: (d) => { const f = de(d); return f ? f.items.length : 0; },
    serializar: () => [...filas.values()].map((f) => ({ destino: { ...f.destino }, pausada: f.pausada, items: f.items.map((i) => ({ id: i.id, texto: i.texto })) })),
    olvidar(destino) { if (filas.delete(clave(destino))) alCambiar(); },
  };
}
