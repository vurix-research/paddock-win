// Small picker to create a console: choose an agent (from Settings) and a working folder (recent or from a dialog).
// Two panels from two rail buttons: modo 'terminal' (Shell, Claude Code, Codex, Gemini) and modo 'agentes' (every other AI the
// person added, plus "Add agent…" with the catalog). Without a modo (Group, layouts) every agent is listed, in both sections.
// A click on an agent opens the console. Keyboard: ↑ ↓ to move, Enter to open, Esc to close.
import { h, corta, base } from './dom.js';
import { icono, fichaAgente } from './iconos.js';
import { S } from './strings.js';

const CLAVE_ULTIMO = 'paddock-ultimo-agente';
// How to install the agents that come ready (by command). Others get a generic tip and a link to Settings › Agents.
const MUCHOS_CAT = 8;   // more catalog entries than this → search field on top
export const INSTALAR = Object.freeze({ claude: 'npm i -g @anthropic-ai/claude-code', codex: 'npm i -g @openai/codex', gemini: 'npm i -g @google/gemini-cli' });

// defecto(): default folder of the active workspace. abrir(ancla, { titulo, alElegir }) lets other features (presets) reuse the picker.
// The built-in command-line tools, in the "Terminal" section and in this order; any other agent goes under "Agents".
const TERMINAL = ['shell', 'claude', 'codex', 'gemini'];

export function crearSelector({ agentes, ajustes, home, alCrear, defecto = () => '', perfiles = () => [], alAgregarAgente = () => {}, catalogo = null, agregarCatalogo = null, alEditarAgente = () => {}, recargarAgentes = null, copiar = () => {} }) {
  let el = null, carpeta = '', sel = 0, filas = [], destino = alCrear, orquestador = false, dentro = false, cuantas = 3, memoria = false;
  let abierta = '', vigia = 0, contAgentes = null, filaDentroEl = null, modo = '';
  let worktree = false, campoRama = null, ayudaRama = null;   // "New worktree": its own branch and folder (campoRama: the branch name, '' = automatic)
  let contCatalogo = null, cat = null, catAbierta = '', vigiaCat = 0, buscaCat = null;   // "Add agent…": the catalog (Copilot, Aider…) opens under it; buscaCat: its search field   // abierta: id of the not-installed agent whose install tip is open

  function cerrar() {
    if (!el) return;
    const e = el; el = null;
    clearInterval(vigia); vigia = 0; abierta = ''; clearInterval(vigiaCat); vigiaCat = 0; cat = null; catAbierta = '';
    e.classList.add('saliendo'); setTimeout(() => e.remove(), 140);
    removeEventListener('pointerdown', afuera, true); removeEventListener('keydown', tecla, true);
  }
  const afuera = (e) => { if (el && !el.contains(e.target) && !e.target.closest('[data-abre-selector]')) cerrar(); };
  function tecla(e) {
    if (!el) return;
    if (e.key !== 'Escape' && document.activeElement && document.activeElement.closest('.wt-rama')) return;   // typing a branch name
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); mover(e.key === 'ArrowDown' ? 1 : -1); }
    else if (e.key === 'Enter' && filas[sel] && document.activeElement && !document.activeElement.closest('.carpetas, .orq-opcion, .instalar, .agregar-agente, .catalogo')) { e.preventDefault(); elegir(filas[sel].ag, filas[sel].perfil); }
  }
  function mover(d) {
    const libres = filas.filter((f) => f.ag.instalado);
    if (!libres.length) return;
    let i = libres.indexOf(filas[sel]); i = (i + d + libres.length) % libres.length;
    sel = filas.indexOf(libres[i]); marcar(); filas[sel].el.focus();
  }
  function marcar() {
    filas.forEach((f, i) => f.el.classList.toggle('sel', i === sel));
    // "Inside Paddock" only matters for Claude Code (other agents always open on the board): greyed out for them.
    if (filaDentroEl) { const solo = !!(filas[sel] && filas[sel].ag.id !== 'claude'); filaDentroEl.classList.toggle('deshabilitada', solo); filaDentroEl.setAttribute('aria-disabled', String(solo));
      filaDentroEl.querySelector('small').textContent = solo ? S.selector.dentroOtro : S.selector.dentroAyuda; }
    sugerirRama();
  }
  // The automatic branch name for the chosen agent and folder, as the placeholder (main makes it free: "claude-code-2"…).
  async function sugerirRama() {
    if (!worktree || !campoRama || !filas[sel]) return;
    const pedido = `${carpeta}\0${filas[sel].ag.nombre}`;
    campoRama.dataset.pedido = pedido;
    const r = await window.paddock.worktree.sugerir(carpeta, filas[sel].ag.nombre).catch(() => null);
    if (!campoRama || campoRama.dataset.pedido !== pedido) return;
    campoRama.placeholder = r && r.ok ? S.selector.ramaPh(r.rama) : S.selector.noRepo;
    ayudaRama.textContent = r && r.ok ? S.selector.ramaAyuda : S.selector.noRepoAyuda;
  }
  function elegir(ag, perfil = '') {
    if (!ag.instalado) { alternarInstalar(ag); return; }
    try { localStorage.setItem(CLAVE_ULTIMO, ag.id); } catch {}
    const rama = worktree && campoRama ? campoRama.value.trim() : '';
    cerrar(); destino(ag, carpeta, { orquestador, perfil, dentro, cantidad: cuantas, memoria, worktree, rama });
  }
  // Not installed: a tip under the row (the install command with Copy, or where to fix the command). While it is open the PATH is
  // checked every few seconds, so the agent lights up by itself once it is installed.
  function alternarInstalar(ag) {
    abierta = abierta === ag.id ? '' : ag.id;
    clearInterval(vigia); vigia = 0;
    if (abierta && recargarAgentes) vigia = setInterval(async () => {
      if (!el) return;
      const l = await recargarAgentes().catch(() => null);
      const a = l && l.find((x) => x.id === abierta);
      if (a && a.instalado) { clearInterval(vigia); vigia = 0; const id = abierta; abierta = ''; armarFilas(); const i = filas.findIndex((f) => f.ag.id === id); if (i >= 0) { sel = i; marcar(); filas[i].el.focus(); } }
    }, 3000);
    armarFilas();
    const f = filas.find((x) => x.ag.id === ag.id); if (f) f.el.focus();
  }
  function tipInstalar(ag) {
    const cmd = INSTALAR[ag.comando];
    const copiado = h('small', { class: 'ok', hidden: true }, S.selector.copiado);
    return h('div', { class: 'instalar', role: 'note' },
      cmd ? [h('small', {}, S.selector.instalarCon),
        h('div', { class: 'instalar-cmd' }, h('code', {}, cmd), h('button', { class: 'boton chico', type: 'button', on: { click: () => { copiar(cmd); copiado.hidden = false; } } }, S.selector.copiar), copiado)]
        : h('small', {}, S.selector.instalarOtro(ag.comando)),
      h('small', { class: 'ayuda' }, S.selector.seEnciende),
      h('button', { class: 'boton chico fantasma', type: 'button', on: { click: () => { cerrar(); alEditarAgente(ag.id); } } }, S.selector.editarAgente));
  }

  // ---- Catalog: known agents not added yet. Installed → one click adds it and selects it. Not installed → how to install it
  // (command with Copy, official page); while that tip is open the PATH is checked every few seconds and the row lights up by itself.
  // auto: opened by itself (Agent panel with no agents yet); then never jumps to the form when nothing is left to add.
  async function alternarCatalogo(auto = false) {
    if (cat) { cat = null; catAbierta = ''; clearInterval(vigiaCat); vigiaCat = 0; pintarCatalogo(); return; }
    cat = catalogo ? await catalogo().catch(() => []) : [];
    if (!el) return;
    if (!cat.some((c) => !c.agregado)) { cat = null; if (!auto) { cerrar(); alAgregarAgente(); } return; }   // nothing left to add: straight to the form
    buscaCat = h('input', { class: 'cat-buscar', type: 'search', placeholder: S.selector.catBuscar, 'aria-label': S.selector.catBuscar, spellcheck: 'false', autocomplete: 'off',
      on: { input: () => pintarCatalogo() } });
    pintarCatalogo();
    if (cat.filter((c) => !c.agregado).length > MUCHOS_CAT) buscaCat.focus();
  }
  async function agregarDeCatalogo(c) {
    const l = agregarCatalogo ? await agregarCatalogo(c.id).catch(() => null) : null;
    if (!el || !l) return;
    cat = null; catAbierta = ''; clearInterval(vigiaCat); vigiaCat = 0; pintarCatalogo();
    sel = -1; armarFilas();
    const i = filas.findIndex((f) => f.ag.id === c.id && !f.perfil); if (i >= 0) { sel = i; marcar(); filas[i].el.focus(); }
  }
  function alternarTipCat(c) {
    catAbierta = catAbierta === c.id ? '' : c.id;
    clearInterval(vigiaCat); vigiaCat = 0;
    if (catAbierta && catalogo) vigiaCat = setInterval(async () => {
      if (!el || !cat) return;
      const l = await catalogo().catch(() => null);
      const a = l && l.find((x) => x.id === catAbierta);
      if (a && a.instalado) { clearInterval(vigiaCat); vigiaCat = 0; cat = l; catAbierta = ''; pintarCatalogo(); }
    }, 3000);
    pintarCatalogo();
  }
  function pintarCatalogo() {
    if (!contCatalogo) return;
    if (!cat) { contCatalogo.replaceChildren(); contCatalogo.hidden = true; if (el) colocar(); return; }
    const copiado = h('small', { class: 'ok', hidden: true }, S.selector.copiado);
    // Installed ones first (one click adds them); with many entries, a search field filters by name or command.
    const quedan = cat.filter((c) => !c.agregado).sort((a, b) => Number(!!b.instalado) - Number(!!a.instalado));
    const conBusca = !!buscaCat && quedan.length > MUCHOS_CAT;
    const q = conBusca ? buscaCat.value.trim().toLowerCase() : '';
    const vistos = q ? quedan.filter((c) => c.nombre.toLowerCase().includes(q) || c.comando.toLowerCase().includes(q) || c.id === catAbierta) : quedan;
    const filasCat = vistos.flatMap((c) => {
      const f = h('button', { class: 'fila agente' + (c.instalado ? '' : ' apagada') + (catAbierta === c.id ? ' abierta' : ''), type: 'button', title: c.comando,
        ...(c.instalado ? {} : { 'aria-expanded': String(catAbierta === c.id) }), on: { click: () => (c.instalado ? agregarDeCatalogo(c) : alternarTipCat(c)) } },
        fichaAgente(c, 22), h('span', { class: 'txt' }, h('b', {}, c.nombre), h('small', {}, c.instalado ? S.selector.catInstalado(c.comando) : S.selector.noInstalado)),
        h('span', { class: 'como-instalar' }, c.instalado ? S.selector.catAgregar : S.selector.comoInstalar));
      if (catAbierta !== c.id) return [f];
      return [f, h('div', { class: 'instalar', role: 'note' }, h('small', {}, S.selector.instalarCon),
        h('div', { class: 'instalar-cmd' }, h('code', {}, c.instalar), h('button', { class: 'boton chico', type: 'button', on: { click: () => { copiar(c.instalar); copiado.hidden = false; } } }, S.selector.copiar), copiado),
        h('small', { class: 'ayuda' }, S.selector.catSeEnciende, ' ', h('a', { href: c.web, target: '_blank', rel: 'noopener' }, S.selector.catWeb(c.nombre))))];
    });
    const enfocada = conBusca && document.activeElement === buscaCat;
    contCatalogo.hidden = false;
    contCatalogo.replaceChildren(conBusca ? buscaCat : '',
      h('div', { class: 'cat-lista' }, ...filasCat, vistos.length ? '' : h('small', { class: 'cat-nota' }, S.selector.catSinResultados)),
      h('button', { class: 'fila agente propio', type: 'button', on: { click: () => { cerrar(); alAgregarAgente(); } } }, icono('prompt', 14), h('span', { class: 'txt' }, h('b', {}, S.selector.catPropio), h('small', {}, S.selector.catPropioAyuda))),
      h('small', { class: 'cat-nota' }, S.selector.catNota));
    if (enfocada) buscaCat.focus();
    if (el) colocar();
  }

  function armarCarpetas(cont) {
    const aj = ajustes();
    const opciones = [...new Set([carpeta, ...aj.recientes, aj.carpeta, home].filter(Boolean))].slice(0, 5);
    cont.replaceChildren(...opciones.map((c) => h('button', {
      class: 'fila carpeta' + (c === carpeta ? ' activa' : ''), title: c,
      on: { click: () => { carpeta = c; armarCarpetas(cont); sugerirRama(); } },
    }, icono('carpeta', 14), h('span', { class: 'txt' }, h('b', {}, c === home ? S.selector.casa : base(c) || '/'), h('small', {}, corta(c, home))), c === carpeta ? icono('check', 14, 'ok') : '')),
    h('button', { class: 'fila carpeta otra', on: { click: async () => {
      const c = await window.paddock.elegirCarpeta(S.selector.dialogoCarpeta); if (c) { carpeta = c; } armarCarpetas(cont); sugerirRama(); if (filas[sel]) filas[sel].el.focus();
    } } }, icono('mas', 14), h('span', { class: 'txt' }, h('b', {}, S.selector.otraCarpeta))));
  }

  // "Give memory": this console starts with the Global memory and its folder's memory (starts as the setting says).
  function filaMemoria() {
    const f = h('button', { class: 'fila orq-opcion memoria-opcion' + (memoria ? ' on' : ''), role: 'switch', 'aria-checked': String(memoria), on: { click: () => { memoria = !memoria; f.setAttribute('aria-checked', String(memoria)); f.classList.toggle('on', memoria); } } },
      icono('cerebro', 14), h('span', { class: 'txt' }, h('b', {}, S.selector.memoria), h('small', {}, S.selector.memoriaAyuda)), h('span', { class: 'interruptor' }, h('i')));
    return f;
  }

  // "New worktree" switch: git worktree add -b <branch> in a folder next to the repo; the console opens there. A single console gets an
  // editable branch name; a group ("Each in its own worktree") gets one automatic name per terminal.
  function filaWorktree(grupo) {
    let bloque = null;
    const f = h('button', { class: 'fila orq-opcion wt-opcion', role: 'switch', 'aria-checked': 'false', on: { click: () => {
      worktree = !worktree; f.setAttribute('aria-checked', String(worktree)); f.classList.toggle('on', worktree);
      if (bloque) { bloque.hidden = !worktree; if (worktree) { sugerirRama(); campoRama.focus(); } colocar(); }
    } } }, icono('rama', 14), h('span', { class: 'txt' }, h('b', {}, grupo ? S.selector.worktreeGrupo : S.selector.worktree), h('small', {}, grupo ? S.selector.worktreeGrupoAyuda : S.selector.worktreeAyuda)), h('span', { class: 'interruptor' }, h('i')));
    if (grupo) { campoRama = null; return f; }
    campoRama = h('input', { class: 'campo-t4', maxlength: '100', spellcheck: 'false', 'aria-label': S.selector.rama });
    campoRama.addEventListener('keydown', (e) => { if (e.key === 'Enter' && filas[sel]) { e.preventDefault(); elegir(filas[sel].ag, filas[sel].perfil); } });
    ayudaRama = h('small', { class: 'ayuda' }, S.selector.ramaAyuda);
    bloque = h('label', { class: 'wt-rama', hidden: true }, h('span', {}, S.selector.rama), campoRama, ayudaRama);
    return [f, bloque];
  }

  // "Orchestrator" switch: the next console is created as an orchestrator (briefed on the paddock commands).
  function filaOrq() {
    const f = h('button', { class: 'fila orq-opcion', role: 'switch', 'aria-checked': 'false', on: { click: () => { orquestador = !orquestador; f.setAttribute('aria-checked', String(orquestador)); f.classList.toggle('on', orquestador); } } },
      icono('conectar', 14), h('span', { class: 'txt' }, h('b', {}, S.orq.selectorFila), h('small', {}, S.orq.selectorAyuda)), h('span', { class: 'interruptor' }, h('i')));
    return f;
  }

  // "Inside Paddock" switch: Claude Code opens as a console in the board instead of a real terminal (starts as the setting says).
  function filaDentro() {
    const f = h('button', { class: 'fila orq-opcion dentro-opcion' + (dentro ? ' on' : ''), role: 'switch', 'aria-checked': String(dentro), on: { click: () => { if (f.classList.contains('deshabilitada')) return; dentro = !dentro; f.setAttribute('aria-checked', String(dentro)); f.classList.toggle('on', dentro); } } },
      icono('prompt', 14), h('span', { class: 'txt' }, h('b', {}, S.selector.dentro), h('small', {}, S.selector.dentroAyuda)), h('span', { class: 'interruptor' }, h('i')));
    return f;
  }

  // Count row for "New group": [-] 3 [+] (2 to 8).
  function filaCantidad() {
    const num = h('b', { class: 'cant-n', 'aria-live': 'polite' }, String(cuantas));
    const cambiar = (d) => { cuantas = Math.max(2, Math.min(8, cuantas + d)); num.textContent = String(cuantas); };
    return h('div', { class: 'fila-cantidad' }, h('span', { class: 'txt' }, S.selector.cantidad),
      h('button', { class: 'boton chico', type: 'button', title: S.selector.menos, 'aria-label': S.selector.menos, on: { click: () => cambiar(-1) } }, '−'), num,
      h('button', { class: 'boton chico', type: 'button', title: S.selector.mas, 'aria-label': S.selector.mas, on: { click: () => cambiar(1) } }, '+'));
  }

  // Each agent row, followed by one row per profile of that agent ("Claude Code · Profile: Work"); the install tip under a not-installed one.
  function armarFilas(ultimo) {
    if (ultimo === undefined) { try { ultimo = localStorage.getItem(CLAVE_ULTIMO); } catch {} }
    const elegida = filas[sel] ? filas[sel].ag.id : '';
    // Two sections: "Terminal" (the built-in command lines: Shell, Claude Code, Codex, Gemini) and "Agents" (every other AI the person added).
    const todos = agentes(), base = (ag) => TERMINAL.includes(ag.id);
    const orden = [...(modo === 'agentes' ? [] : TERMINAL.map((id) => todos.find((a) => a.id === id)).filter(Boolean)), ...(modo === 'terminal' ? [] : todos.filter((a) => !base(a)))];
    filas = orden.flatMap((ag) => [null, ...(ag.instalado ? perfiles().filter((p) => p.agente === ag.id) : [])].map((p) => {
      const f = h('button', { class: 'fila agente' + (p ? ' con-perfil' : '') + (ag.instalado ? '' : ' apagada') + (abierta === ag.id && !p ? ' abierta' : ''), title: ag.instalado ? `${ag.comando} ${ag.args.join(' ')}`.trim() : S.selector.noEnPath(ag.comando),
        ...(ag.instalado ? {} : { 'aria-expanded': String(abierta === ag.id) }) },
        fichaAgente(ag, 22), h('span', { class: 'txt' }, h('b', {}, ag.nombre),
          p ? h('small', { class: 'perfil-fila' }, h('i', { style: { '--c': p.color } }), S.perfiles.filaSelector(p.nombre))
            : h('small', {}, ag.instalado ? ag.comando.replace(/^\$SHELL$/, S.selector.shellDeInicio) : S.selector.noInstalado)),
        !p && ag.id === ultimo && ag.instalado ? icono('check', 14, 'ok') : !ag.instalado ? h('span', { class: 'como-instalar' }, S.selector.comoInstalar) : '');
      const fila = { ag, perfil: p ? p.id : '', el: f };
      f.addEventListener('click', () => elegir(ag, fila.perfil));
      f.addEventListener('pointerenter', () => { if (ag.instalado) { sel = filas.indexOf(fila); marcar(); } });
      return fila;
    }));
    if (elegida) { const i = filas.findIndex((f) => f.ag.id === elegida && f.ag.instalado); if (i >= 0) sel = i; }
    const pintar = (lista) => lista.flatMap((f) => [f.el, !f.perfil && abierta === f.ag.id && !f.ag.instalado ? tipInstalar(f.ag) : '']).filter(Boolean);
    const deTerminal = filas.filter((f) => base(f.ag)), deAgentes = filas.filter((f) => !base(f.ag));
    // Each panel shows only its own rows (its title already names them); the shared list keeps both section titles.
    if (contAgentes) contAgentes.replaceChildren(...(modo === 'terminal' ? pintar(deTerminal)
      : modo === 'agentes' ? [...pintar(deAgentes), deAgentes.length ? '' : h('small', { class: 'sel-vacio' }, S.selector.agentesVacio)]
      : [h('div', { class: 'titulo-sec sel-grupo' }, S.selector.secTerminal), ...pintar(deTerminal),
        h('div', { class: 'titulo-sec sel-grupo' }, S.selector.secAgentes), ...pintar(deAgentes),
        deAgentes.length ? '' : h('small', { class: 'sel-vacio' }, S.selector.secAgentesVacio)]));
    if (el) { marcar(); colocar(); }
  }

  // Position: to the right of the rail, or below the button in the top bar; never outside the window (if it does not fit, it scrolls inside).
  let anclaActual = null;
  function colocar() {
    if (!el || !anclaActual) return;
    const r = anclaActual.getBoundingClientRect(), w = el.offsetWidth, hh = Math.min(el.scrollHeight, innerHeight - 24);
    let x, y;
    if (anclaActual.closest('.riel.der')) { x = r.left - w - 10; y = r.top - 12; }
    else if (anclaActual.closest('.riel')) { x = r.right + 10; y = r.top - 12; }
    else { x = Math.min(innerWidth - w - 12, Math.max(12, r.left + r.width / 2 - w / 2)); y = r.bottom + 8; }
    y = Math.max(12, Math.min(innerHeight - hh - 12, y));
    el.style.left = x + 'px'; el.style.top = y + 'px';
  }

  // ancla: the element that opened it (the picker appears next to it). op.modo: 'terminal' | 'agentes' | '' (all agents).
  // The same button again closes it; another button switches to its own panel.
  function abrir(ancla, op = {}) {
    if (el) { const mismo = anclaActual === ancla; cerrar(); if (mismo) return; }
    const aj = ajustes();
    modo = op.alElegir ? '' : op.modo || '';
    const T = modo === 'terminal' ? { titulo: S.selector.tituloTerminal, explica: S.selector.explicaTerminal }
      : modo === 'agentes' ? { titulo: S.selector.tituloAgente, explica: S.selector.explicaAgente } : { titulo: S.selector.titulo, explica: S.selector.explica };
    const titulo = op.titulo || T.titulo, conCatalogo = !op.alElegir && modo !== 'terminal';
    destino = op.alElegir || alCrear; worktree = false; campoRama = null; ayudaRama = null; contCatalogo = null; cat = null; catAbierta = ''; orquestador = false; dentro = aj.abrirAgentes === 'dentro'; memoria = !!aj.memoriaAuto; abierta = ''; filaDentroEl = null;
    carpeta = defecto() || aj.recientes[0] || aj.carpeta || home;
    let ultimo = null; try { ultimo = localStorage.getItem(CLAVE_ULTIMO); } catch {}
    contAgentes = h('div', { class: 'agentes' });
    sel = -1; armarFilas(ultimo);
    sel = Math.max(0, filas.findIndex((f) => f.ag.id === ultimo && f.ag.instalado));
    if (!filas[sel] || !filas[sel].ag.instalado) sel = Math.max(0, filas.findIndex((f) => f.ag.instalado));
    const carpetas = h('div', { class: 'carpetas' });
    armarCarpetas(carpetas);
    el = h('div', { class: 'flotante selector' + (modo ? ' sel-' + modo : ''), role: 'dialog', 'aria-label': titulo },
      h('div', { class: 'titulo-sec' }, titulo),
      h('p', { class: 'sel-explica' }, op.explica || T.explica),
      op.cantidad ? filaCantidad() : '',
      contAgentes,
      conCatalogo ? h('button', { class: 'fila agregar-agente', type: 'button', on: { click: () => alternarCatalogo() } }, icono('mas', 14), h('span', { class: 'txt' }, h('b', {}, S.selector.agregarAgente), h('small', {}, S.selector.agregarAyuda))) : '',
      conCatalogo ? (contCatalogo = h('div', { class: 'catalogo', hidden: true })) : '',
      h('div', { class: 'titulo-sec' }, S.selector.carpeta),
      h('p', { class: 'sel-explica' }, S.selector.carpetaExplica),
      carpetas,
      op.sinOrquestador && op.alElegir ? '' : h('div', { class: 'titulo-sec' }, S.selector.opciones),
      op.sinOrquestador ? '' : filaOrq(),
      op.alElegir && !op.cantidad ? '' : filaWorktree(!!op.cantidad),
      op.alElegir || !aj.boveda ? '' : filaMemoria(),
      op.alElegir || modo === 'agentes' ? '' : (filaDentroEl = filaDentro()),   // only Claude Code can open outside: not in the Agent panel
      h('div', { class: 'pie' }, h('kbd', {}, '↑'), h('kbd', {}, '↓'), S.selector.elegir, h('kbd', {}, 'Enter'), S.selector.abrir, h('kbd', {}, 'Esc'), S.selector.cerrar));
    document.body.append(el);
    anclaActual = ancla; colocar();
    marcar();
    if (filas[sel]) filas[sel].el.focus();
    addEventListener('pointerdown', afuera, true); addEventListener('keydown', tecla, true);
    if (modo === 'agentes' && !filas.length && catalogo) alternarCatalogo(true);   // no agents added yet: the catalog is shown open
  }
  return { abrir, cerrar, get abierto() { return !!el; }, get modo() { return el ? modo : ''; } };
}
