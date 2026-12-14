// Bridge between the `paddock` CLI (socket requests) and the page, which owns the board state: each request goes to the page
// over IPC and waits for its answer. Pure of Electron: `enviarAPagina` is injected so the tests can use a fake page.
const COMANDOS = new Set(['lista', 'enviar', 'leer', 'crear', 'esperar', 'dictar', 'tecla', 'vista']);
const EXTERNOS = new Set(['dictar', 'tecla']); // may come from outside a console (a voice assistant): no console id needed
const { urlVista } = require('./vista');
const MAX_TEXTO = 20000;
const ESPERA_MS = 20000;

const fallo = (error) => ({ ok: false, error });

// enviarAPagina(canal, id, peticion) → boolean (false when there is no window); esCarpeta(ruta) → boolean.
// confirmarExterno(destino) → Promise<boolean>: asked once per target and session when a request WITHOUT a console id (outside the
// Connect rules: a voice assistant, or an agent that dropped PADDOCK_CONSOLA_ID) types into a console with `dictate --send`.
function crearPuente({ enviarAPagina, esCarpeta = () => true, confirmarExterno = null, setT = setTimeout, clearT = clearTimeout }) {
  const pendientes = new Map();
  const permitidos = new Set(); // targets the user allowed for this session
  const preguntas = new Map();  // target → pending answer of its dialog

  let sig = 1;

  function validar(m) {
    if (!m || typeof m !== 'object') return 'Invalid request.';
    if (!COMANDOS.has(m.cmd)) return `Unknown command "${String(m.cmd).slice(0, 30)}".`;
    if (!EXTERNOS.has(m.cmd) && (!Number.isInteger(m.c) || m.c < 1 || m.c > 1e9)) return 'Missing console id (PADDOCK_CONSOLA_ID).';
    const a = m.args;
    if (a !== undefined && (typeof a !== 'object' || a === null || Array.isArray(a))) return 'Invalid arguments.';
    for (const k of Object.keys(a || {})) if (typeof a[k] === 'string' && a[k].length > MAX_TEXTO) return `The "${k}" argument is too long.`;
    return '';
  }

  // A write into a console that does not come from a console (no Connect rule applies): the user must approve the target once.
  async function permitirExterno(m) {
    if (!confirmarExterno || m.cmd !== 'dictar' || Number.isInteger(m.c) && m.c > 0) return true;
    const a = m.args || {};
    if (!a.destino && !a.enfocada) return true; // plain `dictate` only fills the order bar
    const clave = a.enfocada ? '*focused*' : String(a.destino).replace(/^@/, '').trim().toLowerCase();
    if (permitidos.has(clave)) return true;
    // One dialog per target at a time (repeated requests wait for the same answer instead of stacking dialogs).
    if (!preguntas.has(clave)) {
      const p = Promise.resolve().then(() => confirmarExterno(a.enfocada ? '' : String(a.destino).replace(/^@/, '').trim().slice(0, 60))).then((r) => r === true, () => false)
        .then((si) => { preguntas.delete(clave); if (si) permitidos.add(clave); return si; });
      preguntas.set(clave, p);
    }
    const t0 = Date.now();
    const si = await preguntas.get(clave);
    // The CLI gives up after 30 s: an answer after that must not type the old text in later. The target stays allowed.
    return si && Date.now() - t0 > 25000 ? 'tarde' : si;
  }

  function pedir(m) {
    const mal = validar(m);
    if (mal) return Promise.resolve(fallo(mal));
    if (confirmarExterno && m.cmd === 'dictar' && !(Number.isInteger(m.c) && m.c > 0)) return permitirExterno(m).then((si) => (si === 'tarde' ? fallo('Allowed now, but too late for this request: run it again.') : si ? pedirValidada(m) : fallo('Not allowed: the user did not approve typing into that console.')));
    return pedirValidada(m);
  }

  function pedirValidada(m) {
    const args = { ...(m.args || {}) };
    if (m.cmd === 'crear' && args.carpeta && !esCarpeta(args.carpeta)) return Promise.resolve(fallo(`Folder not found: ${String(args.carpeta).slice(0, 200)}`));
    if (m.cmd === 'vista' && !urlVista(args.url)) return Promise.resolve(fallo('A preview only shows pages on this computer: http://localhost, 127.0.0.1 or [::1], or a local .html file.'));
    const espera = m.cmd === 'esperar' ? Math.min(3600, Math.max(1, Number(args.timeout) || 600)) * 1000 + 10000 : ESPERA_MS;
    return new Promise((ok) => {
      const id = sig++;
      const reloj = setT(() => { pendientes.delete(id); ok(fallo('Paddock did not answer in time.')); }, espera);
      if (reloj && reloj.unref) reloj.unref();
      pendientes.set(id, { ok, reloj });
      let enviada = false;
      try { enviada = enviarAPagina('paddock:peticion', id, { c: Number.isInteger(m.c) ? m.c : 0, cmd: m.cmd, args }); } catch {}
      if (!enviada) { clearT(reloj); pendientes.delete(id); ok(fallo('The Paddock window is not available.')); }
    });
  }

  function responder(id, r) {
    const p = pendientes.get(id); if (!p) return false;
    pendientes.delete(id); clearT(p.reloj);
    p.ok(r && typeof r === 'object' && typeof r.ok === 'boolean' ? r : fallo('Invalid answer from the page.'));
    return true;
  }
  function cancelarTodo(motivo = 'The Paddock window was closed.') {
    for (const [id, p] of pendientes) { clearT(p.reloj); pendientes.delete(id); p.ok(fallo(motivo)); }
  }
  return { pedir, responder, cancelarTodo, pendientes: () => pendientes.size };
}

module.exports = { crearPuente, COMANDOS, EXTERNOS };
