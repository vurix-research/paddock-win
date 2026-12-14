// Pure helpers for per-turn checkpoints (no git, no fs; the tests import this file). A checkpoint is a commit made by `git stash create`
// (a snapshot of the TRACKED files of the working tree, untracked files are not included) kept alive by a ref under refs/paddock/checkpoints/.
const PREFIJO = 'refs/paddock/checkpoints';
const MAX_POR_AGENTE = 20;
const SHA = /^[0-9a-f]{40}$/;

const esSha = (s) => typeof s === 'string' && SHA.test(s);

// Agent id → a short, ref-safe component: lowercase letters and digits only, at most 12 ('x' when nothing is left).
function idCorto(id) {
  const t = String(id == null ? '' : id).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12);
  return t || 'x';
}
// Zero-padded milliseconds, so refs sort by time as plain text.
const marca = (ms) => String(Math.max(0, Math.floor(Number(ms) || 0))).padStart(13, '0');

const carpetaRefs = (id) => `${PREFIJO}/${idCorto(id)}/`;
// `seq` > 0 breaks a tie when two checkpoints land in the same millisecond.
const nombreRef = (id, ms, seq = 0) => `${carpetaRefs(id)}${marca(ms)}${seq > 0 ? '-' + seq : ''}`;

// `git for-each-ref --format='%(refname) %(objectname)'` → [{ ref, sha, ms }] newest first. Lines that are not ours are dropped.
function parsearRefs(texto, id) {
  const base = carpetaRefs(id), out = [];
  for (const l of String(texto).split('\n')) {
    const [ref, sha] = l.trim().split(' ');
    if (!ref || !ref.startsWith(base) || !esSha(sha)) continue;
    const m = /^(\d{13})(?:-(\d+))?$/.exec(ref.slice(base.length));
    if (m) out.push({ ref, sha, ms: Number(m[1]), seq: Number(m[2] || 0) });
  }
  return out.sort((a, b) => b.ms - a.ms || b.seq - a.seq);
}

// The refs to delete so that at most `max` (the newest) stay. `lista` comes from parsearRefs (newest first).
const aPodar = (lista, max = MAX_POR_AGENTE) => lista.slice(Math.max(1, max));

// `git diff --shortstat` → { archivos, mas, menos } (all 0 when the text is empty = no difference).
function parsearShortstat(texto) {
  const t = String(texto), n = (re) => { const m = re.exec(t); return m ? Number(m[1]) : 0; };
  return { archivos: n(/(\d+) files? changed/), mas: n(/(\d+) insertions?\(\+\)/), menos: n(/(\d+) deletions?\(-\)/) };
}

// `git rev-list --parents -n1 <sha>` → { sha, padres: [..] }. A `stash create` commit has 2 parents (HEAD and the index); a plain HEAD reference has its own.
function parsearPadres(texto) {
  const p = String(texto).trim().split(/\s+/).filter(esSha);
  return { sha: p[0] || '', padres: p.slice(1) };
}
// HEAD at the time of a checkpoint: the first parent of a snapshot commit, or the commit itself when it is a HEAD reference.
const headDeCheckpoint = (r) => (r.padres.length >= 2 ? r.padres[0] : r.sha);

// Decide what a turn leaves behind. `stash` = output of stash create ('' = no changes), `head` = HEAD now, `ultimo` = newest checkpoint
// as { tree, head } or null, `arbol` = tree of the new snapshot (or of HEAD when there is none).
// → { guardar: bool, sha, motivo }
function decidir({ stash, head, ultimo, arbol }) {
  const s = String(stash || '').trim();
  if (esSha(s)) {
    if (ultimo && ultimo.tree === arbol && ultimo.head === head) return { guardar: false, motivo: 'igual' };
    return { guardar: true, sha: s, motivo: 'cambios' };
  }
  if (!esSha(head)) return { guardar: false, motivo: 'sin-head' };
  if (ultimo && ultimo.head !== head) return { guardar: true, sha: head, motivo: 'head' };
  return { guardar: false, motivo: 'sin-cambios' };
}

module.exports = { PREFIJO, MAX_POR_AGENTE, esSha, idCorto, marca, carpetaRefs, nombreRef, parsearRefs, aPodar, parsearShortstat, parsearPadres, headDeCheckpoint, decidir };
