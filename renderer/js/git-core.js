// Text and sizes of the git chip (no DOM; the tests import this file).
import { S } from './strings.js';
export const MAX_ARCHIVOS_PANEL = 8;

// Git state (from the main process) → what the chip shows. null = not a repo = no chip.
// worktree: the console runs in a linked worktree (red chip with its branch); base = the branch of the main checkout.
export function datosChip(g) {
  if (!g) return null;
  const rama = g.rama || 'HEAD';
  const corta = rama.length > 16 ? rama.slice(0, 15) + '…' : rama;
  const lineas = g.mas > 0 || g.menos > 0;
  return { rama, corta, mas: g.mas || 0, menos: g.menos || 0, lineas, archivos: g.cambiados || 0, sinLineas: !lineas && g.cambiados > 0, worktree: !!g.worktree, base: (g.worktree && g.worktree.base) || '' };
}
// Split the changed files into those listed in the panel and the count left out.
export function archivosPanel(g, max = MAX_ARCHIVOS_PANEL) {
  const l = (g && g.archivos) || [];
  return { vistos: l.slice(0, max), resto: Math.max(0, l.length - max) };
}

// Result of the merge check (main process) → what the panel shows: { ok, salida, fusionable } (fusionable = offer the Merge button).
export function resultadoFusion(r) {
  if (!r || !r.ok) return { ok: false, salida: (r && r.error) || 'Error' };
  const W = S.worktree;
  if (!r.limpio) return { ok: false, salida: [W.conflictos(r.conflictos.length), ...r.conflictos.slice(0, 12).map((f) => '  ' + f), r.conflictos.length > 12 ? '  ' + S.git.mas(r.conflictos.length - 12) : ''].filter(Boolean).join('\n') };
  if (!r.commits) return { ok: true, salida: W.sinCommits(r.rama, r.base) };
  const lineas = [W.limpio(r.commits, r.rama, r.base), r.pendientes ? W.pendientes(r.pendientes) : '', r.principalSucio ? W.principalSucio : ''].filter(Boolean).join('\n');
  return { ok: !r.principalSucio, salida: lineas, fusionable: !r.principalSucio };
}
