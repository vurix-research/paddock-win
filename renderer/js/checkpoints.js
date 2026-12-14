// Checkpoints list of one agent (opened from the Git chip panel): when each snapshot was taken, how many files differ from now, with
// "Show diff" (the worktree diff viewer, in checkpoint mode) and "Restore…" (confirmed here; main saves the current state first, then
// runs `git checkout <sha> -- .`, tracked files only). The snapshots themselves are taken by the main process when a turn ends.
import { h } from './dom.js';
import { icono } from './iconos.js';
import { S } from './strings.js';
import { confirmar } from './dialogo.js';

// Claude consoles are the ones whose turns Paddock can tell apart (hooks).
export const tieneCheckpoints = (c) => !!(c && c.cwd && c.agente && c.agente.estado === 'hooks-claude');
export function horaCheckpoint(ms, ahora = Date.now()) {
  const d = new Date(ms), hoy = new Date(ahora), hora = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === hoy.toDateString() ? hora : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${hora}`;
}

export function crearCheckpoints({ avisar = () => {}, alDiff = () => {}, alCambio = () => {} }) {
  let el = null, actual = null, seq = 0;

  function cerrar() {
    if (!el) return;
    const e = el; el = null; actual = null; seq++; e.remove();
    removeEventListener('pointerdown', fuera, true); removeEventListener('keydown', tecla, true);
  }
  const fuera = (e) => { if (el && !el.contains(e.target) && !e.target.closest('.git-chip') && !e.target.closest('.velo-dialogo') && !e.target.closest('.velo-diff')) cerrar(); };
  const tecla = (e) => { if (e.key === 'Escape' && !document.querySelector('.velo-dialogo') && !document.querySelector('.velo-diff')) { e.preventDefault(); e.stopPropagation(); cerrar(); } };
  function posicionar(ancla) {
    if (!el || !ancla) return;
    const r = ancla.getBoundingClientRect(), w = el.offsetWidth, hh = el.offsetHeight;
    el.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
    el.style.top = Math.max(8, Math.min(innerHeight - hh - 8, r.bottom + 6)) + 'px';
  }

  async function restaurar(c, it) {
    const hora = horaCheckpoint(it.ms);
    if (!await confirmar({ titulo: S.checkpoints.restTitulo, texto: S.checkpoints.restTexto(hora, it.archivos), si: S.checkpoints.restSi, peligro: true })) return;
    let r; try { r = await window.paddock.checkpoint.restaurar(c.cwd, c.id, it.sha); } catch (e) { r = { ok: false, salida: String((e && e.message) || e) }; }
    if (r.ok) avisar(S.checkpoints.restaurado(hora)); else avisar(r.salida || S.checkpoints.fallo, 'mal');
    alCambio(c);
    if (el && actual === c) pintar(c);
  }

  async function pintar(c) {
    const mio = ++seq;
    let r; try { r = await window.paddock.checkpoint.listar(c.cwd, c.id); } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
    if (!el || mio !== seq || actual !== c) return;
    const filas = !r.ok ? [h('small', { class: 'git-resto' }, r.error || S.checkpoints.fallo)]
      : r.items.length ? r.items.map((it) => h('div', { class: 'cp-fila' },
        h('div', { class: 'cp-info' }, h('b', {}, horaCheckpoint(it.ms)), it.soloHead ? h('small', {}, S.checkpoints.soloHead) : '', h('small', { class: 'cp-cambios' }, S.checkpoints.cambios(it.archivos, it.mas, it.menos))),
        h('button', { class: 'boton chico', disabled: !it.archivos, on: { click: () => alDiff(c, { checkpoint: { sha: it.sha, ms: it.ms } }) } }, S.checkpoints.diff),
        h('button', { class: 'boton chico', disabled: !it.archivos, on: { click: () => restaurar(c, it) } }, S.checkpoints.restaurar)))
        : [h('small', { class: 'git-resto' }, S.checkpoints.vacio)];
    el.replaceChildren(h('div', { class: 'git-cab' }, icono('rama', 14), h('b', {}, S.checkpoints.titulo(c.nombre || '')), h('span', { class: 'hueco' }),
      h('button', { class: 'boton chico fantasma', title: S.checkpoints.cerrar, 'aria-label': S.checkpoints.cerrar, on: { click: cerrar } }, icono('cerrar', 14))),
      h('div', { class: 'cp-lista' }, ...filas), h('small', { class: 'cp-nota' }, S.checkpoints.nota));
    posicionar(c.gitEl);
  }

  function abrir(c) {
    if (!tieneCheckpoints(c)) return;
    if (el && actual === c) { cerrar(); return; }
    cerrar();
    actual = c;
    el = h('div', { class: 'flotante git-panel cp-panel', role: 'dialog', 'aria-label': S.checkpoints.abrir }, h('small', { class: 'git-resto' }, S.checkpoints.cargando));
    document.body.append(el);
    posicionar(c.gitEl);
    pintar(c);
    addEventListener('pointerdown', fuera, true); addEventListener('keydown', tecla, true);
  }
  return { abrir, cerrar, get abierto() { return !!el; } };
}
