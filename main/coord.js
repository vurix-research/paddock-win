// "Same repo" detection: the user's claude-coord hook (PreToolUse) writes $XDG_RUNTIME_DIR/claude-coord/<repo with / as _>.json =
// { "<session_id>": { t: unix seconds, aviso } }; a session counts as active in that repo for 10 minutes. Paddock maps session ids to
// consoles with the hook events it already receives. Pure parsing in `reposActivos` (tested), a small watcher around it.
const fs = require('fs');
const path = require('path');

const VENTANA_S = 600;   // same window as the hook
const CADA_MS = 5000;

// estados: [{ archivo: 'home_u_repo.json', datos: parsed JSON }] · sesiones: Map sessionId → console id · ahora: unix seconds
// → [{ repo (file name without .json), consolas: [console ids, sorted], fuera: sessions with no console }] for repos where
// at least two sessions are active and at least one is a Paddock console. Anything malformed is skipped.
function reposActivos(estados, sesiones, ahora) {
  const out = [];
  for (const { archivo, datos } of Array.isArray(estados) ? estados : []) {
    if (typeof archivo !== 'string' || !archivo.endsWith('.json') || !datos || typeof datos !== 'object' || Array.isArray(datos)) continue;
    const consolas = new Set();
    let total = 0;
    for (const [sid, v] of Object.entries(datos)) {
      const t = v && typeof v === 'object' ? Number(v.t) : NaN;
      if (!Number.isFinite(t) || ahora - t >= VENTANA_S) continue;
      total++;
      const c = sesiones.get(sid);
      if (Number.isInteger(c)) consolas.add(c);
    }
    if (total < 2 || !consolas.size) continue;
    out.push({ repo: archivo.slice(0, -5), consolas: [...consolas].sort((a, b) => a - b), fuera: total - consolas.size });
  }
  return out.sort((a, b) => (a.repo < b.repo ? -1 : 1));
}

const dirCoord = (env = process.env) => path.join(env.XDG_RUNTIME_DIR || '/tmp', 'claude-coord');

function leerEstados(dir) {
  let nombres; try { nombres = fs.readdirSync(dir); } catch { return []; }
  const out = [];
  for (const archivo of nombres) {
    if (!archivo.endsWith('.json')) continue;
    try { out.push({ archivo, datos: JSON.parse(fs.readFileSync(path.join(dir, archivo), 'utf8')) }); } catch {}   // half-written or bad JSON: skip
  }
  return out;
}

// alCambiar(lista) fires only when the result changes. nota(sessionId, consolaId) comes from every hook event (a closed console keeps its
// mapping: the page ignores ids it no longer has).
function crearVigia({ dir = dirCoord(), alCambiar, ahora = () => Date.now() / 1000, cadaMs = CADA_MS } = {}) {
  const sesiones = new Map();   // sessionId → console id
  let ultimo = '[]', mirador = null, reloj = null, pendiente = null;
  function revisar() {
    pendiente = null;
    const lista = reposActivos(leerEstados(dir), sesiones, ahora()), s = JSON.stringify(lista);
    if (s !== ultimo) { ultimo = s; try { alCambiar(lista); } catch {} }
  }
  const pronto = () => { if (!pendiente) pendiente = setTimeout(revisar, 150); };
  return {
    iniciar() {
      try { mirador = fs.watch(dir, { persistent: false }, pronto); mirador.on('error', () => {}); } catch {}   // the dir may not exist yet: the timer covers it
      reloj = setInterval(revisar, cadaMs); if (reloj.unref) reloj.unref();
      revisar();
    },
    nota(sessionId, consola) {
      if (typeof sessionId !== 'string' || !Number.isInteger(consola) || sesiones.get(sessionId) === consola) return;
      sesiones.set(sessionId, consola); pronto();
    },
    actual: () => JSON.parse(ultimo),
    parar() { try { if (mirador) mirador.close(); } catch {} clearInterval(reloj); clearTimeout(pendiente); mirador = null; },
    revisar,
  };
}

module.exports = { reposActivos, leerEstados, crearVigia, dirCoord, VENTANA_S };
