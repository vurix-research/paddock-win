// Git worktrees per agent: each agent can work in its own checkout of the repo (its own branch and folder), so two agents in the
// same repo never step on each other's files.
// Same security rule as agentes.js and git.js: every git command runs here, with an argument array (never a shell string). The page
// only sends a folder it already shows, a branch name (validated with `git check-ref-format`) and yes/no choices.
//
// Where the folders go: OUTSIDE the repo, next to it, so the repo's own tools (watchers, search, builds) never see them:
//   <repo parent>/<repo name>.worktrees/<branch, with "/" turned into "-">
const fs = require('fs');
const path = require('path');
const { git, carpeta, lectura, infoWorktree } = require('./git');

const COPIAR_DEFECTO = Object.freeze(['.env*']);
const MAX_PATRONES = 20, MAX_COPIAR = 100, MAX_TAMANO = 5 * 1024 * 1024;

// ---------- pure helpers ----------

// "Claude Code" → "claude-code": a starting point for a branch name (the user can edit it; git has the last word).
function sugerirRama(nombre) {
  const s = String(nombre || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9._/-]+/g, '-').replace(/\/+/g, '/').replace(/-+/g, '-').replace(/(^|\/)[.-]+/g, '$1').replace(/[./-]+$/g, '').slice(0, 40).replace(/[./-]+$/g, '');
  return s || 'agent';
}

// Folder of a worktree: <repo parent>/<repo name>.worktrees/<branch with "/" → "-">.
function carpetaPara(principal, rama) {
  return path.join(path.dirname(principal), path.basename(principal) + '.worktrees', String(rama).replace(/\//g, '-'));
}

// A pattern of files to copy: relative, no "..", no NUL. Kept short.
const patronValido = (p) => typeof p === 'string' && p.trim().length > 0 && p.length <= 100 && !p.includes('\0') && !path.isAbsolute(p.trim())
  && !/^[A-Za-z]:/.test(p.trim()) && !p.trim().split(/[\\/]/).includes('..');
// Settings of one repo: { copiar: ['.env*'], preparar: 'npm install' }.
function limpiarAjusteRepo(o) {
  const copiar = o && Array.isArray(o.copiar) ? [...new Set(o.copiar.filter(patronValido).map((p) => p.trim()))].slice(0, MAX_PATRONES) : [...COPIAR_DEFECTO];
  const preparar = o && typeof o.preparar === 'string' && /^[^\0\r\n]{0,300}$/.test(o.preparar) ? o.preparar.trim() : '';
  return { copiar, preparar };
}
// The whole `worktrees` setting: { "<main checkout path>": { copiar, preparar } }, at most 50 repos.
function limpiarAjustes(o) {
  const r = {};
  if (!o || typeof o !== 'object' || Array.isArray(o)) return r;
  for (const [k, v] of Object.entries(o).slice(0, 50)) if (typeof k === 'string' && path.isAbsolute(k) && k.length < 1000 && !k.includes('\0')) r[k] = limpiarAjusteRepo(v);
  return r;
}
const ajusteDe = (todos, principal) => limpiarAjusteRepo((todos || {})[principal]);

// Simple glob → RegExp: "*" and "?" stay inside one folder, "**" crosses folders. A pattern without "/" matches the file name
// at any depth (like .gitignore), one with "/" matches the path from the repo root.
function globARegex(p) {
  const t = p.trim().replace(/\\/g, '/').replace(/^\.\//, '');
  let re = '';
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === '*' && t[i + 1] === '*') { re += '.*'; i++; if (t[i + 1] === '/') i++; }
    else if (ch === '*') re += '[^/]*';
    else if (ch === '?') re += '[^/]';
    else re += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + re + '$');
}
function coincide(rel, patrones) {
  const r = rel.replace(/\\/g, '/'), nombre = r.split('/').pop();
  return patrones.some((p) => { const re = globARegex(p); return p.includes('/') ? re.test(r) : re.test(nombre); });
}

// GitHub "compare" page to open a pull request, only for a github.com remote: https, ssh or scp-like (user "git", host github.com, "owner/repo.git").
function urlComparar(remoto, base, rama) {
  const t = String(remoto || '').trim();
  const m = /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|ssh:\/\/git@github\.com(?::\d+)?\/|git@github\.com:)([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(t);
  if (!m || !base || !rama) return '';
  const tramo = (x) => String(x).split('/').map(encodeURIComponent).join('/');
  const url = `https://github.com/${m[1]}/${m[2]}/compare/${tramo(base)}...${tramo(rama)}?expand=1`;
  try { const u = new URL(url); return u.protocol === 'https:' && u.hostname === 'github.com' ? u.href : ''; } catch { return ''; }
}

// "git version 2.43.0" → true when it is 2.38 or newer (needed for `git merge-tree --write-tree`).
function versionSirve(texto) {
  const m = /(\d+)\.(\d+)/.exec(String(texto));
  return !!m && (Number(m[1]) > 2 || (Number(m[1]) === 2 && Number(m[2]) >= 38));
}

const juntar = (...r) => r.map((x) => (x.salida + x.error).trim()).filter(Boolean).join('\n').slice(0, 6000);
const dentro = (padre, hijo) => hijo === padre || hijo.startsWith(padre.endsWith(path.sep) ? padre : padre + path.sep);

// ---------- branch names ----------

// → the normalized name, or '' when git does not accept it as a branch name.
async function validarRama(rama, opc) {
  const r = String(rama || '').trim();
  if (!r || r.length > 100 || r.startsWith('-') || r.includes('@{') || r === '@' || /[\0\s]/.test(r)) return '';
  const c = await git(process.cwd(), ['check-ref-format', '--branch', r], opc);
  return c.codigo === 0 && c.salida.trim() === r ? r : '';
}
const ramaExiste = async (principal, r, opc) => (await git(principal, lectura(['show-ref', '--verify', '--quiet', 'refs/heads/' + r]), opc)).codigo === 0;
const libre = async (principal, r, opc) => !(await ramaExiste(principal, r, opc)) && !fs.existsSync(carpetaPara(principal, r));

// A free branch name from an agent name: "claude-code", then "claude-code-2", "claude-code-3"…
async function ramaLibre(principal, nombre, opc) {
  const base = sugerirRama(nombre);
  for (let i = 1; i < 100; i++) {
    const r = i === 1 ? base : `${base}-${i}`;
    if ((await validarRama(r, opc)) && (await libre(principal, r, opc))) return r;
  }
  return '';
}
async function sugerir(cwd, nombre, opc) {
  const w = await infoWorktree(cwd, opc);
  if (!w) return { ok: false, error: 'This folder is not in a git repository.' };
  return { ok: true, rama: await ramaLibre(w.principal, nombre, opc), repo: w.principal };
}

// ---------- copying git-ignored files (.env…) into the new worktree ----------
// Only regular files (no symlinks) that git lists as ignored in the main checkout, matched by the repo's patterns. The real path of
// the source must stay inside the main checkout and the real folder of the copy inside the new worktree. Existing files are kept.
async function copiarIgnorados(origen, destino, patrones, opc) {
  const hechos = [];
  if (!patrones.length) return hechos;
  const l = await git(origen, lectura(['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--directory']), opc);
  if (l.codigo !== 0) return hechos;
  const realO = fs.realpathSync(origen), realD = fs.realpathSync(destino);
  for (const rel of l.salida.split('\0')) {
    if (hechos.length >= MAX_COPIAR) break;
    if (!rel || rel.endsWith('/') || path.isAbsolute(rel) || rel.split('/').includes('..') || !coincide(rel, patrones)) continue;
    try {
      const src = path.join(realO, rel);
      const st = fs.lstatSync(src);
      if (!st.isFile() || st.size > MAX_TAMANO || !dentro(realO, fs.realpathSync(src))) continue;
      const dst = path.join(realD, rel);
      if (!dentro(realD, path.resolve(dst))) continue;
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      if (!dentro(realD, fs.realpathSync(path.dirname(dst)))) continue;
      fs.copyFileSync(src, dst, fs.constants.COPYFILE_EXCL);
      hechos.push(rel);
    } catch { /* missing, unreadable or already there: skip it */ }
  }
  return hechos;
}

// ---------- create ----------
// rama: what the user typed ('' = a free name made from `nombre`, the agent's name). From the console's repo (its current commit).
// → { ok, carpeta, rama, repo, copiados, preparar } | { ok: false, error }
async function crearWorktree(cwd, rama, nombre, ajustes, opc) {
  const w = await infoWorktree(cwd, opc);
  if (!w) return { ok: false, error: 'This folder is not in a git repository (or the repository is bare).' };
  let r;
  if (String(rama || '').trim()) {
    r = await validarRama(rama, opc);
    if (!r) return { ok: false, error: `"${String(rama).slice(0, 100)}" is not a valid branch name.` };
    if (await ramaExiste(w.principal, r, opc)) return { ok: false, error: `The branch "${r}" already exists. Pick another name.` };
  } else {
    r = await ramaLibre(w.principal, nombre, opc);
    if (!r) return { ok: false, error: 'Could not find a free branch name.' };
  }
  const destino = carpetaPara(w.principal, r);
  if (fs.existsSync(destino)) return { ok: false, error: `The folder ${destino} already exists.` };
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  const a = await git(w.raiz, ['worktree', 'add', '-b', r, destino], { ...opc, timeout: 60000 });
  if (a.codigo !== 0) return { ok: false, error: juntar(a) || 'git worktree add failed.' };
  const aj = ajusteDe(ajustes, w.principal);
  let copiados = [];
  try { copiados = await copiarIgnorados(w.principal, destino, aj.copiar, opc); } catch {}
  return { ok: true, carpeta: destino, rama: r, repo: w.principal, base: w.base, copiados, preparar: !!aj.preparar };
}

// The setup command to run first in a new console of this folder, only when the folder is a linked worktree of a repo that has one.
async function preparacionDe(cwd, ajustes, opc) {
  const w = await infoWorktree(cwd, opc);
  return w && w.enlazado ? ajusteDe(ajustes, w.principal).preparar : '';
}

// ---------- merge into the main checkout ----------
let versionOk = null;
async function gitNuevo(opc) {
  if (versionOk === null) versionOk = versionSirve((await git(process.cwd(), ['--version'], opc)).salida);
  return versionOk;
}
const contar = async (dir, rango, opc) => { const c = await git(dir, lectura(['rev-list', '--count', rango]), opc); return c.codigo === 0 ? Number(c.salida.trim()) || 0 : 0; };
const sucios = async (dir, soloSeguidos, opc) => {
  const s = await git(dir, lectura(['status', '--porcelain', ...(soloSeguidos ? ['--untracked-files=no'] : [])]), opc);
  return s.codigo === 0 ? s.salida.split('\n').filter(Boolean).length : -1;
};
async function ramaActual(dir, opc) {
  const b = await git(dir, lectura(['symbolic-ref', '--quiet', '--short', 'HEAD']), opc);
  return b.codigo === 0 ? b.salida.trim() : '';
}

// Checks the merge WITHOUT touching any file: `git merge-tree --write-tree` only writes objects.
// → { ok, rama, base, commits, conflictos: [files], limpio, principalSucio, pendientes } | { ok: false, error }
async function revisarFusion(cwd, opc) {
  const w = await infoWorktree(cwd, opc);
  if (!w || !w.enlazado) return { ok: false, error: 'This console is not in a worktree.' };
  if (!(await gitNuevo(opc))) return { ok: false, error: 'Checking a merge needs git 2.38 or newer. Update git, or merge by hand in a terminal.' };
  const rama = await ramaActual(w.raiz, opc);
  if (!rama) return { ok: false, error: 'The worktree is not on a branch (detached HEAD).' };
  if (!w.base) return { ok: false, error: 'The main checkout is not on a branch (detached HEAD).' };
  if (rama === w.base) return { ok: false, error: 'The worktree is on the same branch as the main checkout.' };
  const m = await git(w.principal, lectura(['merge-tree', '--write-tree', '--name-only', '--no-messages', w.base, rama]), opc);
  if (m.codigo !== 0 && m.codigo !== 1) return { ok: false, error: juntar(m) || 'git merge-tree failed.' };
  const conflictos = m.codigo === 1 ? [...new Set(m.salida.split('\n').slice(1).map((x) => x.trim()).filter(Boolean))].slice(0, 50) : [];
  return { ok: true, rama, base: w.base, principal: w.principal, commits: await contar(w.principal, `${w.base}..${rama}`, opc), conflictos, limpio: m.codigo === 0,
    principalSucio: (await sucios(w.principal, true, opc)) !== 0, pendientes: Math.max(0, await sucios(w.raiz, false, opc)) };
}

// Merges the worktree's branch into the main checkout, only if the check is clean, the main checkout has no changes to tracked files
// and the native confirmation (opc.confirmar) says yes. A merge that still fails is aborted, so the main checkout is left as it was.
async function fusionar(cwd, opc = {}) {
  const r = await revisarFusion(cwd, opc);
  if (!r.ok) return { ok: false, salida: r.error };
  if (!r.limpio) return { ok: false, salida: `The merge would conflict in ${r.conflictos.length} file${r.conflictos.length === 1 ? '' : 's'}. Nothing was changed.` };
  if (r.principalSucio) return { ok: false, salida: `The main checkout (${r.principal}) has uncommitted changes. Commit or stash them first.` };
  if (!r.commits) return { ok: false, salida: `${r.rama} has no commits that are not in ${r.base} yet.` };
  if (typeof opc.confirmar === 'function') {
    const n = r.commits === 1 ? '1 commit' : `${r.commits} commits`;
    const ok = await opc.confirmar({ mensaje: `Merge ${r.rama} into ${r.base}?`, detalle: `${n}, no conflicts.\n${r.principal}${r.pendientes ? `\n\nNot included: ${r.pendientes} uncommitted change${r.pendientes === 1 ? '' : 's'} in the worktree.` : ''}`, si: 'Merge' });
    if (!ok) return { ok: false, cancelado: true, salida: 'Merge cancelled.' };
  }
  const g = await git(r.principal, ['merge', '--no-edit', r.rama], { ...opc, timeout: 60000 });
  if (g.codigo !== 0) { await git(r.principal, ['merge', '--abort'], opc); return { ok: false, salida: (juntar(g) + '\nThe merge was aborted; nothing changed.').trim() }; }
  return { ok: true, salida: juntar(g) || 'Merged.' };
}

// ---------- pull request ----------
// Pushes the branch (after the same native confirmation as the git panel's Push) and returns the GitHub compare URL to open.
async function prepararPR(cwd, opc = {}) {
  const w = await infoWorktree(cwd, opc);
  if (!w || !w.enlazado) return { ok: false, salida: 'This console is not in a worktree.' };
  const rama = await ramaActual(w.raiz, opc);
  if (!rama) return { ok: false, salida: 'The worktree is not on a branch (detached HEAD).' };
  const rs = (await git(w.raiz, lectura(['remote']), opc)).salida.split('\n').map((x) => x.trim()).filter(Boolean);
  const remoto = rs.includes('origin') ? 'origin' : rs[0];
  if (!remoto) return { ok: false, salida: 'This repository has no remote to push to.' };
  if (typeof opc.confirmar === 'function') {
    const ok = await opc.confirmar({ mensaje: `Push ${rama} to ${remoto} and open a pull request?`, detalle: `${path.basename(w.raiz)} → ${remoto}/${rama}\n${w.raiz}` });
    if (!ok) return { ok: false, cancelado: true, salida: 'Push cancelled.' };
  }
  const p = await git(w.raiz, ['push', '-u', remoto, rama], { ...opc, timeout: 60000 });
  if (p.codigo !== 0) return { ok: false, salida: juntar(p) || 'git push failed.' };
  const u = await git(w.raiz, lectura(['remote', 'get-url', remoto]), opc);
  const url = urlComparar(u.salida, w.base, rama);
  return { ok: true, url, salida: (juntar(p) + (url ? '' : '\nPushed. The remote is not on github.com: open the pull request on its site.')).trim() };
}

// ---------- remove ----------
// What removing would lose: { ok, rama, raiz, principal, pendientes (uncommitted files), sinFusionar (commits not in the base) }.
async function revisarQuitar(cwd, opc) {
  const w = await infoWorktree(cwd, opc);
  if (!w || !w.enlazado) return { ok: false, error: 'This console is not in a worktree.' };
  const rama = await ramaActual(w.raiz, opc);
  return { ok: true, rama, raiz: w.raiz, principal: w.principal, base: w.base,
    pendientes: Math.max(0, await sucios(w.raiz, false, opc)), sinFusionar: rama && w.base ? await contar(w.principal, `${w.base}..${rama}`, opc) : 0 };
}
// opc.confirmar(info) → { ok, borrarRama }: the native dialog (with the warnings and an "Also delete the branch" box).
async function quitarWorktree(cwd, opc = {}) {
  const r = await revisarQuitar(cwd, opc);
  if (!r.ok) return { ok: false, salida: r.error };
  const avisos = [r.pendientes ? `${r.pendientes} uncommitted change${r.pendientes === 1 ? '' : 's'} will be lost.` : '',
    r.sinFusionar ? `${r.rama} has ${r.sinFusionar} commit${r.sinFusionar === 1 ? '' : 's'} not merged into ${r.base || 'the main branch'}.` : ''].filter(Boolean);
  let decision = { ok: true, borrarRama: false };
  if (typeof opc.confirmar === 'function') decision = await opc.confirmar({ mensaje: `Remove the worktree ${r.rama || path.basename(r.raiz)}?`,
    detalle: [r.raiz, ...avisos].join('\n'), rama: r.rama, avisos, borrarRama: !r.sinFusionar && !!r.rama });
  if (!decision || !decision.ok) return { ok: false, cancelado: true, salida: 'Cancelled.' };
  const q = await git(r.principal, ['worktree', 'remove', ...(r.pendientes ? ['--force'] : []), r.raiz], { ...opc, timeout: 60000 });
  if (q.codigo !== 0) return { ok: false, salida: juntar(q) || 'git worktree remove failed.' };
  let salida = `Removed ${r.raiz}.`;
  if (decision.borrarRama && r.rama) {
    const b = await git(r.principal, ['branch', r.sinFusionar ? '-D' : '-d', r.rama], opc);
    salida += '\n' + (juntar(b) || (b.codigo === 0 ? `Deleted branch ${r.rama}.` : ''));
  }
  return { ok: true, salida: salida.trim(), raiz: r.raiz };
}

// `git diff --numstat -z -M` → [{ ruta, de?, adds, dels, binario }]. Binary files print "-\t-"; a rename prints an empty path then old and new as separate fields.
function parsearNumstat(texto) {
  const f = String(texto).split('\0'), out = [];
  for (let i = 0; i < f.length; i++) {
    const m = /^(-|\d+)\t(-|\d+)\t(.*)$/s.exec(f[i]);
    if (!m) continue;
    const binario = m[1] === '-' && m[2] === '-';
    let ruta = m[3], de;
    if (!ruta) { de = f[i + 1] || ''; ruta = f[i + 2] || ''; i += 2; }
    if (!ruta) continue;
    out.push({ ruta, ...(de ? { de } : {}), adds: binario ? 0 : Number(m[1]), dels: binario ? 0 : Number(m[2]), binario });
  }
  return out;
}

const MAX_ARCHIVOS_DIFF = 500, MAX_LINEAS_ARCHIVO = 5000, MAX_BYTES_DIFF = 256 * 1024;
// Never runs repo-controlled diff drivers: --no-ext-diff and --no-textconv.
const DIFF_SEGURO = ['-c', 'core.quotepath=off', 'diff', '--no-ext-diff', '--no-textconv', '--no-color'];

// Files changed by the worktree's branch. modo 'commits' = base...rama; 'todo' = merge-base vs the working tree (uncommitted included).
// → { ok, rama, base, modo, archivos, total, truncado, pendientes, cmp } | { ok: false, error }
async function diffWorktree(cwd, modo, opc) {
  const w = await infoWorktree(cwd, opc);
  if (!w || !w.enlazado) return { ok: false, error: 'This console is not in a worktree.' };
  const rama = await ramaActual(w.raiz, opc);
  if (!rama) return { ok: false, error: 'The worktree is not on a branch (detached HEAD).' };
  if (!w.base) return { ok: false, error: 'The main checkout is not on a branch (detached HEAD).' };
  if (rama === w.base) return { ok: false, error: 'The worktree is on the same branch as the main checkout.' };
  modo = modo === 'todo' ? 'todo' : 'commits';
  let cmp = `${w.base}...${rama}`;
  if (modo === 'todo') {
    const mb = await git(w.raiz, lectura(['merge-base', w.base, rama]), opc);
    if (mb.codigo !== 0 || !mb.salida.trim()) return { ok: false, error: 'No common ancestor with the base branch.' };
    cmp = mb.salida.trim();
  }
  const d = await git(w.raiz, lectura([...DIFF_SEGURO, '--numstat', '-z', '-M', cmp]), opc);
  if (d.codigo !== 0) return { ok: false, error: juntar(d) || 'git diff failed.' };
  const todos = parsearNumstat(d.salida);
  return { ok: true, rama, base: w.base, modo, archivos: todos.slice(0, MAX_ARCHIVOS_DIFF), total: todos.length, truncado: todos.length > MAX_ARCHIVOS_DIFF,
    pendientes: Math.max(0, await sucios(w.raiz, false, opc)), cmp, raiz: w.raiz };
}

// Unified diff of ONE file of that list (any other path is rejected). Binary or huge files are not fetched.
// → { ok, ruta, texto, truncado } | { ok, grande: true } | { ok: false, error }
async function diffArchivo(cwd, modo, ruta, opc) {
  const l = await diffWorktree(cwd, modo, opc);
  if (!l.ok) return l;
  const a = l.archivos.find((x) => x.ruta === ruta);
  if (!a) return { ok: false, error: 'That file is not in the diff.' };
  if (a.binario || a.adds + a.dels > MAX_LINEAS_ARCHIVO) return { ok: true, ruta, grande: true };
  const d = await git(l.raiz, lectura([...DIFF_SEGURO, '--unified=3', '-M', l.cmp, '--', ...(a.de ? [a.de] : []), a.ruta]), opc);
  if (d.codigo === -1) return { ok: true, ruta, grande: true }; // output over the buffer
  if (d.codigo !== 0) return { ok: false, error: juntar(d) || 'git diff failed.' };
  const truncado = Buffer.byteLength(d.salida) > MAX_BYTES_DIFF;
  return { ok: true, ruta, texto: truncado ? d.salida.slice(0, MAX_BYTES_DIFF) : d.salida, truncado };
}

// ---------- same task in N agents: stats and picking a winner ----------
// Numbers to compare one worktree with the others: commits, files and lines against the base, uncommitted files, merge check.
// → { ok, rama, commits, archivos, adds, dels, pendientes, limpio, conflictos } | { ok: false, error }
async function statsWorktree(cwd, opc) {
  const d = await diffWorktree(cwd, 'commits', opc);
  if (!d.ok) return d;
  const f = await revisarFusion(cwd, opc);
  if (!f.ok) return f;
  return { ok: true, rama: d.rama, base: d.base, commits: f.commits, archivos: d.total, adds: d.archivos.reduce((a, x) => a + x.adds, 0), dels: d.archivos.reduce((a, x) => a + x.dels, 0),
    pendientes: d.pendientes, limpio: f.limpio, conflictos: f.conflictos };
}

// Merges the winner's branch into the main checkout, then (only if that worked) removes each loser's worktree and branch. All paths must be
// linked worktrees of the SAME repo. ONE native confirmation (opc.confirmar) lists everything that will happen.
// → { ok, salida, pasos: [text] } | { ok: false, salida, cancelado? }
async function resolverParalelo(ganador, perdedores, opc = {}) {
  const lista = Array.isArray(perdedores) ? perdedores.filter((x) => typeof x === 'string' && x) : [];
  if (typeof ganador !== 'string' || !ganador) return { ok: false, salida: 'No winner was given.' };
  if (!lista.length || lista.length > 3) return { ok: false, salida: 'Give between 1 and 3 worktrees to discard.' };
  const g = await infoWorktree(ganador, opc);
  if (!g || !g.enlazado) return { ok: false, salida: 'The winner is not in a worktree.' };
  const vistas = new Set([g.raiz]), perd = [];
  for (const p of lista) {
    const w = await infoWorktree(p, opc);
    if (!w || !w.enlazado) return { ok: false, salida: `${p} is not a worktree. Nothing was changed.` };
    if (w.principal !== g.principal) return { ok: false, salida: `${w.raiz} belongs to another repository. Nothing was changed.` };
    if (vistas.has(w.raiz)) return { ok: false, salida: 'The winner cannot be discarded, and a worktree can only be listed once. Nothing was changed.' };
    vistas.add(w.raiz);
    const q = await revisarQuitar(p, opc);
    if (!q.ok) return { ok: false, salida: q.error };
    perd.push(q);
  }
  const r = await revisarFusion(ganador, opc);
  if (!r.ok) return { ok: false, salida: r.error };
  if (!r.limpio) return { ok: false, salida: `The winner would conflict in ${r.conflictos.length} file${r.conflictos.length === 1 ? '' : 's'}${r.conflictos.length ? ': ' + r.conflictos.slice(0, 5).join(', ') : ''}. Nothing was changed.` };
  if (r.principalSucio) return { ok: false, salida: `The main checkout (${r.principal}) has uncommitted changes. Commit or stash them first.` };
  if (!r.commits) return { ok: false, salida: `${r.rama} has no commits yet. Ask the agent to commit its work first.` };
  if (typeof opc.confirmar === 'function') {
    const n = r.commits === 1 ? '1 commit' : `${r.commits} commits`;
    const quitar = perd.map((q) => `- ${q.rama || path.basename(q.raiz)}: delete worktree ${q.raiz}${q.rama ? ' and its branch' : ''}${q.pendientes ? `; ${q.pendientes} uncommitted change${q.pendientes === 1 ? '' : 's'} will be lost` : ''}${q.sinFusionar ? `; ${q.sinFusionar} commit${q.sinFusionar === 1 ? '' : 's'} will be lost` : ''}`);
    const ok = await opc.confirmar({ mensaje: `Merge ${r.rama} into ${r.base} and delete ${perd.length} other worktree${perd.length === 1 ? '' : 's'}?`,
      detalle: [`Merge: ${n}, no conflicts.${r.pendientes ? ` Not included: ${r.pendientes} uncommitted change${r.pendientes === 1 ? '' : 's'} in the winner.` : ''}`, r.principal, '', 'Then delete:', ...quitar].join('\n'), si: 'Merge and delete' });
    if (!ok) return { ok: false, cancelado: true, salida: 'Cancelled. Nothing was changed.' };
  }
  const m = await git(r.principal, ['merge', '--no-edit', r.rama], { ...opc, timeout: 60000 });
  if (m.codigo !== 0) { await git(r.principal, ['merge', '--abort'], opc); return { ok: false, salida: (juntar(m) + '\nThe merge was aborted; nothing was deleted.').trim() }; }
  const pasos = [juntar(m) || `Merged ${r.rama} into ${r.base}.`];
  for (const q of perd) {
    const x = await git(r.principal, ['worktree', 'remove', '--force', q.raiz], { ...opc, timeout: 60000 });
    pasos.push(x.codigo === 0 ? `Removed ${q.raiz}.` : `Could not remove ${q.raiz}: ${juntar(x) || 'git worktree remove failed.'}`);
    if (x.codigo === 0 && q.rama) {
      const b = await git(r.principal, ['branch', '-D', q.rama], opc);
      pasos.push(b.codigo === 0 ? `Deleted branch ${q.rama}.` : `Could not delete branch ${q.rama}: ${juntar(b)}`);
    }
  }
  return { ok: true, salida: pasos.join('\n'), pasos, raices: perd.map((q) => q.raiz) };
}

// Settings of the repo a folder belongs to: { repo, copiar, preparar }.
async function ajustesDeCarpeta(cwd, ajustes, opc) {
  const w = await infoWorktree(cwd, opc);
  if (!w) return null;
  return { repo: w.principal, ...ajusteDe(ajustes, w.principal) };
}

module.exports = {
  COPIAR_DEFECTO, sugerirRama, carpetaPara, limpiarAjustes, limpiarAjusteRepo, ajusteDe, globARegex, coincide, urlComparar, versionSirve,
  validarRama, sugerir, copiarIgnorados, crearWorktree, preparacionDe, revisarFusion, fusionar, prepararPR, parsearNumstat, diffWorktree, diffArchivo, statsWorktree, resolverParalelo, revisarQuitar, quitarWorktree, ajustesDeCarpeta,
};
