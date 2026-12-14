// Orchestrator consoles: the Connect mode (click consoles or teams on the board to connect them), the red cables from the
// orchestrator to every connected console, and the strip under its header (empty state / connected agents with their state).
// The connections live in c.conectadas (a Set of console ids) and are saved with the board.
import { h, NS } from './dom.js';
import { S } from './strings.js';
import { icono, fichaAgente } from './iconos.js';
import { ESTADOS } from './estados.js';
import { cableEntre } from './geometria.js';


export function crearOrquestador({ consolas, equipos, cables, selector, avisar, alGuardar, alCambiar }) {
  let conectando = null;                    // orchestrator console in Connect mode
  const trazos = new Map();                 // "orchestrator-id:console-id" → { g, p, punto }
  const grupo = document.createElementNS(NS, 'g'); grupo.setAttribute('class', 'cables-orq');
  cables.append(grupo);

  const orquestadores = () => consolas.lista().filter((c) => c.orq);
  const conectadasDe = (o) => [...o.conectadas].map((i) => consolas.porId(i)).filter(Boolean);

  // ---------- connections ----------
  function conectar(o, c) {
    if (!o.orq || !c || c === o || o.conectadas.has(c.id)) return false;
    o.conectadas.add(c.id); cambio(); return true;
  }
  function desconectar(o, c) { if (!o.conectadas.delete(c.id)) return false; cambio(); return true; }
  function alternar(o, c) {
    if (c === o) return;
    if (o.conectadas.has(c.id)) { desconectar(o, c); avisar(S.orq.avisoQuitada(o.nombre, c.nombre)); }
    else { conectar(o, c); avisar(S.orq.avisoConectada(o.nombre, c.nombre)); }
  }
  function alternarEquipo(o, q) {
    const ms = q.miembros.filter((c) => c !== o);
    if (!ms.length) return;
    if (ms.every((c) => o.conectadas.has(c.id))) { for (const c of ms) o.conectadas.delete(c.id); avisar(S.orq.equipoQuitado(o.nombre, q.nombre)); }
    else { for (const c of ms) o.conectadas.add(c.id); avisar(S.orq.equipoConectado(o.nombre, q.nombre, ms.length)); }
    cambio();
  }
  function cambio() { refrescar(); alCambiar(); alGuardar(); }

  // ---------- cables ----------
  function dibujar() {
    const vivos = new Set();
    for (const o of orquestadores()) {
      if (!consolas.visible(o)) continue;
      for (const c of conectadasDe(o)) {
        if (!consolas.visible(c)) continue;
        const clave = `${o.id}:${c.id}`; vivos.add(clave);
        let t = trazos.get(clave);
        if (!t) {
          const p = document.createElementNS(NS, 'path'), punto = document.createElementNS(NS, 'circle');
          punto.setAttribute('r', '3.6');
          grupo.append(p, punto); t = { p, punto }; trazos.set(clave, t);
        }
        const { d, b } = cableEntre(o.caja, c.caja);
        t.p.setAttribute('d', d);
        t.p.setAttribute('class', `cable-orq ${c.estado}` + (conectando === o ? ' activo' : ''));
        t.punto.setAttribute('class', 'cable-orq-punto'); t.punto.setAttribute('cx', b.x.toFixed(1)); t.punto.setAttribute('cy', b.y.toFixed(1));
      }
    }
    for (const [k, t] of trazos) if (!vivos.has(k)) { t.p.remove(); t.punto.remove(); trazos.delete(k); }
  }

  // ---------- strip under the orchestrator header ----------
  function franja(o) {
    const cs = conectadasDe(o);
    const firma = JSON.stringify([cs.map((c) => [c.id, c.nombre, c.estado]), conectando === o]);
    if (o.franjaFirma === firma) return;
    o.franjaFirma = firma;
    const bConectar = h('button', { class: 'orq-b' + (conectando === o ? ' on' : ''), title: S.orq.conectarTitulo, on: { click: () => (conectando === o ? salir() : entrar(o)) } }, icono('conectar', 12), conectando === o ? S.orq.listo : S.orq.conectar);
    const bCrear = h('button', { class: 'orq-b', title: S.orq.crearAgenteTitulo, on: { click: (e) => crearAgente(o, e.currentTarget) } }, icono('mas', 12), S.orq.crearAgente);
    if (!cs.length) {
      o.franja.replaceChildren(h('span', { class: 'orq-vacio' }, S.orq.vacio), h('span', { class: 'orq-sep' }, '·'), bCrear, h('span', { class: 'orq-sep' }, '·'), bConectar);
      return;
    }
    o.franja.replaceChildren(
      h('span', { class: 'orq-n' }, S.orq.conectadas(cs.length)),
      h('span', { class: 'orq-chips' }, cs.map((c) => h('span', { class: 'orq-chip', 'data-estado': c.estado, title: `${c.nombre} · ${ESTADOS[c.estado]}` },
        h('i'), h('b', {}, c.nombre),
        h('button', { class: 'orq-x', title: S.orq.quitar(c.nombre), 'aria-label': S.orq.quitar(c.nombre), on: { click: (e) => { e.stopPropagation(); desconectar(o, c); avisar(S.orq.avisoQuitada(o.nombre, c.nombre)); } } }, icono('cerrar', 9))))),
      bCrear, bConectar);
  }

  // ---------- "Create agent": opens a console and connects it ----------
  function crearAgente(o, ancla) {
    selector.abrir(ancla, { titulo: S.orq.crearAgente, sinOrquestador: true, alElegir: (ag, cwd) => {
      const c = consolas.crear(ag, cwd || o.cwd, { x: o.caja.x + o.caja.w / 2, y: o.caja.y + o.caja.h + 260 }, { espacio: o.espacio });
      if (c) { conectar(o, c); avisar(S.orq.creadoPor(o.nombre) + ': ' + c.nombre); }
    } });
  }

  // ---------- Connect mode ----------
  const barraTxt = h('span', { class: 'sel-n' });
  const barra = h('div', { class: 'sel-barra conectar-barra', role: 'toolbar', hidden: true }, icono('conectar', 14), barraTxt,
    h('button', { class: 'boton prim chico', on: { click: () => salir() } }, S.orq.listo));
  document.body.append(barra);

  const alPuntero = (e) => {
    if (!conectando || e.button !== 0) return;
    if (e.target.closest('.conectar-barra, .flotante, .velo-dialogo')) return;
    const et = e.target.closest('.equipo-etq');
    if (et) {
      const q = equipos.lista().find((t) => String(t.id) === (et.parentElement && et.parentElement.dataset.eq));
      if (q) { e.preventDefault(); e.stopPropagation(); alternarEquipo(conectando, q); }
      return;
    }
    const ar = e.target.closest('.consola');
    if (!ar || ar.dataset.id === String(conectando.id)) return;    // the orchestrator itself works as usual
    const c = consolas.porId(Number(ar.dataset.id));
    if (c) { e.preventDefault(); e.stopPropagation(); alternar(conectando, c); }
  };
  const alTecla = (e) => { if (conectando && e.key === 'Escape' && !document.querySelector('.velo-dialogo, .flotante')) { e.preventDefault(); e.stopPropagation(); salir(); } };
  function entrar(o) {
    if (conectando === o) return;
    if (conectando) salir();
    conectando = o; document.body.classList.add('conectando'); o.el.classList.add('conectando');
    addEventListener('pointerdown', alPuntero, true); addEventListener('keydown', alTecla, true);
    refrescar();
  }
  function salir() {
    if (!conectando) return;
    const o = conectando; conectando = null;
    document.body.classList.remove('conectando'); o.el.classList.remove('conectando');
    removeEventListener('pointerdown', alPuntero, true); removeEventListener('keydown', alTecla, true);
    refrescar();
  }

  function refrescar() {
    for (const c of consolas.lista()) {
      c.el.classList.toggle('conectada', !!conectando && conectando.conectadas.has(c.id));
    }
    for (const o of orquestadores()) franja(o);
    barra.hidden = !conectando;
    if (conectando) barraTxt.textContent = S.orq.barra(conectando.nombre, conectando.conectadas.size);
    dibujar();
  }

  // A console was closed: it leaves every connection (and Connect mode if it was the orchestrator).
  function alCerrada(c) {
    if (conectando === c) salir();
    for (const o of orquestadores()) o.conectadas.delete(c.id);
    for (const k of [...trazos.keys()]) { const [a, b] = k.split(':').map(Number); if (a === c.id || b === c.id) { const t = trazos.get(k); t.p.remove(); t.punto.remove(); trazos.delete(k); } }
    setTimeout(refrescar, 0); alGuardar();
  }

  return { refrescar, dibujar, conectar, desconectar, alternar, alternarEquipo, entrar, salir, alCerrada, crearAgente, conectadasDe,
    get conectando() { return conectando; } };
}
