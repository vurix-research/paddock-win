// Stuck agent detector (pure logic): an agent that is "working" but whose transcript has not grown for N minutes is "stuck?".
// A running Bash tool (a tool_use without its result) may legitimately stay quiet for long: it gets twice the time.
const OPCIONES = [0, 5, 10, 20];   // minutes; 0 = off
const DEFECTO = 10;
const MAX_CLAVES = 200;

const limpiarMinutos = (v) => (OPCIONES.includes(Number(v)) && v !== '' && v !== null ? Number(v) : DEFECTO);

// One observation → new episode record. est = null | { tam, desde, atascado, avisado }.
// obs = { trabajando, tam (bytes of the transcript, null when unknown), herramientaLarga, ahora }.
// → { est, atascado, nuevo } where nuevo is true only on the first pass of an episode (notify once).
function paso(est, obs, minutos) {
  const m = limpiarMinutos(minutos);
  if (!m || !obs || !obs.trabajando || !Number.isFinite(obs.tam)) return { est: null, atascado: false, nuevo: false };
  if (!est || est.tam !== obs.tam) return { est: { tam: obs.tam, desde: obs.ahora, atascado: false, avisado: false }, atascado: false, nuevo: false };
  const limite = m * 60000 * (obs.herramientaLarga ? 2 : 1);
  const atascado = obs.ahora - est.desde >= limite;
  const nuevo = atascado && !est.avisado;
  return { est: { ...est, atascado, avisado: est.avisado || atascado }, atascado, nuevo };
}

// A transcript tail (transcripto.js) → what the detector needs.
const obsDeTail = (t) => ({ tam: t && Number.isFinite(t.pos) && t.lecturas ? t.pos : null,
  herramientaLarga: !!t && [...t.pendientes.values()].some((p) => p.nombre === 'Bash') });

// Keeps one record per key (session id / console id).
function crearVigia() {
  const m = new Map();
  return {
    evaluar(clave, obs, minutos) {
      const r = paso(m.get(clave) || null, obs, minutos);
      if (r.est) { m.delete(clave); m.set(clave, r.est); if (m.size > MAX_CLAVES) m.delete(m.keys().next().value); } else m.delete(clave);
      return { atascado: r.atascado, nuevo: r.nuevo };
    },
    // Forget the keys that are not in `vigentes` (a Set).
    limpiar(vigentes) { for (const k of [...m.keys()]) if (!vigentes.has(k)) m.delete(k); },
    get tamano() { return m.size; },
  };
}

module.exports = { OPCIONES, DEFECTO, limpiarMinutos, paso, obsDeTail, crearVigia };
