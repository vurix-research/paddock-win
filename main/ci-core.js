// Pure helpers for the CI light (no process, no network; the tests import this file).
// The light summarizes the LAST GitHub Actions run of a repo's current branch: verde | roja | ambar (running) | gris (unknown).

// `gh run list` status/conclusion → color.
//   in progress, queued, waiting... → ambar; completed: success → verde; failure, timed_out, startup_failure → roja;
//   action_required → ambar (waits for a person); cancelled, skipped, neutral, stale or no conclusion → gris.
const EN_CURSO = new Set(['in_progress', 'queued', 'waiting', 'requested', 'pending']);
const ROJAS = new Set(['failure', 'timed_out', 'startup_failure']);
function colorDeRun(status, conclusion) {
  const s = String(status || '').toLowerCase(), c = String(conclusion || '').toLowerCase();
  if (EN_CURSO.has(s)) return 'ambar';
  if (s !== 'completed') return 'gris';
  if (c === 'success') return 'verde';
  if (ROJAS.has(c)) return 'roja';
  if (c === 'action_required') return 'ambar';
  return 'gris';
}

// Only https://github.com/ addresses are ever opened.
const urlGithub = (u) => typeof u === 'string' && u.length < 2048 && /^https:\/\/github\.com\/[^\s]+$/.test(u);

// A remote URL of GitHub (https or ssh form)?
const esRemotoGithub = (u) => /^(https:\/\/([^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)/i.test(String(u || '').trim());

// `gh run list --json ...` output → the state the page shows. `texto` = stdout.
// → { color, motivo, titulo, url, estado, conclusion, actualizado } ; motivo: 'ok' | 'sin-runs' | 'ilegible'
function parsearRuns(texto) {
  let l; try { l = JSON.parse(String(texto)); } catch { return { color: 'gris', motivo: 'ilegible' }; }
  if (!Array.isArray(l)) return { color: 'gris', motivo: 'ilegible' };
  const r = l[0];
  if (!r || typeof r !== 'object') return { color: 'gris', motivo: 'sin-runs' };
  return { color: colorDeRun(r.status, r.conclusion), motivo: 'ok', titulo: String(r.displayTitle || '').slice(0, 200), url: urlGithub(r.url) ? r.url : '',
    estado: String(r.status || ''), conclusion: String(r.conclusion || ''), actualizado: String(r.updatedAt || '') };
}

// Why gh could not answer, read from its error text. → 'sin-gh' | 'sin-login' | 'error'
function motivoFallo(stderr, codigoErr) {
  if (codigoErr === 'ENOENT') return 'sin-gh';
  const t = String(stderr || '');
  if (/gh auth login|not logged in|authentication|GH_TOKEN|HTTP 401|bad credentials/i.test(t)) return 'sin-login';
  return 'error';
}

module.exports = { colorDeRun, urlGithub, esRemotoGithub, parsearRuns, motivoFallo };
