// What the main process does for the outside-session commands of the `paddock` CLI (list, jump, back) and for the page's
// click on an outside card. They never go to the page: the main process owns the session list and the Hyprland calls.
const { proximaQueNecesita, ventanaDe, descendeDe } = require('./externas');
const { DIRECCION } = require('./zoom');
const { sinEscritorio } = require('./escritorio');

const COMANDOS = new Set(['externas', 'saltar', 'volver']);

const datosDe = (x) => ({ n: x.n, nombre: x.nombre, estado: x.estado, necesita: x.necesita, carpeta: x.carpeta, ws: x.ventana ? x.ventana.ws : null, ventana: !!x.ventana });

// externas = crearExternas(...), zoom = crearZoom(...), hypr = { disponible }.
function crearManejador({ externas, zoom, hypr, proc = '/proc' }) {
  let ultimo = 0;   // number of the last session reached with `paddock jump` (no argument): the next call goes to the next one that needs you

  // An app block (tipo 'app') is focused, never maximized.
  async function saltar(x) {
    if (!x) return { ok: false, error: 'There is no outside session with that number. Try: paddock outside' };
    if (!hypr.disponible) return { ok: false, error: sinEscritorio(hypr, 'Jumping') };
    if (!x.ventana) return { ok: false, error: `Could not find the terminal window of "${x.nombre}".` };
    try { await zoom.ir(x.ventana.address); } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
    externas.tick({ forzar: true }).catch(() => {});
    return { ok: true, datos: datosDe(x) };
  }

  // Page click: the id is the session id (never an address from the page).
  const saltarPorId = async (id) => saltar(typeof id === 'string' ? externas.porId(id) : null);

  // Closes the REAL terminal window of an outside session (after the person said yes in the app). The id is the session id
  // (never an address from the page); the window is looked up again right now and must hold the session's process (pid chain).
  async function cerrarPorId(id) {
    if (!hypr.disponible) return { ok: false, error: sinEscritorio(hypr, 'Closing a terminal') };
    if (typeof id !== 'string') return { ok: false, error: 'Invalid session.' };
    try {
      await externas.tick({ forzar: true }).catch(() => {});
      const x = externas.porId(id);
      if (!x) return { ok: false, error: 'That session is gone.' };
      const clientes = JSON.parse((await hypr.run(['clients', '-j'])) || '[]');
      const w = ventanaDe(x.pid, clientes, proc);
      if (!w || !DIRECCION.test(String(w.address)) || (x.ventana && x.ventana.address !== w.address)) return { ok: false, error: `Could not find the terminal window of "${x.nombre}".` };
      if (descendeDe(x.pid, new Set([process.pid]), proc) || w.pid === process.pid) return { ok: false, error: 'That is Paddock itself.' };
      const r = await hypr.run(['dispatch', `hl.dsp.window.close({ window = "address:${w.address}" })`]);
      if (r !== 'ok') return { ok: false, error: 'The desktop did not close the window.' };
      externas.tick({ forzar: true }).catch(() => {});
      return { ok: true, datos: { nombre: x.nombre } };
    } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  }

  // A request of the CLI ({ paddock: 1, cmd, args }) → Promise<{ ok, datos | error }> or null when it is not ours.
  function peticion(m) {
    if (!m || typeof m !== 'object' || !COMANDOS.has(m.cmd)) return null;
    const a = m.args && typeof m.args === 'object' && !Array.isArray(m.args) ? m.args : {};
    if (m.cmd === 'externas') return Promise.resolve({ ok: true, datos: { sesiones: externas.lista().map(datosDe), hyprland: !!hypr.disponible } });
    if (m.cmd === 'volver') {
      if (!hypr.disponible) return Promise.resolve({ ok: false, error: sinEscritorio(hypr, 'Going back') });
      return zoom.volver().then(() => ({ ok: true, datos: {} }), (e) => ({ ok: false, error: String(e && e.message || e) }));
    }
    // saltar (jump): with a number, that session; without one, the next session that needs you
    return (async () => {
      await externas.tick().catch(() => {});
      if (a.n === undefined || a.n === null) {
        const x = proximaQueNecesita(externas.lista(), ultimo);
        if (!x) return { ok: false, error: 'No outside session needs you right now.' };
        const r = await saltar(x); if (r.ok) ultimo = x.n; return r;
      }
      if (!Number.isInteger(a.n) || a.n < 1) return { ok: false, error: 'The session number must be a whole number from 1.' };
      const r = await saltar(externas.porNumero(a.n)); if (r.ok) ultimo = a.n; return r;
    })();
  }
  return { peticion, saltarPorId, cerrarPorId };
}

module.exports = { crearManejador, COMANDOS };
