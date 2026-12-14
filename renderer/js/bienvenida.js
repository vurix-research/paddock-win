// First-start welcome: four short steps (vault · agents · make it yours · first console). Skippable; shown once (ajustes.json › bienvenida).
// "Make it yours" previews the screen live behind the veil and picks starter widgets; Done can start the guided tour.
import { h, corta, recortar } from './dom.js';
import { icono, fichaAgente, marcaPaddock } from './iconos.js';
import { S } from './strings.js';

export const WIDGETS_INICIO = ['agentes', 'foco', 'reloj', 'temporizador', 'git'];
export function crearBienvenida({ estado, home, notas, elegirBoveda, abrirSelector, alTerminar, ponerPantalla = async () => {}, guardarAjustes = async () => {} }) {
  let el = null, paso = 0, dibujada = false, notionPuesto = false, notionError = '';
  const eleccion = { pantalla: 'completa', widgets: new Set(['agentes', 'foco']), tour: true };
  const total = S.bienvenida.pasos.length;

  function contenido() {
    const a = estado().ajustes;
    if (paso === 0) {
      const fuente = a.fuenteNotas || 'carpeta', AJ = S.ajustes;
      const cambiar = async (c) => { await guardarAjustes(c); dibujar(); };
      const opciones = h('div', { class: 'segmentado', role: 'group', 'aria-label': AJ.fuente }, [['carpeta', AJ.fuenteCarpeta], ['notion', AJ.fuenteNotion]].map(([v, t]) =>
        h('button', { class: fuente === v ? 'on' : '', 'aria-pressed': String(fuente === v), 'data-fuente': v, on: { click: () => { if (v !== fuente) cambiar({ fuenteNotas: v }); } } }, t)));
      let cuerpo;
      if (fuente === 'notion') {
        const k = h('input', { type: 'password', class: 'mono aj-campo', id: 'bv-notion', placeholder: AJ.notionClavePlaceholder, 'aria-label': AJ.notionClave, autocomplete: 'off', spellcheck: 'false', maxlength: '500' });
        const ok = async () => { if (!k.value.trim()) return; try { await window.paddock.notion.guardarClave(k.value); notionPuesto = true; window.paddock.notion.sincronizar(); } catch (e) { notionError = String((e && e.message) || e); } dibujar(); };
        k.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); ok(); } });
        cuerpo = [h('small', { class: 'ayuda' }, AJ.notionPasos),
          notionPuesto ? h('small', { class: 'ok' }, icono('check', 13), ' ', S.bienvenida.notionHecho)
            : h('div', { class: 'bv-fila' }, k, h('button', { class: 'boton prim', on: { click: ok } }, AJ.notionGuardar)),
          notionError ? h('small', { class: 'error' }, notionError) : '', h('small', { class: 'ayuda' }, AJ.notionPrivacidad)];
      } else {
        cuerpo = [h('div', { class: 'bv-ruta' + (a.boveda ? '' : ' vacia') }, icono('carpeta', 14), h('span', { title: a.boveda || '' }, a.boveda ? recortar(corta(a.boveda, home), 44) : AJ.sinElegir)),
          h('div', { class: 'bv-fila' }, h('button', { class: 'boton' + (a.boveda ? '' : ' prim'), id: 'bv-boveda', on: { click: async () => { await elegirBoveda(); dibujar(); } } }, a.boveda ? S.bienvenida.cambiarBoveda : S.bienvenida.elegirBoveda),
            a.boveda ? h('small', {}, S.bienvenida.bovedaElegida(notas())) : ''),
          h('small', { class: 'ayuda' }, S.bienvenida.carpetaAyuda)];
      }
      const app = h('select', { class: 'bv-select', 'aria-label': AJ.notasApp, id: 'bv-notas-app' }, AJ.notasApps.filter(([v]) => v !== 'comando').map(([v, t]) => h('option', { value: v, selected: (a.notasApp || 'obsidian') === v }, t)));
      app.addEventListener('change', () => cambiar({ notasApp: app.value }));
      return [opciones, ...cuerpo, h('label', { class: 'bv-linea' }, h('span', {}, AJ.notasApp), app)];
    }
    if (paso === 2) {
      const B = S.bienvenida, nombres = S.cajon.nombres;
      return [h('div', { class: 'bv-pantallas', role: 'radiogroup', 'aria-label': B.pasos[2].titulo }, B.pantallas.map(([id, nom, sub]) => h('button', { type: 'button', role: 'radio', class: 'bv-pantalla' + (eleccion.pantalla === id ? ' on' : ''), 'aria-checked': String(eleccion.pantalla === id),
        on: { click: async () => { eleccion.pantalla = id; await ponerPantalla(id); dibujar(); } } }, h('i', { class: 'bv-mini ' + id }, h('span'), h('span'), h('span')), h('b', {}, nom), h('small', {}, sub)))),
        h('div', { class: 'titulo-sec' }, B.widgetsInicio),
        h('div', { class: 'bv-widgets' }, WIDGETS_INICIO.map((w) => h('label', { class: 'bv-chk' }, h('input', { type: 'checkbox', checked: eleccion.widgets.has(w), on: { change: (e) => { if (e.target.checked) eleccion.widgets.add(w); else eleccion.widgets.delete(w); } } }), h('span', {}, nombres[w])))),
        h('label', { class: 'bv-chk bv-tour' }, h('input', { type: 'checkbox', checked: eleccion.tour, on: { change: (e) => { eleccion.tour = e.target.checked; } } }), h('span', {}, B.tour))];
    }
    if (paso === 1) {
      return [h('div', { class: 'bv-agentes' }, estado().agentes.map((ag) => h('div', { class: 'agente-fila' + (ag.instalado ? '' : ' apagada') },
        fichaAgente(ag, 22), h('span', { class: 'txt' }, h('b', {}, ag.nombre), h('small', { class: 'mono' }, [ag.comando, ...ag.args].join(' '))),
        h('span', { class: 'estado-ag' + (ag.instalado ? ' si' : '') }, ag.instalado ? S.ajustes.instalado : S.selector.noInstalado)))),
        h('small', { class: 'ayuda' }, S.bienvenida.agentesAyuda),
        h('div', { class: 'aj-chips bv-terminales' }, h('small', { class: 'ayuda' }, S.bienvenida.terminalEt),
          ['auto', ...(estado().terminales || [])].map((t) => h('button', { class: 'aj-chip' + ((a.terminal || 'auto') === t ? ' on' : ''), 'aria-pressed': String((a.terminal || 'auto') === t),
            on: { click: async () => { await guardarAjustes({ terminal: t }); dibujar(); } } }, t)))];
    }
    return [h('div', { class: 'bv-fila' }, h('button', { class: 'boton prim', id: 'bv-consola', on: { click: () => { terminar({ consola: true }); abrirSelector(); } } }, icono('nuevaConsola', 15), S.bienvenida.crearConsola))];
  }

  function dibujar() {
    const info = S.bienvenida.pasos[paso];
    const ultimo = paso === total - 1;
    const tarjeta = h('div', { class: 'dialogo bienvenida', role: 'dialog', 'aria-modal': 'true', 'aria-label': S.bienvenida.aria },
      h('div', { class: 'bv-cab' }, h('span', { class: 'bv-marca', 'aria-hidden': 'true' }, marcaPaddock(14)), h('b', {}, S.bienvenida.titulo),
        h('span', { class: 'hueco' }), h('button', { class: 'boton fantasma chico', id: 'bv-saltar', on: { click: () => terminar({ saltada: true }) } }, S.bienvenida.saltar)),
      h('div', { class: 'bv-puntos', role: 'img', 'aria-label': S.bienvenida.paso(paso + 1, total) }, S.bienvenida.pasos.map((_, i) => h('i', { class: i === paso ? 'on' : i < paso ? 'hecho' : '' }))),
      h('h2', {}, info.titulo), h('p', {}, info.texto),
      h('div', { class: 'bv-cuerpo' }, contenido()),
      h('div', { class: 'acciones' },
        paso ? h('button', { class: 'boton', id: 'bv-atras', on: { click: () => { paso--; dibujar(); } } }, S.bienvenida.atras) : '',
        h('button', { class: 'boton prim', id: 'bv-sig', on: { click: () => (ultimo ? terminar({}) : (paso++, dibujar())) } }, ultimo ? S.bienvenida.terminar : S.bienvenida.siguiente)));
    if (dibujada) tarjeta.style.animation = 'none'; // only the first card fades in; later steps swap in place
    dibujada = true;
    el.replaceChildren(tarjeta);
    (tarjeta.querySelector('#bv-sig')).focus();
  }

  const tecla = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); terminar({ saltada: true }); return; }
    // ← → move between the steps (→ never finishes: the last step has its own buttons)
    const campo = document.activeElement && document.activeElement.matches && document.activeElement.matches('input:not([type=checkbox]), select');
    if (!campo && ((e.key === 'ArrowRight' && paso < total - 1) || (e.key === 'ArrowLeft' && paso > 0))) {
      e.preventDefault(); e.stopPropagation(); paso += e.key === 'ArrowRight' ? 1 : -1; dibujar(); return;
    }
    if (e.key === 'Tab') { // keep the focus inside the card
      const f = [...el.querySelectorAll('button:not([disabled]), input, select')]; if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  };
  function abrir() {
    if (el) return;
    paso = 0; dibujada = false; el = h('div', { class: 'velo-dialogo velo-bienvenida' });
    document.body.append(el); addEventListener('keydown', tecla, true); dibujar();
  }
  // result: { saltada } (Skip / Esc: nothing is added), { consola } (the console picker opens next: no tour), {} (Done).
  function terminar(como = {}) {
    if (!el) return;
    const e = el; el = null; removeEventListener('keydown', tecla, true);
    e.classList.add('saliendo'); setTimeout(() => e.remove(), 140);
    alTerminar(como.saltada ? { widgets: [], tour: false, saltada: true } : { widgets: WIDGETS_INICIO.filter((w) => eleccion.widgets.has(w)), tour: eleccion.tour && !como.consola });
  }
  return { abrir, terminar, get abierta() { return !!el; } };
}
