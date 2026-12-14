// Kanban node: editable columns, cards with title, note, priority and date. Cards move with the pointer: between columns,
// between boards, or onto a console, which sends the card to it as an order (safe delivery).
import { h } from './dom.js';
import { S } from './strings.js';
import { icono } from './iconos.js';
import { textoPlano } from './md-core.js';
import { bloques } from './md-core.js';
import { ronda, puedeRepartir, deshacerAsignacion } from './kanban-reparto-core.js';
import { nuevaTarjeta, nuevaColumna, buscarTarjeta, borrarTarjeta, borrarColumna, moverTarjeta, indiceDeSoltado, ordenDeTarjeta, PRIORIDADES, siguienteIdKanban } from './nodos-core.js';

const UMBRAL = 5;

export function crearKanbanUi(ctx) {
  const { consolas, avisar, editar, boton, cabecera } = ctx;
  const refrescarTodos = () => { for (const n of ctx.datos) if (n.tipo === 'kanban') ctx.refrescar(n); };

  // ---------- card dialog ----------
  function dialogoTarjeta(n, t, { nueva = false } = {}) {
    return new Promise((ok) => {
      const T = S.nodos.tarjeta;
      const titulo = h('input', { class: 'campo-t4', maxlength: '200', value: t.titulo, spellcheck: 'false', 'aria-label': T.campoTitulo });
      const nota = h('textarea', { class: 'campo-t4 area', maxlength: '4000', spellcheck: 'false', rows: '4', 'aria-label': T.campoNota }); nota.value = t.nota;
      let prio = t.prio;
      const seg = h('div', { class: 'segmentado', role: 'group', 'aria-label': T.campoPrio }, PRIORIDADES.map((p) => h('button', { type: 'button', class: p === prio ? 'on' : '', 'data-prio': p, on: { click: (e) => { prio = p; for (const b of seg.children) b.classList.toggle('on', b === e.currentTarget); } } }, T.prio[p])));
      const fecha = h('input', { class: 'campo-t4', type: 'date', value: t.fecha, 'aria-label': T.campoFecha });
      let veloEl = null;
      const cerrar = (guardar, borrar = false) => {
        removeEventListener('keydown', tecla, true); veloEl.remove();
        if (borrar) { borrarTarjeta(n, t.id); ctx.refrescar(n); ctx.guardar(); return ok('borrada'); }
        if (guardar) { t.titulo = titulo.value.replace(/\s+/g, ' ').trim(); t.nota = nota.value; t.prio = prio; t.fecha = fecha.value; ctx.refrescar(n); ctx.guardar(); }
        else if (nueva && !t.titulo && !t.nota) { borrarTarjeta(n, t.id); ctx.refrescar(n); ctx.guardar(); }
        ok(guardar ? 'guardada' : 'cancelada');
      };
      const tecla = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(false); } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || e.target === titulo)) { e.preventDefault(); e.stopPropagation(); cerrar(true); } };
      veloEl = h('div', { class: 'velo-dialogo', on: { pointerdown: (e) => { if (e.target === veloEl) cerrar(false); } } },
        h('div', { class: 'dialogo tarjeta-dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': T.titulo },
          h('b', {}, T.titulo),
          h('label', { class: 'loop-etq' }, T.campoTitulo), titulo,
          h('label', { class: 'loop-etq' }, T.campoNota), nota,
          h('div', { class: 'tarjeta-fila' }, h('div', {}, h('label', { class: 'loop-etq' }, T.campoPrio), seg), h('div', {}, h('label', { class: 'loop-etq' }, T.campoFecha), fecha)),
          h('div', { class: 'acciones' },
            nueva ? '' : h('button', { class: 'boton fantasma', on: { click: () => cerrar(false, true) } }, T.borrar), h('span', { class: 'hueco' }),
            h('button', { class: 'boton', on: { click: () => cerrar(false) } }, T.cancelar), h('button', { class: 'boton prim', 'data-ok': '1', on: { click: () => cerrar(true) } }, T.guardar))));
      document.body.append(veloEl); addEventListener('keydown', tecla, true); titulo.focus(); titulo.select();
    });
  }

  // ---------- one card ----------
  function tarjetaEl(n, col, t) {
    const T = S.nodos.tarjeta, plano = textoPlano(bloques(t.nota || ''));
    const R = S.reparto, r = t.reparto;
    const el = h('div', { class: 'k-tarjeta' + (t.prio ? ' p-' + t.prio : '') + (r ? ' k-asignada' + (r.necesita ? ' k-necesita' : '') : ''), 'data-t': String(t.id), 'data-col': String(col.id), tabindex: '-1' },
      h('div', { class: 'k-titulo' }, t.titulo || T.sinTitulo),
      plano ? h('div', { class: 'k-nota' }, plano) : '',
      r ? h('div', { class: 'k-agente', title: r.necesita ? R.necesitaTitulo(r.nombre) : R.conTitulo(r.nombre) }, h('i', { 'aria-hidden': 'true' }), h('span', {}, r.nombre), r.necesita ? h('em', {}, R.necesita) : '') : '',
      (t.prio || t.fecha) ? h('div', { class: 'k-chips' }, t.prio ? h('span', { class: 'k-chip prio ' + t.prio }, T.prioCorta[t.prio]) : '', t.fecha ? h('span', { class: 'k-chip fecha' }, t.fecha.slice(5)) : '') : '');
    el.addEventListener('dblclick', (e) => { e.stopPropagation(); dialogoTarjeta(n, t); });
    el.addEventListener('pointerdown', (e) => { if (e.button === 0) arrastrar(e, n, t, el); });
    return el;
  }

  // ---------- dragging a card ----------
  function arrastrar(e, n, t, el) {
    const x0 = e.clientX, y0 = e.clientY, id = e.pointerId;
    let fantasma = null, hueco = null, destino = null, consolaSobre = null;
    try { el.setPointerCapture(id); } catch {}
    const limpiarMarcas = () => { if (hueco) { hueco.remove(); hueco = null; } if (consolaSobre) { consolaSobre.el.classList.remove('destino-tarjeta'); consolaSobre = null; } };
    const mover = (m) => {
      if (m.pointerId !== id) return;
      if (!fantasma) {
        if (Math.hypot(m.clientX - x0, m.clientY - y0) < UMBRAL) return;
        const r = el.getBoundingClientRect();
        fantasma = el.cloneNode(true); fantasma.className += ' k-fantasma'; fantasma.style.width = r.width + 'px';
        document.body.append(fantasma); el.classList.add('k-origen'); document.body.classList.add('arrastrando-tarjeta');
      }
      fantasma.style.transform = `translate(${m.clientX + 10}px, ${m.clientY + 8}px) rotate(1.5deg)`;
      limpiarMarcas(); destino = null;
      const bajo = document.elementFromPoint(m.clientX, m.clientY);
      const cEl = bajo && bajo.closest('.consola');
      if (cEl) {
        const c = consolas.porId(Number(cEl.dataset.id));
        if (c) { consolaSobre = c; c.el.classList.add('destino-tarjeta'); fantasma.dataset.destino = S.nodos.arrastreConsola(c.nombre); }
        return;
      }
      delete fantasma.dataset.destino;
      const colEl = bajo && bajo.closest('.k-col');
      if (colEl) {
        const kEl = colEl.closest('.nodo.kanban'), k = ctx.porId(Number(kEl.dataset.id));
        const tarjetas = [...colEl.querySelectorAll('.k-tarjeta')].filter((x) => x !== el);
        const idx = indiceDeSoltado(tarjetas.map((x) => { const r = x.getBoundingClientRect(); return r.top + r.height / 2; }), m.clientY);
        destino = { k, col: Number(colEl.dataset.col), idx };
        hueco = h('div', { class: 'k-hueco' });
        const lista = colEl.querySelector('.k-tarjetas');
        if (tarjetas[idx]) lista.insertBefore(hueco, tarjetas[idx]); else lista.append(hueco);
      }
    };
    const fin = (u, cancelar = false) => {
      if (u && u.pointerId !== id) return;
      el.removeEventListener('pointermove', mover); el.removeEventListener('pointerup', fin); el.removeEventListener('pointercancel', cancelarFin); removeEventListener('keydown', esc, true);
      const huboArrastre = !!fantasma;
      const c = consolaSobre, d = destino;
      limpiarMarcas();
      if (fantasma) { fantasma.remove(); fantasma = null; el.classList.remove('k-origen'); document.body.classList.remove('arrastrando-tarjeta'); try { el.releasePointerCapture(id); } catch {} }
      if (!huboArrastre || cancelar) return;
      if (c) {
        const r = consolas.enviar(c, ordenDeTarjeta(t, n.titulo));
        avisar(r === 'rechazada' ? S.nodos.rechazada(c.nombre) : S.nodos.enviada(r, c.nombre), r === 'rechazada' ? 'mal' : '');
        return;
      }
      if (d) {
        if (d.k === n) moverTarjeta(n, t.id, d.col, d.idx);
        else { const o = buscarTarjeta(n, t.id); if (o) { o.c.tarjetas.splice(o.c.tarjetas.indexOf(o.t), 1); const dc = d.k.columnas.find((x) => x.id === d.col); t.id = siguienteIdKanban(d.k); dc.tarjetas.splice(Math.min(d.idx, dc.tarjetas.length), 0, t); } }
        refrescarTodos(); ctx.guardar();
      }
    };
    const cancelarFin = (u) => fin(u, true);
    const esc = (k) => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); fin(null, true); } };
    el.addEventListener('pointermove', mover); el.addEventListener('pointerup', fin); el.addEventListener('pointercancel', cancelarFin); addEventListener('keydown', esc, true);
  }

  // ---------- the node ----------
  function montar(n) {
    const tit = h('b', { class: 'n-titulo', title: S.nodos.tituloKanban }, n.titulo);
    const cols = h('div', { class: 'k-cols' });
    const el = h('article', { class: 'nodo kanban' },
      cabecera(n, icono('kanban', 13), tit), cols, h('div', { class: 'asa', title: S.nodos.redimensionar }));
    // the "+" of the header goes before the delete button
    el.querySelector('.n-cab .hueco').after(boton('mas', S.nodos.columnaNueva, () => { if (nuevaColumna(n, S.nodos.columnaOtra)) { refrescar(); ctx.guardar(); } else avisar(S.nodos.limite, 'mal'); }, 'k-mas'));
    // Auto-assign switch (off by default): the board hands To do cards to free agents.
    const auto = h('button', { class: 'n-btn k-auto', type: 'button', role: 'switch', on: { click: (e) => {
      e.stopPropagation();
      if (!n.autoasignar && !puedeRepartir(n)) return avisar(S.reparto.pocasColumnas, 'mal');
      n.autoasignar = !n.autoasignar; if (!n.autoasignar) delete n.autoasignar;
      pintarAuto(); ctx.guardar(); if (n.autoasignar) repartirYa();
    } } }, icono('rayo', 12), h('span', {}, S.reparto.interruptor));
    const pintarAuto = () => { auto.setAttribute('aria-checked', String(!!n.autoasignar)); auto.classList.toggle('on', !!n.autoasignar); auto.title = n.autoasignar ? S.reparto.activo : S.reparto.ayuda; auto.setAttribute('aria-label', S.reparto.interruptor); };
    pintarAuto();
    el.querySelector('.n-cab .hueco').after(auto);
    tit.addEventListener('dblclick', (e) => { e.stopPropagation(); editar(tit, n.titulo, { max: 60, aria: S.nodos.tituloKanban, alFin: (v) => { n.titulo = v.trim() || n.titulo; tit.textContent = n.titulo; ctx.guardar(); } }); });
    function refrescar() {
      cols.replaceChildren(...n.columnas.map((col) => {
        const nombre = h('span', { class: 'k-nombre', title: S.nodos.columnaNombre }, col.nombre);
        nombre.addEventListener('dblclick', (e) => { e.stopPropagation(); editar(nombre, col.nombre, { max: 40, aria: S.nodos.columnaNombre, alFin: (v) => { col.nombre = v.trim() || col.nombre; nombre.textContent = col.nombre; ctx.guardar(); } }); });
        const lista = h('div', { class: 'k-tarjetas' }, col.tarjetas.length ? col.tarjetas.map((t) => tarjetaEl(n, col, t)) : h('div', { class: 'k-vacio' }, S.nodos.sinTarjetas));
        return h('section', { class: 'k-col', 'data-col': String(col.id) },
          h('header', { class: 'k-col-cab' }, nombre, h('em', {}, String(col.tarjetas.length)), h('span', { class: 'hueco' }),
            n.columnas.length > 1 ? h('button', { class: 'n-btn', title: S.nodos.columnaBorrar, 'aria-label': S.nodos.columnaBorrar, on: { click: (e) => { e.stopPropagation(); borrarColumna(n, col.id); refrescar(); ctx.guardar(); } } }, icono('cerrar', 11)) : ''),
          lista,
          h('button', { class: 'k-add', on: { click: async (e) => { e.stopPropagation(); const t = nuevaTarjeta(n, col.id, ''); refrescar(); await dialogoTarjeta(n, t, { nueva: true }); } } }, icono('mas', 12), S.nodos.tarjetaNueva));
      }));
    }
    refrescar();
    return { el, refrescar };
  }

  // ---------- auto-assign ----------
  // The page (app.js) calls repartir() when an agent changes state and on a timer; `agentes()` is a snapshot of the agents
  // and `enviar(agente, texto)` delivers an order the same way the order bar does ('enviada' | 'en cola' | 'rechazada' | 'sin paddock-run').
  const bloqueados = new Map();   // clave → ms until which a failed agent is skipped (no hot loop on a refused order)
  let enMarcha = false, repartirYa = () => {}, fuente = null;
  async function repartir(agentes, enviar) {
    if (enMarcha) return; enMarcha = true;
    try {
      const kanbans = ctx.datos.filter((n) => n.tipo === 'kanban');
      if (!kanbans.length) return;
      const ahora = Date.now();
      for (const [k, hasta] of bloqueados) if (hasta <= ahora) bloqueados.delete(k);
      const { cambios, tareas } = ronda(kanbans, agentes.map((a) => (bloqueados.has(a.clave) ? { ...a, ocupado: true } : a)));
      const tocados = new Set([...cambios.map((c) => c.k), ...tareas.map((x) => x.k)]);
      for (const c of cambios) {
        if (c.tipo === 'hecha') avisar(S.reparto.hecha(c.nombre, c.t.titulo || S.nodos.tarjeta.sinTitulo));
        else if (c.tipo === 'devuelta') avisar(S.reparto.devuelta(c.nombre, c.t.titulo || S.nodos.tarjeta.sinTitulo), 'mal');
      }
      for (const k of tocados) ctx.refrescar(k);
      if (tocados.size) ctx.guardar();
      for (const x of tareas) {
        let r = 'rechazada';
        try { r = await enviar(x.agente, x.texto); } catch {}
        if (r === 'rechazada' || r === 'sin paddock-run') {
          bloqueados.set(x.agente.clave, Date.now() + 30000);
          if (deshacer(x.k, x.t)) { ctx.refrescar(x.k); ctx.guardar(); }
          avisar(S.nodos.rechazada(x.agente.nombre), 'mal');
        } else avisar(S.reparto.asignada(x.agente.nombre, x.t.titulo || S.nodos.tarjeta.sinTitulo));
      }
    } finally { enMarcha = false; }
  }
  const deshacer = (k, t) => { const o = buscarTarjeta(k, t.id); if (!o || !t.reparto) return false; return deshacerAsignacion(k, t); };
  // The driver given by app.js, so that switching a board on hands out cards at once.
  function conectar(f) { fuente = f; repartirYa = () => { if (fuente) repartir(fuente.agentes(), fuente.enviar); }; }
  return { montar, dialogoTarjeta, repartir, conectar };
}
