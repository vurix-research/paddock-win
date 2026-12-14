// Fuel: how full the context of each agent is. A meter in the footer of its card (a 36 px bar and the %), a breakdown on hover,
// and a panel with every agent. From 80% the meter is red and offers Relay to a new session (the Relay Paddock already has).
// Sources: the status line of a Paddock console (its %), the transcript of the session (tokens, read by main/combustible.js),
// and what an outside card already knows about its session.
import { h } from './dom.js';
import { icono } from './iconos.js';
import { S } from './strings.js';
import { bolaAgente } from './color-agente.js';
import { AVISO, nivel, pctDe, fmtTokens, cruce, filasDesglose, ordenar } from './combustible-core.js';

// consolas() / externas() → the cards; alRelay(c) starts a Relay to a new session; alCruzar(c, pct) fires once when a tank passes 80%.
export function crearCombustible({ consolas, externas, puedeRelay = () => false, alRelay, alCruzar = () => {}, alAbrir = () => {} }) {
  const F = S.combustible;
  const claveDe = (c) => (c.pty !== undefined || c.t ? 'c' : 'x') + c.id;
  const esPropia = (c) => claveDe(c)[0] === 'c';
  const sesionDe = (c) => (esPropia(c) ? { id: c.sessionId || '', cwd: c.cwd || '' } : { id: String(c.id), cwd: c.carpeta || '' });
  const todas = () => [...consolas(), ...externas()];

  // ---------- the meter in the footer of a card ----------
  function pie(c) {
    if (c.comb) return c.comb;
    const barra = h('b'), pct = h('span', { class: 'comb-pct' });
    const med = h('button', { class: 'comb-med', type: 'button', 'aria-label': F.titulo, on: { click: (e) => { e.stopPropagation(); ocultarTip(); abrir(claveDe(c)); } } },
      h('span', { class: 'comb-rot' }, F.rotulo), h('i', { class: 'comb-barra' }, barra), pct);
    med.addEventListener('pointerenter', () => mostrarTip(c, med)); med.addEventListener('pointerleave', ocultarTip);
    const relay = h('button', { class: 'comb-relay', type: 'button', hidden: true, on: { click: (e) => { e.stopPropagation(); alRelay(c); } } }, icono('traspaso', 12), h('span', {}, F.relay));
    const el = h('footer', { class: 'comb-pie', hidden: true }, med, h('span', { class: 'hueco' }), relay);
    el.addEventListener('pointerdown', (e) => e.stopPropagation());   // the footer is not a handle to drag the card
    (c.asa && c.asa.parentElement === c.el ? c.asa : c.el.lastChild).before(el);
    c.comb = { el, barra, pct, relay, med, pctN: 0, ctx: 0, ventana: 0, avisado: false, d: null };
    return c.comb;
  }
  // dato: { pct } and/or { ctx, ventana }
  function poner(c, dato) {
    if (!c || !c.el || !dato) return;
    const m = pie(c);
    if (dato.ctx > 0 && dato.ventana > 0) { m.ctx = dato.ctx; m.ventana = dato.ventana; }
    const p = Number.isFinite(dato.pct) ? Math.max(0, Math.min(100, Math.round(dato.pct))) : pctDe(dato.ctx, dato.ventana);
    if (!(p > 0)) return;
    const cambio = p !== m.pctN || m.el.hidden;
    m.pctN = p;
    if (cambio) {
      m.el.hidden = false; m.el.dataset.nivel = nivel(p); c.el.classList.add('con-comb');
      m.barra.style.width = p + '%'; m.pct.textContent = p + '%';
      m.med.title = m.ctx ? F.titulo2(p, fmtTokens(m.ctx), fmtTokens(m.ventana)) : F.titulo1(p);
      m.relay.hidden = !(p >= AVISO && esPropia(c) && puedeRelay(c));
    }
    const x = cruce(p, m.avisado); m.avisado = x.avisado;
    if (x.avisar) alCruzar(c, p);
    if (!panel.hidden) pintarPanel();
  }
  function quitar(c) { if (c && c.comb) { c.comb.el.hidden = true; c.comb.pctN = 0; c.el.classList.remove('con-comb'); } }

  // ---------- the breakdown (asked to the main process; numbers only) ----------
  async function desglose(c) {
    const s = sesionDe(c);
    if (!s.id || !window.paddock.combustible) return null;
    let d = null; try { d = await window.paddock.combustible.desglose(s.id, s.cwd); } catch { /* no transcript */ }
    if (!d || !d.ok || !d.ctx) return null;
    if (c.comb || esPropia(c)) { pie(c).d = d; if (esPropia(c)) poner(c, { ctx: d.ctx, ventana: d.ventana, ...(c.uso && c.uso.contexto !== undefined ? { pct: c.uso.contexto } : {}) }); }
    return d;
  }
  function nodoDesglose(d) {
    if (!d) return h('small', { class: 'comb-nota' }, F.sinDatos);
    return h('div', { class: 'comb-desglose' },
      ...filasDesglose(d).map((f) => h('div', { class: 'comb-fila', 'data-parte': f.id }, h('span', { class: 'comb-nom' }, F.partes[f.id]), h('i', { class: 'comb-barra larga' }, h('b', { style: { width: Math.min(100, f.pct) + '%' } })),
        h('span', { class: 'comb-num' }, fmtTokens(f.tokens)))),
      h('small', { class: 'comb-nota' }, d.restantes === null || d.restantes === undefined ? F.estimado : `${F.vueltas(d.restantes)} · ${F.estimado}`));
  }

  // ---------- hover: the breakdown of one card ----------
  const tip = h('div', { class: 'comb-tip', hidden: true, role: 'tooltip' });
  document.body.append(tip);
  let tipDe = null, relojTip = 0;
  function colocarTip(ancla) {
    const r = ancla.getBoundingClientRect(), t = tip.getBoundingClientRect();
    const x = Math.max(8, Math.min(innerWidth - t.width - 8, r.left)), arriba = r.top - t.height - 8;
    tip.style.left = Math.round(x) + 'px'; tip.style.top = Math.round(arriba >= 8 ? arriba : Math.min(innerHeight - t.height - 8, r.bottom + 8)) + 'px';
  }
  function mostrarTip(c, ancla) {
    clearTimeout(relojTip); tipDe = c;
    relojTip = setTimeout(async () => {
      const m = c.comb; if (!m || tipDe !== c) return;
      const pintar = (d) => { tip.replaceChildren(h('b', { class: 'comb-cab' }, m.ctx ? F.titulo2(m.pctN, fmtTokens(m.ctx), fmtTokens(m.ventana)) : F.titulo1(m.pctN)), d ? nodoDesglose(d) : h('small', { class: 'comb-nota' }, F.leyendo)); tip.hidden = false; colocarTip(ancla); };
      pintar(m.d);
      const d = await desglose(c);
      if (tipDe !== c) return;
      if (d) pintar(d); else if (!m.d) { tip.replaceChildren(h('b', { class: 'comb-cab' }, F.titulo1(m.pctN)), h('small', { class: 'comb-nota' }, F.sinDatos)); colocarTip(ancla); }
    }, 220);
  }
  function ocultarTip() { clearTimeout(relojTip); tipDe = null; tip.hidden = true; }

  // ---------- the panel: every agent, fullest first ----------
  let sel = '';
  const lista = h('div', { class: 'comb-lista', role: 'listbox', 'aria-label': F.titulo }), detalle = h('div', { class: 'comb-detalle' });
  const panel = h('section', { class: 'combustible vidrio-panel', hidden: true, role: 'dialog', 'aria-label': F.titulo, tabindex: '-1' },
    h('header', { class: 'radio-cab' }, h('h2', {}, F.titulo), h('span', { class: 'radio-cuenta' }, F.sub), h('span', { class: 'hueco' }),
      h('button', { class: 'b-icono', type: 'button', title: F.cerrar, 'aria-label': F.cerrar, on: { click: () => cerrar() } }, icono('cerrar', 16))),
    h('div', { class: 'comb-cuerpo' }, lista, detalle));
  document.body.append(panel);
  const items = () => ordenar(todas().filter((c) => c.comb && !c.comb.el.hidden && !c.fin).map((c) => ({ clave: claveDe(c), c, nombre: c.nombre, color: c.color, proyecto: String(c.proyecto || c.cwd || c.carpeta || '').replace(/\/+$/, '').split('/').pop(),
    pct: c.comb.pctN, ctx: c.comb.ctx, ventana: c.comb.ventana })));
  let firmaPanel = '';
  function pintarPanel(forzar = false) {
    const l = items();
    if (!l.some((i) => i.clave === sel)) sel = l.length ? l[0].clave : '';
    const actual = l.find((i) => i.clave === sel);
    const firma = JSON.stringify([sel, l.map((i) => [i.clave, i.nombre, i.pct, i.ctx]), actual && actual.c.comb.d]);
    if (!forzar && firma === firmaPanel) return;
    firmaPanel = firma;
    panel.classList.toggle('vacia', !l.length);
    lista.replaceChildren(...l.map((i) => h('button', { class: 'comb-agente' + (i.clave === sel ? ' sel' : ''), type: 'button', role: 'option', 'aria-selected': String(i.clave === sel), 'data-clave': i.clave, 'data-nivel': nivel(i.pct),
      on: { click: () => { sel = i.clave; pintarPanel(true); desglose(i.c).then(() => pintarPanel(true)); } } },
      bolaAgente(i.color), h('span', { class: 'comb-quien' }, h('b', {}, i.nombre), h('small', {}, i.proyecto)), h('i', { class: 'comb-barra larga' }, h('b', { style: { width: i.pct + '%' } })), h('span', { class: 'comb-pct' }, i.pct + '%'))));
    if (!actual) { detalle.replaceChildren(h('div', { class: 'radio-nadie' }, h('b', {}, F.vacio), h('small', {}, F.vacioSub))); return; }
    const m = actual.c.comb, propia = esPropia(actual.c);
    detalle.replaceChildren(
      h('div', { class: 'radio-de' }, bolaAgente(actual.color), h('b', {}, actual.nombre), h('small', {}, actual.proyecto)),
      h('div', { class: 'comb-total', 'data-nivel': nivel(actual.pct) }, h('b', {}, actual.pct + '%'), h('span', {}, m.ctx ? F.de(fmtTokens(m.ctx), fmtTokens(m.ventana)) : F.usado)),
      nodoDesglose(m.d),
      h('div', { class: 'radio-acciones' },
        propia && puedeRelay(actual.c) ? h('button', { class: 'radio-boton' + (actual.pct >= AVISO ? ' principal' : ''), type: 'button', 'data-relay': '', on: { click: () => { cerrar(); alRelay(actual.c); } } }, icono('traspaso', 14), h('span', {}, F.relay)) : '',
        h('button', { class: 'radio-boton', type: 'button', on: { click: () => { cerrar(); alAbrir(actual.c); } } }, h('span', {}, F.abrir)),
        actual.pct >= AVISO ? h('small', { class: 'comb-nota' }, propia ? F.consejo : F.consejoFuera) : ''));
  }
  let relojPanel = 0;
  function abrir(clave) {
    if (clave) sel = clave;
    panel.hidden = false; pintarPanel(true); panel.focus();
    const a = items().find((i) => i.clave === sel); if (a) desglose(a.c).then(() => pintarPanel(true));
    clearInterval(relojPanel); relojPanel = setInterval(() => { if (!panel.hidden) pintarPanel(); }, 1500);
  }
  function cerrar() { if (panel.hidden) return; panel.hidden = true; clearInterval(relojPanel); document.body.focus(); }
  panel.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); cerrar(); return; }
    const l = items(), k = l.findIndex((i) => i.clave === sel), paso = e.key === 'ArrowDown' || e.key === 'j' ? 1 : e.key === 'ArrowUp' || e.key === 'k' ? -1 : 0;
    if (paso && l.length) { e.preventDefault(); const n = l[(k + paso + l.length) % l.length]; sel = n.clave; pintarPanel(true); desglose(n.c).then(() => pintarPanel(true)); }
  });

  // ---------- keeping the meters fresh ----------
  // Outside cards already carry tokens and window; a Paddock console gets its % from the status line (alUso) and its tokens from the transcript.
  function tick() {
    for (const c of externas()) { const v = c.vista; if (!c.fin && !c.tipo && v && v.ctx && v.ventana) poner(c, { ctx: v.ctx, ventana: v.ventana }); else if (c.fin) quitar(c); }
  }
  const reloj = setInterval(tick, 2500);
  return {
    poner, quitar, desglose, abrir, cerrar, alternar: () => (panel.hidden ? abrir() : cerrar()), tick,
    alUso: (c, uso) => { if (uso && uso.contexto !== undefined) poner(c, { pct: uso.contexto }); },
    // a turn ended: the transcript has the fresh count
    alTurno: (c) => { if (c.sessionId) desglose(c); },
    get abierto() { return !panel.hidden; }, items: () => items().map(({ c, ...i }) => i), destruir: () => clearInterval(reloj),
  };
}
