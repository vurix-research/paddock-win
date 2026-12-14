// The board consoles: windows with a header (icon, name, role, state, buttons) that move, resize from the corner and
// each have a cable to the cloud. Every console belongs to a workspace (c.espacio); the ones of hidden workspaces
// keep running (the PTY is never cut) and are only made invisible. A console may belong to a team (c.equipo).
import { h, base, corta, NS } from './dom.js';
import { S } from './strings.js';
import { icono, fichaAgente } from './iconos.js';
import { crearTerminal } from './terminal.js';
import { cajaAgrupada, claveProyecto } from './grupos.js';
import { lugarLibre, cableNube, nombreLibre, vecinaEn, TAM, MIN, solapan } from './geometria.js';
import { ESTADOS, SILENCIO_MS, estadoPorSalida, estadoAlSalir, estadoPorHook, proximaQueNecesita } from './estados.js';
import { crearCola, decidirEntrega, respuestaPara, textoCola, prepararOrden, entregables } from './cola.js';
import { ultimasLineas } from './paddock-api.js';
import { detectarLimite, sinAnsi, horaCorta } from './plan-core.js';
import { darColor, soltarColor, colorCable, bolaAgente } from './color-agente.js';

const FOCO_ARRIBA = 50; // focus mode: the console starts under the top bar
const ZONA = { izq: 92, arriba: 58, der: 16, abajo: 84 }; // space taken by the rail, the top bar and the order bar

export function crearConsolas({ mundo, cables, tablero, ajustes, agentes, home, confirmar, alCambiar, alGuardar, alPegar, avisar,
  espacioActivo = () => 1, irAEspacio = () => {}, alCaja = () => {}, alMarcar = () => {}, reservados = () => [],
  alEstado = () => {}, alDatos = () => {}, alSeleccion = () => {}, alMenu = () => {}, alConectar = () => {}, alCerrada = () => {},
  perfiles = () => [], alAviso = () => {}, alGit = () => {}, alCreada = () => {}, alFoco = () => {}, cajasExtra = () => [], miembrosExtra = () => [] }) {
  const lista = [];       // in stacking order (last one on top)
  const porPty = new Map();
  const porId = new Map();
  let enfocada = null, zSig = 1, siguienteId = 1, ultimoSalto = 0;

  // ---------- data coming from the PTYs ----------
  window.paddock.pty.alDatos((id, d) => {
    const c = porPty.get(id); if (!c) return;
    // Tell main when xterm has really drawn it (backpressure: main pauses a console that floods the page).
    const n = d.length; c.t.escribir(d, () => window.paddock.pty.dibujado(id, n));
    c.ultimoDato = performance.now();
    alDatos(c, d);
    vigilarLimite(c, d);
    // Agents without hooks: recent output = Working; ~2 s of silence = Ready (not while a usage limit is showing).
    if (c.agente.estado !== 'hooks-claude' && !c.limite) {
      c.ultimaSalida = performance.now();
      if (c.estado !== 'trabajando') ponerEstado(c, 'trabajando');
      clearTimeout(c.reloj);
      c.reloj = setTimeout(() => { if (vivo(c) && !c.limite) ponerEstado(c, estadoPorSalida({ ultimaSalida: c.ultimaSalida, ahora: performance.now(), vivo: true })); }, SILENCIO_MS + 50);
    }
  });
  window.paddock.pty.alSalir((id, { codigo, senal }) => {
    const c = porPty.get(id); if (!c) return;
    porPty.delete(id); c.pty = null; clearTimeout(c.reloj);
    if (c.congelada) soltarPausa(c);   // main already sent SIGCONT to whatever was left of it
    c.codigo = codigo; c.cola.vaciar();
    ponerEstado(c, estadoAlSalir({ codigo, senal }));
    c.t.escribir(`\r\n\x1b[2m${S.consola.terminado(codigo, senal)}\x1b[0m\r\n`);
  });
  // Agents with hooks (Claude Code): the state and session_id arrive over the app's socket.
  window.paddock.hooks.alEvento((e) => {
    const c = porId.get(e.consola); if (!c) return;
    // Usage limit: a hook message that says so → Error "back HH:MM". It lasts until the console works again.
    const lim = e.mensaje ? detectarLimite(e.mensaje) : null;
    if (lim) { marcarLimite(c, lim); return; }
    // A limit lasts until the console works again, or until a real Stop ends a turn (not StopFailure/idle notices, which follow the limit message itself).
    if (c.limite) { if (e.estado !== 'trabajando' && e.evento !== 'Stop') return; limpiarLimite(c); }
    if (e.sessionId && e.sessionId !== c.sessionId) { c.sessionId = e.sessionId; alGuardar(); }
    if (e.mensaje) c.ultimoMensaje = e.mensaje; // last text a hook delivered (shown in the mission map)
    const nuevo = estadoPorHook(c.estado, e);
    if (nuevo !== c.estado || (nuevo === 'necesita' && e.mensaje && e.mensaje !== c.mensaje)) ponerEstado(c, nuevo, nuevo === 'necesita' ? e.mensaje : '');
  });

  // ---------- fallback: card stuck on Working after Esc or an API error (no Stop arrives) ----------
  // Conservative: a hooks console that says Working, with ~20 s of PTY silence (a real turn animates a spinner), whose visible screen
  // ends in an interruption notice or shows no "esc to interrupt" hint plus an empty prompt.
  const SILENCIO_ATASCADA_MS = 20000;
  function pantallaInactiva(lineas) {
    const t = lineas.join('\n');
    if (/esc to interrupt/i.test(t)) return false;
    if (/\[Request interrupted|\bInterrupted\b/.test(t)) return true;
    return lineas.some((l) => /^[\s│|]*[>❯]\s*[│|]?\s*$/.test(l));
  }
  function revisarSilencio() {
    const ahoraMs = performance.now();
    for (const c of lista) {
      if (c.agente.estado !== 'hooks-claude' || c.estado !== 'trabajando' || !vivo(c) || c.congelada || c.limite) continue;
      if (c.ultimoDato === undefined || ahoraMs - c.ultimoDato < SILENCIO_ATASCADA_MS) continue;
      let lineas; try { lineas = ultimasLineas(c.t.term.buffer.active, 8); } catch { continue; }
      if (pantallaInactiva(lineas)) ponerEstado(c, 'listo');
    }
  }
  setInterval(revisarSilencio, 5000);

  // ---------- stuck agent alert ----------
  // Every few seconds the working Claude consoles go to the main process, which tails their transcripts and answers who has not moved.
  function pintarAtasco(c, si) {
    c.atascada = si; c.atascoEl.hidden = !si; c.el.classList.toggle('atascada', si);
    const m = ajustes().atasco ?? 10;
    if (si) c.atascoEl.title = S.atasco.titulo(m);
  }
  async function revisarAtasco() {
    const cand = lista.filter((c) => c.agente.estado === 'hooks-claude' && c.estado === 'trabajando' && c.sessionId && vivo(c) && !c.congelada);
    if (!cand.length && !lista.some((c) => c.atascada)) return;
    let ids = [];
    try { ids = cand.length ? await window.paddock.atasco.revisar(JSON.stringify(cand.map((c) => ({ id: c.id, sessionId: c.sessionId, cwd: c.cwd })))) : []; } catch { return; }
    if (!Array.isArray(ids)) return;
    for (const c of lista) {
      const si = ids.includes(c.id) && c.estado === 'trabajando';
      if (si === !!c.atascada) continue;
      pintarAtasco(c, si);
      if (si) avisar(c.nombre, S.atasco.aviso(ajustes().atasco ?? 10));   // once per episode: it only fires when the badge turns on
    }
  }
  setInterval(() => { revisarAtasco().catch(() => {}); }, 5000);

  // ---------- cables ----------
  function dibujarCable(c) {
    if (!c.cable) { c.cable = document.createElementNS(NS, 'path'); cables.append(c.cable); }
    if (!c.pulso) { c.pulso = document.createElementNS(NS, 'path'); c.pulso.setAttribute('pathLength', '100'); c.pulso.style.animationDelay = (-Math.random() * 2.4).toFixed(2) + 's'; cables.append(c.pulso); }
    c.cable.setAttribute('d', cableNube(c.caja));
    c.pulso.setAttribute('d', c.cable.getAttribute('d')); // energy pulse running from the core to the card
    c.pulso.setAttribute('class', 'cable-pulso' + (visible(c) ? '' : ' oculta'));
    c.cable.setAttribute('class', `cable ${c.estado}` + (c === enfocada ? ' foco' : '') + (visible(c) ? '' : ' oculta'));
    colorCable(c);
  }
  const visible = (c) => c.espacio === espacioActivo();
  // Hidden workspaces: invisible but still laid out, so xterm keeps its size and the PTY keeps running.
  function aplicarVisibilidad(c) { c.el.classList.toggle('oculta', !visible(c)); dibujarCable(c); }
  function mostrarEspacio() {
    if (enfocada && !visible(enfocada)) enfocar(null);
    for (const c of lista) { aplicarVisibilidad(c); if (visible(c)) { try { c.t.term.refresh(0, c.t.term.rows - 1); } catch {} } }
    numerar();
    alCambiar();
  }

  function colocar(c) {
    c.el.style.transform = `translate(${c.caja.x}px, ${c.caja.y}px)`;
    c.el.style.width = c.caja.w + 'px'; c.el.style.height = c.caja.h + 'px';
    dibujarCable(c);
    alCaja(c);
  }
  function ponerEstado(c, e, mensaje = '') {
    // Paused (Pause all): the card stays "Paused"; a change that arrives meanwhile (a late hook, the silence timer) is kept for the resume.
    if (c.congelada && e !== 'pausada' && e !== 'detenida' && e !== 'error') { c.congelada = { estado: e, mensaje }; return; }
    const antes = c.estado;
    if (e !== antes) c.desde = Date.now(); // when the console entered this state (mission map)
    c.estado = e; c.mensaje = e === 'necesita' ? mensaje : ''; c.el.dataset.estado = e;
    c.chip.lastChild.textContent = e === 'error' && c.limite ? S.plan.limiteChip(c.limite.hora) : e === 'error' && c.codigo ? `${ESTADOS.error} · ${c.codigo}` : ESTADOS[e];
    c.chip.title = c.mensaje || (e === 'error' && c.limite ? S.plan.limiteAviso(c.limite.hora) : ESTADOS[e]);
    if (e !== 'trabajando' && c.atascada) pintarAtasco(c, false);
    dibujarCable(c);
    if (e === 'necesita' && antes !== 'necesita' && !document.hasFocus()) avisar(c.nombre, c.mensaje || S.consola.necesitaAviso);
    if (c.cola.cantidad && c.cola.puedeSalir(e)) entregarCola(c);
    // Orchestrators of agents without a system-prompt flag get their briefing typed once they are quiet.
    if (e === 'listo' && c.briefing && vivo(c)) { const b = c.briefing; c.briefing = ''; setTimeout(() => { if (vivo(c)) enviar(c, b); }, 300); }
    alCambiar();
    if (e !== antes) alEstado(c, e, antes);
  }

  // ---------- Pause all / Resume all (SIGSTOP / SIGCONT in the main process) ----------
  // The card shows a "Paused" badge with its own Resume; typing into it shows a hint instead of piling up input.
  function pintarPausa(c) {
    if (!c.congelada) { if (c.pausaEl) { c.pausaEl.remove(); c.pausaEl = null; } c.el.classList.remove('congelada'); return; }
    c.el.classList.add('congelada');
    if (c.pausaEl) return;
    c.pausaEl = h('span', { class: 'insignia-pausa', title: S.pausa.insigniaTitulo, role: 'status' }, icono('pausa', 11), h('span', {}, S.pausa.insignia),
      h('button', { class: 'ip-b', title: S.pausa.reanudarUna, 'aria-label': S.pausa.reanudarUna, on: { pointerdown: (e) => e.stopPropagation(), click: (e) => { e.stopPropagation(); descongelar([c]); } } }, icono('play', 11), h('span', {}, S.pausa.reanudarCorto)));
    c.chip.before(c.pausaEl);
  }
  function soltarPausa(c) {
    const previo = c.congelada; c.congelada = null; pintarPausa(c);
    return previo;
  }
  // → how many were paused. Only consoles with a live process of their own (never outside terminals).
  async function congelar(cs) {
    const objetivo = cs.filter((c) => vivo(c) && !c.congelada && c.estado !== 'detenida' && c.estado !== 'error');
    if (!objetivo.length) return 0;
    const hechas = new Set(await window.paddock.pty.congelar(objetivo.map((c) => c.pty), true));
    let n = 0;
    for (const c of objetivo) {
      if (!vivo(c) || !hechas.has(c.pty)) continue;
      clearTimeout(c.reloj);
      c.congelada = { estado: c.estado, mensaje: c.mensaje };
      ponerEstado(c, 'pausada'); pintarPausa(c); n++;
    }
    return n;
  }
  async function descongelar(cs) {
    const objetivo = cs.filter((c) => c.congelada && vivo(c));
    if (!objetivo.length) return 0;
    await window.paddock.pty.congelar(objetivo.map((c) => c.pty), false);
    for (const c of objetivo) {
      if (!c.congelada) continue;
      const previo = soltarPausa(c);
      ponerEstado(c, previo.estado === 'pausada' ? 'listo' : previo.estado, previo.mensaje);
      // Agents without hooks: Working again only while output arrives (the silence timer was stopped with the process).
      if (c.agente.estado !== 'hooks-claude' && !c.limite) {
        clearTimeout(c.reloj);
        c.reloj = setTimeout(() => { if (vivo(c) && !c.limite) ponerEstado(c, estadoPorSalida({ ultimaSalida: c.ultimaSalida, ahora: performance.now(), vivo: true })); }, SILENCIO_MS + 50);
      }
    }
    return objetivo.length;
  }
  // Typing into a paused console: nothing reaches the program; a hint says how to resume (at most every few seconds).
  function avisarPausada(c) {
    const t = Date.now(); if (t - (c.avisoPausa || 0) < 4000) return; c.avisoPausa = t;
    alAviso(S.pausa.escribiendo(c.nombre));
    if (c.pausaEl) { c.pausaEl.classList.remove('late'); void c.pausaEl.offsetWidth; c.pausaEl.classList.add('late'); }
  }

  // ---------- profile badge in the header ----------
  const perfilDe = (c) => (c.perfil ? perfiles().find((p) => p.id === c.perfil) || null : null);
  const nombrePerfil = (c) => (perfilDe(c) ? perfilDe(c).nombre : c.perfil);
  function pintarPerfil(c) {
    const p = perfilDe(c);
    c.perfilEl.hidden = !c.perfil;
    if (!c.perfil) return;
    c.perfilEl.replaceChildren(h('i'), p ? p.nombre : c.perfil);
    c.perfilEl.style.setProperty('--c', p ? p.color : '#A69C92');
    c.perfilEl.title = S.perfiles.filaSelector(p ? p.nombre : c.perfil);
  }

  // ---------- usage limit reached ----------
  // Scans what an agent prints (and hook messages) for "usage limit reached … resets at 6pm"; the console goes to Error with "back HH:MM".
  // The hour comes from the message; if it has none, from the 5-hour window of the plan meter.
  function marcarLimite(c, lim) {
    if (!vivo(c)) return;
    const reinicia = c.uso && c.uso.cinco && c.uso.cinco.reinicia > Date.now() ? c.uso.cinco.reinicia : 0;
    const hora = lim.hora || (reinicia ? horaCorta(reinicia) : '');
    const nuevo = !c.limite;
    c.limite = { hora, ms: lim.ms || reinicia || 0 }; c.limTail = ''; c.codigo = 0;
    ponerEstado(c, 'error');
    if (nuevo) avisar(c.nombre, S.plan.limiteAviso(hora));
  }
  function limpiarLimite(c) { c.limite = null; if (c.estado === 'error' && vivo(c)) ponerEstado(c, 'listo'); }
  function vigilarLimite(c, d) {
    // Agents with hooks (Claude Code) report the limit through the hook message: its PTY output also carries tool output
    // (logs, test results saying "rate limit exceeded") that must not turn the card red.
    if (c.agente.id === 'shell' || c.agente.estado === 'hooks-claude' || c.limite) return;
    c.limTail = ((c.limTail || '') + sinAnsi(d)).slice(-600);
    const lim = detectarLimite(c.limTail);
    if (lim) marcarLimite(c, lim);
  }

  // ---------- plan usage from the statusline: context bar in the header ----------
  function ponerUso(c, uso) {
    c.uso = { ...(c.uso || {}), ...uso };
    if (uso.contexto !== undefined) {
      c.ctxEl.hidden = false; c.ctxEl.style.setProperty('--w', Math.min(100, uso.contexto) + '%');
      c.ctxEl.dataset.nivel = uso.contexto >= 90 ? 'rojo' : uso.contexto >= 75 ? 'ambar' : '';
      c.ctxEl.title = S.plan.contexto(uso.contexto);
    }
  }

  // ---------- safe delivery of orders ----------
  function marcarCola(c) { const n = c.cola.cantidad; c.colaEl.hidden = !n; c.colaEl.textContent = n ? textoCola(n) : ''; }
  function escribirOrden(c, texto) {
    const id = c.pty; if (id === null || id === undefined) return;
    window.paddock.pty.escribir(id, prepararOrden(texto, !!(c.t.term.modes && c.t.term.modes.bracketedPasteMode)));
    setTimeout(() => { if (c.pty === id) window.paddock.pty.escribir(id, '\r'); }, 70); // Enter is sent separately, as when typing
  }
  function entregarCola(c) {
    const ordenes = entregables(c.cola.vaciarItems(), c.estado); marcarCola(c);
    ordenes.forEach((o, i) => setTimeout(() => {
      if (!vivo(c)) return;
      if (o.tipo === 'tecla') { if (c.estado === 'necesita') window.paddock.pty.escribir(c.pty, o.texto); }   // never typed as a prompt
      else escribirOrden(c, o.texto);
    }, i * 400));
  }
  // → 'enviada' (sent) | 'en cola' (queued) | 'rechazada' (rejected)
  function enviar(c, texto, { deEquipo = false } = {}) {
    if (c.congelada && vivo(c)) { c.cola.encolar(texto, c.estado === 'necesita' && respuestaPara(texto).tipo === 'tecla' ? 'tecla' : 'texto'); marcarCola(c); return 'en cola'; }   // paused: it goes out after Resume
    const r = decidirEntrega({ vivo: vivo(c), estado: c.estado, deEquipo, texto });
    if (r === 'enviar') { escribirOrden(c, texto); return 'enviada'; }
    if (r === 'responder') {   // It asks you something: the text is the answer (one key for 1-9 / y / n, otherwise text + Enter)
      const a = respuestaPara(texto);
      if (a.tipo === 'tecla') window.paddock.pty.escribir(c.pty, a.dato); else escribirOrden(c, a.dato);
      return 'enviada';
    }
    if (r === 'encolar') { c.cola.encolar(texto, 'tecla'); marcarCola(c); return 'en cola'; }
    return 'rechazada';
  }

  // ---------- focus ----------
  function enfocar(c, conTeclado = true) {
    if (enfocada && enfocada !== c) { enfocada.el.classList.remove('foco'); const v = enfocada; enfocada = null; dibujarCable(v); }
    if (!c) { enfocada = null; if (document.activeElement && document.activeElement.closest('.consola')) document.activeElement.blur(); alCambiar(); return; }
    if (!lista.includes(c)) { alCambiar(); return; }   // a stale reference (the card was closed a moment ago): splice(-1) would drop another card
    enfocada = c; c.el.classList.add('foco'); c.el.style.zIndex = String(++zSig);
    alFoco(c);   // An outside card that had the focus lets go of it
    lista.splice(lista.indexOf(c), 1); lista.push(c);
    dibujarCable(c);
    if (conTeclado) c.t.enfocar();
    alCambiar();
  }

  // ---------- drag the header and enlarge from the corner ----------
  function arrastre(el, c, alMover, alSoltar) {
    el.style.touchAction = 'none';   // a finger drags the card instead of being taken by the browser for scrolling (pointercancel)
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button, input') || c.antes) return; // enlarged: does not move (F or double-click to go back)
      e.preventDefault(); e.stopPropagation();
      enfocar(c, false);
      const ini = { x: e.clientX, y: e.clientY, caja: { ...c.caja } };
      try { el.setPointerCapture(e.pointerId); } catch {} c.el.classList.add('moviendo'); document.body.classList.add('arrastrando');
      const mover = (m) => { if (m.pointerId === e.pointerId) alMover(ini, (m.clientX - ini.x) / tablero.z, (m.clientY - ini.y) / tablero.z); };
      const soltar = (u) => {
        if (u.pointerId !== e.pointerId) return;
        el.removeEventListener('pointermove', mover); el.removeEventListener('pointerup', soltar); el.removeEventListener('pointercancel', soltar);
        c.el.classList.remove('moviendo'); document.body.classList.remove('arrastrando');
        if (alSoltar) alSoltar(); c.t.enfocar();
      };
      el.addEventListener('pointermove', mover); el.addEventListener('pointerup', soltar); el.addEventListener('pointercancel', soltar);
    });
  }

  // ---------- editable name ----------
  function editarNombre(c) {
    const inp = h('input', { class: 'nombre-edit', value: c.nombre, maxlength: '23', spellcheck: 'false', 'aria-label': S.consola.nombreAria });
    c.nombreEl.replaceWith(inp); inp.focus(); inp.select();
    let listo = false;
    const fin = (guardar) => {
      if (listo) return; listo = true;
      const v = inp.value.trim().replace(/\s+/g, ' ').slice(0, 23);
      if (guardar && v && v !== c.nombre) c.nombre = nombreLibre([...lista.filter((x) => x !== c).map((x) => x.nombre), ...reservados()], v);
      c.nombreEl.textContent = c.nombre; inp.replaceWith(c.nombreEl); c.t.enfocar(); alCambiar();
    };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') fin(true); else if (e.key === 'Escape') fin(false); });
    inp.addEventListener('blur', () => fin(true));
  }

  // ---------- role (short free text shown in the header) ----------
  function ponerRol(c, rol) {
    c.rol = String(rol || '').replace(/\s+/g, ' ').trim().slice(0, 16);
    c.rolEl.textContent = c.rol; c.rolEl.hidden = !c.rol;
    alCambiar(); alGuardar();
  }
  function editarRol(c) {
    if (c.cab.querySelector('.rol-edit')) return;
    const inp = h('input', { class: 'nombre-edit rol-edit', value: c.rol, maxlength: '16', spellcheck: 'false', placeholder: S.consola.rolPlaceholder, 'aria-label': S.consola.rolAria });
    c.rolEl.after(inp); c.rolEl.hidden = true; inp.focus(); inp.select();
    let listo = false;
    const fin = (guardar) => {
      if (listo) return; listo = true;
      inp.remove();
      if (guardar) ponerRol(c, inp.value); else c.rolEl.hidden = !c.rol;
      c.t.enfocar();
    };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') fin(true); else if (e.key === 'Escape') fin(false); });
    inp.addEventListener('blur', () => fin(true));
  }

  // ---------- start / restart the process ----------
  async function arrancar(c, retomar = false) {
    if (!porId.has(c.id) || porId.get(c.id) !== c) return;   // closed before it started
    c.cartel && quitarCartel(c);
    c.codigo = 0; c.limite = null; c.limTail = '';
    const ronda = c.arrancando = (c.arrancando || 0) + 1;   // start token: a restart while pty.crear is in flight supersedes this start
    ponerEstado(c, 'listo');
    const { cols, rows } = c.t.medir();
    try {
      const orq = c.orq ? { nombre: c.nombre, conectadas: [...c.conectadas].map((i) => porId.get(i)).filter(Boolean).map((x) => ({ nombre: x.nombre, agente: x.agente.nombre })) } : undefined;
      const preparar = c.preparar === true; c.preparar = false;   // a new worktree's setup command: only on its very first start
      const r = await window.paddock.pty.crear(c.agente.id, c.cwd, cols, rows, c.id, retomar ? (c.sessionId || true) : false, orq, c.perfil || '', c.memoria, preparar);
      if (porId.get(c.id) !== c) { window.paddock.pty.cerrar(r.id); return; }   // closed while the process was starting: do not leave it running unseen
      if (c.arrancando !== ronda || vivo(c)) { window.paddock.pty.cerrar(r.id); return; }   // superseded by a restart (or another PTY is already attached): close the surplus
      if (r.primeraVez) alAviso(S.perfiles.primerUso(nombrePerfil(c), c.agente.nombre));
      c.pty = r.id; c.pid = r.pid || null; c.cwd = r.cwd; porPty.set(r.id, c); c.briefing = r.briefing || c.briefingInicial || ''; c.briefingInicial = '';
      c.sub.textContent = `${c.agente.nombre} · ${base(c.cwd) || '/'}`; c.sub.title = corta(c.cwd, home);
      window.paddock.pty.tamano(r.id, c.t.term.cols, c.t.term.rows);
    } catch (err) {
      if (c.arrancando !== ronda) return;   // a newer start owns the card now
      const msj = String(err && err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
      c.t.escribir(`\x1b[31m${msj}\x1b[0m\r\n\x1b[2m${S.consola.revisarComando}\x1b[0m\r\n`);
      c.codigo = 0; ponerEstado(c, 'error');
    }
  }
  const vivo = (c) => c.pty !== null && c.pty !== undefined;

  async function reiniciar(c) {
    if (vivo(c) && !(await confirmar({ titulo: S.consola.reiniciarTitulo(c.nombre), texto: S.consola.reiniciarTexto, si: S.consola.reiniciarSi }))) return;
    if (porId.get(c.id) !== c) return;   // closed while the question was open
    const ag = agentes().find((a) => a.id === c.agente.id); if (ag) c.agente = ag;
    if (vivo(c)) { porPty.delete(c.pty); window.paddock.pty.cerrar(c.pty); c.pty = null; }   // main resumes a paused one before closing it
    if (c.congelada) soltarPausa(c);
    clearTimeout(c.reloj); c.cola.vaciar(); marcarCola(c);
    c.t.limpiar(); c.codigo = 0;
    arrancar(c);
  }
  async function cerrar(c, sinPreguntar = false) {
    if (!sinPreguntar && vivo(c) && !(await confirmar({ titulo: S.consola.cerrarTitulo(c.nombre), texto: S.consola.cerrarTexto, si: S.consola.cerrarSi, peligro: true }))) return;
    if (porId.get(c.id) !== c) return;   // already closed (a second close, or closed while asking)
    if (vivo(c)) { porPty.delete(c.pty); window.paddock.pty.cerrar(c.pty); }
    clearTimeout(c.reloj);
    if (c.antes && c.total) restaurarGrande(c, false);
    alCerrada(c);                       // before it leaves the lookup: its loops are announced by console name
    soltarColor(c);
    porId.delete(c.id);
    if (c.ro) c.ro.disconnect();
    if (c.el.classList.contains('moviendo')) document.body.classList.remove('arrastrando');   // removed mid-drag: its pointerup never comes
    c.t.cerrar(); c.el.remove(); if (c.cable) c.cable.remove(); if (c.pulso) c.pulso.remove();
    lista.splice(lista.indexOf(c), 1);
    if (enfocada === c) { enfocada = null; const sig = [...lista].reverse().find(visible); if (sig) enfocar(sig); }
    numerar();
    alCambiar(); alGuardar();
  }

  // ---------- "Resume the previous conversation" notice ----------
  function ponerCartel(c) {
    c.cartel = h('div', { class: 'cartel-retomar', role: 'group', 'aria-label': S.consola.retomarTitulo },
      h('div', { class: 'cartel-ic' }, icono('reiniciar', 18)),
      h('b', {}, S.consola.retomarTitulo),
      h('small', {}, S.consola.retomarSesion(c.sessionId, base(c.cwd) || '/')),
      h('div', { class: 'cartel-acc' },
        h('button', { class: 'boton prim', on: { click: () => arrancar(c, true) } }, S.consola.retomar),
        h('button', { class: 'boton', on: { click: () => { c.sessionId = null; arrancar(c, false); } } }, S.consola.nueva)));
    c.el.querySelector('.cuerpo').append(c.cartel);
    c.pendiente = true;
    ponerEstado(c, 'detenida');
  }
  function quitarCartel(c) { c.cartel.remove(); c.cartel = null; c.pendiente = false; alCambiar(); alGuardar(); }
  const conCartel = () => lista.filter((c) => c.cartel);
  function retomarTodas() { for (const c of conCartel()) arrancar(c, true); }

  // ---------- enlarge / restore (F or double-click the header) and focus mode (Ctrl+Shift+F) ----------
  // Focus mode = full enlarge: the console fills the whole window at real size (100 %), with no rail or order bar, and the others are hidden.
  const salirGrande = (c) => { c.antes = null; c.vistaAntes = null; c.total = false; c.el.classList.remove('grande', 'foco-total'); document.body.classList.remove('modo-foco'); };
  const enFoco = () => lista.find((c) => c.antes && c.total) || null;
  function restaurarGrande(c, animar = true) {
    c.caja = c.antes; const v = c.vistaAntes; salirGrande(c);
    if (v) { if (animar) tablero.animarA(v, 220); else tablero.fijar(v); }
  }
  function agrandar(c, total = false) {
    if (c.antes) {
      const eraTotal = c.total;
      restaurarGrande(c, !total || eraTotal);
      if (!total || eraTotal) { enfocar(c); colocar(c); c.t.ajustar(); alGuardar(); return; }
    }
    const W = tablero.ancho(), H = tablero.alto();
    c.antes = { ...c.caja }; c.vistaAntes = { ...tablero.vista }; c.el.classList.add('grande'); c.total = total;
    if (total) {
      // the window itself: view at 100 % centered on the origin, so the box is exactly the window under the top bar
      document.body.classList.add('modo-foco'); c.el.classList.add('foco-total');
      c.caja = { x: Math.round(-W / 2), y: Math.round(-H / 2 + FOCO_ARRIBA), w: W, h: H - FOCO_ARRIBA };
      tablero.fijar({ x: 0, y: 0, z: 1 });
    } else {
      // the console fills the usable screen area at ~100 % zoom (the previous view is saved to return to)
      const a = tablero.aMundo(ZONA.izq, ZONA.arriba), b = tablero.aMundo(W - ZONA.der, H - ZONA.abajo);
      const w = Math.round(W - ZONA.izq - ZONA.der - 90), h = Math.round(H - ZONA.arriba - ZONA.abajo - 90);
      c.caja = { x: Math.round((a.x + b.x) / 2 - w / 2), y: Math.round((a.y + b.y) / 2 - h / 2), w, h };
      tablero.encuadrar([c.caja]);
    }
    enfocar(c); colocar(c); c.t.ajustar(); alGuardar();
  }
  // Leaves focus mode (if on) at once and puts the camera back; used before switching space and when saving.
  function salirFoco() { const f = enFoco(); if (!f) return false; restaurarGrande(f, false); colocar(f); f.t.ajustar(); alGuardar(); return true; }

  const delActivo = () => lista.filter(visible);

  // ---------- go to a console: focus it and frame it ----------
  function irA(c, teclado = true) {
    if (!c) return;
    if (!visible(c)) { irAEspacio(c.espacio); mostrarEspacio(); }
    tablero.encuadrar([c.caja]);
    enfocar(c, teclado);
  }
  function saltarProxima() {
    const c = proximaQueNecesita(lista.map((x) => ({ id: x.id, estado: x.estado, c: x })), ultimoSalto);
    if (!c) return false;
    ultimoSalto = c.id; irA(c.c); return true;
  }

  // Moves the keyboard and the camera to a console (also when it is in another space). Focus mode, if on, follows to the new console.
  function saltarA(c) {
    if (!c) return;
    const f = enFoco();
    if (f && f !== c && visible(c)) { restaurarGrande(f, false); colocar(f); tablero.encuadrar([c.caja], false); enfocar(c); agrandar(c, true); return; }
    if (f && f !== c) salirFoco();
    irA(c);
  }
  // Nearest console of this space in a direction from the focused one (the first one when none is focused).
  function vecina(dir) {
    const act = enfocada && visible(enfocada) ? enfocada : null;
    const caja = act ? (act.antes || act.caja) : null;
    if (!act) return delActivo().sort((a, b) => a.id - b.id)[0] || null;
    return vecinaEn(caja, delActivo().filter((x) => x !== act).map((x) => ({ caja: x.caja, c: x })), dir)?.c || null;
  }
  // The little number in every header = its place in the board order (the Ctrl+Shift+1…9 key).
  function numerar() {
    delActivo().sort((a, b) => a.id - b.id).forEach((c, i) => { c.numEl.textContent = i < 9 ? String(i + 1) : ''; c.numEl.hidden = i >= 9; c.numEl.title = S.teclado.numeroTitulo(i + 1); });
  }

  // ---------- create ----------
  // op (restoring the board or a preset): { id, caja, nombre, sessionId, retomable, espacio, equipo, rol }
  function crear(agente, cwd, cerca, op = {}) {
    const espacio = op.espacio || espacioActivo();
    // Project = git root of the folder (resolved in the background, the folder itself until then). With no wanted place (a drop point, a preset
    // slot or "next to this console" win), a new console sits next to its project's consoles and cards, or on a fresh side of the core.
    const miembros = [...lista.filter((x) => x.espacio === espacio).map((x) => ({ proyecto: x.proyecto || x.cwd, caja: x.caja })), ...miembrosExtra(espacio)];
    const proyecto = claveProyecto(cwd, miembros.map((m) => m.proyecto));
    const ocupadas = [...lista.filter((x) => x.espacio === espacio).map((x) => x.caja), ...cajasExtra(espacio)];
    const caja = op.caja ? { ...op.caja } : cerca ? lugarLibre(ocupadas, TAM, cerca) : cajaAgrupada({ proyecto, miembros, ocupadas });
    const id = op.id || siguienteId;
    siguienteId = Math.max(siguienteId, id + 1);
    const c = { id, agente, cwd, proyecto, caja, nombre: nombreLibre([...lista.map((x) => x.nombre), ...reservados()], op.nombre), pty: null, espacio, equipo: op.equipo || null, rol: String(op.rol || '').slice(0, 16), desde: Date.now(), ultimoMensaje: '', estado: 'listo', codigo: 0,
      sessionId: op.sessionId || null, preparar: op.preparar === true, perfil: op.perfil || '', memoria: typeof op.memoria === 'boolean' ? op.memoria : null, git: null, uso: null, limite: null, limTail: '', orq: op.orq === true, conectadas: new Set(op.conectadas || []), briefing: '', briefingInicial: typeof op.briefing === 'string' ? op.briefing : '', creadoEn: Date.now(), ultimoDato: 0, cola: crearCola(), mensaje: '', ultimaSalida: null, reloj: null, antes: null, cartel: null, pendiente: false };
    porId.set(id, c);
    if (window.paddock.coord) window.paddock.coord.proyectoDe(cwd).then((r) => { if (r) c.proyecto = r; }).catch(() => {});
    c.colaEl = h('span', { class: 'cola-ord', hidden: true, 'aria-live': 'polite' });
    c.chip = h('span', { class: 'chip' }, h('i'), h('span', {}, ESTADOS.listo));
    c.nombreEl = h('b', { class: 'nombre', title: S.consola.nombreTitulo }, c.nombre);
    c.rolEl = h('span', { class: 'rol', title: S.consola.rolEtiqueta, hidden: !c.rol }, c.rol);
    c.sub = h('span', { class: 'sub' }, agente.nombre);
    c.perfilEl = h('span', { class: 'perfil-cab', hidden: true });
    c.gitEl = h('button', { class: 'git-chip', hidden: true, 'aria-label': S.git.panel, on: { click: (e) => { e.stopPropagation(); alGit(c, e.currentTarget); } } });
    c.repoEl = h('span', { class: 'repo-chip', hidden: true });   // "2 in repo": another Claude session works in the same git repo (see app.js)
    c.ctxEl = h('i', { class: 'ctx-barra', hidden: true });
    c.atascoEl = h('span', { class: 'insignia-atasco', hidden: true, role: 'status' }, S.atasco.insignia);   // working but no transcript growth for a while
    c.puertosEl = h('span', { class: 'puertos-chips', hidden: true });   // servers (ports) of this agent: see puertos.js
    c.insignias = h('span', { class: 'insignias' });   // loop / handoff badges (filled by their modules)
    c.orqEl = c.orq ? h('span', { class: 'insignia-orq', title: S.orq.insigniaTitulo }, icono('conectar', 11), S.orq.insignia) : '';
    c.franja = c.orq ? h('div', { class: 'orq-franja' }) : '';
    const boton = (ic, titulo, fn) => h('button', { class: 'b-cab', title: titulo, 'aria-label': titulo, on: { click: (e) => { e.stopPropagation(); fn(e.currentTarget); } } }, icono(ic, 14));
    const botonT4 = (ic, titulo, fn) => h('button', { class: 'b-cab2', title: titulo, 'aria-label': titulo, on: { click: (e) => { e.stopPropagation(); fn(e.currentTarget); } } }, icono(ic, 14));
    // Connect and ⋯ menu buttons live in their own group so the original four keep their positions in .botones
    c.numEl = h('span', { class: 'num-cab', hidden: true });
    c.cab = h('header', { class: 'cab' }, fichaAgente(agente, 18), bolaAgente(), c.numEl, c.nombreEl, c.orqEl, c.rolEl, c.perfilEl, c.sub, h('span', { class: 'hueco' }), c.colaEl, c.insignias, c.puertosEl, c.atascoEl, c.repoEl, c.gitEl, c.chip,
      h('span', { class: 'botones botones-t4' }, c.orq ? botonT4('conectar', S.orq.conectarTitulo, () => alConectar(c)) : '', botonT4('menu', S.menuCab.boton, (el) => alMenu(c, el))),
      h('span', { class: 'botones' }, boton('etiqueta', S.consola.rol, () => editarRol(c)), boton('reiniciar', S.consola.reiniciar, () => reiniciar(c)), boton('duplicar', S.consola.duplicar, () => duplicar(c)), boton('cerrar', S.consola.cerrar, () => cerrar(c))));
    c.cab.append(c.ctxEl);
    pintarPerfil(c);
    c.xt = h('div', { class: 'xt' });
    c.asa = h('div', { class: 'asa', title: S.consola.redimensionar });
    c.el = h('article', { class: 'consola entrando' + (c.orq ? ' orquestador' : ''), tabindex: '-1', 'data-estado': 'listo', 'data-id': String(id) }, c.cab, c.franja, h('div', { class: 'cuerpo' }, c.xt), c.asa);
    c.el.style.setProperty('--tipo', (c.agente && c.agente.color) || '#A69C92'); // border color = terminal type (Claude, Codex, Gemini, shell…)
    darColor(c, 'c' + id, op.color);   // its own color: ball, edge and thread (css/32-color-agente.css)
    c.el.style.zIndex = String(++zSig);
    mundo.append(c.el);
    lista.push(c);
    colocar(c);
    aplicarVisibilidad(c);
    setTimeout(() => c.el.classList.remove('entrando'), 220);

    const aj = ajustes();
    c.t = crearTerminal(c.xt, {
      letra: aj.letra, acento: aj.acento,
      alPegar: (texto, lineas) => alPegar(texto, lineas, c),
      alEscribir: (d) => { if (c.congelada) { avisarPausada(c); return; } if (vivo(c)) { if (c.limite && d.includes('\r')) limpiarLimite(c); window.paddock.pty.escribir(c.pty, d); } },
      alTamano: (cols, rows) => { if (vivo(c)) window.paddock.pty.tamano(c.pty, cols, rows); },
      alSeleccion: (texto) => alSeleccion(c, texto),
    });
    c.nombreEl.addEventListener('dblclick', (e) => { e.stopPropagation(); editarNombre(c); });
    c.rolEl.addEventListener('dblclick', (e) => { e.stopPropagation(); editarRol(c); });
    // Shift+click toggles the console in the selection (to group it into a team); it never reaches the terminal.
    c.el.addEventListener('pointerdown', (e) => {
      if (e.shiftKey && e.button === 0 && !e.ctrlKey) { e.preventDefault(); e.stopPropagation(); alMarcar(c); return; }
      if (enfocada !== c) enfocar(c, false);
    }, true);
    c.el.addEventListener('focusin', () => { if (enfocada !== c) enfocar(c, false); });
    arrastre(c.cab, c, (ini, dx, dy) => { c.caja = { ...ini.caja, x: Math.round(ini.caja.x + dx), y: Math.round(ini.caja.y + dy) }; colocar(c); }, () => { if (c.antes) salirGrande(c); alGuardar(); });
    c.cab.addEventListener('dblclick', (e) => { if (!e.target.closest('button, input, .nombre')) agrandar(c); });
    arrastre(c.asa, c, (ini, dx, dy) => {
      c.caja = { ...ini.caja, w: Math.round(Math.max(MIN.w, ini.caja.w + dx)), h: Math.round(Math.max(MIN.h, ini.caja.h + dy)) };
      colocar(c); c.t.ajustar();
    }, () => { if (c.antes) salirGrande(c); alGuardar(); });
    c.ro = new ResizeObserver(() => c.t.ajustar()); c.ro.observe(c.xt);
    if (visible(c)) enfocar(c);
    if (op.retomarYa) arrancar(c, true);   // from the palette's conversation search: resume right away, no notice
    else if (op.retomable) ponerCartel(c); else arrancar(c);
    numerar();
    alCambiar(); alGuardar(); alCreada(c);
    return c;
  }
  function duplicar(c) {
    const ag = agentes().find((a) => a.id === c.agente.id) || c.agente;
    crear(ag, c.cwd, { x: c.caja.x + c.caja.w / 2, y: c.caja.y + c.caja.h / 2 });
  }

  return {
    crear, cerrar,
    lista: () => lista,
    get enfocada() { return enfocada; },
    enfocar,
    cajas: () => delActivo().map((c) => c.caja),
    cajasOcupadas: () => [...delActivo().map((c) => c.caja), ...cajasExtra(espacioActivo())],   // consoles + outside cards of this space
    delActivo, delEspacio: (id) => lista.filter((c) => c.espacio === id), porId: (id) => porId.get(id) || null,
    ponerUso, pintarPerfiles: () => lista.forEach(pintarPerfil), marcarLimite, mostrarEspacio, reubicar: colocar, ponerRol, editarRol, visible,
    mover: (c, x, y) => { c.caja = { ...c.caja, x: Math.round(x), y: Math.round(y) }; colocar(c); },
    cerrarEspacio: (id) => lista.filter((c) => c.espacio === id).forEach((c) => cerrar(c, true)),
    activas: () => lista.filter(vivo).length,
    necesitan: () => lista.filter((c) => c.estado === 'necesita').length,
    congelar, descongelar, pausadas: () => lista.filter((c) => c.congelada && vivo(c)),
    contar: (e) => lista.filter((c) => c.estado === e).length,
    ordenadas: () => [...lista].sort((a, b) => a.id - b.id),
    ordenadasActivo: () => delActivo().sort((a, b) => a.id - b.id),
    cerrarId: (c) => cerrar(c, true),
    cerrarEnfocada: () => (enfocada ? cerrar(enfocada) : Promise.resolve()),
    enviar, irA, saltarProxima, vivo,
    leerLineas: (c, n) => ultimasLineas(c.t.term.buffer.active, n), agrandar, retomarTodas,
    siguienteZ: () => ++zSig, saltarA, vecina, salirFoco, get enFoco() { return enFoco(); }, numerar,
    // view to save with the workspace: the one before focus mode when it is on
    vistaReal: () => { const f = enFoco(); return f ? f.vistaAntes : tablero.vista; },
    pendientesRetomar: () => conCartel().length,
    serializar: () => [...lista].sort((a, b) => a.id - b.id).map((c) => ({ id: c.id, agente: c.agente.id, cwd: c.cwd, nombre: c.nombre, caja: { ...(c.antes || c.caja) }, sessionId: c.sessionId || null, ...(c.perfil ? { perfil: c.perfil } : {}), ...(c.color ? { color: c.color } : {}), espacio: c.espacio, equipo: c.equipo || null, rol: c.rol || '', orq: c.orq || undefined, conectadas: c.orq ? [...c.conectadas] : undefined })),
    siguienteId: () => siguienteId,
    fijarSiguienteId: (n) => { siguienteId = Math.max(siguienteId, n); },
    // Is the mouse wheel for the focused console (scrollback) and not for the zoom?
    ruedaPropia: (e) => !!(enfocada && e.target.closest && e.target.closest('.consola') === enfocada.el && e.target.closest('.xterm')),
    letra: (px) => lista.forEach((c) => c.t.letra(px)),
    acento: (col) => lista.forEach((c) => c.t.acento(col)),
    solapadas: () => { const l = delActivo(); return l.some((a, i) => l.some((b, j) => i < j && solapan(a.caja, b.caja))); },
    cerrarTodas: () => [...lista].forEach((c) => cerrar(c, true)),
  };
}
