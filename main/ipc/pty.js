// IPC: consoles (pty), handoffs and loop goals. Handlers moved as they were from main/index.js; `ctx` carries what they need (see registrarIpc there).
const { dialog } = require('electron');
const { NOMBRE_APP } = require('../constantes');
const A = require('../ajustes');
const G = require('../agentes');
const { entornoPara } = require('../pty');
const { ID_SESION } = require('../estado');
const { promptOrquestador } = require('../orquestador');
const { correrObjetivo } = require('../objetivo');
const PF = require('../perfiles');
const WT = require('../worktrees');
const path = require('path');
const os = require('os');

function registrar(ctx) {
  const { manejar, escuchar, datos, carpetaValida, textoMemoria, sesionResumible, BIN, PADDOCK_PRUEBA, gestor, puente, traspasos, objetivosAprobados } = ctx;
  manejar('pty:crear', async ({ agenteId, cwd, cols, rows, consolaId, retomar, orq, perfil, memoria, preparar } = {}) => {
    const ag = G.leerAgentes(datos()).find((a) => a.id === agenteId);
    if (!ag) throw new Error('That agent does not exist.');
    const archivo = G.buscarComando(ag.comando, ctx.pathTexto);
    if (!archivo) throw new Error(`${ag.nombre}: "${ag.comando}" is not installed or not in the PATH.`);
    const aj = A.leerAjustes(datos());
    const carpeta = carpetaValida(cwd) ? cwd : carpetaValida(aj.carpeta) ? aj.carpeta : os.homedir();
    const args = ag.args.map((x) => G.expandir(x));
    const env = entornoPara(process.env, ctx.pathTexto, NOMBRE_APP);
    // Profile: its own config folder through the agent's "perfilEnv" variable (the page only sends the profile id).
    let perfilUsado = null, primeraVez = false, retomado = !!retomar;
    if (typeof perfil === 'string' && perfil) {
      perfilUsado = PF.leerPerfiles(datos(), G.leerAgentes(datos())).find((p) => p.id === perfil && p.agente === ag.id);
      if (!perfilUsado) throw new Error('That profile does not exist anymore. Pick another one in Settings › Profiles.');
      Object.assign(env, PF.entornoPerfil(datos(), perfilUsado, ag));
      primeraVez = PF.primerUso(datos(), perfilUsado);
    }
    const idConsola = Number.isInteger(consolaId) && consolaId > 0 ? consolaId : 0;
    if (idConsola && ctx.servidorHooks) {
      env.PADDOCK_CONSOLA_ID = String(idConsola); env.PADDOCK_SOCKET = ctx.servidorHooks.ruta;
      env.PADDOCK_EXE = process.execPath; env.PATH = BIN + path.delimiter + env.PATH; // the `paddock` command
    }
    // Orchestrator: Claude Code gets the briefing as an appended system prompt; other agents get it typed by the page.
    // Memory (if turned on) goes the same way, never into a plain shell and not when resuming (the conversation already had it).
    let briefing = '';
    const extra = [];
    if (orq && typeof orq === 'object' && idConsola) extra.push(promptOrquestador({ nombre: orq.nombre, conectadas: orq.conectadas }));
    if (!retomar) { const m = textoMemoria(aj, carpeta, typeof memoria === 'boolean' ? memoria : null); if (m) extra.push(m); }
    if (extra.length && ag.id !== 'shell') { const texto = extra.join('\n\n'); if (ag.estado === 'hooks-claude') args.push('--append-system-prompt', texto); else briefing = texto; }
    // Claude Code: the app's own hooks via --settings (added to the user's; their config is not touched).
    if (ag.estado === 'hooks-claude' && ctx.archivoHooks && idConsola) args.push('--settings', ctx.archivoHooks);
    // Resume: the "resume" arguments from agentes.json, with {id} replaced by the session id (validated).
    if (retomar && ag.resume && ag.resume.length) {
      const conId = ag.resume.some((x) => x.includes('{id}'));
      let id = typeof retomar === 'string' && ID_SESION.test(retomar) ? retomar : '';
      // Claude Code: only resume a conversation that exists (a console closed at the trust prompt left an id with nothing behind it).
      if (id && ag.estado === 'hooks-claude' && !sesionResumible(id, carpeta, perfilUsado)) id = '';
      if (!conId || id) args.push(...ag.resume.map((x) => x.replace('{id}', id)));
      else if (conId) retomado = false;
    }
    // A new worktree console: the repo's setup command (Settings of that repo, confirmed natively when saved) runs first, visibly,
    // then the agent replaces the shell. The command comes from the settings, never from the page (it only says "first start").
    let lanzar = { archivo, args };
    if (preparar === true && !retomar && process.platform !== 'win32') {
      const cmd = await WT.preparacionDe(carpeta, aj.worktrees, { env: { ...process.env, PATH: ctx.pathTexto } });
      if (cmd) { env.PADDOCK_PREPARAR = cmd; lanzar = { archivo: '/bin/sh', args: ['-c', 'printf "\\033[2m$ %s\\033[0m\\n" "$PADDOCK_PREPARAR"; eval "$PADDOCK_PREPARAR" || printf "\\033[31mSetup command failed.\\033[0m\\n"; unset PADDOCK_PREPARAR; exec "$0" "$@"', archivo, ...args] }; }
    }
    // Windows: a .cmd / .bat (npm puts codex.cmd, gemini.cmd... in %APPDATA%\\npm) cannot be started directly, only through cmd.exe.
    // node-pty takes a string as the raw command line there; /s strips the outer quotes and keeps the inner ones.
    if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(lanzar.archivo)) {
      const q = (a) => `"${String(a).replace(/"/g, '""')}"`;
      lanzar = { archivo: process.env.ComSpec || 'cmd.exe', args: `/d /s /c "${[lanzar.archivo, ...lanzar.args].map(q).join(' ')}"` };
    }
    const r = gestor.crear({ archivo: lanzar.archivo, args: lanzar.args, cwd: carpeta, cols, rows, env });
    try { A.sumarReciente(datos(), carpeta); } catch {} // a settings write error must not leave a running pty without an id
    if (idConsola && ctx.puertos) ctx.puertos.consola(idConsola, r.pid);   // so its servers can be listed (main/puertos.js)
    return { ...r, cwd: carpeta, agenteId: ag.id, briefing, retomado, perfil: perfilUsado ? perfilUsado.id : '', primeraVez };
  });
  escuchar('pty:escribir', (id, d) => { if (Number.isInteger(id) && typeof d === 'string' && d.length < 1e6) gestor.escribir(id, d); });
  escuchar('pty:dibujado', (id, n) => { if (Number.isInteger(id) && Number.isInteger(n)) gestor.dibujado(id, n); });
  escuchar('pty:tamano', (id, c, f) => { if (Number.isInteger(id)) gestor.tamano(id, c, f); });
  escuchar('pty:cerrar', (id) => { if (Number.isInteger(id)) gestor.cerrar(id); });
  // Pause all / Resume all: only ids of consoles this process started (gestor ignores any other id). → the ids that changed.
  manejar('pty:congelar', (ids, si) => (Array.isArray(ids) ? ids.filter(Number.isInteger).slice(0, 64).filter((id) => (si === true ? gestor.congelar(id) : gestor.descongelar(id))) : []));
  escuchar('paddock:respuesta', (id, r) => { if (Number.isInteger(id)) puente.responder(id, r); });
  // Handoff: temporary summary file (only paths issued here can be used).
  manejar('traspaso:archivo', () => traspasos.nuevo());
  manejar('traspaso:existe', (r) => traspasos.existe(r));
  manejar('traspaso:leer', (r) => { const t = traspasos.leer(r); traspasos.borrar(r); return t; });
  escuchar('traspaso:borrar', (r) => traspasos.borrar(r));
  // Loop goal: a shell command in the console's folder; the first time each command runs, the user confirms it natively.
  manejar('objetivo:correr', async (cwd, comando) => {
    if (!carpetaValida(cwd)) return { codigo: -1, salida: 'The console folder no longer exists.' };
    if (typeof comando !== 'string' || !comando.trim() || comando.length > 1000) return { codigo: -1, salida: 'Invalid command.' };
    const clave = `${cwd}\0${comando}`;
    if (!PADDOCK_PRUEBA && !objetivosAprobados.has(clave)) {
      const r = await dialog.showMessageBox(ctx.ventana, { type: 'question', buttons: ['Run', 'Cancel'], defaultId: 1, cancelId: 1, title: 'Loop goal',
        message: 'Run this loop goal command?', detail: `${comando}\n\nFolder: ${cwd}\n\nIt runs after every round of the loop, and the loop ends when it exits with code 0.` });
      if (r.response !== 0) return { codigo: -3, salida: 'Cancelled by the user.' };
      objetivosAprobados.add(clave);
    }
    return correrObjetivo({ cwd, comando, env: entornoPara(process.env, ctx.pathTexto, NOMBRE_APP) });
  });
}

module.exports = { registrar };
