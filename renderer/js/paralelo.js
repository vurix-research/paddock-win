// Same task in N agents (UI): the "Run in parallel…" dialog, the groups kept in tablero.json (paralelos) and the compare view.
// Each agent gets its own worktree + branch (created one after the other through nuevoWorktree) and the same task, typed on its first
// Ready (c.briefing). The compare view reads numbers per worktree, opens WP1's diff, and "Pick as winner" merges one and removes the
// rest in ONE native confirmation (main/worktrees.js resolverParalelo). Nothing is deleted by the page.
import { h, corta } from './dom.js';
import { icono } from './iconos.js';
import { S } from './strings.js';
import { ESTADOS } from './estados.js';
import { validarPlan, ramasPara, ordenarComparacion, MAX_TAREA, MIN_N, MAX_N } from './paralelo-core.js';

const MAX_GRUPOS = 10;

export function crearParalelo({ consolas, equipos, agentes, recientes = () => [], defecto = () => '', home = '', nuevoWorktree, diff, avisar = () => {}, alCambiar = () => {} }) {
  const P = S.paralelo;
  let grupos = [], siguiente = 1, dlg = null, vista = null;
  const api = () => window.paddock.worktree;
  const error = (e) => ({ ok: false, error: String((e && e.message) || e) });

  // ---------- saved state ----------
  const serializar = () => grupos.map((g) => ({ id: g.id, tarea: g.tarea, repo: g.repo, base: g.base, equipo: g.equipo, miembros: g.miembros.map((m) => ({ ...m })), estado: g.estado }));
  function restaurar(lista) {
    grupos = []; siguiente = 1;
    for (const g of Array.isArray(lista) ? lista : []) {
      const miembros = g.miembros.filter((m) => consolas.porId(m.consola));
      if (!miembros.length) continue;
      grupos.push({ ...g, miembros }); siguiente = Math.max(siguiente, g.id + 1);
    }
  }
  const activos = () => grupos.filter((g) => g.estado === 'activo');
  const deEquipo = (id) => grupos.find((g) => g.equipo === id) || null;
  const deConsola = (id) => grupos.find((g) => g.miembros.some((m) => m.consola === id)) || null;

  // ---------- the dialog ----------
  function cerrarDialogo() { if (!dlg) return; dlg.remove(); dlg = null; removeEventListener('keydown', teclaDlg, true); }
  const teclaDlg = (e) => {
    if (document.querySelector('.velo-dialogo')) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrarDialogo(); } else if (dlg && dlg.contains(e.target)) e.stopPropagation();
  };

  function abrirDialogo() {
    cerrarDialogo();
    const lista = agentes().filter((a) => a.instalado);
    if (!lista.length) { avisar(P.sinAgente, 'mal'); return; }
    let carpeta = defecto() || recientes()[0] || home, n = 2, ocupado = false;
    const sel = [];
    const filasAg = h('div', { class: 'par-agentes' }), carpetaEl = h('div', { class: 'par-carpeta' }), estado = h('div', { class: 'diff-estado', hidden: true, 'aria-live': 'polite' });
    const tarea = h('textarea', { class: 'diff-msj par-tarea', rows: '5', maxlength: String(MAX_TAREA), placeholder: P.tareaPh, spellcheck: 'false', 'aria-label': P.tarea });
    tarea.addEventListener('keydown', (e) => e.stopPropagation());
    const msj = (t, mal = true) => { estado.textContent = t || ''; estado.classList.toggle('mal', mal); estado.hidden = !t; };
    const pintarCarpeta = () => {
      const ops = [...new Set([carpeta, ...recientes()].filter(Boolean))].slice(0, 5);
      carpetaEl.replaceChildren(...ops.map((r) => h('button', { class: 'boton chico' + (r === carpeta ? ' activo' : ''), title: r, on: { click: () => { carpeta = r; pintarCarpeta(); } } }, corta(r, home))),
        h('button', { class: 'boton chico', on: { click: async () => { const c = await window.paddock.elegirCarpeta(P.carpetaDialogo); if (c) { carpeta = c; pintarCarpeta(); } } } }, icono('carpeta', 13), P.elegirCarpeta));
    };
    const pintarAgentes = () => {
      while (sel.length < n) sel.push(sel[sel.length - 1] || lista[0].id);
      sel.length = n;
      filasAg.replaceChildren(...sel.map((id, i) => {
        const s = h('select', { class: 'par-sel', 'aria-label': P.agente(i + 1), on: { change: (e) => { sel[i] = e.target.value; } } }, lista.map((a) => h('option', { value: a.id }, a.nombre)));
        s.value = id; return h('label', { class: 'par-fila' }, h('span', {}, P.agente(i + 1)), s);
      }));
    };
    const cuantos = h('span', { class: 'diff-modo' }, ...Array.from({ length: MAX_N - MIN_N + 1 }, (_, k) => k + MIN_N).map((v) => h('button', { class: 'boton chico' + (v === n ? ' activo' : ''), 'data-n': String(v), on: { click: () => { n = v; for (const b of cuantos.children) b.classList.toggle('activo', Number(b.dataset.n) === n); pintarAgentes(); } } }, String(v))));
    const bLanzar = h('button', { class: 'boton chico prim', on: { click: async () => {
      if (ocupado) return;
      const ags = sel.map((id) => lista.find((a) => a.id === id));
      const v = validarPlan({ carpeta, n, agentes: ags, tarea: tarea.value });
      if (!v.ok) { msj(v.error); return; }
      ocupado = true; bLanzar.disabled = true; msj('', false);
      const r = await lanzar({ carpeta, agentes: ags, tarea: tarea.value.trim(), msj }).catch(error);
      ocupado = false; bLanzar.disabled = false;
      if (r && r.ok) cerrarDialogo();
    } } }, P.lanzar);
    dlg = h('div', { class: 'velo-diff', role: 'dialog', 'aria-modal': 'true', 'aria-label': P.dialogoAria },
      h('div', { class: 'diff-caja par-caja par-chica' },
        h('div', { class: 'diff-cab' }, icono('rama', 14), h('div', { class: 'diff-titulo' }, h('b', {}, P.titulo)),
          h('button', { class: 'boton chico fantasma', title: P.cerrar, 'aria-label': P.cerrar, on: { click: cerrarDialogo } }, icono('cerrar', 14))),
        h('div', { class: 'par-cuerpo' },
          h('p', { class: 'diff-vacio' }, P.ayuda),
          h('div', { class: 'par-campo' }, h('b', {}, P.carpeta), carpetaEl),
          h('div', { class: 'par-campo' }, h('b', {}, P.cuantos), cuantos, filasAg),
          h('div', { class: 'par-campo' }, h('b', {}, P.tarea), tarea)),
        estado,
        h('div', { class: 'diff-pie' }, h('div', { class: 'diff-acciones' }, h('span', { class: 'hueco' }), h('button', { class: 'boton chico', on: { click: cerrarDialogo } }, P.cancelar), bLanzar))));
    dlg.addEventListener('pointerdown', (e) => { if (e.target === dlg && !ocupado) cerrarDialogo(); });
    document.body.append(dlg);
    addEventListener('keydown', teclaDlg, true);
    pintarCarpeta(); pintarAgentes(); tarea.focus();
  }

  // Creates the worktrees and consoles one after the other. A failure in the middle keeps what already exists (never auto-deleted).
  async function lanzar({ carpeta, agentes: ags, tarea, msj }) {
    if (grupos.length >= MAX_GRUPOS) { msj(P.demasiados); return { ok: false }; }
    const s0 = await api().sugerir(carpeta, 'par').catch(error);
    if (!s0 || !s0.ok) { msj(s0 && s0.error ? s0.error : S.worktree.error('')); return { ok: false }; }
    const est = await window.paddock.git.estado(carpeta).catch(() => null);
    if (est && est.cambiados) avisar(P.sucio, '', 7000);
    const nombres = ramasPara(tarea, ags), miembros = [], creadas = [];
    let fallo = '', cerca = null;
    for (let i = 0; i < ags.length; i++) {
      msj(P.creando(i + 1, ags.length), false);
      const s = await api().sugerir(carpeta, nombres[i]).catch(error);   // main picks the final, free name
      if (!s || !s.ok || !s.rama) { fallo = (s && s.error) || S.worktree.error(''); break; }
      const w = await nuevoWorktree(carpeta, s.rama, ags[i].nombre);
      if (!w) { fallo = S.worktree.error(''); break; }
      const c = consolas.crear(ags[i], w.carpeta, cerca, { preparar: w.preparar, briefing: tarea });
      creadas.push(c); miembros.push({ consola: c.id, rama: w.rama, carpeta: w.carpeta });
      cerca = { x: c.caja.x + c.caja.w / 2, y: c.caja.y + c.caja.h / 2 };
    }
    if (!miembros.length) { msj(P.parcial(0, ags.length, fallo)); return { ok: false }; }
    const eq = creadas.length > 1 ? equipos.agrupar({ ids: creadas.map((c) => c.id), nombre: '∥ ' + tarea.slice(0, 20) }) : null;
    grupos.push({ id: siguiente++, tarea: tarea.slice(0, MAX_TAREA), repo: s0.repo, base: (est && est.worktree && est.worktree.base) || (est && est.rama) || '', equipo: eq ? eq.id : null, miembros, estado: 'activo' });
    alCambiar();
    if (fallo) { msj(P.parcial(miembros.length, ags.length, fallo)); avisar(P.parcial(miembros.length, ags.length, fallo), 'mal', 8000); return { ok: false }; }
    avisar(P.lanzado(miembros.length));
    return { ok: true };
  }

  // ---------- compare view ----------
  function cerrarVista() { if (!vista) return; clearInterval(vista.reloj); vista.el.remove(); vista = null; removeEventListener('keydown', teclaVista, true); }
  const teclaVista = (e) => {
    if (document.querySelector('.velo-dialogo') || (diff && diff.abierto)) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrarVista(); } else if (vista && vista.el.contains(e.target)) e.stopPropagation();
  };
  const faltaWorktree = (st) => !!st && st.ok === false && /not in a worktree|not a git|not a valid/i.test(String(st.error));

  function comparar(g) {
    if (!g) g = (consolas.enfocada && deConsola(consolas.enfocada.id)) || activos()[activos().length - 1] || grupos[grupos.length - 1];
    if (!g) { avisar(P.sinGrupo, 'mal'); return; }
    cerrarVista();
    const st = new Map();   // console id → stats result | undefined (loading)
    const columnas = h('div', { class: 'par-columnas' }), estado = h('div', { class: 'diff-estado', hidden: true, 'aria-live': 'polite' });
    const msj = (t, mal = true) => { estado.textContent = t || ''; estado.classList.toggle('mal', mal); estado.hidden = !t; };
    let seq = 0, ocupado = false;
    const el = h('div', { class: 'velo-diff', role: 'dialog', 'aria-modal': 'true', 'aria-label': P.compararPaleta },
      h('div', { class: 'diff-caja par-caja' },
        h('div', { class: 'diff-cab' }, icono('rama', 14), h('div', { class: 'diff-titulo' }, h('b', {}, P.titulo2(g.tarea.slice(0, 60))), h('small', {}, g.estado === 'cerrado' ? P.cerradoNota : '')),
          h('button', { class: 'boton chico', on: { click: () => cargar() } }, P.actualizar),
          h('button', { class: 'boton chico fantasma', title: P.cerrar, 'aria-label': P.cerrar, on: { click: cerrarVista } }, icono('cerrar', 14))),
        columnas, estado));
    el.addEventListener('pointerdown', (e) => { if (e.target === el) cerrarVista(); });
    document.body.append(el);
    addEventListener('keydown', teclaVista, true);
    vista = { el, reloj: setInterval(() => { if (!ocupado) cargar(); }, 4000) };

    async function cargar() {
      const mio = ++seq;
      await Promise.all(g.miembros.map(async (m) => { const r = await api().stats(m.carpeta).catch(error); if (mio === seq) st.set(m.consola, r); }));
      if (mio === seq && vista && vista.el === el) pintar();
    }
    async function ganar(m) {
      const s = st.get(m.consola);
      if (s && s.ok && !s.commits) { msj(P.sinCommitsGanador); return; }
      if (s && s.ok && !s.limpio) { msj(P.conflictosGanador(s.conflictos)); return; }
      const perdedores = g.miembros.filter((x) => x !== m && !faltaWorktree(st.get(x.consola)));
      if (!perdedores.length) { msj(P.fallo); return; }
      ocupado = true; msj(S.git.trabajando, false);
      const r = await api().resolver(m.carpeta, ...perdedores.map((x) => x.carpeta)).catch((e) => ({ ok: false, salida: String((e && e.message) || e) }));
      ocupado = false;
      if (!vista || vista.el !== el) return;
      msj(r.cancelado ? '' : r.salida || '', !r.ok && !r.cancelado);
      if (!r.ok) return;
      for (const x of g.miembros) { const c = consolas.porId(x.consola); if (c && x !== m) consolas.cerrarId(c); }
      g.miembros = g.miembros.filter((x) => x === m); g.estado = 'cerrado';
      alCambiar(); avisar(P.resuelto(m.rama));
      pintar();
    }
    function pintar() {
      const items = ordenarComparacion(g.miembros.map((m) => ({ m, stats: st.get(m.consola) })));
      columnas.replaceChildren(...items.map(({ m, stats: s }) => {
        const c = consolas.porId(m.consola);
        const info = [];
        if (s === undefined) info.push(h('p', { class: 'diff-vacio' }, P.cargando));
        else if (!s.ok) info.push(h('p', { class: 'diff-vacio mal' }, faltaWorktree(s) ? P.sinWorktree : s.error || P.fallo));
        else {
          info.push(h('p', { class: s.commits ? '' : 'diff-vacio' }, s.commits ? P.stats(s.commits, s.adds, s.dels, s.archivos) : P.sinCommits));
          if (s.pendientes) info.push(h('p', { class: 'diff-vacio' }, P.pendientes(s.pendientes)));
          info.push(s.limpio ? h('p', { class: 'diff-vacio' }, P.limpio) : h('p', { class: 'diff-vacio mal' }, P.conflictos(s.conflictos)));
        }
        const elegible = g.estado === 'activo' && (!s || s.ok);
        return h('div', { class: 'par-col' },
          h('div', { class: 'par-col-cab' }, h('b', {}, c ? c.nombre : m.rama), h('small', {}, `${c ? c.agente.nombre : '?'} · ${c ? ESTADOS[c.estado] || c.estado : P.cerrada}`)),
          h('div', { class: 'par-rama', title: m.carpeta }, m.rama),
          h('div', { class: 'par-info' }, info),
          h('div', { class: 'diff-acciones' },
            h('button', { class: 'boton chico', disabled: !c, on: { click: () => { if (c) diff.abrir(c); } } }, P.abrirDiff),
            h('span', { class: 'hueco' }),
            h('button', { class: 'boton chico prim', disabled: !elegible, on: { click: () => ganar(m) } }, P.ganador)));
      }));
    }
    pintar(); cargar();
  }

  // The compare view for the focused console's run, or the latest active one.
  const abrirComparar = () => comparar(null);
  return { abrirDialogo, comparar, abrirComparar, serializar, restaurar, deEquipo, deConsola, hay: () => activos().length > 0, get grupos() { return grupos; }, cerrar: () => { cerrarDialogo(); cerrarVista(); } };
}
