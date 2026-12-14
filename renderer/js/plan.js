// Plan meter in the top bar: one pill per profile with its 5-hour window ("Plan 5 h · 62 % · renews 18:40"); the week shows on hover.
// Amber from 75 %, red from 90 %. With no data yet, nothing is shown (nothing is made up). Data comes from Claude's statusline.
import { h } from './dom.js';
import { S } from './strings.js';
import { horaCorta, nivelPlan, guardarUso, vigente, cruzo90 } from './plan-core.js';
import { cruzoPlan } from './presupuesto-core.js';

export function crearPlan({ contenedor, consolas, perfiles, avisar, notificar, ajustes = () => ({}), alPausar = null }) {
  const tabla = new Map();      // profile key ('' = default) → { cinco, semana, ms }
  const avisados = new Map();   // profile key → 5-hour window already warned about
  const presupuesto = new Map(); // same, for the budget alert (Settings › Notifications)
  let pop = null, reloj = 0;

  const nombrePerfil = (k) => (k ? ((perfiles().find((p) => p.id === k) || {}).nombre || k) : S.plan.perfilDefecto);
  const colorPerfil = (k) => (k ? (perfiles().find((p) => p.id === k) || {}).color : '');

  function filas() {
    const ahora = Date.now(), r = [];
    for (const [k, e] of tabla) { const v = vigente(e, ahora); if (v.cinco || v.semana) r.push({ k, ...v }); }
    return r.sort((a, b) => (a.k === '' ? -1 : b.k === '' ? 1 : nombrePerfil(a.k).localeCompare(nombrePerfil(b.k))));
  }
  const textoVentana = (v) => `${Math.round(v.pct)} %${v.reinicia ? ` · ${horaCorta(v.reinicia)}` : ''}`;

  function pintar() {
    const lista = filas(), varios = lista.length > 1 || (lista.length === 1 && lista[0].k !== '');
    contenedor.hidden = !lista.length;
    contenedor.replaceChildren(...lista.map((f) => {
      const c = f.cinco, nivel = c ? nivelPlan(c.pct) : nivelPlan(f.semana.pct);
      const txt = c ? (varios ? S.plan.pildoraPerfil(nombrePerfil(f.k), c.pct, horaCorta(c.reinicia)) : S.plan.pildora(c.pct, horaCorta(c.reinicia)))
        : S.plan.semana(f.semana.pct, horaCorta(f.semana.reinicia));
      const b = h('button', { class: 'pildora plan' + (nivel ? ' ' + nivel : ''), 'data-perfil': f.k, 'aria-label': txt },
        f.k && colorPerfil(f.k) ? h('i', { class: 'plan-perfil', style: { '--c': colorPerfil(f.k) } }) : '',
        h('span', { class: 'plan-barra' }, h('i', { style: { width: Math.min(100, (c || f.semana).pct) + '%' } })),
        h('span', { class: 'plan-txt' }, txt));
      b.addEventListener('pointerenter', () => abrirPop(b, f)); b.addEventListener('pointerleave', cerrarPop);
      b.addEventListener('focus', () => abrirPop(b, f)); b.addEventListener('blur', cerrarPop);
      return b;
    }));
  }

  function abrirPop(ancla, f) {
    cerrarPop();
    const linea = (et, v) => h('div', { class: 'plan-pop-fila' + (v ? ' ' + nivelPlan(v.pct) : '') }, h('span', {}, et),
      v ? h('b', {}, `${Math.round(v.pct)} %`) : h('b', { class: 'sin' }, '—'),
      h('small', {}, v && v.reinicia ? `renews ${horaCorta(v.reinicia)}` : ''));
    pop = h('div', { class: 'plan-pop', role: 'tooltip' }, h('div', { class: 'plan-pop-t' }, nombrePerfil(f.k)),
      linea('5 h', f.cinco), linea('Week', f.semana));
    document.body.append(pop);
    const r = ancla.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, r.left + r.width / 2 - pop.offsetWidth / 2)) + 'px';
    pop.style.top = r.bottom + 8 + 'px';
  }
  function cerrarPop() { if (pop) { pop.remove(); pop = null; } }

  // A statusline message arrived for console `idConsola` (c = its console object).
  function alUso(c, uso) {
    const k = c ? (c.perfil || '') : '';
    const e = guardarUso(tabla, k, uso);
    const umbral = Number(ajustes().avisoPlan) || 0;
    if (cruzo90(avisados, k, e.cinco) && umbral !== 90) {   // at 90 the budget alert below says it (with Pause all)
      const t = S.plan.aviso90(nombrePerfil(k), e.cinco.pct);
      avisar(t, 'mal'); notificar(S.plan.notif90, t);
    }
    if (cruzoPlan(presupuesto, k, e.cinco, umbral)) {
      const t = S.presupuesto.plan(nombrePerfil(k), e.cinco.pct, umbral);
      avisar(t, 'mal', 15000, alPausar ? { texto: S.presupuesto.pausar, fn: alPausar } : null); notificar(S.presupuesto.titulo, t);
    }
    pintar();
  }
  reloj = setInterval(pintar, 60000); // windows that renewed disappear on their own
  pintar();
  return { alUso, pintar, filas, tabla, destruir: () => clearInterval(reloj) };
}
