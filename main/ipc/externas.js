// IPC: music, outside sessions, summaries, stuck agents and search. Handlers moved as they were from main/index.js; `ctx` carries what they need (see registrarIpc there).
const A = require('../ajustes');
const G = require('../agentes');
const { ID_SESION } = require('../estado');
const AP = require('../apps');
const { abrirFuera } = require('../abrir-fuera');
const { sinEscritorio } = require('../escritorio');
const BQ = require('../busqueda');
const path = require('path');
const os = require('os');
const UUID_SESION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function registrar(ctx) {
  const { manejar, datos, carpetaValida, textoMemoria, sesionResumible, raicesBusqueda, revisorAtasco, BIN, resumenes, hypr, hyprDirecto, externas, zoom, manejadorExternas, appsMain } = ctx;
  // "Now playing" card (MPRIS through playerctl): state, previous / play-pause / next and the cover art as a data URL.
  manejar('musica:estado', () => ctx.musica.estado());
  manejar('musica:accion', (id, que) => ctx.musica.accion(String(id), String(que)));
  manejar('musica:tapa', (url) => ctx.musica.tapa(String(url)));
  manejar('externas:lista', () => externas.lista());
  manejar('externas:vista', (id) => externas.vistaDe(String(id)));
  // Pit wall: what you asked and what the agent answered, one sentence each (Claude Haiku through the user's `claude`).
  manejar('resumen:pedir', (d) => resumenes.pedir({ titulo: String((d && d.titulo) || ''), pedidos: Array.isArray(d && d.pedidos) ? d.pedidos.map(String).slice(-3) : [], respuesta: String((d && d.respuesta) || '') }));
  // A board block of an app (ap-<app id>): brought like a dock click (out of a scratchpad, focused, never maximized).
  manejar('externas:ir', async (id) => {
    if (typeof id === 'string' && id.startsWith('ap-')) { const r = await appsMain.ir(id.slice(3)); externas.tick({ forzar: true }).catch(() => {}); return r; }
    return manejadorExternas.saltarPorId(id);
  });
  // Live picture of an app block's window (the id is the card id; the window id comes from the main process's own list).
  manejar('externas:miniatura', (id) => {
    const x = typeof id === 'string' && id.startsWith('ap-') ? externas.porId(id) : null;
    return x && x.ventana && hypr.disponible && (!hypr.nombre || hypr.nombre === 'hyprland') ? AP.capturarVentana(x.ventana.stableId) : null;
  });
  manejar('externas:volver', () => (hypr.disponible ? zoom.volver().then(() => ({ ok: true }), (e) => ({ ok: false, error: String(e && e.message || e) })) : { ok: false, error: sinEscritorio(hypr, 'Going back') }));
// Orders for outside sessions (through paddock-run), "can this conversation be resumed?", and opening an agent in an external terminal.
  manejar('externas:cerrar', (id) => manejadorExternas.cerrarPorId(id));
  manejar('externas:enviar', (id, texto, tipo) => externas.enviarOrden(String(id), texto, tipo === 'keys' ? 'keys' : 'text'));
  // Stuck agents of the consoles inside Paddock (JSON text of the working Claude consoles) → ids that look stuck.
  manejar('atasco:revisar', (items) => (typeof items === 'string' ? revisorAtasco.revisar(items, A.leerAjustes(datos()).atasco) : []));
  // Search past conversations (prompts and answers) in every transcript folder.
  manejar('sesiones:buscar', (q) => (typeof q === 'string' ? BQ.buscar(raicesBusqueda(), q.slice(0, 1000)).then((l) => l.map((r) => ({ ...r, carpetaOk: !!r.cwd && carpetaValida(r.cwd) }))) : []));
  manejar('sesion:resumible', (id, cwd) => typeof id === 'string' && ID_SESION.test(id) && sesionResumible(id, carpetaValida(cwd) ? cwd : '', null));
  manejar('agentes:abrir-fuera', async (agenteId, cwd, memoria) => {
    const ag = G.leerAgentes(datos()).find((a) => a.id === agenteId);
    if (!ag) return { ok: false, motivo: 'error', error: 'That agent does not exist.' };
    const aj = A.leerAjustes(datos());
    const archivo = G.buscarComando(ag.comando, ctx.pathTexto);
    if (!archivo) return { ok: false, motivo: 'error', error: `${ag.nombre}: "${ag.comando}" is not installed or not in the PATH.` };
    const carpeta = carpetaValida(cwd) ? cwd : carpetaValida(aj.carpeta) ? aj.carpeta : os.homedir();
    // a plain shell is a Shell card: no paddock-run in front of it
    const args = ag.args.map((x) => G.expandir(x));
    const mem = ag.estado === 'hooks-claude' ? textoMemoria(aj, carpeta, typeof memoria === 'boolean' ? memoria : null) : '';   // outside, only Claude Code can take it (as a system prompt)
    if (mem) args.push('--append-system-prompt', mem);
    const r = await abrirFuera({ hypr: hyprDirecto, terminal: aj.terminal, espacio: aj.espacioAgentes, carpeta, comando: archivo, args,
      paddockRun: ag.id === 'shell' ? null : path.join(BIN, 'paddock-run'), lista: externas.lista(), buscar: (c) => G.buscarComando(c, ctx.pathTexto) });
    // The new Claude opens in the background (the terminal is launched with `silent`: nothing takes the focus). Look for it soon and often so
    // its card (a pending one first, from the paddock-run socket) shows up right away.
    if (r.ok) { try { A.sumarReciente(datos(), carpeta); } catch {} for (const ms of [250, 700, 1400, 2500, 4500, 8000]) setTimeout(() => externas.tick({ forzar: true }).catch(() => {}), ms); }
    return r.ok ? { ok: true, ws: r.ws } : { ok: false, motivo: r.motivo, error: r.error };
  });
  // "Resume" on an ended Claude card: `claude --resume <sessionId>` in a new background terminal, the same way as a new agent (T key).
  manejar('externas:retomar', async (sessionId, cwd) => {
    if (typeof sessionId !== 'string' || !UUID_SESION.test(sessionId)) return { ok: false, motivo: 'error', error: 'That is not a session id.' };
    if (!carpetaValida(cwd)) return { ok: false, motivo: 'error', error: 'The folder of this session does not exist any more.' };
    const ag = G.leerAgentes(datos()).find((a) => a.id === 'claude');
    if (!ag) return { ok: false, motivo: 'error', error: 'The Claude Code agent does not exist.' };
    const archivo = G.buscarComando(ag.comando, ctx.pathTexto);
    if (!archivo) return { ok: false, motivo: 'error', error: `${ag.nombre}: "${ag.comando}" is not installed or not in the PATH.` };
    const aj = A.leerAjustes(datos());
    const args = [...ag.args.map((x) => G.expandir(x)), '--resume', sessionId];
    const r = await abrirFuera({ hypr: hyprDirecto, terminal: aj.terminal, espacio: aj.espacioAgentes, carpeta: cwd, comando: archivo, args,
      paddockRun: path.join(BIN, 'paddock-run'), lista: externas.lista(), buscar: (c) => G.buscarComando(c, ctx.pathTexto) });
    if (r.ok) for (const ms of [250, 700, 1400, 2500, 4500, 8000]) setTimeout(() => externas.tick({ forzar: true }).catch(() => {}), ms);
    return r.ok ? { ok: true, ws: r.ws } : { ok: false, motivo: r.motivo, error: r.error };
  });
}

module.exports = { registrar };
