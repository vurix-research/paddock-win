// CI light per repo: the last GitHub Actions run of the current branch, read with `gh run list` (execFile, no shell).
// No gh, no login, no GitHub remote or no network is never an error: the light is grey (or absent) with a reason the page words.
// Results are cached per repo+branch for a short while so several cards of one repo cost one call.
const { execFile } = require('child_process');
const GIT = require('./git');
const CI = require('./ci-core');

const TTL_MS = 20000;
const cache = new Map();      // `${raiz}\n${rama}` → { t, r }
const enVuelo = new Map();    // same key → Promise
const ultimaUrl = new Map();  // cwd → url of its last run (what a click opens)

function gh(cwd, args, opc = {}) {
  return new Promise((ok) => {
    execFile('gh', args, { cwd, env: { ...(opc.env || process.env), GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', NO_COLOR: '1' }, timeout: 20000, maxBuffer: 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      ok({ codigo: err ? (typeof err.code === 'number' ? err.code : -1) : 0, errCodigo: err && err.code, salida: String(stdout || ''), error: String(stderr || '') });
    });
  });
}

// → { color, motivo, titulo?, url?, rama?, ... } | null when the folder is not in a git repo.
// motivo: 'ok' | 'sin-runs' | 'ilegible' | 'sin-gh' | 'sin-login' | 'error' | 'sin-github' | 'sin-rama'
// opc.forzar skips the cache (right after a push); opc.lenta = the window is idle: reuse any cached answer.
async function estado(cwd, opc = {}) {
  const w = await GIT.infoWorktree(cwd, opc);
  if (!w) return null;
  const b = await GIT.git(w.raiz, GIT.lectura(['symbolic-ref', '--quiet', '--short', 'HEAD']), opc);
  const rama = b.codigo === 0 ? b.salida.trim() : '';
  if (!rama) return { color: 'gris', motivo: 'sin-rama' };
  const clave = `${w.raiz}\n${rama}`, ahora = Date.now();
  const c = cache.get(clave);
  if (c && !opc.forzar && (opc.lenta || ahora - c.t < TTL_MS)) { if (c.r.url) ultimaUrl.set(cwd, c.r.url); return c.r; }
  if (enVuelo.has(clave) && !opc.forzar) return enVuelo.get(clave);
  const p = (async () => {
    const rem = await GIT.git(w.raiz, GIT.lectura(['remote', 'get-url', 'origin']), opc);
    let r;
    if (rem.codigo !== 0 || !CI.esRemotoGithub(rem.salida)) r = { color: 'gris', motivo: 'sin-github' };
    else {
      const g = await gh(w.raiz, ['run', 'list', '--branch', rama, '--limit', '1', '--json', 'status,conclusion,displayTitle,url,updatedAt'], opc);
      if (g.codigo !== 0) r = { color: 'gris', motivo: CI.motivoFallo(g.error, g.errCodigo) };
      else r = CI.parsearRuns(g.salida);
    }
    r = { ...r, rama };
    cache.set(clave, { t: Date.now(), r });
    return r;
  })().finally(() => { enVuelo.delete(clave); });
  enVuelo.set(clave, p);
  const r = await p;
  if (r.url) ultimaUrl.set(cwd, r.url); else ultimaUrl.delete(cwd);
  return r;
}

// The url a click opens: only the last run seen for that folder, and only https://github.com/.
const urlDe = (cwd) => { const u = ultimaUrl.get(cwd); return CI.urlGithub(u) ? u : ''; };

module.exports = { estado, urlDe, gh };
