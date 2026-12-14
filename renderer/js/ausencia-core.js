// "While you were away" (pure logic, no DOM; the tests import this file).
// A registry keeps, per agent id, the state transitions with timestamps. When you come back after a while, `resumir` turns
// the transitions since you left into one line per agent. The UI lives in ausencia.js.

export const AUSENTE_MS = 3 * 60 * 1000;   // being away less than this shows nothing
export const AUTOCIERRE_MS = 20 * 1000;    // the panel closes by itself after this long untouched
const MAX_EVENTOS = 30;                    // per agent
const PRIORIDAD = ['error', 'necesita', 'atasco', 'termino'];   // the line of an agent shows the most urgent thing that happened

// item: { id, nombre, estado ('trabajando' | 'necesita' | 'listo' | 'error' | 'detenida'…), atascado?, pregunta?, subs?: [{ id, fin }] }
export function crearRegistro() {
  const agentes = new Map();   // id → { estado, trabajo, atascado, subs: Map(id → fin), nombre, eventos: [], visto }

  function observar(items, ahora = Date.now()) {
    const vivos = new Set();
    for (const it of items || []) {
      if (!it || it.id == null) continue;
      const id = String(it.id);
      vivos.add(id);
      const a = agentes.get(id);
      const subsAhora = new Map((it.subs || []).map((s) => [String(s.id), !!s.fin]));
      if (!a) {   // first sight: only a baseline, nothing happened yet
        agentes.set(id, { estado: it.estado, trabajo: it.estado === 'trabajando', atascado: !!it.atascado, subs: subsAhora, nombre: it.nombre || '', eventos: [] });
        continue;
      }
      const ev = (tipo, extra = {}) => { a.eventos.push({ tipo, t: ahora, ...extra }); if (a.eventos.length > MAX_EVENTOS) a.eventos.shift(); };
      a.nombre = it.nombre || a.nombre;
      if (it.estado !== a.estado) {
        if (it.estado === 'trabajando') a.trabajo = true;
        else if (it.estado === 'listo') { if (a.trabajo || a.estado === 'necesita') ev('termino'); a.trabajo = false; }
        else if (it.estado === 'necesita') ev('necesita', { pregunta: it.pregunta || '' });
        else if (it.estado === 'error') ev('error');
        a.estado = it.estado;
      } else if (it.estado === 'necesita' && it.pregunta) {
        const u = [...a.eventos].reverse().find((e) => e.tipo === 'necesita');
        if (u && !u.pregunta) u.pregunta = it.pregunta;   // the question arrives a moment after the state
      }
      if (!!it.atascado && !a.atascado) ev('atasco');
      a.atascado = !!it.atascado;
      for (const [sid, fin] of subsAhora) if (fin && a.subs.get(sid) !== true) ev('sub', { sub: sid });   // new and already done, or just finished
      a.subs = subsAhora;
    }
    for (const id of [...agentes.keys()]) if (!vivos.has(id)) agentes.delete(id);
  }

  // Lines for what happened from `desde` on: [{ id, nombre, tipo, pregunta, subs }], most urgent first.
  // It reflects the present: a question that is not asked any more or a stuck agent that moved again is left out.
  function resumir(desde, actual = new Map()) {
    const lineas = [];
    for (const [id, a] of agentes) {
      const ev = a.eventos.filter((e) => e.t >= desde);
      if (!ev.length) continue;
      const hoy = actual.get(id) || { estado: a.estado, atascado: a.atascado };
      const tipos = new Set(ev.map((e) => e.tipo));
      if (tipos.has('necesita') && hoy.estado !== 'necesita') tipos.delete('necesita');
      if (tipos.has('atasco') && !hoy.atascado) tipos.delete('atasco');
      if (tipos.has('error') && hoy.estado !== 'error') tipos.delete('error');
      const subs = new Set(ev.filter((e) => e.tipo === 'sub').map((e) => e.sub)).size;
      const tipo = PRIORIDAD.find((t) => tipos.has(t)) || (subs ? 'subs' : '');
      if (!tipo) continue;
      const q = [...ev].reverse().find((e) => e.tipo === 'necesita');
      lineas.push({ id, nombre: a.nombre, tipo, pregunta: tipo === 'necesita' && q ? q.pregunta || '' : '', subs });
    }
    const rango = (l) => { const i = PRIORIDAD.indexOf(l.tipo); return i < 0 ? PRIORIDAD.length : i; };
    return lineas.sort((x, y) => rango(x) - rango(y));
  }

  function olvidarHasta(t) { for (const a of agentes.values()) a.eventos = a.eventos.filter((e) => e.t > t); }
  return { observar, resumir, olvidarHasta, tamano: () => agentes.size };
}

// Tracks when you left. `salir(t)` when the window loses focus / hides, `volver(t)` when it is back:
// → { desde, ms } when you were away long enough, else null. Leaving twice keeps the first time.
export function crearAusencia(minimo = AUSENTE_MS) {
  let desde = null;
  return {
    salir: (t = Date.now()) => { if (desde === null) desde = t; },
    volver: (t = Date.now()) => { const d = desde; desde = null; return d !== null && t - d >= minimo ? { desde: d, ms: t - d } : null; },
    get fuera() { return desde !== null; },
  };
}

// "5 min" / "1 h 20 min" for the title.
export function tiempoFuera(ms) {
  const m = Math.max(1, Math.round(ms / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}`;
}
