// IPC: git panel, coordination repos and worktrees. Handlers moved as they were from main/index.js; `ctx` carries what they need (see registrarIpc there).
const { dialog, shell } = require('electron');
const A = require('../ajustes');
const TM = require('../terminales');
const GIT = require('../git');
const WT = require('../worktrees');
const CP = require('../checkpoints');
const CI = require('../ci');

function registrar(ctx) {
  const { manejar, datos, carpetaValida, PADDOCK_PRUEBA } = ctx;
  const opcGit0 = () => ({ env: { ...process.env, PATH: ctx.pathTexto } });
  // Git of a console's folder (read-only except the three confirmed actions)
  manejar('coord:repos', () => (ctx.vigiaCoord ? ctx.vigiaCoord.actual() : []));
  manejar('proyecto:de', (cwd) => (typeof cwd === 'string' && cwd.length < 4096 ? TM.proyectoDe(cwd) : ''));
  manejar('git:estado', (cwd) => GIT.estadoGit(cwd, { env: { ...process.env, PATH: ctx.pathTexto } }));
  manejar('git:log', (cwd) => GIT.logGit(cwd, 5, { env: { ...process.env, PATH: ctx.pathTexto } }));
  // git push: a native confirmation first (out of the page's reach). Test mode skips the dialog.
  const confirmarPush = async ({ mensaje, detalle }) => PADDOCK_PRUEBA || (await dialog.showMessageBox(ctx.ventana, { type: 'question', buttons: ['Push', 'Cancel'], defaultId: 1, cancelId: 1, title: 'Git', message: mensaje, detail: detalle, noLink: true })).response === 0;
  manejar('git:accion', (cwd, accion, mensaje) => GIT.accionGit(cwd, String(accion), mensaje, { env: { ...process.env, PATH: ctx.pathTexto }, confirmar: confirmarPush }));
  // Checkpoints per turn (see checkpoints.js): the page sends a folder and the agent's id; the sha is validated in the main process.
  const cadena = (x, n = 200) => (typeof x === 'string' ? x.slice(0, n) : '');
  manejar('checkpoint:guardar', (cwd, id) => CP.guardar(cadena(cwd, 4096), cadena(String(id)), opcGit0()));
  manejar('checkpoint:listar', (cwd, id) => CP.listar(cadena(cwd, 4096), cadena(String(id)), opcGit0()));
  manejar('checkpoint:diff', (cwd, id, sha) => CP.diff(cadena(cwd, 4096), cadena(String(id)), cadena(sha, 64), opcGit0()));
  manejar('checkpoint:diffArchivo', (cwd, id, sha, ruta) => CP.diffArchivo(cadena(cwd, 4096), cadena(String(id)), cadena(sha, 64), cadena(ruta, 1000), opcGit0()));
  manejar('checkpoint:restaurar', (cwd, id, sha) => CP.restaurar(cadena(cwd, 4096), cadena(String(id)), cadena(sha, 64), opcGit0())); // the page confirmed with its dialog
  // CI light (see ci.js): last GitHub Actions run of the branch. With the window idle the cached answer is reused; a click opens only a github.com run.
  manejar('ci:estado', (cwd, forzar) => CI.estado(cadena(cwd, 4096), { ...opcGit0(), forzar: forzar === true, lenta: TM.ventanaLenta() }));
  manejar('ci:abrir', async (cwd) => { const u = CI.urlDe(cadena(cwd, 4096)); if (!u) return false; if (!PADDOCK_PRUEBA) await shell.openExternal(u); return true; });
  // Worktrees per agent (see worktrees.js): the page sends a folder, a branch name and choices; merge, push and remove ask natively.
  const opcGit = () => ({ env: { ...process.env, PATH: ctx.pathTexto } });
  const preguntar = async ({ mensaje, detalle, si }) => PADDOCK_PRUEBA || (await dialog.showMessageBox(ctx.ventana, { type: 'question', buttons: [si || 'OK', 'Cancel'], defaultId: 1, cancelId: 1, title: 'Git', message: mensaje, detail: detalle, noLink: true })).response === 0;
  manejar('worktree:sugerir', (cwd, nombre) => WT.sugerir(cwd, String(nombre).slice(0, 100), opcGit()));
  manejar('worktree:crear', async (cwd, rama, nombre) => {
    if (!carpetaValida(cwd)) return { ok: false, error: 'The folder does not exist.' };
    return WT.crearWorktree(cwd, String(rama).slice(0, 200), String(nombre).slice(0, 100), A.leerAjustes(datos()).worktrees, opcGit());
  });
  manejar('worktree:ajustes', (cwd) => WT.ajustesDeCarpeta(cwd, A.leerAjustes(datos()).worktrees, opcGit()));
  // The setup command is a program Paddock will run in new worktree consoles: a new one needs a native confirmation.
  manejar('worktree:ajustesGuardar', async (cwd, cambios) => {
    const aj = A.leerAjustes(datos());
    const actual = await WT.ajustesDeCarpeta(cwd, aj.worktrees, opcGit());
    if (!actual) throw new Error('This folder is not in a git repository.');
    const nuevo = WT.limpiarAjusteRepo(cambios);
    if (nuevo.preparar && nuevo.preparar !== actual.preparar && !PADDOCK_PRUEBA) {
      const r = await dialog.showMessageBox(ctx.ventana, { type: 'question', buttons: ['Use this command', 'Cancel'], defaultId: 1, cancelId: 1, title: 'Worktrees',
        message: 'Run this command first in every new worktree of this repository?', detail: `${nuevo.preparar}\n\n${actual.repo}` });
      if (r.response !== 0) nuevo.preparar = actual.preparar;
    }
    A.guardarAjustes(datos(), { worktrees: { ...aj.worktrees, [actual.repo]: nuevo } });
    return { repo: actual.repo, ...nuevo };
  });
  manejar('worktree:revisarFusion', (cwd) => WT.revisarFusion(cwd, opcGit()));
  manejar('worktree:diff', (cwd, modo) => WT.diffWorktree(cwd, modo === 'todo' ? 'todo' : 'commits', opcGit()));
  manejar('worktree:diffArchivo', (cwd, modo, ruta) => WT.diffArchivo(cwd, modo === 'todo' ? 'todo' : 'commits', String(ruta).slice(0, 1000), opcGit()));
  manejar('worktree:fusionar', (cwd) => WT.fusionar(cwd, { ...opcGit(), confirmar: preguntar }));
  manejar('worktree:stats', (cwd) => WT.statsWorktree(String(cwd), opcGit()));
  // Same task in N agents: merge the winner and delete the losers behind ONE native confirmation (see worktrees.js).
  manejar('worktree:resolver', (g, p1, p2, p3) => WT.resolverParalelo(String(g), [p1, p2, p3].filter((x) => typeof x === 'string' && x), { ...opcGit(), confirmar: preguntar }));
  // Open PR: the same native push confirmation as the git panel; then only a github.com https URL is opened.
  manejar('worktree:pr', async (cwd) => {
    const r = await WT.prepararPR(cwd, { ...opcGit(), confirmar: confirmarPush });
    if (r.ok && r.url && /^https:\/\/github\.com\//.test(r.url) && !PADDOCK_PRUEBA) await shell.openExternal(r.url);
    return r;
  });
  manejar('worktree:quitar', (cwd) => WT.quitarWorktree(cwd, { ...opcGit(), confirmar: async (x) => {
    if (PADDOCK_PRUEBA) return { ok: true, borrarRama: x.borrarRama };
    const r = await dialog.showMessageBox(ctx.ventana, { type: x.avisos.length ? 'warning' : 'question', buttons: ['Remove', 'Cancel'], defaultId: 1, cancelId: 1, title: 'Worktree',
      message: x.mensaje, detail: x.detalle + '\n\nThe console in it closes.', checkboxLabel: x.rama ? `Also delete the branch ${x.rama}` : undefined, checkboxChecked: x.borrarRama, noLink: true });
    return { ok: r.response === 0, borrarRama: !!r.checkboxChecked };
  } }));
}

module.exports = { registrar };
