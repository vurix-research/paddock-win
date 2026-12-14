// Checkpoints per turn: a snapshot of an agent's working tree each time it finishes a turn, taken WITHOUT touching the files.
//   git stash create                       → a commit with the tracked files as they are now ('' when nothing changed)
//   git update-ref refs/paddock/checkpoints/<id>/<ms> <sha>   → keeps that commit alive (a plain ref, no stash entry, no branch)
// At most 20 per agent (the oldest are deleted with update-ref -d). Files git does not track yet (untracked) are NOT in a snapshot,
// and restoring never deletes or overwrites them. Everything runs here with execFile (no shell), in a validated folder inside a repo.
// Restore = `git checkout <sha> -- .` after saving a checkpoint of the current state. Never reset --hard, never clean.
const GIT = require('./git');
const WT = require('./worktrees');
const C = require('./checkpoints-core');

const { git, carpeta, lectura } = GIT;
const DIFF_SEGURO = ['-c', 'core.quotepath=off', 'diff', '--no-ext-diff', '--no-textconv', '--no-color'];
const MAX_LINEAS_ARCHIVO = 5000, MAX_BYTES_DIFF = 256 * 1024;

async function dentroDeRepo(cwd, opc) {
  if (!carpeta(cwd)) return null;
  return GIT.infoWorktree(cwd, opc);
}
const una = async (cwd, args, opc) => { const r = await git(cwd, lectura(args), opc); return r.codigo === 0 ? r.salida.trim() : ''; };

// Checkpoints of one agent in this repo, newest first: [{ ref, sha, ms, seq }]
async function refsDe(cwd, id, opc) {
  const r = await git(cwd, lectura(['for-each-ref', '--format=%(refname) %(objectname)', C.carpetaRefs(id)]), opc);
  return r.codigo === 0 ? C.parsearRefs(r.salida, id) : [];
}
async function datosDe(cwd, sha, opc) {
  const [tree, padres] = await Promise.all([una(cwd, ['rev-parse', `${sha}^{tree}`], opc), una(cwd, ['rev-list', '--parents', '-n', '1', sha], opc)]);
  const p = C.parsearPadres(padres);
  return { tree, head: C.headDeCheckpoint(p) };
}

// Take a checkpoint now. opc.ahora (ms) can be faked by tests. → { ok, guardado, sha?, motivo?, ref?, podados? } | { ok: false, error }
async function guardar(cwd, id, opc = {}) {
  const w = await dentroDeRepo(cwd, opc);
  if (!w) return { ok: false, error: 'Not a git repository.' };
  const head = await una(cwd, ['rev-parse', '--verify', '-q', 'HEAD^{commit}'], opc);
  if (!head) return { ok: true, guardado: false, motivo: 'sin-head' };
  const s = await git(cwd, lectura(['stash', 'create']), opc);
  if (s.codigo !== 0) return { ok: false, error: (s.error || 'git stash create failed.').trim() };
  const stash = s.salida.trim();
  const refs = await refsDe(cwd, id, opc);
  const ultimo = refs.length ? await datosDe(cwd, refs[0].sha, opc) : null;
  const arbol = C.esSha(stash) ? await una(cwd, ['rev-parse', `${stash}^{tree}`], opc) : '';
  const d = C.decidir({ stash, head, ultimo, arbol });
  if (!d.guardar) return { ok: true, guardado: false, motivo: d.motivo };
  const ms = typeof opc.ahora === 'number' ? opc.ahora : Date.now();
  const previo = refs.filter((r) => r.ms === ms).length;
  const ref = C.nombreRef(id, ms, previo);
  const u = await git(cwd, ['update-ref', ref, d.sha], opc);
  if (u.codigo !== 0) return { ok: false, error: (u.error || 'git update-ref failed.').trim() };
  let podados = 0;
  for (const v of C.aPodar([{ ref, sha: d.sha, ms, seq: previo }, ...refs], C.MAX_POR_AGENTE)) {
    if (v.sha === opc.conservar) continue; // the checkpoint being restored must survive the safety checkpoint's pruning
    if ((await git(cwd, ['update-ref', '-d', v.ref], opc)).codigo === 0) podados++;
  }
  return { ok: true, guardado: true, sha: d.sha, motivo: d.motivo, ref, podados };
}

// The checkpoints with how many files differ from the working tree now (`git diff --shortstat <sha>`).
// → { ok, items: [{ sha, ms, archivos, mas, menos, soloHead }] } | { ok: false, error }
async function listar(cwd, id, opc = {}) {
  const w = await dentroDeRepo(cwd, opc);
  if (!w) return { ok: false, error: 'Not a git repository.' };
  const refs = await refsDe(cwd, id, opc);
  const items = await Promise.all(refs.map(async (r) => {
    const [d, dd] = await Promise.all([git(cwd, lectura([...DIFF_SEGURO, '--shortstat', r.sha]), opc), datosDe(cwd, r.sha, opc)]);
    return { sha: r.sha, ms: r.ms, ...C.parsearShortstat(d.codigo === 0 ? d.salida : ''), soloHead: dd.head === r.sha };
  }));
  return { ok: true, items };
}

// Only a checkpoint of THIS agent in THIS repo can be shown or restored: the sha is validated and looked up in its refs.
async function propio(cwd, id, sha, opc) {
  if (!C.esSha(sha)) return { error: 'Invalid checkpoint.' };
  const w = await dentroDeRepo(cwd, opc);
  if (!w) return { error: 'Not a git repository.' };
  const r = (await refsDe(cwd, id, opc)).find((x) => x.sha === sha);
  return r ? { w, r } : { error: 'That checkpoint no longer exists.' };
}

// Files that differ between the checkpoint and the working tree now, in the shape of the worktree diff viewer.
async function diff(cwd, id, sha, opc = {}) {
  const p = await propio(cwd, id, sha, opc);
  if (p.error) return { ok: false, error: p.error };
  const d = await git(cwd, lectura([...DIFF_SEGURO, '--numstat', '-z', '-M', sha]), opc);
  if (d.codigo !== 0) return { ok: false, error: (d.error || 'git diff failed.').trim() };
  const todos = WT.parsearNumstat(d.salida);
  return { ok: true, modo: 'checkpoint', archivos: todos.slice(0, 500), total: todos.length, truncado: todos.length > 500, pendientes: 0, ms: p.r.ms };
}
async function diffArchivo(cwd, id, sha, ruta, opc = {}) {
  const l = await diff(cwd, id, sha, opc);
  if (!l.ok) return l;
  const a = l.archivos.find((x) => x.ruta === ruta);
  if (!a) return { ok: false, error: 'That file is not in the diff.' };
  if (a.binario || a.adds + a.dels > MAX_LINEAS_ARCHIVO) return { ok: true, ruta, grande: true };
  const d = await git(cwd, lectura([...DIFF_SEGURO, '--unified=3', '-M', sha, '--', ...(a.de ? [a.de] : []), a.ruta]), opc);
  if (d.codigo === -1) return { ok: true, ruta, grande: true };
  if (d.codigo !== 0) return { ok: false, error: (d.error || 'git diff failed.').trim() };
  const truncado = Buffer.byteLength(d.salida) > MAX_BYTES_DIFF;
  return { ok: true, ruta, texto: truncado ? d.salida.slice(0, MAX_BYTES_DIFF) : d.salida, truncado };
}

// Restore: first a checkpoint of the current state (so you can come back), then `git checkout <sha> -- .` (tracked files only).
// The page asks for confirmation before calling this. If the safety checkpoint fails, nothing is touched.
// → { ok, respaldo: bool, salida } | { ok: false, salida }
async function restaurar(cwd, id, sha, opc = {}) {
  const p = await propio(cwd, id, sha, opc);
  if (p.error) return { ok: false, salida: p.error };
  const g = await guardar(cwd, id, { ...opc, conservar: sha });
  if (!g.ok) return { ok: false, salida: `Could not save the current state first, so nothing was restored. ${g.error}` };
  // A fresh safety checkpoint is newer than the one being restored; both stay (pruning only drops the oldest).
  const c = await git(cwd, lectura(['checkout', sha, '--', '.']), opc);
  if (c.codigo !== 0) return { ok: false, salida: (c.error || c.salida || 'git checkout failed.').trim() };
  return { ok: true, respaldo: !!g.guardado, motivo: g.motivo, salida: 'Restored.' };
}

module.exports = { guardar, listar, diff, diffArchivo, restaurar, refsDe };
