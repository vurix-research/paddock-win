// Same task in N agents (no DOM; the tests import this file): plan validation, branch names, ordering of the comparison.
import { S } from './strings.js';

export const MAX_TAREA = 4000;
export const MIN_N = 2, MAX_N = 4;

// Same shape as sugerirRama in main/worktrees.js: a safe start for a branch name.
const slug = (t, max) => {
  const s = String(t || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/g, '');
  return s || 'task';
};

// → { ok: true } | { ok: false, error }. agentes: the chosen agent objects (one per row); each must be installed.
export function validarPlan({ carpeta, n, agentes, tarea } = {}) {
  const P = S.paralelo;
  if (typeof carpeta !== 'string' || !carpeta.trim()) return { ok: false, error: P.sinCarpeta };
  if (!Number.isInteger(n) || n < MIN_N || n > MAX_N || !Array.isArray(agentes) || agentes.length !== n) return { ok: false, error: P.cantidadMal };
  if (!agentes.every((a) => a && typeof a.id === 'string' && a.instalado)) return { ok: false, error: P.sinAgente };
  const t = typeof tarea === 'string' ? tarea.trim() : '';
  if (!t) return { ok: false, error: P.sinTarea };
  if (t.length > MAX_TAREA) return { ok: false, error: P.tareaLarga(MAX_TAREA) };
  return { ok: true };
}

// "par-<first 4 words>-<agent>-<i>", one per agent (i from 1). Short on purpose (≤ 40 chars): main keeps it as is, or adds -2 if taken.
export function ramasPara(tarea, agentes) {
  const palabras = String(tarea || '').trim().split(/\s+/).slice(0, 4).join(' ');
  return (agentes || []).map((a, i) => `par-${slug(palabras, 16)}-${slug(a && (a.id || a.nombre), 12)}-${i + 1}`);
}

// Best candidate first: a clean merge with commits, then more commits, then fewer changed lines; failures and unknowns last. Stable.
// items: [{ stats: { ok, commits, limpio, adds, dels } | null, ... }]
export function ordenarComparacion(items) {
  const clase = (s) => (!s || !s.ok ? 3 : !s.commits ? 2 : s.limpio ? 0 : 1);
  return (items || []).map((x, i) => ({ x, i })).sort((a, b) => {
    const sa = a.x && a.x.stats, sb = b.x && b.x.stats, ca = clase(sa), cb = clase(sb);
    if (ca !== cb) return ca - cb;
    if (ca < 2 && sa.commits !== sb.commits) return sb.commits - sa.commits;
    if (ca < 2 && sa.adds + sa.dels !== sb.adds + sb.dels) return sa.adds + sa.dels - (sb.adds + sb.dels);
    return a.i - b.i;
  }).map((o) => o.x);
}
