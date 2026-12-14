// Stuck detection for the consoles inside Paddock: the page sends the working Claude consoles (JSON text) now and then, this finds each
// transcript, tails it (one stat) and answers which ids look stuck. Outside sessions use the same core from externas.js.
const path = require('path');
const T = require('./transcripto');
const C = require('./atasco-core');

const ID = /^[A-Za-z0-9_-]{1,100}$/;
const MAX_ITEMS = 64;

// raices() → the transcript roots (<claude dir>/projects, one per profile too). ahora: clock.
function crearRevisor({ raices, ahora = Date.now } = {}) {
  const vigia = C.crearVigia(), tails = new Map();   // console id → { t, ruta, sesion }
  // texto = JSON [{ id, sessionId, cwd }]; → ids (numbers) that look stuck.
  function revisar(texto, minutos) {
    let l; try { l = JSON.parse(String(texto || '[]').slice(0, 20000)); } catch { return []; }
    if (!Array.isArray(l)) return [];
    const vistos = new Set(), fuera = [];
    for (const x of l.slice(0, MAX_ITEMS)) {
      if (!x || !Number.isInteger(x.id) || x.id < 1 || typeof x.sessionId !== 'string' || !ID.test(x.sessionId)) continue;
      const cwd = typeof x.cwd === 'string' && x.cwd.length < 1024 && !x.cwd.includes('\0') ? x.cwd : '';
      vistos.add(x.id);
      let w = tails.get(x.id);
      if (!w || w.sesion !== x.sessionId) { w = { t: T.nuevoTail(), ruta: '', sesion: x.sessionId }; tails.set(x.id, w); }
      if (!w.ruta) for (const r of raices()) { w.ruta = T.rutaTranscripto(path.dirname(r), x.sessionId, cwd, false) || ''; if (w.ruta) break; }
      if (w.ruta) T.leerNuevo(w.t, w.ruta);
      const o = w.ruta ? C.obsDeTail(w.t) : { tam: null, herramientaLarga: false };
      if (vigia.evaluar(x.id, { trabajando: true, ...o, ahora: ahora() }, minutos).atascado) fuera.push(x.id);
    }
    vigia.limpiar(vistos);
    for (const k of [...tails.keys()]) if (!vistos.has(k)) tails.delete(k);
    return fuera;
  }
  return { revisar };
}

module.exports = { crearRevisor };
