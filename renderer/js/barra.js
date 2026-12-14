// Order bar, built as a palette: a glass capsule under the title bar. A chip says who the order goes to (with the color of that
// agent); with the bar focused a glass panel lists Agents (state and key per row) and Actions, and a footer names the keys.
// Arrows choose the target, Enter sends, Tab switches between one agent and all of them, Ctrl 1-9 picks an agent, Esc closes.
// "@" still filters consoles and teams by name: Enter sends the text to every mentioned console (a team mention = all its consoles),
// or to the chosen target, or to the focused console. With the panel closed (Esc), Up/Down walk the history; Alt Up/Down always do.
import { h, base, cadaSiVisible } from './dom.js';
import { icono } from './iconos.js';
import { ESTADOS } from './estados.js';
import { S } from './strings.js';
import { COLORES_EQUIPO } from './teams-core.js';
import { parsearOrden, mencionActiva, filtrarNombres, insertarMencion } from './menciones.js';
import { unirTexto } from './voz-core.js';
import { bolaAgente } from './color-agente.js';

const CLAVE = 'paddock-historial-ordenes';
const MAX_HIST = 50;

export function crearBarra({ consolas, equipos = () => [], externas = () => [], acciones = () => [] }) {
  let externasUi_enviar = null;
  let historial = [], pos = -1, borrador = '', sel = 0, opciones = [], reloj = 0;
  let modo = '', elegido = '', antesDeTodos = '';   // modo: '' closed | 'mencion' (typing @name) | 'paleta'; elegido: name of the target picked in the palette
  try { historial = JSON.parse(localStorage.getItem(CLAVE) || '[]').filter((x) => typeof x === 'string').slice(-MAX_HIST); } catch {}

  const campo = h('input', { class: 'orden-campo', type: 'text', placeholder: S.orden.placeholder, spellcheck: 'false', autocomplete: 'off', maxlength: '4000', 'aria-label': S.orden.aria, 'aria-autocomplete': 'list' });
  const lista = h('div', { class: 'menciones', role: 'listbox', hidden: true });
  const aviso = h('div', { class: 'aviso-barra', role: 'status', 'aria-live': 'polite', hidden: true });
  // Dictation (voz.js): wave while recording + microphone button at the right end of the pill
  const onda = h('span', { class: 'onda', 'aria-hidden': 'true' }, Array.from({ length: 9 }, () => h('i')));
  const microfono = h('button', { class: 'orden-mic', type: 'button', title: S.voz.boton, 'aria-label': S.voz.boton, 'aria-pressed': 'false' }, icono('microfono', 16));
  const noRobarFoco = (e) => e.preventDefault();
  const arroba = h('span', { class: 'orden-arroba', 'aria-hidden': 'true' }, '@');
  // Who the order goes to: the ball of the agent (its color) and its name. A click opens the list to pick another.
  const chip = h('button', { class: 'orden-chip', type: 'button', tabindex: '-1', hidden: true, title: S.orden.chipTitulo, on: { pointerdown: noRobarFoco, click: () => { campo.focus(); abrirPaleta(); } } });
  const botonEnviar = h('button', { class: 'orden-enviar', type: 'button', tabindex: '-1', title: S.orden.enviar, 'aria-label': S.orden.enviar, on: { pointerdown: noRobarFoco, click: () => enviar() } }, icono('enviar', 16));
  const pildora = h('div', { class: 'orden-pildora' }, arroba, chip, campo, onda, microfono, botonEnviar);
  // Shown while the console(s) the order goes to are asking you something: the text is their answer.
  const pista = h('div', { class: 'pista-respuesta', role: 'note', hidden: true }, S.orden.pistaRespuesta);
  // Everything that opens under the capsule (notice, reply hint, the panel) stacks in one column, so nothing lands on top of anything.
  const el = h('div', { class: 'barra-orden', id: 'barra-orden' }, pildora, h('div', { class: 'orden-bajo' }, aviso, pista, lista));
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
    if (!r.length && !destinos.length) { const e = destinoElegido(todos); if (e) r.push(...miembrosDe(e)); else if (consolas.enfocada) r.push(consolas.enfocada); }
    return r;
  }
  const miembrosDe = (d) => (d.tipo === 'externa' ? [d.x] : d.tipo === 'equipo' ? d.e.miembros : [d.c]);
  // The target picked in the palette, if it is still on the board.
  function destinoElegido(todos = destinosPosibles()) { const d = elegido ? todos.find((x) => x.nombre === elegido) : null; if (elegido && !d) elegido = ''; return d || null; }
  function pintarChip() {
    const obj = objetivoActual().filter((c) => c);
    chip.hidden = !obj.length; arroba.hidden = !!obj.length;
    if (!obj.length) return;
    const clave = obj.length === 1 ? `1:${obj[0].nombre}:${obj[0].color || ''}` : `n:${obj.length}:${elegido}`;
    if (chip.dataset.clave === clave) return;
    chip.dataset.clave = clave;
    chip.replaceChildren(...(obj.length === 1 ? [bolaAgente(obj[0].color), h('span', {}, obj[0].nombre)] : [icono('equipo', 12), h('span', {}, elegido && destinoElegido() ? elegido : S.orden.varios(obj.length))]));
  }
  const actualizarPista = () => { pista.hidden = !(campo.value.trim() && objetivoActual().some((c) => c.estado === 'necesita' && !c.fin)); pintarChip(); };

  // ---------- the panel: "@name" filter, or the palette (Agents / Actions) ----------
  const teclas = (...ks) => h('span', { class: 'mencion-teclas' }, ks.map((k) => h('kbd', {}, k)));
  const ICONO_ESTADO = { necesita: 'triangulo', listo: 'check', error: 'aspa', pausada: 'pausa' };
  const estadoFila = (estado, texto) => h('span', { class: 'mencion-estado' }, ICONO_ESTADO[estado] ? icono(ICONO_ESTADO[estado], 12) : '', texto);
  function filaDestino(d, i, tecla) {
    const on = { pointerdown: noRobarFoco, click: () => elegir(i) };
    const cls = 'mencion' + (i === sel ? ' sel' : '');
    const cola = [h('span', { class: 'hueco' }), tecla || ''];
    if (d.tipo === 'equipo') {
      return h('button', { class: cls + ' equipo-m', role: 'option', 'aria-selected': String(i === sel), tabindex: '-1', style: { '--eq': COLORES_EQUIPO[d.e.color % COLORES_EQUIPO.length][0] }, on },
        h('span', { class: 'ficha-eq' }, icono('equipo', 13)), h('b', {}, d.nombre), h('small', {}, S.orden.equipoDe(d.e.miembros.length)), h('span', { class: 'mencion-estado' }, S.orden.equipo), cola);
    }
    if (d.tipo === 'externa') {
      const x = d.x, ok = !!x.puedeOrdenes;
      return h('button', { class: cls + ' externa-m' + (ok ? '' : ' solo-lectura'), role: 'option', 'aria-selected': String(i === sel), 'data-estado': x.estado, tabindex: '-1', title: ok ? S.orden.externaOk : S.orden.sinPaddockRun(x.nombre), on },
        bolaAgente(x.color), h('b', {}, d.nombre), h('small', {}, x.tarea || (x.carpeta ? base(x.carpeta) : S.externas.titulo)), estadoFila(x.estado, ok ? (ESTADOS[x.estado] || S.externas.ordenes) : S.externas.soloLectura), cola);
    }
    const c = d.c;
    return h('button', { class: cls, role: 'option', 'aria-selected': String(i === sel), 'data-estado': c.estado, tabindex: '-1', on },
      bolaAgente(c.color), h('b', {}, c.nombre), h('small', {}, base(c.proyecto || c.cwd) || c.agente.nombre), c.rol ? h('small', { class: 'mencion-rol' }, c.rol) : '', estadoFila(c.estado, ESTADOS[c.estado]), cola);
  }
  function mostrar(m) { modo = m; lista.dataset.modo = m; lista.hidden = false; }
  function actualizarLista() {
    const m = mencionActiva(campo.value, campo.selectionStart ?? campo.value.length, nombres());
    if (!m) { if (modo === 'mencion' || (modo === '' && document.activeElement === campo && !cerradaAMano)) abrirPaleta(); else if (modo === 'paleta') pintarPaleta(); return; }
    cerradaAMano = false;
    const todas = destinosPosibles();
    const ok = new Set(filtrarNombres(todas.map((d) => d.nombre), m.consulta));
    opciones = todas.filter((d) => ok.has(d.nombre));
    if (!opciones.length) {   // say why nothing is listed instead of showing nothing
      lista.replaceChildren(h('div', { class: 'mencion-vacia', role: 'note' }, todas.length ? S.orden.ningunNombre(m.consulta) : S.orden.nadieAun));
      mostrar('mencion'); return;
    }
    sel = Math.max(0, Math.min(sel, opciones.length - 1));
    lista.replaceChildren(h('div', { class: 'titulo-sec' }, S.orden.grupoAgentes), ...opciones.map((d, i) => filaDestino(d, i, i === sel ? teclas('Enter') : '')),
      h('div', { class: 'orden-pie' }, h('kbd', {}, '↑'), h('kbd', {}, '↓'), h('span', {}, S.orden.pie.elegir), h('kbd', {}, 'Enter'), h('span', {}, S.orden.pie.mencionar), h('kbd', {}, 'Esc'), h('span', {}, S.orden.pie.cerrar)));
    mostrar('mencion');
  }
  // Palette: every agent with its state, then the actions; the highlighted agent is the target of the order.
  let cerradaAMano = false;   // Esc closed the panel: it stays closed until you ask for it again (click, ↓ or @)
  function pintarPaleta() {
    const todas = destinosPosibles(), obj = objetivoActual();
    const acc = acciones({ objetivo: obj, texto: campo.value.trim() }) || [];
    opciones = [...todas, ...acc.map((a) => ({ tipo: 'accion', a, nombre: a.txt }))];
    // the row of the current target is the selected one, unless the arrows are on an action
    const iObj = obj.length === 1 ? todas.findIndex((d) => d.tipo !== 'equipo' && miembrosDe(d)[0] === obj[0]) : elegido ? todas.findIndex((d) => d.nombre === elegido) : -1;
    if (!(opciones[sel] && opciones[sel].tipo === 'accion')) sel = iObj;
    sel = Math.max(-1, Math.min(sel, opciones.length - 1));
    const filas = todas.map((d, i) => filaDestino(d, i, i === sel ? teclas('Enter') : i < 9 ? teclas('Ctrl', String(i + 1)) : ''));
    const filasAcc = acc.map((a, k) => { const i = todas.length + k;
      return h('button', { class: 'mencion accion-m' + (i === sel ? ' sel' : ''), role: 'option', 'aria-selected': String(i === sel), tabindex: '-1', 'data-accion': a.id, on: { pointerdown: noRobarFoco, click: () => elegir(i) } },
        icono(a.ic || 'circulo', 16), h('span', { class: 'accion-txt' }, a.txt), h('span', { class: 'hueco' }), a.atajo ? teclas(...a.atajo.split(' ')) : ''); });
    lista.replaceChildren(
      h('div', { class: 'titulo-sec' }, S.orden.grupoAgentes), ...(filas.length ? filas : [h('div', { class: 'mencion-vacia', role: 'note' }, S.orden.nadieAun)]),
      ...(filasAcc.length ? [h('div', { class: 'titulo-sec' }, S.orden.grupoAcciones), ...filasAcc] : []),
      h('div', { class: 'orden-pie' }, h('kbd', {}, '↑'), h('kbd', {}, '↓'), h('span', {}, S.orden.pie.elegir), h('kbd', {}, 'Tab'), h('span', {}, S.orden.pie.destino), h('kbd', {}, 'Esc'), h('span', {}, S.orden.pie.cerrar)));
    mostrar('paleta');
  }
  function abrirPaleta() { cerradaAMano = false; if (modo !== 'paleta') sel = -1; pintarPaleta(); pintarChip(); }
  function cerrarLista() { lista.hidden = true; modo = ''; opciones = []; sel = 0; }
  function fijarDestino(d) { elegido = d ? d.nombre : ''; pintarChip(); actualizarPista(); }
  function elegir(i) {
    const d = opciones[i]; if (!d) return;
    if (d.tipo === 'accion') { cerrarLista(); cerradaAMano = true; try { const r = d.a.fn(); if (r && r.catch) r.catch((e) => console.error('order bar', e)); } catch (e) { console.error('order bar', e); } return; }
    if (modo === 'paleta') { sel = i; fijarDestino(d); pintarPaleta(); campo.focus(); return; }
    const r = insertarMencion(campo.value, campo.selectionStart ?? campo.value.length, d.nombre);
    campo.value = r.texto; campo.setSelectionRange(r.cursor, r.cursor);
    campo.focus(); sel = -1; pintarPaleta(); pintarChip();
  }
  // Tab: one agent ↔ all of them.
  function alternarTodos() {
    const todas = destinosPosibles(), all = todas.find((d) => d.nombre.toLowerCase() === TODOS);
    if (!all) return;
    if (elegido.toLowerCase() === TODOS) fijarDestino(todas.find((d) => d.nombre === antesDeTodos) || null);
    else { const o = objetivoActual(); antesDeTodos = elegido || (o.length === 1 ? o[0].nombre : ''); fijarDestino(all); }
    sel = -1; pintarPaleta();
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
    let porEquipo = destinos.some((n) => (todos.find((x) => x.nombre === n) || {}).tipo === 'equipo');
    if (!objetivo.length) {
      if (destinos.length) return mostrarAviso(S.orden.sinTexto, 'mal');
      const e = destinoElegido(todos);   // picked in the palette
      if (e) { for (const c of miembrosDe(e)) { if (e.tipo === 'consola') directas.add(c); objetivo.push(c); } porEquipo = e.tipo === 'equipo'; }
      else if (!consolas.enfocada) return mostrarAviso(S.orden.aQuien, 'mal');
      else objetivo.push(consolas.enfocada);
    }
    if (!texto) return mostrarAviso(S.orden.sinTexto, 'mal');
    // Outside agents (orders go through their paddock-run socket) are delivered apart from the consoles of Paddock.
    const esperaban = new Set(objetivo.filter((c) => c.estado === 'necesita' && !c.fin));   // they were asking something: this is the answer
    const res = await Promise.all(objetivo.map(async (c) => ({ c, r: c.puedeOrdenes !== undefined ? await externasEnviar(c, texto) : consolas.enviar(c, texto, { deEquipo: !directas.has(c) && porEquipo }) })));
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
      campo.value = ''; pos = -1; borrador = ''; if (document.activeElement === campo && !cerradaAMano) { sel = -1; pintarPaleta(); } else cerrarLista(); actualizarPista();
    }
  }

  campo.addEventListener('input', () => { if (modo !== 'paleta') sel = 0; pos = -1; actualizarLista(); actualizarPista(); });
  campo.addEventListener('focus', () => { actualizarPista(); if (!cerradaAMano) actualizarLista(); });
  cadaSiVisible(1000, () => { if (document.activeElement === campo) { actualizarPista(); if (modo === 'paleta') pintarPaleta(); } else pintarChip(); });   // a console may start asking, or change state, while you type
  campo.addEventListener('click', () => { cerradaAMano = false; actualizarLista(); });
  campo.addEventListener('blur', () => setTimeout(() => { if (document.activeElement === campo) return; cerrarLista(); cerradaAMano = false; pista.hidden = true; }, 120));
  const historia = (arriba) => {
    if (arriba) { if (!historial.length) return; if (pos === -1) { borrador = campo.value; pos = historial.length; } pos = Math.max(0, pos - 1); campo.value = historial[pos]; }
    else if (pos !== -1) { pos++; if (pos >= historial.length) { pos = -1; campo.value = borrador; } else campo.value = historial[pos]; }
    pintarChip();
  };
  campo.addEventListener('keydown', (e) => {
    e.stopPropagation(); // keys in the bar are not board shortcuts
    const abierta = !lista.hidden && opciones.length > 0;
    if (e.key === 'Escape') { e.preventDefault(); if (!lista.hidden) { cerrarLista(); cerradaAMano = true; } else salir(); return; }
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); historia(e.key === 'ArrowUp'); return; }
    if (modo === 'mencion' && abierta) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + opciones.length) % opciones.length; actualizarLista(); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); elegir(sel); return; }
    }
    if (modo === 'paleta') {
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && opciones.length) {
        e.preventDefault();
        sel = sel < 0 ? (e.key === 'ArrowDown' ? 0 : opciones.length - 1) : (sel + (e.key === 'ArrowDown' ? 1 : -1) + opciones.length) % opciones.length;
        const d = opciones[sel]; if (d.tipo !== 'accion') fijarDestino(d);
        pintarPaleta(); const f = lista.querySelector('.mencion.sel'); if (f) f.scrollIntoView({ block: 'nearest' });
        return;
      }
      if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); alternarTodos(); return; }
      if (e.ctrlKey && !e.altKey && !e.shiftKey && /^[1-9]$/.test(e.key)) { const d = destinosPosibles()[Number(e.key) - 1]; if (d) { e.preventDefault(); sel = -1; fijarDestino(d); pintarPaleta(); } return; }
      if (e.key === 'Enter' && opciones[sel] && opciones[sel].tipo === 'accion') { e.preventDefault(); elegir(sel); return; }
      // an action's own key (Ctrl R…) works while the palette is open
      if (e.ctrlKey && !e.altKey && e.key.length === 1) { const k = `Ctrl ${e.shiftKey ? 'Shift ' : ''}${e.key.toUpperCase()}`; const i = opciones.findIndex((o) => o.tipo === 'accion' && o.a.atajo === k && o.a.propio); if (i >= 0) { e.preventDefault(); elegir(i); return; } }
    }
    if (e.key === 'Enter') { e.preventDefault(); enviar(); return; }
    if (lista.hidden && e.key === 'ArrowDown' && pos === -1) { e.preventDefault(); abrirPaleta(); return; }
    if (lista.hidden && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); historia(e.key === 'ArrowUp'); }
  });
  function salir() { cerrarLista(); cerradaAMano = false; campo.blur(); document.body.focus(); }
  pintarChip();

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
    get modo() { return modo; }, get destino() { return objetivoActual().map((c) => c.nombre); }, refrescar: () => { pintarChip(); if (modo === 'paleta') pintarPaleta(); },
    // for tests
    escribir(t) { campo.focus(); campo.value = t; campo.setSelectionRange(t.length, t.length); campo.dispatchEvent(new Event('input')); },
    campo,
  };
}
