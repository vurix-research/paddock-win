// Worktree diff review: a board-sized overlay with the files the worktree's branch changed (left) and one file's unified diff (right).
// Nothing is stored. Everything is drawn with h() and text nodes (a diff is repo content: never innerHTML). Merge, Open PR and Remove reuse
// the worktree calls of the git panel (each confirms natively in the main process); "Send feedback" types a note into the agent.
import { h, cadaSiVisible } from './dom.js';
import { icono } from './iconos.js';
import { S } from './strings.js';
import { parsearUnificado, resumen } from './diff-core.js';
import { resultadoFusion } from './git-core.js';
import { horaCheckpoint } from './checkpoints.js';

export function crearDiff({ consolas, externas, avisar = () => {}, confirmar }) {
  let velo = null, c = null, modo = 'commits', lista = null, elegido = '', seq = 0, vigia = null, cp = null;
  // Checkpoint mode (from the checkpoints list): the same viewer shows one snapshot against the files now. Read-only: no merge, PR or feedback.
  const api = () => (cp ? {
    diff: (cwd) => window.paddock.checkpoint.diff(cwd, c.id, cp.sha).then((r) => (r && r.ok ? { ...r, rama: S.checkpoints.diffRama(horaCheckpoint(cp.ms)), base: S.checkpoints.diffBase } : r)),
    diffArchivo: (cwd, m, ruta) => window.paddock.checkpoint.diffArchivo(cwd, c.id, cp.sha, ruta),
  } : window.paddock.worktree);

  function cerrar() {
    if (!velo) return;
    const v = velo; velo = null; c = null; cp = null; lista = null; seq++; if (vigia) vigia(); vigia = null; v.remove();
    removeEventListener('keydown', tecla, true);
  }
  const tecla = (e) => {
    if (document.querySelector('.velo-dialogo')) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(); return; }
    if (velo && velo.contains(e.target)) e.stopPropagation();
  };
  const error = (e) => ({ ok: false, error: String((e && e.message) || e) });

  async function cargar() {
    const mio = ++seq, k = c;
    velo.querySelector('.diff-lista').replaceChildren(h('p', { class: 'diff-vacio' }, S.diff.cargando));
    velo.querySelector('.diff-codigo').replaceChildren();
    const r = await api().diff(k.cwd, modo).catch(error);
    if (mio !== seq || !velo) return;
    lista = r; elegido = '';
    pintarCabecera();
    pintarLista();
    if (r.ok && r.archivos.length) elegir(r.archivos[0].ruta);
  }

  function pintarCabecera() {
    const r = lista, sum = r && r.ok ? resumen(r.archivos) : null;
    velo.querySelector('.diff-titulo').replaceChildren(h('b', {}, r && r.ok ? S.diff.titulo(r.rama, r.base) : S.diff.tituloSolo),
      sum ? h('small', {}, S.diff.resumen(r.total, sum.adds, sum.dels)) : '');
    for (const b of velo.querySelectorAll('.diff-modo button')) b.classList.toggle('activo', b.dataset.modo === modo);
    const aviso = velo.querySelector('.diff-aviso');
    aviso.textContent = r && r.ok && r.modo === 'commits' && r.pendientes ? S.diff.pendientes(r.pendientes) : '';
    aviso.hidden = !aviso.textContent;
  }

  function pintarLista() {
    const caja = velo.querySelector('.diff-lista'), r = lista;
    if (!r.ok) { caja.replaceChildren(h('p', { class: 'diff-vacio mal' }, r.error || S.diff.fallo)); return; }
    if (!r.archivos.length) { caja.replaceChildren(h('p', { class: 'diff-vacio' }, S.diff.sinCambios)); return; }
    caja.replaceChildren(...r.archivos.map((a) => h('button', { class: 'diff-archivo', 'data-ruta': a.ruta, title: a.de ? `${a.de} → ${a.ruta}` : a.ruta, on: { click: () => elegir(a.ruta) } },
      h('span', { class: 'diff-ruta' }, a.ruta),
      a.binario ? h('small', {}, S.diff.binario) : h('span', { class: 'diff-nums' }, h('i', { class: 'mas' }, `+${a.adds}`), h('i', { class: 'menos' }, `−${a.dels}`)))),
      r.truncado ? h('p', { class: 'diff-vacio' }, S.diff.truncadoLista(r.archivos.length, r.total)) : '');
  }

  async function elegir(ruta) {
    elegido = ruta;
    for (const b of velo.querySelectorAll('.diff-archivo')) b.classList.toggle('activo', b.dataset.ruta === ruta);
    const cod = velo.querySelector('.diff-codigo'), mio = seq, k = c;
    cod.replaceChildren(h('p', { class: 'diff-vacio' }, S.diff.cargando));
    const r = await api().diffArchivo(k.cwd, modo, ruta).catch(error);
    if (mio !== seq || !velo || elegido !== ruta) return;
    if (!r.ok) { cod.replaceChildren(h('p', { class: 'diff-vacio mal' }, r.error || S.diff.fallo)); return; }
    if (r.grande) { cod.replaceChildren(h('p', { class: 'diff-vacio' }, S.diff.grande)); return; }
    const lineas = parsearUnificado(r.texto);
    if (!lineas.length) { cod.replaceChildren(h('p', { class: 'diff-vacio' }, S.diff.sinTexto)); return; }
    cod.replaceChildren(...lineas.map((l) => h('div', { class: 'diff-l ' + l.tipo },
      h('span', { class: 'diff-n' }, l.nViejo == null ? '' : String(l.nViejo)), h('span', { class: 'diff-n' }, l.nNuevo == null ? '' : String(l.nNuevo)),
      h('span', { class: 'diff-t' }, l.texto))),
      r.truncado ? h('p', { class: 'diff-vacio' }, S.diff.truncado) : '');
    cod.scrollTop = 0;
  }

  const estado = (txt, mal = false) => { const s = velo && velo.querySelector('.diff-estado'); if (s) { s.textContent = txt || ''; s.classList.toggle('mal', mal); s.hidden = !txt; } };

  async function fusionar() {
    estado(S.worktree.revisando);
    const k = c, r = resultadoFusion(await api().revisarFusion(k.cwd).catch(error));
    if (!velo || c !== k) return;
    if (!r.fusionable) { estado(r.salida, !r.ok); return; }
    const f = await api().fusionar(k.cwd).catch((e) => ({ ok: false, salida: String((e && e.message) || e) }));
    if (!velo || c !== k) return;
    estado(f.cancelado ? '' : f.salida || '', !f.ok && !f.cancelado);
    if (f.ok) cargar();
  }
  async function abrirPR() {
    estado(S.git.trabajando);
    const k = c, r = await api().pr(k.cwd).catch((e) => ({ ok: false, salida: String((e && e.message) || e) }));
    if (velo && c === k) estado(r.cancelado ? '' : r.salida || '', !r.ok && !r.cancelado);
  }
  async function quitar() {
    const k = c, r = await api().quitar(k.cwd).catch((e) => ({ ok: false, salida: String((e && e.message) || e) }));
    if (r.ok) { cerrar(); avisar(S.worktree.quitado); consolas.cerrarId(k); return; }
    if (velo && c === k) estado(r.cancelado ? '' : r.salida || '', !r.ok && !r.cancelado);
  }
  async function enviar(campo) {
    const t = campo.value.trim(); if (!t) { campo.focus(); return; }
    const k = c, r = consolas.porId(k.id) === k ? consolas.enviar(k, t) : await externas.enviar(k, t);
    if (r === 'rechazada' || r === 'sin paddock-run') { avisar(S.diff.rechazada(k.nombre), 'mal'); return; }
    campo.value = '';
    avisar(r === 'en cola' ? S.diff.enCola(k.nombre) : S.diff.enviada(k.nombre));
  }

  function abrir(consola, opciones = {}) {
    cerrar();
    if (!consola || !consola.cwd) return;
    c = consola; modo = 'commits'; cp = opciones && opciones.checkpoint ? opciones.checkpoint : null;
    const campo = h('textarea', { class: 'diff-msj', rows: '2', placeholder: S.diff.feedbackPh, maxlength: '2000', spellcheck: 'false', 'aria-label': S.diff.feedbackPh });
    campo.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); enviar(campo); } });
    const base = (consola.git && consola.git.worktree && consola.git.worktree.base) || '';
    velo = h('div', { class: 'velo-diff', role: 'dialog', 'aria-modal': 'true', 'aria-label': S.diff.panel },
      h('div', { class: 'diff-caja' },
        h('div', { class: 'diff-cab' }, icono('rama', 14), h('div', { class: 'diff-titulo' }),
          h('span', { class: 'diff-modo', hidden: !!cp }, ...[['commits', S.diff.modoCommits], ['todo', S.diff.modoTodo]].map(([m, t]) => h('button', { class: 'boton chico', 'data-modo': m, on: { click: () => { if (modo !== m) { modo = m; cargar(); } } } }, t))),
          h('button', { class: 'boton chico fantasma', title: S.diff.cerrar, 'aria-label': S.diff.cerrar, on: { click: cerrar } }, icono('cerrar', 14))),
        h('div', { class: 'diff-aviso', hidden: true }),
        h('div', { class: 'diff-cuerpo' }, h('div', { class: 'diff-lista' }), h('div', { class: 'diff-codigo' })),
        h('div', { class: 'diff-estado', hidden: true, 'aria-live': 'polite' }),
        h('div', { class: 'diff-pie', hidden: !!cp }, campo,
          h('div', { class: 'diff-acciones' },
            h('button', { class: 'boton chico', on: { click: () => enviar(campo) } }, S.diff.enviar),
            h('span', { class: 'hueco' }),
            h('button', { class: 'boton chico prim', on: { click: fusionar } }, S.worktree.fusionar(base)),
            h('button', { class: 'boton chico', on: { click: abrirPR } }, S.worktree.pr),
            h('button', { class: 'boton chico', on: { click: quitar } }, S.diff.descartar)))));
    velo.addEventListener('pointerdown', (e) => { if (e.target === velo) cerrar(); });
    document.body.append(velo);
    addEventListener('keydown', tecla, true);
    vigia = cadaSiVisible(1000, () => { if (c && consolas.porId(c.id) !== c && !(externas.vivas && externas.vivas().includes(c))) cerrar(); });
    pintarCabecera(); cargar();
  }
  return { abrir, cerrar, get abierto() { return !!velo; }, get consola() { return c; } };
}
