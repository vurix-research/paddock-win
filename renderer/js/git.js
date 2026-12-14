// Git on the board: a chip in each console header (branch and "+N −M"), refreshed when the console becomes Ready and every 30 s while it
// works. Click it for a small panel: changed files, the last 5 commits and Pull / Commit… / Push — each one confirmed, with git's output shown.
// The commit form also offers "Commit & push N files": one confirmed commit, then the same native push confirmation.
// Nothing is committed or pushed without the user's confirmation. Not a repo → no chip.
// A console in a linked worktree gets a red chip with its branch, and the panel adds Merge into <base> (checked first without touching
// files), Open PR and Remove worktree; every repo gets "Worktree setup…" (ignored files to copy, setup command).
import { h, corta, cadaSiVisible } from './dom.js';
import { icono } from './iconos.js';
import { S } from './strings.js';
import { confirmar, pedir } from './dialogo.js';
import { datosChip, archivosPanel, resultadoFusion } from './git-core.js';
import { luzCi, leerCi, conocidoCi, suscribirCi, vigilarCi, refrescarTrasPush } from './ci.js';
import { crearCheckpoints, tieneCheckpoints } from './checkpoints.js';

export function crearGit({ consolas, home, intervalo = 30000, avisar = () => {}, alDiff = () => {}, alDiffCheckpoint = () => {} }) {
  let el = null, actual = null;      // open panel and its console
  const ocupado = new Set();
  // Checkpoints per turn: the list opens from the panel; a restore refreshes the chip.
  const cps = crearCheckpoints({ avisar, alDiff: alDiffCheckpoint, alCambio: (c) => actualizar(c) });

  function pintarChip(c) {
    const d = datosChip(c.git);
    c.gitEl.hidden = !d;
    if (!d) { c.gitEl.replaceChildren(); return; }
    c.gitEl.replaceChildren(icono('rama', 12), d.worktree ? h('span', { class: 'git-wt' }, S.worktree.insignia) : '', h('span', { class: 'git-rama' }, d.corta),
      d.lineas ? h('span', { class: 'git-mas' }, `+${d.mas}`) : '', d.lineas ? h('span', { class: 'git-menos' }, `−${d.menos}`) : '',
      d.sinLineas ? h('span', { class: 'git-n' }, `${d.archivos}`) : '');
    c.gitEl.title = (d.worktree ? S.worktree.insigniaTitulo(d.rama, d.base) + '\n' : '') + S.git.chipTitulo(d.rama, d.archivos);
    c.gitEl.classList.toggle('sucio', d.archivos > 0);
    c.gitEl.classList.toggle('worktree', d.worktree);
    const luz = luzCi(c.cwd); if (luz) c.gitEl.append(luz);   // CI light: last GitHub Actions run of the branch
  }

  async function actualizar(c) {
    if (!c || ocupado.has(c.id) || !c.cwd) return;
    ocupado.add(c.id);
    try { c.git = await window.paddock.git.estado(c.cwd); } catch { c.git = null; }
    ocupado.delete(c.id);
    if (consolas.porId(c.id) !== c) return;
    pintarChip(c);
    if (c.git && !conocidoCi(c.cwd)) leerCi(c.cwd);
    if (el && actual === c) { c.git ? pintarPanel(c, null) : cerrar(); }
  }

  // ---------- panel ----------
  function cerrar() {
    if (!el) return;
    const e = el; el = null; actual = null; e.remove();
    removeEventListener('pointerdown', fuera, true); removeEventListener('keydown', tecla, true);
  }
  const fuera = (e) => { if (el && !el.contains(e.target) && !e.target.closest('.git-chip') && !e.target.closest('.velo-dialogo')) cerrar(); };
  const tecla = (e) => { if (e.key === 'Escape' && !document.querySelector('.velo-dialogo')) { e.preventDefault(); e.stopPropagation(); cerrar(); } };

  function posicionar(ancla) {
    const r = ancla.getBoundingClientRect(), w = el.offsetWidth, hh = el.offsetHeight;
    el.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
    el.style.top = Math.max(8, Math.min(innerHeight - hh - 8, r.bottom + 6)) + 'px';
  }

  async function correr(c, accion, mensaje) {
    pintarPanel(c, { trabajando: true });
    let r; try { r = await window.paddock.git.accion(c.cwd, accion, mensaje); } catch (e) { r = { ok: false, salida: String(e && e.message || e) }; }
    if ((accion === 'commit' && r.ok || r.commitHecho) && el) { const m = el.querySelector('.git-msj'); if (m) m.value = ''; el.classList.remove('con-commit'); } // done: the message box goes away
    if (r.ok && (accion === 'push' || accion === 'commit-push')) refrescarTrasPush(c.cwd);   // CI light: look at the new run now
    await actualizar(c);
    if (el && actual === c) pintarPanel(c, r);
    return r;
  }
  async function hacer(c, accion) {
    const g = c.git; if (!g) return;
    const ok = accion === 'pull'
      ? await confirmar({ titulo: S.git.pullTitulo, texto: S.git.pullTexto(g.rama), si: S.git.pull })
      : await confirmar({ titulo: S.git.pushTitulo, texto: S.git.pushTexto(g.rama, g.ahead), si: S.git.push });
    if (ok) correr(c, accion);
  }
  // empujar: "Commit & push" — the main process commits, then asks its native push confirmation.
  async function hacerCommit(c, campo, empujar = false) {
    const msj = campo.value.trim(); if (!msj || !c.git) { campo.focus(); return; }
    const vista = msj.length > 120 ? msj.slice(0, 119) + '…' : msj, n = c.git.cambiados;
    const ok = empujar
      ? await confirmar({ titulo: S.git.commitPushTitulo, texto: S.git.commitPushTexto(n, vista), si: S.git.commitPush(n) })
      : await confirmar({ titulo: S.git.commitTitulo, texto: S.git.commitTexto(n, vista), si: S.git.commitSi });
    if (ok) correr(c, empujar ? 'commit-push' : 'commit', msj);
  }

  // ---------- worktree ----------
  async function revisarFusion(c) {
    pintarPanel(c, { trabajando: true, texto: S.worktree.revisando });
    let r; try { r = await window.paddock.worktree.revisarFusion(c.cwd); } catch (e) { r = { ok: false, error: String(e && e.message || e) }; }
    if (el && actual === c) pintarPanel(c, resultadoFusion(r));
  }
  async function fusionar(c) {   // the main process asks the native confirmation and checks everything again
    pintarPanel(c, { trabajando: true });
    let r; try { r = await window.paddock.worktree.fusionar(c.cwd); } catch (e) { r = { ok: false, salida: String(e && e.message || e) }; }
    await actualizar(c);
    if (el && actual === c) pintarPanel(c, r);
  }
  async function abrirPR(c) {    // push (native confirmation) and open the GitHub compare page
    pintarPanel(c, { trabajando: true });
    let r; try { r = await window.paddock.worktree.pr(c.cwd); } catch (e) { r = { ok: false, salida: String(e && e.message || e) }; }
    await actualizar(c);
    if (el && actual === c) pintarPanel(c, r);
  }
  async function quitar(c) {     // native confirmation with the warnings; then the console closes (its folder is gone)
    pintarPanel(c, { trabajando: true });
    let r; try { r = await window.paddock.worktree.quitar(c.cwd); } catch (e) { r = { ok: false, salida: String(e && e.message || e) }; }
    if (r.ok) { cerrar(); avisar(S.worktree.quitado); consolas.cerrarId(c); return; }
    if (el && actual === c) pintarPanel(c, r.cancelado ? null : r);
  }
  async function ajustesWorktree(c) {
    const a = await window.paddock.worktree.ajustes(c.cwd).catch(() => null);
    if (!a) return;
    const r = await pedir({ titulo: S.worktree.ajustesTitulo(a.repo.split(/[\\/]/).filter(Boolean).pop() || a.repo), si: S.worktree.guardar, campos: [
      { id: 'copiar', etq: S.worktree.copiar, valor: a.copiar.join(' '), ph: S.worktree.copiarPh, max: 400 },
      { id: 'preparar', etq: S.worktree.preparar, valor: a.preparar, ph: S.worktree.prepararPh, max: 300 }] });
    if (!r) return;
    await window.paddock.worktree.guardarAjustes(c.cwd, { copiar: r.copiar.split(/\s+/).filter(Boolean), preparar: r.preparar }).catch((e) => avisar(String(e && e.message || e), 'mal'));
  }

  // salida: null | { trabajando, texto? } | { ok, salida, fusionable? }
  async function pintarPanel(c, salida) {
    if (!el) return;
    const g = c.git, a = archivosPanel(g);
    const previo = el.querySelector('.git-msj'), texto = previo ? previo.value : '', conCommit = el.classList.contains('con-commit');
    const log = await window.paddock.git.log(c.cwd).catch(() => []);
    if (!el || actual !== c) return;
    const campo = h('input', { class: 'git-msj', placeholder: S.git.commitPlaceholder, maxlength: '200', spellcheck: 'false', value: texto, 'aria-label': S.git.commitPlaceholder });
    campo.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); hacerCommit(c, campo); } });
    const bloqueado = !!(salida && salida.trabajando);
    const sync = [g.upstream ? '' : S.git.sinUpstream, g.ahead ? S.git.adelante(g.ahead) : '', g.behind ? S.git.atras(g.behind) : ''].filter(Boolean).join(' · ');
    const acc = (txt, fn, extra = '') => h('button', { class: 'boton chico ' + extra, disabled: bloqueado, on: { click: fn } }, txt);
    const mostrarCommit = () => { el.classList.add('con-commit'); const f = el.querySelector('.git-commit'); f.hidden = false; el.querySelector('.git-msj').focus(); posicionar(c.gitEl); };
    el.classList.toggle('con-commit', conCommit);
    el.replaceChildren(
      h('div', { class: 'git-cab' }, icono('rama', 14), h('b', {}, g.rama), h('small', {}, sync), h('span', { class: 'hueco' }), h('small', { title: c.cwd }, corta(c.cwd, home))),
      h('div', { class: 'titulo-sec' }, g.cambiados ? S.git.cambios(g.cambiados) : S.git.limpio),
      g.cambiados ? h('div', { class: 'git-archivos' }, a.vistos.map((f) => h('div', { class: 'git-archivo ' + f.tipo, title: f.ruta }, h('i', {}, S.git.estados[f.tipo]), h('span', {}, f.ruta))),
        a.resto ? h('small', { class: 'git-resto' }, S.git.mas(a.resto)) : '') : '',
      h('div', { class: 'titulo-sec' }, S.git.commits),
      h('div', { class: 'git-commits' }, log.length ? log.map((l) => h('div', { class: 'git-commit-fila', title: `${l.autor} · ${l.cuando}` }, h('code', {}, l.hash), h('span', {}, l.asunto), h('small', {}, l.cuando))) : h('small', { class: 'git-resto' }, S.git.sinCommits)),
      h('div', { class: 'git-commit', hidden: !conCommit }, campo, acc(S.git.commitSi, () => hacerCommit(c, campo), 'prim'), acc(S.git.commitPush(g.cambiados), () => hacerCommit(c, campo, true), 'git-commit-push')),
      h('div', { class: 'git-acciones' }, acc(S.git.pull, () => hacer(c, 'pull')), acc(S.git.commit, mostrarCommit, g.cambiados ? 'prim' : 'sin-cambios'), acc(S.git.push, () => hacer(c, 'push'))),
      ...(g.worktree ? [h('div', { class: 'titulo-sec' }, S.worktree.seccion(g.worktree.base)),
        h('div', { class: 'git-acciones git-wt-acciones' }, acc(S.diff.revisar, () => { cerrar(); alDiff(c); }), acc(S.worktree.fusionar(g.worktree.base), () => revisarFusion(c)), acc(S.worktree.pr, () => abrirPR(c)), acc(S.worktree.quitar, () => quitar(c)))] : []),
      salida ? h('pre', { class: 'git-salida' + (salida.trabajando ? ' trabajando' : salida.ok ? '' : ' mal'), 'aria-live': 'polite' }, salida.trabajando ? (salida.texto || S.git.trabajando) : salida.salida) : '',
      salida && salida.fusionable ? h('div', { class: 'git-acciones' }, acc(S.worktree.fusionarSi(g.worktree ? g.worktree.base : ''), () => fusionar(c), 'prim')) : '',
      ...(tieneCheckpoints(c) ? [h('button', { class: 'boton chico fantasma git-wt-ajustes', disabled: bloqueado, on: { click: () => { cerrar(); cps.abrir(c); } } }, S.checkpoints.abrir)] : []),
      h('button', { class: 'boton chico fantasma git-wt-ajustes', disabled: bloqueado, on: { click: () => ajustesWorktree(c) } }, S.worktree.ajustes));
    posicionar(c.gitEl);
  }

  async function abrir(c) {
    if (el && actual === c) { cerrar(); return; }
    cerrar();
    if (!c.git) await actualizar(c);
    if (!c.git) return;
    actual = c;
    el = h('div', { class: 'flotante git-panel', role: 'dialog', 'aria-label': S.git.panel });
    document.body.append(el);
    await pintarPanel(c, null);
    addEventListener('pointerdown', fuera, true); addEventListener('keydown', tecla, true);
  }

  // CI light: repaint the chips of a folder when its state arrives; keep the on-screen repos fresh (every 2 min, see ci.js)
  const quitarOyente = suscribirCi((cwd) => { for (const c of consolas.lista()) if (c.cwd === cwd && c.git) pintarChip(c); });
  const quitarCi = vigilarCi(() => consolas.lista().filter((c) => c.git && consolas.visible(c)).map((c) => c.cwd));
  // every 30 s while a console works; also when it becomes Ready (alEstado)
  const reloj = cadaSiVisible(intervalo, () => { for (const c of consolas.lista()) if (c.estado === 'trabajando' && consolas.visible(c)) actualizar(c); });
  return {
    abrir, cerrar, actualizar, destruir: () => { reloj(); quitarCi(); quitarOyente(); },
    // Ready after working = the agent finished a turn: refresh the chip and take a checkpoint (main skips it when nothing changed).
    alEstado: (c, e, antes) => {
      if (e === 'listo') actualizar(c);
      if (e === 'listo' && antes === 'trabajando' && tieneCheckpoints(c)) window.paddock.checkpoint.guardar(c.cwd, c.id).catch(() => {});
    },
    checkpoints: cps,
    get abierto() { return !!el; }, get consola() { return actual; },
  };
}
