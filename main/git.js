// Git for the console header chip and its panel. Parsers are pure; the runners call the `git` binary (no shell) in the console's folder.
const { execFile } = require('child_process');
const fs = require('fs');

// `git status --porcelain=v2 --branch` → { rama, upstream, ahead, behind, archivos: [{ ruta, x, y, tipo }] }.
// tipo: 'modified' | 'added' | 'deleted' | 'renamed' | 'untracked' | 'conflict'.
function parsearStatus(texto) {
  const r = { rama: '', oid: '', upstream: '', ahead: 0, behind: 0, archivos: [] };
  const tipo = (x, y) => {
    const c = x !== '.' ? x : y;
    return c === 'A' ? 'added' : c === 'D' ? 'deleted' : c === 'R' || c === 'C' ? 'renamed' : 'modified';
  };
  for (const linea of String(texto).split('\n')) {
    if (!linea) continue;
    if (linea.startsWith('# branch.head ')) r.rama = linea.slice(14).trim();
    else if (linea.startsWith('# branch.oid ')) r.oid = linea.slice(13).trim();
    else if (linea.startsWith('# branch.upstream ')) r.upstream = linea.slice(18).trim();
    else if (linea.startsWith('# branch.ab ')) { const m = /\+(\d+) -(\d+)/.exec(linea); if (m) { r.ahead = Number(m[1]); r.behind = Number(m[2]); } }
    else if (linea.startsWith('1 ')) {            // 1 XY sub mH mI mW hH hI path
      const p = linea.split(' '); const xy = p[1] || '..';
      r.archivos.push({ ruta: p.slice(8).join(' '), x: xy[0], y: xy[1], tipo: tipo(xy[0], xy[1]) });
    } else if (linea.startsWith('2 ')) {          // 2 XY sub mH mI mW hH hI Xscore path\torigPath
      const p = linea.split(' '); const xy = p[1] || '..';
      r.archivos.push({ ruta: p.slice(9).join(' ').split('\t')[0], x: xy[0], y: xy[1], tipo: 'renamed' });
    } else if (linea.startsWith('u ')) {          // u XY sub m1 m2 m3 mW h1 h2 h3 path
      const p = linea.split(' ');
      r.archivos.push({ ruta: p.slice(10).join(' '), x: 'U', y: 'U', tipo: 'conflict' });
    } else if (linea.startsWith('? ')) r.archivos.push({ ruta: linea.slice(2), x: '?', y: '?', tipo: 'untracked' });
  }
  if (r.rama === '(detached)') r.rama = r.oid ? r.oid.slice(0, 7) : 'detached';
  return r;
}

// " 3 files changed, 10 insertions(+), 2 deletions(-)" → { archivos, mas, menos }
function parsearShortstat(texto) {
  const t = String(texto);
  const n = (re) => { const m = re.exec(t); return m ? Number(m[1]) : 0; };
  return { archivos: n(/(\d+) files? changed/), mas: n(/(\d+) insertions?\(\+\)/), menos: n(/(\d+) deletions?\(-\)/) };
}

// `git log --pretty=format:%h%x1f%s%x1f%an%x1f%ar` → [{ hash, asunto, autor, cuando }]
function parsearLog(texto) {
  return String(texto).split('\n').filter(Boolean).map((l) => { const [hash, asunto, autor, cuando] = l.split('\x1f'); return { hash: hash || '', asunto: asunto || '', autor: autor || '', cuando: cuando || '' }; });
}

const ENTORNO = { GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', LC_ALL: 'C', GIT_PAGER: 'cat' };
function git(cwd, args, { env = process.env, timeout = 15000 } = {}) {
  return new Promise((ok) => {
    execFile('git', args, { cwd, env: { ...env, ...ENTORNO }, timeout, maxBuffer: 4 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      ok({ codigo: err ? (typeof err.code === 'number' ? err.code : -1) : 0, salida: String(stdout || ''), error: String(stderr || '') });
    });
  });
}
// Read-only calls (status/diff/log) must not run repo-controlled programs (fsmonitor, hooks).
const SOLO_LECTURA = ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=' + (process.platform === 'win32' ? 'NUL' : '/dev/null')];
const lectura = (args) => [...SOLO_LECTURA, ...args];
const carpeta = (c) => { try { return typeof c === 'string' && c && fs.statSync(c).isDirectory(); } catch { return false; } };

// Where a folder sits in git: { raiz (its checkout root), principal (the main checkout of the repo), enlazado (true when it is a
// linked worktree, not the main checkout), base (branch checked out in the main checkout, '' when detached) }. null = not in a repo,
// or a bare repo (no main checkout to merge into).
async function infoWorktree(cwd, opc) {
  if (!carpeta(cwd)) return null;
  const r = await git(cwd, lectura(['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir', '--show-toplevel']), opc);
  if (r.codigo !== 0) return null;
  const [gitDir, comun, raiz] = r.salida.split('\n').map((x) => x.trim());
  if (!gitDir || !comun || !raiz || require('path').basename(comun) !== '.git') return null;
  const principal = require('path').dirname(comun);
  const b = await git(principal, lectura(['symbolic-ref', '--quiet', '--short', 'HEAD']), opc);
  return { raiz, principal, enlazado: gitDir !== comun, base: b.codigo === 0 ? b.salida.trim() : '' };
}

// → null when it is not a repo (or git is missing); otherwise { rama, upstream, ahead, behind, archivos, mas, menos, cambiados, worktree }
// worktree: { base, principal } only for a linked worktree (the card shows its branch as a badge and offers merge / PR / remove).
async function estadoGit(cwd, opc) {
  if (!carpeta(cwd)) return null;
  const s = await git(cwd, lectura(['status', '--porcelain=v2', '--branch']), opc);
  if (s.codigo !== 0) return null;
  const r = parsearStatus(s.salida);
  let d = await git(cwd, lectura(['diff', '--shortstat', 'HEAD']), opc);
  if (d.codigo !== 0) d = await git(cwd, lectura(['diff', '--shortstat']), opc); // repo without commits yet
  const st = parsearShortstat(d.salida);
  const w = await infoWorktree(cwd, opc);
  return { ...r, mas: st.mas, menos: st.menos, cambiados: r.archivos.length, worktree: w && w.enlazado ? { base: w.base, principal: w.principal } : null };
}
async function logGit(cwd, n = 5, opc) {
  if (!carpeta(cwd)) return [];
  const l = await git(cwd, lectura(['log', `-${Math.min(20, Math.max(1, n | 0))}`, '--pretty=format:%h%x1f%s%x1f%an%x1f%ar']), opc);
  return l.codigo === 0 ? parsearLog(l.salida) : [];
}

// Text of the native push confirmation: which folder, which branch, where to and how many commits.
function textoPush(cwd, e) {
  const nombre = String(cwd).split(/[\\/]/).filter(Boolean).pop() || String(cwd);
  if (!e) return { mensaje: `Push ${nombre}?`, detalle: String(cwd) };
  const destino = e.upstream || 'its remote (no upstream set yet)';
  const n = e.ahead === 1 ? '1 commit' : `${e.ahead} commits`;
  return { mensaje: `Push ${n} from ${e.rama || 'this branch'}?`, detalle: `${nombre} → ${destino}\n${cwd}` };
}

const juntar = (...r) => r.map((x) => (x.salida + x.error).trim()).filter(Boolean).join('\n').slice(0, 6000);

// What to do after a failed push, read from git's own message. Any commit made before stays local.
function consejoPush(texto) {
  const t = String(texto);
  if (/rejected|non-fast-forward|fetch first/i.test(t)) return 'The remote has commits this branch does not have. Pull, then push again.';
  if (/authentication|permission denied|could not read username|publickey|403/i.test(t)) return 'The remote refused the credentials. Sign in to it from a terminal (SSH key or credential helper), then push again.';
  if (/no upstream|does not appear to be a git repository|could not read from remote/i.test(t)) return 'Check that the remote exists and can be reached, then push again.';
  return 'Fix the problem above, then push again.';
}

// Push the current branch, always behind opc.confirmar when given (the native dialog in the main process).
// A branch with no upstream yet (e.g. a new worktree branch) is pushed with `push -u <remote> <branch>`, and the confirmation says so.
// → { ok, salida, cancelado? }
async function empujar(cwd, opc) {
  const e = await estadoGit(cwd, opc);
  let args = ['push'], texto = textoPush(cwd, e);
  if (e && !e.upstream) {
    const b = await git(cwd, lectura(['symbolic-ref', '--quiet', '--short', 'HEAD']), opc);
    const rama = b.codigo === 0 ? b.salida.trim() : '';
    const rs = (await git(cwd, lectura(['remote']), opc)).salida.split('\n').map((x) => x.trim()).filter(Boolean);
    const remoto = rs.includes('origin') ? 'origin' : rs[0];
    if (!rama) return { ok: false, salida: 'Not on a branch (detached HEAD): nothing to push. Create a branch first.' };
    if (!remoto) return { ok: false, salida: 'This repository has no remote to push to. Add one (git remote add origin <url>), then push.' };
    args = ['push', '-u', remoto, rama];
    const nombre = String(cwd).split(/[\\/]/).filter(Boolean).pop() || String(cwd);
    texto = { mensaje: `Push ${rama} to ${remoto} and set it as its upstream?`, detalle: `This branch has no upstream yet.\n${nombre} → ${remoto}/${rama}\n${cwd}` };
  }
  // A native dialog (main process) has the last word: the page cannot push on its own, even if it skipped its own confirm.
  if (opc && typeof opc.confirmar === 'function' && !(await opc.confirmar(texto))) return { ok: false, cancelado: true, salida: 'Push cancelled.' };
  const r = await git(cwd, args, { ...opc, timeout: 60000 });
  if (r.codigo === 0) return { ok: true, salida: juntar(r) || 'Done.' };
  return { ok: false, salida: (juntar(r) || 'git push failed.') + '\n' + consejoPush(r.salida + r.error) };
}

// Stage everything and commit with the message. → { ok, salida }
async function commitear(cwd, mensaje, opc) {
  const msj = typeof mensaje === 'string' ? mensaje.trim() : '';
  if (!msj || msj.length > 2000) return { ok: false, salida: 'The commit message is empty or too long.' };
  const a = await git(cwd, ['add', '-A'], opc);
  if (a.codigo !== 0) return { ok: false, salida: juntar(a) };
  const c = await git(cwd, ['commit', '-m', msj], opc);
  return { ok: c.codigo === 0, salida: juntar(c) || 'Done.' };
}

// Pull / commit (stages everything first) / push / commit-push. The page asks the user to confirm before calling this; every push also
// asks through opc.confirmar. commit-push: a failed commit pushes nothing; a failed or cancelled push keeps the commit (commitHecho).
// → { ok, salida, cancelado?, commitHecho? } with the combined output of git.
async function accionGit(cwd, accion, mensaje, opc) {
  if (!carpeta(cwd)) return { ok: false, salida: 'The folder does not exist.' };
  if (accion === 'pull') { const r = await git(cwd, ['pull', '--no-edit'], { ...opc, timeout: 60000 }); return { ok: r.codigo === 0, salida: juntar(r) || 'Done.' }; }
  if (accion === 'push') return empujar(cwd, opc);
  if (accion === 'commit') return commitear(cwd, mensaje, opc);
  if (accion === 'commit-push') {
    const c = await commitear(cwd, mensaje, opc);
    if (!c.ok) return { ok: false, salida: c.salida + '\nNothing was committed or pushed.' };
    const p = await empujar(cwd, opc);
    const pie = p.ok ? '' : p.cancelado ? 'The commit stays on this computer. Use Push when ready.' : 'The commit stays on this computer.';
    return { ok: p.ok, cancelado: p.cancelado, commitHecho: true, salida: [c.salida, p.salida, pie].filter(Boolean).join('\n\n') };
  }
  return { ok: false, salida: 'Unknown action.' };
}

module.exports = { git, carpeta, infoWorktree, textoPush, consejoPush, lectura, parsearStatus, parsearShortstat, parsearLog, estadoGit, logGit, accionGit };
