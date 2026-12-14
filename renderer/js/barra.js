// Order bar: pill at the bottom center. "@" opens the list of consoles and teams; Enter sends the text to every
// mentioned console (a team mention = all its consoles) or to the focused one when nothing is mentioned.
// Up/Down walk the history when the list is closed.
import { h, base, cadaSiVisible } from './dom.js';
import { icono, fichaAgente } from './iconos.js';
import { ESTADOS } from './estados.js';
import { S } from './strings.js';
import { COLORES_EQUIPO } from './teams-core.js';
import { parsearOrden, mencionActiva, filtrarNombres, insertarMencion } from './menciones.js';
import { unirTexto } from './voz-core.js';

const CLAVE = 'paddock-historial-ordenes';
const MAX_HIST = 50;

export function crearBarra({ consolas, equipos = () => [], externas = () => [] }) {
  let externasUi_enviar = null;
  let historial = [], pos = -1, borrador = '', sel = 0, opciones = [], reloj = 0;
  try { historial = JSON.parse(localStorage.getItem(CLAVE) || '[]').filter((x) => typeof x === 'string').slice(-MAX_HIST); } catch {}

  const campo = h('input', { class: 'orden-campo', type: 'text', placeholder: S.orden.placeholder, spellcheck: 'false', autocomplete: 'off', maxlength: '4000', 'aria-label': S.orden.aria, 'aria-autocomplete': 'list' });
  const lista = h('div', { class: 'menciones', role: 'listbox', hidden: true });
  const aviso = h('div', { class: 'aviso-barra', role: 'status', 'aria-live': 'polite', hidden: true });
  // Dictation (voz.js): wave while recording + microphone button at the right end of the pill
  const onda = h('span', { class: 'onda', 'aria-hidden': 'true' }, Array.from({ length: 9 }, () => h('i')));
  const microfono = h('button', { class: 'orden-mic', type: 'button', title: S.voz.boton, 'aria-label': S.voz.boton, 'aria-pressed': 'false' }, icono('microfono', 16));
  const pildora = h('div', { class: 'orden-pildora' }, h('span', { class: 'orden-arroba', 'aria-hidden': 'true' }, '@'), campo, onda, microfono);
  // Shown while the console(s) the order goes to are asking you something: the text is their answer.
  const pista = h('div', { class: 'pista-respuesta', role: 'note', hidden: true }, S.orden.pistaRespuesta);
  const el = h('div', { class: 'barra-orden', id: 'barra-orden' }, aviso, lista, pista, pildora);
  document.body.append(el);

  const nombres = () => [...consolas.ordenadas().map((c) => c.nombre), ...externas().map((x) => x.nombre), ...equipos().map((e) => e.nombre)];
  // Everything that can be mentioned: consoles first, then teams.
  // "@all": every console of Paddock and every outside agent that takes orders, as one team (one message to all of them).
  const TODOS = 'all';
  const destinosPosibles = () => {
    const l = [...consolas.ordenadas().map((c) => ({ tipo: 'consola', c, nombre: c.nombre })), ...externas().map((x) => ({ tipo: 'externa', x, nombre: x.nombre })), ...equipos().map((e) => ({ tipo: 'equipo', e, nombre: e.nombre }))];
    const miembros = [...consolas.ordenadas().filter((c) => !c.fin), ...externas().filter((x) => x.puedeOrdenes && !x.fin)];
    if (miembros.length >= 2 && !l.some((d) => d.nombre.toLowerCase() === TODOS)) l.push({ tipo: 'equipo', e: { nombre: TODOS, color: 0, miembros }, nombre: TODOS });
    return l;
  };

  // accion = { texto, fn }: a small button inside the notice (e.g. "Open Settings")
  function mostrarAviso(texto, tipo = '', ms = 2600, accion = null) {
    aviso.replaceChildren(texto, ...(accion ? [h('button', { class: 'aviso-accion', type: 'button', on: { click: () => { aviso.hidden = true; accion.fn(); } } }, accion.texto)] : []));
    aviso.className = 'aviso-barra ' + tipo; aviso.hidden = false;
    clearTimeout(reloj); reloj = setTimeout(() => { aviso.hidden = true; }, ms);
  }

  // Who would get what is typed now (same rule as enviar): mentioned consoles / teams / outside cards, else the focused console.
  function objetivoActual() {
    const todos = destinosPosibles();
    const { destinos } = parsearOrden(campo.value.trim(), todos.map((d) => d.nombre));
    const r = [];
    for (const n of destinos) {
      const d = todos.find((x) => x.nombre === n);
      if (!d) continue;
      for (const c of d.tipo === 'externa' ? [d.x] : d.tipo === 'equipo' ? d.e.miembros : [d.c]) if (!r.includes(c)) r.push(c);
    }
    if (!r.length && !destinos.length && consolas.enfocada) r.push(consolas.enfocada);
    return r;
  }
  const actualizarPista = () => { pista.hidden = !(campo.value.trim() && objetivoActual().some((c) => c.estado === 'necesita' && !c.fin)); };

  // ---------- @ list ----------
  function actualizarLista() {
    const m = mencionActiva(campo.value, campo.selectionStart ?? campo.value.length, nombres());
    if (!m) return cerrarLista();
    const todas = destinosPosibles();
    const ok = new Set(filtrarNombres(todas.map((d) => d.nombre), m.consulta));
    opciones = todas.filter((d) => ok.has(d.nombre));
    if (!opciones.length) {   // say why nothing is listed instead of showing nothing
      lista.replaceChildren(h('div', { class: 'mencion-vacia', role: 'note' }, todas.length ? S.orden.ningunNombre(m.consulta) : S.orden.nadieAun));
      lista.hidden = false; return;
    }
    sel = Math.min(sel, opciones.length - 1);
    lista.replaceChildren(...opciones.map((d, i) => {
      const on = { pointerdown: (e) => e.preventDefault(), click: () => elegir(i) };
      const cls = 'mencion' + (i === sel ? ' sel' : '');
      if (d.tipo === 'equipo') {
        return h('button', { class: cls + ' equipo-m', role: 'option', 'aria-selected': String(i === sel), tabindex: '-1', style: { '--eq': COLORES_EQUIPO[d.e.color % COLORES_EQUIPO.length][0] }, on },
          h('span', { class: 'ficha-eq' }, icono('equipo', 13)), h('b', {}, d.nombre), h('small', {}, S.orden.equipoDe(d.e.miembros.length)), h('span', { class: 'mencion-estado' }, S.orden.equipo));
      }
      if (d.tipo === 'externa') {
        const x = d.x, ok = !!x.puedeOrdenes;
        return h('button', { class: cls + ' externa-m' + (ok ? '' : ' solo-lectura'), role: 'option', 'aria-selected': String(i === sel), 'data-estado': x.estado, tabindex: '-1', title: ok ? S.orden.externaOk : S.orden.sinPaddockRun(x.nombre), on },
          fichaAgente(x.agente, 18), h('b', {}, d.nombre), h('small', {}, x.tarea || (x.carpeta ? `${S.externas.titulo} · ${base(x.carpeta)}` : S.externas.titulo)), h('span', { class: 'mencion-estado' }, h('i'), ok ? S.externas.ordenes : S.externas.soloLectura));
      }
      const c = d.c;
      return h('button', { class: cls, role: 'option', 'aria-selected': String(i === sel), 'data-estado': c.estado, tabindex: '-1', on },
        fichaAgente(c.agente, 18), h('b', {}, c.nombre), h('small', {}, c.agente.nombre + (c.rol ? ` · ${c.rol}` : '')), h('span', { class: 'mencion-estado' }, h('i'), ESTADOS[c.estado]));
    }));
    lista.hidden = false;
  }
  function cerrarLista() { lista.hidden = true; opciones = []; sel = 0; }
  function elegir(i) {
    const d = opciones[i]; if (!d) return;
    const r = insertarMencion(campo.value, campo.selectionStart ?? campo.value.length, d.nombre);
    campo.value = r.texto; campo.setSelectionRange(r.cursor, r.cursor);
    cerrarLista(); campo.focus();
  }

  // ---------- send ----------
  const externasEnviar = (x, texto) => (externasUi_enviar ? externasUi_enviar(x, texto) : Promise.resolve('rechazada'));
  async function enviar() {
    const crudo = campo.value.trim();
    if (!crudo) return;
    const todos = destinosPosibles();
    const { destinos, texto, desconocidas } = parsearOrden(crudo, todos.map((d) => d.nombre));
    if (desconocidas.length) return mostrarAviso(S.orden.desconocida(desconocidas[0]), 'mal');
    // A team mention expands into its consoles; the same console is never written twice.
    const objetivo = [], directas = new Set();   // directas: named one by one (not only through a team)
    for (const n of destinos) {
      const d = todos.find((x) => x.nombre === n);
      if (d.tipo === 'externa') { if (!objetivo.includes(d.x)) objetivo.push(d.x); continue; }
      for (const c of d.tipo === 'equipo' ? d.e.miembros : [d.c]) { if (d.tipo !== 'equipo') directas.add(c); if (!objetivo.includes(c)) objetivo.push(c); }
    }
    if (!objetivo.length) {
      if (destinos.length) return mostrarAviso(S.orden.sinTexto, 'mal');
      if (!consolas.enfocada) return mostrarAviso(S.orden.aQuien, 'mal');
      objetivo.push(consolas.enfocada);
    }
    if (!texto) return mostrarAviso(S.orden.sinTexto, 'mal');
    // Outside agents (orders go through their paddock-run socket) are delivered apart from the consoles of Paddock.
    const esperaban = new Set(objetivo.filter((c) => c.estado === 'necesita' && !c.fin));   // they were asking something: this is the answer
    const res = await Promise.all(objetivo.map(async (c) => ({ c, r: c.puedeOrdenes !== undefined ? await externasEnviar(c, texto) : consolas.enviar(c, texto, { deEquipo: !directas.has(c) && destinos.some((n) => (todos.find((x) => x.nombre === n) || {}).tipo === 'equipo') }) })));
    const solo = res.filter((x) => x.r === 'sin paddock-run');
    const resp = res.filter((x) => x.r === 'enviada' && esperaban.has(x.c)), ok = res.filter((x) => x.r === 'enviada' && !esperaban.has(x.c)), cola = res.filter((x) => x.r === 'en cola'), mal = res.filter((x) => x.r === 'rechazada');
    const nombresDe = (l) => l.map((x) => x.c.nombre).join(', ');
    const partes = [];
    if (resp.length) partes.push(S.orden.respondida(nombresDe(resp)));
    if (ok.length) partes.push(S.orden.enviada(nombresDe(ok)));
    if (cola.length) partes.push(S.orden.enCola(nombresDe(cola), cola.length));
    if (mal.length) partes.push(S.orden.detenida(nombresDe(mal), mal.length));
    if (solo.length) partes.push(S.orden.sinPaddockRun(nombresDe(solo)));
    mostrarAviso(partes.join(' · '), (mal.length || solo.length) && !ok.length && !resp.length && !cola.length ? 'mal' : '', solo.length ? 5000 : 2600);
    if (ok.length || resp.length || cola.length) {
      if (historial[historial.length - 1] !== crudo) historial.push(crudo);
      historial = historial.slice(-MAX_HIST);
      try { localStorage.setItem(CLAVE, JSON.stringify(historial)); } catch {}
      campo.value = ''; pos = -1; borrador = ''; cerrarLista(); actualizarPista();
    }
  }

  campo.addEventListener('input', () => { sel = 0; pos = -1; actualizarLista(); actualizarPista(); });
  campo.addEventListener('focus', actualizarPista);
  cadaSiVisible(1000, () => { if (document.activeElement === campo) actualizarPista(); });   // a console may start asking while you type
  campo.addEventListener('click', actualizarLista);
  campo.addEventListener('blur', () => setTimeout(() => { cerrarLista(); pista.hidden = true; }, 120));
  campo.addEventListener('keydown', (e) => {
    e.stopPropagation(); // keys in the bar are not board shortcuts
    const abierta = !lista.hidden && opciones.length > 0;
    if (e.key === 'Escape') { e.preventDefault(); if (!lista.hidden) cerrarLista(); else salir(); return; }
    if (abierta && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + opciones.length) % opciones.length; actualizarLista(); return;
    }
    if (abierta && (e.key === 'Enter' || e.key === 'Tab')) { e.preventDefault(); elegir(sel); return; }
    if (e.key === 'Enter') { e.preventDefault(); enviar(); return; }
    if (e.key === 'ArrowUp' && historial.length) {
      e.preventDefault();
      if (pos === -1) { borrador = campo.value; pos = historial.length; }
      pos = Math.max(0, pos - 1); campo.value = historial[pos]; return;
    }
    if (e.key === 'ArrowDown' && pos !== -1) {
      e.preventDefault(); pos++;
      if (pos >= historial.length) { pos = -1; campo.value = borrador; } else campo.value = historial[pos];
    }
  });
  function salir() { cerrarLista(); campo.blur(); document.body.focus(); }

  return {
    enfocar() { campo.focus(); campo.select(); },
    get enfocada() { return document.activeElement === campo; },
    mostrarAviso, pista, actualizarPista, enlazarExternas(fn) { externasUi_enviar = fn; },
    // Dictated text: appended to what is in the bar, focus on the bar, NOT sent.
    ponerTexto(t) {
      campo.value = unirTexto(campo.value, t); campo.focus();
      campo.setSelectionRange(campo.value.length, campo.value.length); campo.dispatchEvent(new Event('input'));
    },
    vozUi: { pildora, onda, boton: microfono },
    // for tests
    escribir(t) { campo.focus(); campo.value = t; campo.setSelectionRange(t.length, t.length); campo.dispatchEvent(new Event('input')); },
    campo,
  };
}
