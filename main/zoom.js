// Jump to an outside terminal and maximize it, and come back.
// This Hyprland uses the Lua dispatcher syntax: hl.dsp.focus({ window = "address:X" }) and hl.dsp.window.fullscreen({ ... }).
// Paddock only undoes what Paddock did: a window that was already maximized stays maximized on "back".
// State (which window Paddock maximized, where to return) lives in $XDG_RUNTIME_DIR/paddock-zoom.json.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const DIRECCION = /^0x[0-9a-f]+$/;
const NOMBRE_WS = /^[A-Za-z0-9_:.-]{1,60}$/;   // workspace names that may go into a Lua dispatcher

// The real hyprctl. run(['clients', '-j']) → Promise<stdout>. No shell: arguments go as an array.
function hyprReal({ env = process.env, ejecutar = execFile } = {}) {
  return {
    disponible: !!env.HYPRLAND_INSTANCE_SIGNATURE,
    run: (args) => new Promise((ok, mal) => {
      ejecutar('hyprctl', args, { timeout: 3000, maxBuffer: 4 * 1024 * 1024, encoding: 'utf8' }, (err, so) => (err ? mal(err) : ok(String(so || '').trim())));
    }),
  };
}

// Wraps a hypr: `clients -j` is shared for ttlMs (one promise while in flight, the same answer right after); any other command goes straight
// through. Two pollers (outside sessions, app icons) ask for the same list every few seconds. Failures are never cached.
function conCacheClientes(hypr, { ttlMs = 1000, ahora = Date.now } = {}) {
  let c = null;   // { t, p }
  return {
    get disponible() { return !!hypr.disponible; },
    get nombre() { return hypr.nombre; },
    get motivo() { return hypr.motivo; },
    run: (args) => {
      if (!(Array.isArray(args) && args.length === 2 && args[0] === 'clients' && args[1] === '-j')) return hypr.run(args);
      if (c && ahora() - c.t < ttlMs) return c.p;
      const mio = { t: ahora(), p: null };
      mio.p = Promise.resolve(hypr.run(args)).catch((e) => { if (c === mio) c = null; throw e; });
      c = mio;
      return mio.p;
    },
  };
}

const archivoEstadoPorDefecto = (env = process.env) => path.join(env.XDG_RUNTIME_DIR || `/run/user/${process.getuid ? process.getuid() : 0}`, 'paddock-zoom.json');

// clasePanel: window class of Paddock itself (what "back" focuses). Compared without caring about case.
function crearZoom({ hypr, archivoEstado = archivoEstadoPorDefecto(), clasePanel = process.env.PADDOCK_PANEL || require('./constantes').NOMBRE_APP }) {
  const run = (...a) => hypr.run(a);
  const panelClase = String(clasePanel).toLowerCase();
  let cola = Promise.resolve();
  const enSerie = (fn) => { const r = cola.then(fn, fn); cola = r.catch(() => {}); return r; };   // one jump at a time

  async function ventanas() { return new Map(JSON.parse((await run('clients', '-j')) || '[]').map((c) => [c.address, c])); }
  const despachar = async (lua) => (await run('dispatch', lua)) === 'ok';
  async function enfocar(dir) {
    if (!(await despachar(`hl.dsp.focus({ window = "address:${dir}" })`))) return false;
    const activa = async () => (JSON.parse((await run('activewindow', '-j')) || '{}')).address === dir;
    if (await activa()) return true;
    await new Promise((ok) => setTimeout(ok, 60));   // Hyprland may need a moment to report the new focus
    return activa();
  }
  const estadoFull = async (dir) => ((await ventanas()).get(dir) || {}).fullscreen;
  // Targets the window by address (not "the active one") and checks that it ended up as asked.
  async function maximizar(dir, poner) {
    await despachar(`hl.dsp.window.fullscreen({ window = "address:${dir}", mode = "maximized", action = "${poner ? 'set' : 'unset'}" })`);
    return (await estadoFull(dir)) === (poner ? 1 : 0);
  }
  function leer() { try { return JSON.parse(fs.readFileSync(archivoEstado, 'utf8')); } catch { return null; } }
  function guardar(d) { fs.writeFileSync(archivoEstado + '.tmp', JSON.stringify(d)); fs.renameSync(archivoEstado + '.tmp', archivoEstado); }
  const borrar = () => { try { fs.unlinkSync(archivoEstado); } catch {} };
  // Takes the maximize off only if Paddock put it there and it is still there.
  async function deshacer(z) {
    const w = (await ventanas()).get(z.address);
    // the address must still be the same window (same pid and class): addresses can be reused after a window closes
    const mismo = !!w && (z.pid === undefined || w.pid === z.pid) && (z.clase === undefined || String(w.class || '') === z.clase);
    if (z.puse && mismo && w.fullscreen === 1) await maximizar(z.address, false);
    // A window that lived on another workspace (e.g. a scratchpad) goes back there, after the maximize is undone.
    if (z.devolverA && mismo && NOMBRE_WS.test(z.devolverA)) await despachar(`hl.dsp.window.move({ workspace = "${z.devolverA}", window = "address:${z.address}", follow = false })`);
  }

  async function irSerie(dir, opc = {}) {
    const maximizarVentana = !(opc && opc.maximizar === false);   // app icons focus the window but never maximize it
    const devolverA = opc && typeof opc.devolverA === 'string' && NOMBRE_WS.test(opc.devolverA) ? opc.devolverA : null;
    if (!DIRECCION.test(String(dir)) || !(await ventanas()).has(dir)) throw new Error('Could not find that terminal window.');
    const previo = leer();
    let vuelta = (JSON.parse((await run('activeworkspace', '-j')) || '{}')).name;
    if (previo) {
      if (previo.address === dir) {   // same terminal again: just make sure it is focused and maximized
        if (devolverA && !previo.devolverA) guardar({ ...previo, devolverA });
        if (!(await enfocar(dir)) || (maximizarVentana && (await estadoFull(dir)) === 0 && !(await maximizar(dir, true)))) throw new Error('Could not maximize the terminal.');
        return { address: dir };
      }
      if (String(vuelta) === String(previo.ws)) vuelta = previo.vuelta;   // jumped from one terminal to another: keep the original place to return to
      await deshacer(previo);
      borrar();
    }
    if (!(await enfocar(dir))) throw new Error('The desktop did not change the focused window.');
    const w = (await ventanas()).get(dir);
    const puse = maximizarVentana && !!w && w.fullscreen === 0;
    guardar({ address: dir, ...(devolverA ? { devolverA } : {}), ws: w && w.workspace ? w.workspace.name : '', vuelta, puse, ...(w && Number.isInteger(w.pid) ? { pid: w.pid } : {}), ...(w ? { clase: String(w.class || '') } : {}) });
    if (puse && !(await maximizar(dir, true))) throw new Error('Went to the terminal but could not maximize it.');
    return { address: dir };
  }

  async function volverSerie() {
    const z = leer();
    if (z) { await deshacer(z); borrar(); }
    const panel = [...(await ventanas()).values()].find((c) => String(c.class || '').toLowerCase() === panelClase || String(c.initialClass || '').toLowerCase() === panelClase);
    if (panel && DIRECCION.test(panel.address)) { await enfocar(panel.address); return { panel: true }; }
    if (z && /^[0-9]+$/.test(String(z.vuelta))) { await despachar(`hl.dsp.focus({ workspace = ${z.vuelta} })`); return { panel: false }; }
    return { panel: false };
  }

  return { ir: (dir, opc) => enSerie(() => irSerie(dir, opc)), volver: () => enSerie(volverSerie), leerEstado: leer };
}

module.exports = { crearZoom, hyprReal, conCacheClientes, archivoEstadoPorDefecto, DIRECCION };
