// Page startup: builds the board, the cloud, the workspaces, consoles, teams, presets, mission map, settings and the top bar.
import { colorSobreAcento, colorTextoAcento } from './acento-core.js';
import { $, $$, h, base, corta, sinMovimiento } from './dom.js';
import { icono } from './iconos.js';
import { ICONO as ICONO_WIDGET } from './widgets.js';
import { crearTablero } from './tablero.js';
import { crearObsidian } from './obsidian.js';
import { crearConsolas } from './consolas.js';
import { crearSelector } from './selector.js';
import { crearPanel } from './panel.js';
import { confirmar, confirmarPegado } from './dialogo.js';
import { crearBarra } from './barra.js';
import { crearAyuda } from './ayuda.js';
import { prepararMouse } from './terminal.js';
import { CENTRO } from './geometria.js';
import { S } from './strings.js';
import { crearEspacios } from './workspaces-core.js';
import { crearPestanas } from './workspaces.js';
import { crearEquipos } from './teams.js';
import { crearPresets } from './presets.js';
import { crearMapa } from './missionmap.js';
import { crearPrioridad } from './prioridad.js';
import { crearRadio } from './radio.js';
import { crearCombustible } from './combustible.js';
import { crearAusenciaUi } from './ausencia.js';
import { crearOrquestador } from './orquestador.js';
import { crearMenuCab } from './menucab.js';
import { crearTraspaso } from './traspaso.js';
import { crearRelay } from './relay.js';
import { crearHilos } from './hilos.js';
import { crearReenvio } from './reenvio.js';
import { crearLoops } from './loops.js';
import { crearFilasUi } from './filas.js';
import { crearFreno, accionFreno, congelables, congeladas } from './pausa-core.js';
import { crearApi } from './paddock-api.js';
import { crearPlan } from './plan.js';
import { crearPresupuesto } from './presupuesto.js';
import { crearUso } from './uso.js';
import { crearGit } from './git.js';
import { crearDiff } from './diff.js';
import { crearParalelo } from './paralelo.js';
import { crearNodos } from './nodos.js';
import { crearOfertas } from './vista.js';
import { crearDiagramas } from './diagramas.js';
import { crearDestino } from './destino.js';
import { crearMemoria } from './memoria.js';
import { crearNotaBoveda } from './nota-boveda.js';
import { crearVoz } from './voz.js';
import { crearBienvenida } from './bienvenida.js';
import { crearRecorrido } from './recorrido.js';
import { crearExternasTarjetas } from './externas.js';
import { crearDock, menuApp, ponerEnTablero } from './apps.js';
import { abrirAgregarApp } from './agregar-app.js';
import { crearAvisoNuevas } from './aviso-nuevas.js';
import { crearRendimiento } from './rendimiento.js';
import { crearInterfaz, migrarInterfaz, VERSION_INTERFAZ } from './interfaz.js';
import { crearGuiaVacia } from './guia-vacia.js';
import { crearCajon } from './cajon.js';
import { esIdTarjetaApp } from './apps-core.js';
import { crearTeclas, desplazar } from './teclas-hypr.js';
import { contexto as contextoTeclado, resolver as resolverTecla, ciclo as cicloItems, ACCION_TABLERO } from './teclas-tablero.js';
import { combo as comboTecla, accionDe as accionDeAtajo, puedeAqui as puedeAtajoAqui, vigente as vigenteAtajos, fijar as fijarAtajos, texto as textoAtajo, primera as primeraAtajo } from './atajos.js';
import { itemsTablero, vecinoItem } from './externas-core.js';
import { crearPaleta } from './paleta.js';
import { crearVidrio } from './vidrio.js';
import { iniciarDesencimar } from './desencimar-ui.js';
import { iniciarRepos } from './repos-ui.js';
import { restaurarTablero } from './restaurar-ui.js';
import { iniciarAutoVistas } from './autovistas-ui.js';
import { accionesPaleta } from './paleta-acciones.js';
import { crearPuertosUi } from './puertos.js';
import { crearVersionUi } from './version.js';

const info = await window.paddock.info();
document.title = info.nombre;
document.body.dataset.plataforma = info.plataforma;
const home = info.home;
let estado = await window.paddock.ajustes.leer(); // { ajustes, agentes }
fijarAtajos(estado.ajustes.atajos);   // the shortcuts the person changed (Shortcuts › Change)
// xterm measures the font when it opens, so wait until it has loaded.
await Promise.all([document.fonts.load('400 13px "Paddock Mono"'), document.fonts.load('500 13px "Paddock Sans"'), document.fonts.load('600 13px "Paddock Sans"')]).catch(() => {});

// Icons and texts declared in the HTML: data-icono, data-s (text), data-s-title, data-s-aria (paths into strings.js).
const texto = (ruta) => ruta.split('.').reduce((o, k) => o[k], S);
for (const e of $$('[data-icono]')) e.prepend(icono(e.dataset.icono, Number(e.dataset.tam) || 16));
for (const e of $$('[data-s]')) e.textContent = texto(e.dataset.s);
for (const e of $$('[data-s-title]')) e.title = texto(e.dataset.sTitle);
for (const e of $$('[data-s-aria]')) e.setAttribute('aria-label', texto(e.dataset.sAria));
$('#pista').replaceChildren(...S.barra.pista.flatMap(([teclas, txt], i) => [i ? h('span', { class: 'sep' }, '·') : '', ...teclas.map((k) => h('kbd', {}, k)), (teclas.length ? ' ' : '') + txt]));
$('#activas-txt').textContent = S.barra.activas;
$('.marca-app').title = info.nombre;

function ponerAcento(c) {
  const r = document.documentElement.style, { solido, texto } = colorSobreAcento(c);
  r.setProperty('--acento', c); r.setProperty('--acento-solido', solido); r.setProperty('--sobre-acento', texto);
  const tx = colorTextoAcento(c, estado.ajustes.tema === 'claro' ? 'claro' : 'oscuro');
  if (tx) r.setProperty('--acento-texto', tx); else r.removeProperty('--acento-texto');
}
ponerAcento(estado.ajustes.acento);
// Light mode (Settings › Appearance): only the chrome and board change; the terminals keep their dark theme.
// Wallpaper of the board (Settings → Look): the saved image goes in as a CSS variable; '' takes it away.
let fondoPuesto = '';
async function ponerFondo(archivo) {
  const t = document.getElementById('tablero'); fondoPuesto = archivo || '';
  if (!archivo) { t.classList.remove('con-fondo'); t.style.removeProperty('--fondo-img'); return; }
  try { const url = await window.paddock.imagenes.leer(archivo); if (fondoPuesto !== archivo) return; t.style.setProperty('--fondo-img', `url("${url}")`); t.classList.add('con-fondo'); }
  catch (e) { console.warn('Wallpaper:', e); t.classList.remove('con-fondo'); }
}
const ponerTema = (t) => { document.documentElement.classList.toggle('claro', t === 'claro'); document.documentElement.style.colorScheme = t === 'claro' ? 'light' : 'dark'; };
ponerTema(estado.ajustes.tema);
ponerFondo(estado.ajustes.fondo);
// Glass off (low-power mode): rendimiento.css and 31-liquid-glass.css go solid, and vidrio.js builds no lens filters.
let vidrio = null;
const ponerVidrio = (v) => { document.documentElement.classList.toggle('sin-vidrio', v === false); if (vidrio) vidrio.refrescar(); };
ponerVidrio(estado.ajustes.vidrio);
vidrio = crearVidrio({ activo: () => false });   // Liquid Glass removed (2026-12-14): no lens filters
const ponerPizarra = (v) => document.body.classList.toggle('con-pizarra', !!v);   // Whiteboard tools in the left toolbar
ponerPizarra(estado.ajustes.pizarra);

// ---------- board and cloud ----------
const guardado = await window.paddock.tablero.leer(); // tablero.json (workspaces + consoles)
const espacios = crearEspacios(guardado);
let relojGuardar = 0, restaurado = false; // the board is only saved after the previous one has been restored
let obsidian = null, equipos = null, pestanas = null, mapa = null, presets = null;
let filas = null, orq = null, loops = null, freno = null, reenvio = null, menuCab = null, traspaso = null, api = null;
let plan = null, usoPanel = null, gitUi = null, diffUi = null, paralelo = null;
let nodos = null, diagramas = null, memoria = null, notaBoveda = null, destino = null, ofertasVista = null;
let aplicarInterfaz = null, guia = null;   // Customize's aplicar, once it exists (the top bar is drawn before it)
let externasUi = null; // Outside Claude sessions (cards on the board)
let radio = null;   // the tray with everything the agents ask (radio.js)
let combustible = null;   // context meter of every card, and its panel (combustible.js)
let prioridad = null; // the "needs you" strip, Sort and calm cards (prioridad.js)
let avisoNuevas = null, avisosListos = false; // a pill for new cards outside the view (only after the start-up restore)
const tablero = crearTablero({
  tablero: $('#tablero'), mundo: $('#mundo'), pct: $('#z-pct'),
  alVista: (ox, oy, z) => { if (obsidian) obsidian.ponerVista(ox, oy, z); if (avisoNuevas && avisoNuevas.pendientes) avisoNuevas.revisar(); if (typeof guardarLuego === 'function') guardarLuego(); if (guia) guia.recolocar(); },
  puedeRueda: (e) => (consolas && consolas.ruedaPropia(e)) || (externasUi && externasUi.ruedaPropia(e)),
  lazo: (e) => equipos && equipos.iniciarLazo(e),
});
prepararMouse(() => tablero.z);
async function elegirBoveda() {
  const c = await window.paddock.elegirCarpeta(S.obsidian.dialogo);
  if (c) { estado.ajustes = await window.paddock.ajustes.guardar({ boveda: c, fuenteNotas: 'carpeta' }); panel.refrescar(); }
}
obsidian = crearObsidian({ lienzo: $('#nube'), mundo: $('#mundo'), tablero: $('#tablero'), tip: $('#nota-tip'), quieto: sinMovimiento(), alElegir: elegirBoveda, alNota: (nota, p) => notaBoveda && notaBoveda.abrir(nota, p),
  fuente: () => estado.ajustes.fuenteNotas, alAjustes: () => { if (!panel.abierto) alternarAjustes(); panel.abrirEn('notas'); } });
tablero.aplicar();
obsidian.poner(await window.paddock.boveda.leer());
window.paddock.boveda.alCambiar((b) => { obsidian.poner(b); panel.refrescar(); });

// ---------- consoles ----------
const consolas = crearConsolas({
  mundo: $('#mundo'), cables: $('#cables'), tablero, home, confirmar,
  ajustes: () => estado.ajustes, agentes: () => estado.agentes, alCambiar: () => barra(), alGuardar: () => guardarLuego(),
  espacioActivo: () => espacios.activo, irAEspacio: (id) => cambiarEspacio(id),
  alCaja: () => { if (equipos) equipos.dibujar(); if (orq) orq.dibujar(); }, alMarcar: (c) => equipos && equipos.marcar(c),
  reservados: () => [...(equipos ? espacios.todosLosEquipos().map((q) => q.nombre) : []), ...(externasUi ? externasUi.tarjetas().filter((c) => !c.tipo).map((c) => c.nombre) : [])],
  avisar: (titulo, texto) => window.paddock.avisar(titulo, texto),
  // State changes and output feed the loops and `paddock wait`; selection feeds "Forward to @…"; the header menu; orchestrators
  alEstado: (c, e, antes) => { avisoCelularDe(c, e, antes); if (combustible && e === 'listo' && antes === 'trabajando') combustible.alTurno(c); if (api) api.observarEstado(c.id, e); if (loops) loops.motor.alEstado(c.id, e); if (gitUi) gitUi.alEstado(c, e, antes); repartoKanban(); },
  // Profiles, in-app notices, the git chip
  perfiles: () => estado.perfiles || [], alAviso: (t) => avisoT4(t, '', 8000), alGit: (c) => gitUi && gitUi.abrir(c),
  alCreada: (c) => { setTimeout(() => { if (gitUi) gitUi.actualizar(c); }, 700); avisarNueva({ tipo: 'consola', c }); },
  alFoco: () => { if (externasUi) externasUi.desenfocar(); },   // One focus for consoles and outside cards
  cajasExtra: (esp) => [...(externasUi ? externasUi.tarjetas() : [])].filter((c) => c.espacio === esp).map((c) => c.caja),
  miembrosExtra: (esp) => [...(externasUi ? externasUi.tarjetas() : [])].filter((c) => c.espacio === esp && !c.fin).map((c) => ({ proyecto: c.proyecto, caja: c.caja })),
  alDatos: (c, d) => { if (loops) loops.motor.alDatos(c.id, d); if (ofertasVista) ofertasVista.alDatos(c, d); },
  alSeleccion: (c, t) => { if (reenvio) reenvio.cambio(c, t); },
  alMenu: (c, el) => { if (menuCab) menuCab.abrir(c, el); },
  alConectar: (c) => { if (orq) orq.entrar(c); },
  alCerrada: (c) => { if (ofertasVista) ofertasVista.olvidar(c); if (orq) orq.alCerrada(c); if (loops) loops.motor.consolaCerrada(c.id); if (filas) filas.olvidar({ tipo: 'consola', id: c.id }); if (reenvio && reenvio.actual && reenvio.actual.c === c) reenvio.ocultar(); },
  // Pasting several lines: confirm with a preview (unless the user chose "don't ask again").
  alPegar: async (texto, lineas) => {
    if (!estado.ajustes.avisarPegado) return true;
    const r = await confirmarPegado({ texto, lineas });
    if (r.ok && r.noPreguntar) { estado.ajustes = await window.paddock.ajustes.guardar({ avisarPegado: false }); panel.refrescar(); }
    return r.ok;
  },
});
equipos = crearEquipos({ externas: () => externasUi, nodos: () => nodos, mundo: $('#mundo'), tablero, consolas, espacios, alCambiar: () => barra(), alGuardar: () => guardarLuego(), puedePodar: () => restaurado, paraleloDe: (id) => !!(paralelo && paralelo.deEquipo(id)), alComparar: (id) => paralelo && paralelo.comparar(paralelo.deEquipo(id)) });
// Phone notice (off by default; the main process decides whether it goes: settings, away, quiet hours). Only the name, the folder and the
// text of the request are handed over; main drops the text unless "Include what it asks" is on.
function avisoCelular(evento, c, texto = '') {
  const v = estado.ajustes && estado.ajustes.avisoCelular;
  if (!v || !v.activo || !(v.eventos || {})[evento] || !window.paddock.celular) return;
  window.paddock.celular.avisar({ evento, id: String(c.id), nombre: c.nombre, proyecto: base(c.proyecto || c.cwd || c.carpeta || ''), texto: String(texto || '') }).catch(() => {});
}
function avisoCelularDe(c, e, antes) {
  if (e === 'necesita') avisoCelular('necesita', c, c.mensaje);
  else if (e === 'error') avisoCelular('error', c, c.limite ? S.plan.limiteAviso(c.limite.hora) : '');
  else if (e === 'listo' && antes === 'trabajando') avisoCelular('listo', c);
}
// Actions the order bar lists under its agents (the bar is a palette): Relay from the agent the order goes to, the brake, and the full palette.
const atajoDe = (id) => { try { return textoAtajo(primeraAtajo(id, vigenteAtajos())) || ''; } catch { return ''; } };
function accionesBarra({ objetivo = [] } = {}) {
  const r = [];
  const o = objetivo.length === 1 && objetivo[0].puedeOrdenes === undefined && consolas.vivo(objetivo[0]) ? objetivo[0] : null;   // a console of Paddock
  if (o && traspaso) {
    const otras = consolas.ordenadas().filter((c) => c !== o && consolas.vivo(c)).slice(0, 2);
    otras.forEach((d, i) => r.push({ id: 'relay-' + d.id, ic: 'traspaso', txt: S.orden.relay(o.nombre, d.nombre), atajo: i === 0 ? 'Ctrl R' : '', propio: true, fn: () => lanzarTraspaso(o, { consola: d }) }));
    r.push({ id: 'relay-nueva', ic: 'traspaso', txt: S.orden.relayNueva(o.nombre), atajo: otras.length ? '' : 'Ctrl R', propio: true, fn: () => lanzarTraspaso(o, { agente: o.agente }) });
  }
  r.push({ id: 'pausa', ic: 'pausa', txt: document.body.classList.contains('hay-pausa') ? S.pausa.reanudar : S.pausa.pausar, atajo: atajoDe('pausa'), fn: () => alternarPausa() });
  r.push({ id: 'paleta', ic: 'mira', txt: S.orden.abrirPaleta, atajo: atajoDe('paleta'), fn: () => paleta.abrir() });
  return r;
}
const barraOrden = crearBarra({ consolas, equipos: () => equipos.lista(), externas: () => (externasUi ? externasUi.vivas() : []), acciones: accionesBarra });
const ayuda = crearAyuda({ alTour: () => recorrido.abrir(), atajos: () => estado.ajustes.atajos || {},
  guardar: async (atajos) => { estado.ajustes = await window.paddock.ajustes.guardar({ atajos }); fijarAtajos(estado.ajustes.atajos); return estado.ajustes.atajos; } });

// ---------- save the board (tablero.json) ----------
let guardadoFallido = false;   // after a failed save, nothing retries until the board changes again (guardarLuego)
function guardarAhora(sincrono = false) {
  if (!restaurado) return;
  clearTimeout(relojGuardar);
  const fe = externasUi && externasUi.enFoco, v = fe ? fe.vistaAntes : consolas.vistaReal();
  espacios.actual().vista = { x: v.x, y: v.y, z: v.z }; // the active workspace's live view (before focus mode, if it is on)
  const datos = { version: 2, ...espacios.serializar(), consolas: consolas.serializar(), loops: loops ? loops.motor.serializar() : [], filas: filas ? filas.serializar() : [], paralelos: paralelo ? paralelo.serializar() : [], nodos: nodos ? nodos.serializar() : [], siguienteNodo: nodos ? nodos.siguienteId() : 1, siguienteId: consolas.siguienteId(), externas: externasUi ? externasUi.serializar() : (guardado.externas || []).filter((g) => !esIdTarjetaApp(g.id)) };
  const resultado = (r) => { if (r && r.ok === false) { if (!guardadoFallido) avisoT4(S.tablero.noGuardado, 'error', 8000); guardadoFallido = true; } else guardadoFallido = false; };
  if (sincrono === true) { try { resultado(window.paddock.tablero.guardarSync(datos)); } catch {} return; }
  window.paddock.tablero.guardar(datos).then(resultado, () => {});
}
function guardarLuego() { if (!restaurado) return; clearTimeout(relojGuardar); relojGuardar = setTimeout(guardarAhora, 400); }
addEventListener('beforeunload', () => guardarAhora(true));   // synchronous: an async send can be lost when the window closes
window.paddock.tablero.alPedirGuardado(() => { guardarAhora(true); window.paddock.tablero.guardadoFinal(); });   // main asks for a last save before quitting
if (guardado.perdidas) setTimeout(() => avisoT4(S.tablero.consolasPerdidas(guardado.perdidas), 'error', 10000), 1500);
if (guardado.falloCarga) setTimeout(() => avisoT4(S.tablero.noLeido, 'error', 12000), 1500);
const selector = crearSelector({
  agentes: () => estado.agentes, ajustes: () => estado.ajustes, home, defecto: () => espacios.actual().cwd, perfiles: () => estado.perfiles || [],
  // "+ Add agent…" opens Settings › Agents with the new-agent form; "not installed" rows re-check the PATH while their install tip is open.
  alAgregarAgente: () => { mapa.cerrar(); usoPanel.cerrar(); memoria.cerrar(); panel.agente('nuevo'); },
  catalogo: () => window.paddock.ajustes.catalogo(),
  agregarCatalogo: async (id) => { const l = await window.paddock.ajustes.agregarCatalogo(id); estado.agentes = l; return l; },
  alEditarAgente: (id) => { mapa.cerrar(); usoPanel.cerrar(); memoria.cerrar(); panel.agente(id); },
  recargarAgentes: async () => { const e = await window.paddock.ajustes.leer(); estado.agentes = e.agentes; return e.agentes; },
  copiar: (t) => window.paddock.portapapeles.escribir(t),
  alCrear: async (ag, cwd, op) => {
    const memoria = op && typeof op.memoria === 'boolean' ? op.memoria : undefined;
    if (op && op.worktree) {   // "New worktree": the console opens in the new worktree's folder
      const w = await nuevoWorktree(cwd, op.rama, ag.nombre); if (!w) return;
      if (alAfuera(ag, op) && await abrirAfuera(ag, w.carpeta, memoria)) return;
      consolas.crear(ag, w.carpeta, null, { orq: !!op.orquestador, perfil: op.perfil || '', memoria, preparar: w.preparar });
      return;
    }
    if (alAfuera(ag, op) && await abrirAfuera(ag, cwd, memoria)) return;
    consolas.crear(ag, cwd, null, { orq: !!(op && op.orquestador), perfil: (op && op.perfil) || '', memoria });
    if (cwd) estado.ajustes.recientes = [cwd, ...estado.ajustes.recientes.filter((r) => r !== cwd)].slice(0, 6);
  },
});
// Two rail buttons, two panels: Terminal (Shell, Claude Code, Codex, Gemini) and Agent (every other AI the person added, and the catalog).
const abrirTerminal = () => selector.abrir($('#b-terminal'), { modo: 'terminal' });
const abrirAgente = () => selector.abrir($('#b-nueva'), { modo: 'agentes' });
// Group (rail button or G on the board): several terminals of one agent at once, optionally each in its own worktree.
const abrirGrupo = () => selector.abrir($('#b-grupo'), { titulo: S.grupo.selector, explica: S.grupo.explica, cantidad: true, sinOrquestador: true, alElegir: async (ag, cwd, op) => {
  if (!op.worktree) return presets.aplicarGrupo(op.cantidad, ag, cwd);
  const cada = [];   // "Each in its own worktree": one automatic branch per terminal (claude-code, claude-code-2…)
  for (let i = 0; i < op.cantidad; i++) { const w = await nuevoWorktree(cwd, '', ag.nombre); if (!w) break; cada.push({ cwd: w.carpeta, preparar: w.preparar }); }
  if (cada.length) presets.aplicarGrupo(cada.length, ag, cwd, cada);
} });

// ---------- settings ----------
const panel = crearPanel({
  estado: () => estado, home, notas: () => obsidian.notas,
  alGuardarAjustes: async (cambios) => {
    const antes = estado.ajustes;
    estado.ajustes = await window.paddock.ajustes.guardar(cambios);
    if (estado.ajustes.tema !== antes.tema) { ponerTema(estado.ajustes.tema); ponerAcento(estado.ajustes.acento); }
    if (estado.ajustes.acento !== antes.acento) { ponerAcento(estado.ajustes.acento); consolas.acento(estado.ajustes.acento); }
    if (estado.ajustes.vidrio !== antes.vidrio) ponerVidrio(estado.ajustes.vidrio);
    if (estado.ajustes.fondo !== antes.fondo) ponerFondo(estado.ajustes.fondo);
    if (estado.ajustes.pizarra !== antes.pizarra) ponerPizarra(estado.ajustes.pizarra);
    if (estado.ajustes.letra !== antes.letra) consolas.letra(estado.ajustes.letra);
    barra();
  },
  alGuardarAgentes: async (lista, guardada) => { estado.agentes = guardada || (await window.paddock.ajustes.guardarAgentes(lista)); estado.perfiles = (await window.paddock.ajustes.leer()).perfiles; },
  alGuardarPerfiles: async (lista) => { estado.perfiles = await window.paddock.perfiles.guardar(lista); consolas.pintarPerfiles(); if (plan) plan.pintar(); },
});

// ---------- workspaces: tabs, switching, closing ----------
function cambiarEspacio(id) {
  if (id === espacios.activo || !espacios.porId(id)) return;
  consolas.salirFoco(); if (externasUi) externasUi.salirFoco();   // focus mode belongs to one space
  const v = tablero.vista;
  espacios.actual().vista = { x: v.x, y: v.y, z: v.z };   // remember where we were looking
  equipos.limpiar(); equipos.cerrarMenu();
  espacios.activar(id);
  const nueva = espacios.actual().vista;
  if (nueva) { Object.assign(tablero.vista, nueva); tablero.aplicar(); }
  consolas.mostrarEspacio(); if (externasUi) externasUi.mostrarEspacio();   // hidden workspaces keep running: only visibility changes
  if (nodos) nodos.mostrarEspacio();
  equipos.refrescar();
  if (!nueva) { tablero.vista.x = 0; tablero.vista.y = 0; tablero.vista.z = 0.8; encuadrarTodo(false); }
  barra(); guardarLuego();
}
function nuevoEspacio() {
  const e = espacios.crear();
  if (e) cambiarEspacio(e.id);
}
async function cerrarEspacio(id) {
  const e = espacios.porId(id);
  if (!e || espacios.lista.length < 2) return;
  const vivas = consolas.delEspacio(id).filter((c) => c.pty !== null && c.pty !== undefined).length;
  if (vivas && !(await confirmar({ titulo: S.espacios.cerrarTitulo(e.nombre), texto: S.espacios.cerrarTexto(vivas), si: S.espacios.cerrarSi, peligro: true }))) return;
  if (id === espacios.activo) { const i = espacios.lista.indexOf(e); cambiarEspacio((espacios.lista[i + 1] || espacios.lista[i - 1]).id); }
  consolas.cerrarEspacio(id);                              // its consoles are closed (their processes end)
  if (nodos) nodos.cerrarEspacio(id);                      // and its notes, drawings and diagrams go with it
  espacios.cerrar(id);
  equipos.refrescar(); barra(); guardarLuego();
}
pestanas = crearPestanas({
  contenedor: $('#espacios'), espacios,
  alActivar: cambiarEspacio, alCrear: nuevoEspacio, alCerrar: cerrarEspacio,
  alRenombrar: (id, n) => { espacios.renombrar(id, n); barra(); guardarLuego(); },
  alReordenar: (id, i) => { espacios.mover(id, i); pestanas.refrescar(conteos()); guardarLuego(); },
});
function conteos() {
  const m = new Map();
  for (const e of espacios.lista) { const cs = consolas.delEspacio(e.id); m.set(e.id, { n: cs.length, necesita: cs.filter((c) => c.estado === 'necesita').length }); }
  return m;
}
// The folder pill is the default folder of the workspace.
// A click explains what it is (new consoles of this space work there) and offers to change it, or go back to the default folder.
const nombreCarpeta = (c) => (c === home ? S.barra.carpetaCasa : base(c) || '/');
$('#proyecto').addEventListener('click', (e) => {
  const ws = espacios.actual(), carpeta = ws.cwd || estado.ajustes.carpeta || home, defecto = estado.ajustes.carpeta || home;
  const r = e.currentTarget.getBoundingClientRect();
  const items = [{ txt: S.barra.carpetaMenuCambiar, sub: S.barra.carpetaMenuExplica(nombreCarpeta(carpeta)), ic: 'carpeta', fn: async () => {
    const c = await window.paddock.elegirCarpeta(S.barra.carpetaDialogo);
    if (c) { espacios.actual().cwd = c; barra(); guardarLuego(); }
  } }];
  if (ws.cwd && ws.cwd !== defecto) items.push({ txt: S.barra.carpetaMenuVolver, sub: S.barra.carpetaMenuVolverSub(nombreCarpeta(defecto)), ic: 'deshacer', fn: () => { espacios.actual().cwd = ''; barra(); guardarLuego(); } });
  menuApp(r.left, r.bottom + 6, items, { haciaAbajo: true }).classList.add('menu-carpeta');
});

// ---------- top bar, rails and zoom ----------
function barra() {
  if (!pestanas) return;
  const act = consolas.activas() + (externasUi ? externasUi.activas() : 0), ws = espacios.actual();   // own consoles + outside agents
  const carpeta = ws.cwd || estado.ajustes.carpeta || home;
  $('#proyecto-nombre').textContent = nombreCarpeta(carpeta);
  $('#proyecto').title = `${corta(carpeta, home)} — ${S.barra.carpetaEspacio}`;
  pestanas.refrescar(conteos());
  $('#activas-n').textContent = act;
  $('#activas').classList.toggle('hay', act > 0);
  pintarFreno();
  const nec = consolas.necesitan(), necTodas = nec + (externasUi ? externasUi.necesitan() : 0);   // Paddock consoles + outside sessions
  $('#necesitan').hidden = !necTodas; $('#necesitan-n').textContent = necTodas; $('#necesitan-txt').textContent = S.barra.necesitan(necTodas);
  // The same count on the Terminal button of the left rail (where Claude Code lives; one badge, not split per button).
  $('#b-terminal-n').hidden = !necTodas; $('#b-terminal-n').textContent = necTodas > 99 ? '99+' : necTodas;
  $('#b-terminal').setAttribute('aria-label', necTodas ? `${S.barra.nuevaConsola} (${necTodas} ${S.barra.necesitan(necTodas)})` : S.barra.nuevaConsola);
  const pend = consolas.pendientesRetomar();
  $('#banner-retomar').hidden = pend < 2; $('#retomar-txt').textContent = S.barra.retomarBanner(pend);
  document.body.classList.toggle('hay-necesita', necTodas > 0);
  if (externasUi) externasUi.numerar(consolas.ordenadasActivo().length);   // outside cards are numbered after the consoles
  document.body.classList.toggle('con-consolas', consolas.delActivo().length + (externasUi ? externasUi.delActivo().length : 0) > 0);
  pintarGuia();
  if (equipos) equipos.refrescar();
  if (orq) orq.refrescar();
  if (mapa) mapa.refrescar();
  if (prioridad) prioridad.refrescar();
  if (memoria) memoria.alCambiarFoco();
}
// Empty board guide: no terminal, no agent card and no Preview in this space (app blocks and widgets do not count).
function pintarGuia() {
  if (!guia) return;
  const trabajo = consolas.delActivo().length + (externasUi ? externasUi.delActivo().filter((c) => c.tipo !== 'app').length : 0)
    + (nodos ? nodos.lista().filter((n) => n.tipo === 'vista' && n.espacio === espacios.activo).length : 0);
  guia.poner(restaurado && !trabajo && estado.ajustes.guiaVacia !== false);
}
// ---------- orchestrators, `paddock` commands, handoff, forward, loops ----------
const avisoT4 = (texto, tipo = '', ms, accion) => barraOrden.mostrarAviso(texto, tipo, ms, accion);
// The launcher fell back to --no-sandbox (see build/despues-empaquetar.js): say so once.
if (info.sinSandbox) { let visto = false; try { visto = localStorage.getItem('paddock-sin-sandbox') === '1'; localStorage.setItem('paddock-sin-sandbox', '1'); } catch {} if (!visto) avisoT4(S.dialogo.sinSandbox, 'mal', 30000); }
// ---------- Outside sessions, shared "needs you" cycle, default new console ----------
externasUi = crearExternasTarjetas({
  mundo: $('#mundo'), cables: $('#cables'), tablero, home, ajustes: () => estado.ajustes, agentes: () => estado.agentes, guardadas: (guardado.externas || []).filter((g) => !esIdTarjetaApp(g.id) || g.equipo),
  espacioActivo: () => espacios.activo, z: () => consolas.siguienteZ(), alCaja: () => { if (equipos) equipos.dibujar(); },
  usados: () => [...consolas.ordenadas().map((c) => c.nombre), ...(equipos ? espacios.todosLosEquipos().map((q) => q.nombre) : [])],
  ocupadas: (esp) => [...consolas.delEspacio(esp).map((c) => c.caja), ...externasUi.tarjetas().filter((c) => c.espacio === esp).map((c) => c.caja)],
  alCambiar: () => { barra(); asegurarFoco(); encuadreDeArranque(); }, alGuardar: () => guardarLuego(), alFoco: () => { consolas.enfocar(null); }, avisar: avisoT4, notificar: (t, x, id) => { window.paddock.avisar(t, x, id); if (x !== S.atasco.aviso(estado.ajustes.atasco ?? 10)) avisoCelular('necesita', (externasUi && externasUi.porId(id)) || { id, nombre: t }, x); }, alNueva: (c) => avisarNueva({ tipo: 'externa', c }),
  dictar: (d) => voz.dictarEn(d), pararDictado: () => voz.parar(),
  alQuitada: (c) => { if (filas && !c.tipo) filas.olvidar({ tipo: 'externa', id: c.id }); }, alFila: (c) => filas.dialogo({ tipo: 'externa', id: c.id }),
});
// Servers per agent: ":5173" chips in the header of each card (main/puertos.js sends { cardId: [{ puerto, pid, comando }] })
const puertosUi = crearPuertosUi({ confirmar, avisar: (t, k) => avisoT4(t, k), abrirVista: (c, url) => { const r = nodos.vista(url, { consola: c }); if (r) guardarLuego(); },
  tarjetas: () => [...consolas.ordenadas().map((c) => ({ el: c.puertosEl, id: c.id, consola: c })), ...externasUi.tarjetas().filter((c) => !c.tipo).map((c) => ({ el: c.puertosEl, id: c.id }))] });
window.paddock.puertos.alCambiar((m) => puertosUi.poner(m));
// New version notice in the top bar (main/ipc/version.js asks GitHub for the latest release).
crearVersionUi();
window.paddock.puertos.leer().then((m) => puertosUi.poner(m)).catch(() => {});
setInterval(() => { if (!document.hidden) puertosUi.reaplicar(); }, 5000);   // cards created after the last map arrived
// Right-click on an app block of the board: back to the dock (or its settings).
$('#mundo').addEventListener('contextmenu', (e) => {
  const card = e.target.closest('.consola.externa[data-tipo="app"]');
  if (!card) return;
  const t = externasUi.porId(card.dataset.externa); if (!t) return;
  e.preventDefault();
  const id = String(card.dataset.externa).replace(/^ap-/, '');
  menuApp(e.clientX, e.clientY + 40, [
    { txt: S.apps.menuDock, sub: S.apps.menuDockSub, ic: 'minimizar', fn: () => ponerEnTablero(id, t.nombre, false, { avisar: avisoT4, alAjustes: (a) => { estado.ajustes = a; panel.refrescar(); } }) },
    { txt: S.apps.menuAjustes, ic: 'ajustes', fn: () => abrirAjustesApps() }]);
});
const dock = crearDock({ avisar: avisoT4, apps: () => estado.ajustes.apps || [], alAjustes: (a) => { estado.ajustes = a; panel.refrescar(); }, abrirAjustes: () => abrirAjustesApps() });   // The apps are small icons (a dock at the bottom-left), not cards
barraOrden.enlazarExternas((x, t) => externasUi.enviar(x, t));
// Customize (brush): hide or show any block of the screen; saved in the settings.
// Widgets drawer (arrow on the right edge): notes, checklist, Now playing and the small widgets.
// Customize opens the drawer too: there a widget is pinned to the left toolbar (a click, or dragged to its place). Note and
// Preview already are rail tools: for them "pinned" just means not hidden.
const TOOLS_RIEL = ['nota', 'vista'];
const enRiel = (id) => (TOOLS_RIEL.includes(id) ? !(estado.ajustes.oculto || []).includes(id) : (estado.ajustes.rielWidgets || []).includes(id));
async function alternarRiel(id, poner, antesDe) {
  if (TOOLS_RIEL.includes(id)) { if (enRiel(id) !== poner) await interfaz.alternarOculto(id); }
  else {
    const l = (estado.ajustes.rielWidgets || []).filter((x) => x !== id);
    await guardarAj({ rielWidgets: poner ? [...l, id] : l, pantalla: '' }); pintarRielWidgets();
  }
  // a dragged row lands where it was dropped; a new pinned widget goes after the board tools; a tool shown again keeps its old place
  if (poner && (antesDe !== undefined || !TOOLS_RIEL.includes(id))) await interfaz.ponerEnRiel(TOOLS_RIEL.includes(id) ? id : 'w-' + id, antesDe === undefined ? 'presets' : antesDe);
  interfaz.repintar(); cajon.repintar();
}
// The pinned widgets as rail buttons (before the Layouts separator). A click shows that widget: the one already on this space, or a new one.
function pintarRielWidgets() {
  const riel = $('nav.riel'); if (!riel) return;
  riel.querySelectorAll(':scope > .bw').forEach((b) => b.remove());
  interfaz.olvidarRiel();
  const ancla = $('#b-presets').previousElementSibling && $('#b-presets').previousElementSibling.matches('hr') ? $('#b-presets').previousElementSibling : $('#b-presets');
  for (const c of estado.ajustes.rielWidgets || []) {
    const nom = S.cajon.nombres[c];
    riel.insertBefore(h('button', { id: 'bw-' + c, class: 'bw', type: 'button', title: S.cajon.verWidget(nom), 'aria-label': S.cajon.verWidget(nom), on: { click: () => (c === 'musica' ? nodos.musica() : nodos.verWidget(c)) } },
      icono(ICONO_WIDGET[c] || c, 18), h('span', { class: 'riel-nom' }, nom)), ancla);
  }
  interfaz.aplicar();
}
const cajon = crearCajon({ agregar: (c) => { if (c === 'vista') nodos.vista(); else if (c === 'nota' || c === 'lista') nodos.nuevo(c); else if (c === 'musica') nodos.musica(); else nodos.widget(c); }, enRiel, alternarRiel });
const guardarAj = async (c) => { estado.ajustes = await window.paddock.ajustes.guardar(c); return estado.ajustes; };   // a change by hand leaves the profile
const interfaz = crearInterfaz({ fijados: () => estado.ajustes.rielWidgets || [], quitarFijado: (c) => alternarRiel(c, false),
  alAbrir: () => cajon.abrir({ editar: true }), alCerrar: () => cajon.cerrar(),
  ocultos: () => estado.ajustes.oculto || [], guardar: async (l) => (await guardarAj({ oculto: l, pantalla: '' })).oculto,
  orden: () => estado.ajustes.orden || [], guardarOrden: async (l) => (await guardarAj({ orden: l, pantalla: '' })).orden,
  posiciones: () => estado.ajustes.posiciones || {}, guardarPos: async (p) => (await guardarAj({ posiciones: p, pantalla: '' })).posiciones,
  pantallas: () => estado.ajustes.pantallas || [], pantalla: () => estado.ajustes.pantalla || '',
  guardarVarios: async (c) => { const r = await guardarAj(c); if (c && 'rielWidgets' in c) { pintarRielWidgets(); cajon.repintar(); } return r; },
  fondo: { actual: () => estado.ajustes.fondo || '', guardar: async (archivo) => { await guardarAj({ fondo: archivo }); ponerFondo(estado.ajustes.fondo); } } });
aplicarInterfaz = () => interfaz.aplicar();
// Settings saved by an older layout (Select and Music on the rail, Shortcuts at the bottom-left…) move to this one once.
const migrarLayout = (estado.ajustes.interfazVersion || 0) < VERSION_INTERFAZ;
if (migrarLayout) await guardarAj({ ...migrarInterfaz(estado.ajustes), interfazVersion: VERSION_INTERFAZ }).catch((err) => console.error('layout migration', err));
pintarRielWidgets();
$('#b-pincel').addEventListener('click', (e) => interfaz.alternar(e.currentTarget));
// Right click on the brush: switch screen profile without opening Customize.
$('#b-pincel').addEventListener('contextmenu', (e) => {
  e.preventDefault();
  const l = estado.ajustes.pantallas || [], r = e.currentTarget.getBoundingClientRect();
  menuApp(r.right + 8, r.top, [...l.map((p) => ({ txt: p.nombre, sub: p.nombre === estado.ajustes.pantalla ? S.interfaz.enUso : '', ic: p.nombre === estado.ajustes.pantalla ? 'check' : 'pincel', fn: () => interfaz.usarPerfil(p) })),
    { txt: l.length ? S.interfaz.titulo : S.interfaz.guardarPerfilPrimero, ic: 'ajustes', fn: () => interfaz.abrir() }], { haciaAbajo: true });
});
// One list for the keyboard: the consoles of this space (by id), then the outside cards (by number). Each item is { tipo, c, caja }.
const itemsActivo = () => itemsTablero(consolas.delActivo(), externasUi.delActivo());
const itemActual = () => {
  if (externasUi.enfocada && externasUi.visible(externasUi.enfocada)) return { tipo: 'externa', c: externasUi.enfocada };
  return consolas.enfocada && consolas.visible(consolas.enfocada) ? { tipo: 'consola', c: consolas.enfocada } : null;
};
const vecinaUnificada = (dir) => vecinoItem(itemActual(), itemsActivo(), dir);
// Moves the keyboard and the camera to a console or an outside card; focus mode, if on, follows to the new one.
function saltarAItem(x) {
  if (!x) return;
  const conFoco = !!(consolas.enFoco || externasUi.enFoco);
  if (x.tipo === 'consola') {
    if (externasUi.enFoco) externasUi.salirFoco();
    externasUi.desenfocar();
    consolas.saltarA(x.c);
    if (conFoco && !consolas.enFoco) consolas.agrandar(x.c, true);
  } else {
    if (consolas.enFoco) consolas.salirFoco();
    if (externasUi.enFoco && externasUi.enFoco !== x.c) externasUi.salirFoco();
    if (!externasUi.visible(x.c)) { cambiarEspacio(x.c.espacio); }
    externasUi.irA(x.c);
    if (conFoco && !externasUi.enFoco) externasUi.agrandar(x.c, true);
  }
}
const saltarAExterna = (c) => saltarAItem({ tipo: 'externa', c });
// A card that appears outside the view (a new agent, a shell, an app block…): a pill on the edge of the board takes you to it.
avisoNuevas = crearAvisoNuevas({ tablero });
function avisarNueva(x) {
  if (!avisosListos) return;
  const vive = () => (x.tipo === 'consola' ? consolas.porId(x.c.id) === x.c && consolas.visible(x.c) : externasUi.tarjetas().includes(x.c) && externasUi.visible(x.c));
  avisoNuevas.nueva(() => (vive() ? x.c.caja : null), x.c.nombre, () => { if (vive()) saltarAItem(x); });
}
// N: next one that needs you, in the order of the "needs you" strip (the one waiting longest first); one at a time, wrapping around.
// An outside card is reached ON THE BOARD (Enter on it jumps to the real window).
const saltarSiguiente = () => (prioridad ? prioridad.siguiente() : false);
// A card of the Pit wall list (console or outside card), wherever it is: switches space and keeps focus mode like the other jumps.
const irACarta = (c) => (externasUi.tarjetas().includes(c) ? saltarAExterna(c) : saltarAItem({ tipo: 'consola', c }));
// New agents open in a REAL external terminal by default (Hyprland + paddock-run); the session then shows up as an outside card.
// "Inside Paddock" (setting or the picker switch), or no Hyprland / no terminal, opens the in-app console.
// git worktree add (main process) for a new console: → { carpeta, rama, preparar, copiados } or null (the error is shown).
async function nuevoWorktree(cwd, rama, nombre) {
  avisoT4(S.worktree.creando(rama || ''));
  const r = await window.paddock.worktree.crear(cwd, rama || '', nombre).catch((e) => ({ ok: false, error: String((e && e.message) || e) }));
  if (!r || !r.ok) { avisoT4(S.worktree.error((r && r.error) || ''), 'mal', 7000); return null; }
  avisoT4(S.worktree.creado(r.rama, (r.copiados || []).length));
  return r;
}
async function abrirAfuera(ag, cwd, memoria) {
  const r = await window.paddock.abrirFuera(ag.id, cwd, memoria).catch((e) => ({ ok: false, error: String((e && e.message) || e) }));
  if (r && r.ok) { avisoT4(S.externas.abiertaFuera(r.ws), '', 3500); return true; }
  avisoT4(S.externas.fallaFuera((r && r.error) || ''), 'mal', 6500);
  return false;
}
const alAfuera = (ag, op = {}) => ag.id === 'claude' && !op.dentro && !op.orquestador && !op.perfil && estado.ajustes.abrirAgentes !== 'dentro';
// Shift+T: a plain shell (the "Shell" agent) in the same folder: a real terminal outside (it shows up as a Shell card), or a console on the
// board when new agents open inside or there is no Hyprland.
async function nuevaShell() {
  const ag = estado.agentes.find((a) => a.id === 'shell' && a.instalado) || null;
  if (!ag) { abrirTerminal(); return null; }
  const f = consolas.enfocada && consolas.visible(consolas.enfocada) ? consolas.enfocada : null;
  const cwd = (f && f.cwd) || espacios.actual().cwd || estado.ajustes.recientes[0] || estado.ajustes.carpeta || home;
  if (estado.ajustes.abrirAgentes !== 'dentro' && await abrirAfuera(ag, cwd)) return null;
  const b = f ? (f.antes || f.caja) : null;
  const c = consolas.crear(ag, cwd, b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : null);
  consolas.saltarA(c);
  return c;
}
// Ctrl+T: Claude Code in the folder of the focused console (or the folder of this space), no picker, and the keyboard goes to it.
async function nuevaPorDefecto() {
  const ag = estado.agentes.find((a) => a.id === 'claude' && a.instalado) || null;
  if (!ag) { avisoT4(S.teclado.sinAgente, 'mal', 4000); abrirTerminal(); return null; }
  const f = consolas.enfocada && consolas.visible(consolas.enfocada) ? consolas.enfocada : null;
  const cwd = (f && f.cwd) || espacios.actual().cwd || estado.ajustes.recientes[0] || estado.ajustes.carpeta || home;
  if (alAfuera(ag) && await abrirAfuera(ag, cwd)) return null;
  const b = f ? (f.antes || f.caja) : null;
  const c = consolas.crear(ag, cwd, b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : null);
  consolas.saltarA(c);
  return c;
}
orq = crearOrquestador({ consolas, equipos: { lista: () => equipos.lista() }, cables: $('#cables'), selector, avisar: avisoT4, alGuardar: () => guardarLuego(), alCambiar: () => barra() });
loops = crearLoops({ consolas, avisar: avisoT4, notificar: (t, x) => window.paddock.avisar(t, x), home, alCambiar: () => { barra(); guardarLuego(); } });

// ---------- Pause all / Resume all (top bar, Ctrl+Shift+P): the emergency brake ----------
// Freezes every Paddock console (SIGSTOP to its process groups, in main) and pauses running laps; Resume all undoes exactly that.
// Agents in outside terminals are never signalled. Not on Windows (no POSIX signals): the control stays, disabled, with the reason.
filas = crearFilasUi({ consolas, externas: () => externasUi, loopDe: (c) => loops.loopDe(c), avisar: avisoT4, notificar: (t, x) => window.paddock.avisar(t, x), alCambiar: () => { guardarLuego(); } });
freno = crearFreno(loops.motor);
const sinFreno = false;   // paddock-win: Pause all works on Windows too (NtSuspendProcess, main/congelar.js)
let frenando = false;
function pintarFreno() {
  const b = $('#b-pausa'); if (!b || !freno) return;
  const reanudar = !sinFreno && accionFreno({ consolasPausadas: consolas.pausadas().length, lapsRetenidos: freno.lapsRetenidos() }) === 'reanudar';
  b.classList.toggle('on', reanudar); b.classList.toggle('no', sinFreno);
  b.setAttribute('aria-disabled', String(sinFreno)); b.setAttribute('aria-pressed', String(reanudar));
  $('#b-pausa-txt').textContent = reanudar ? S.pausa.reanudar : S.pausa.pausar;
  b.replaceChildren(h('span', { class: 'freno-ic' }, icono(reanudar ? 'play' : 'pausa', 14)), $('#b-pausa-txt'));
  b.title = sinFreno ? S.pausa.noWindows : reanudar ? S.pausa.reanudarTitulo : S.pausa.pausarTitulo;
  b.setAttribute('aria-label', reanudar ? S.pausa.reanudar : S.pausa.pausar);
  document.body.classList.toggle('hay-pausa', reanudar);
  // Shown only while it can do something: a Paddock console running or paused (or a lap it holds). Ctrl Shift P works anyway.
  const lista = consolas.lista(), ver = reanudar || congelables(lista).length + congeladas(lista).length > 0;
  if (b.hidden === ver) { b.hidden = !ver; if (aplicarInterfaz) aplicarInterfaz(); }
}
async function alternarPausa() {
  if (sinFreno) { avisoT4(S.pausa.noWindows, 'mal', 6000); return; }
  if (frenando) return; frenando = true;
  try {
    if (accionFreno({ consolasPausadas: consolas.pausadas().length, lapsRetenidos: freno.lapsRetenidos() }) === 'pausar') {
      const l = freno.pausarLaps();   // laps first: none fires into a console that is about to freeze
      const n = await consolas.congelar(consolas.lista());
      avisoT4(n || l ? S.pausa.pausadas(n, l) : S.pausa.nada, n || l ? 'mal' : '', 6000);
    } else {
      const n = await consolas.descongelar(consolas.lista());
      const l = freno.reanudarLaps();
      avisoT4(S.pausa.reanudadas(n, l), '', 4000);
    }
  } finally { frenando = false; pintarFreno(); barra(); }
}
const relay = crearRelay({ cables: $('#cables'), consolas });
const hilos = crearHilos({ cables: $('#cables'), consolas, obsidian, paresProyecto: () => (equipos ? equipos.lineasAuto() : []) });
iniciarRepos({ consolas, hilos });
traspaso = crearTraspaso({ consolas, avisar: avisoT4, relay });
reenvio = crearReenvio({ consolas, equipos: () => equipos.lista(), avisar: avisoT4, relay });
let ultimoTraspaso = null; // outcome of the last handoff (read by the automatic test)
const lanzarTraspaso = (o, spec) => { ultimoTraspaso = null; return traspaso.iniciar(o, spec).then((r) => { ultimoTraspaso = r || { ok: false, motivo: 'ignorado' }; return r; }); };
menuCab = crearMenuCab({
  consolas, agentes: () => estado.agentes, loopDe: (c) => loops.loopDe(c),
  alTraspasar: (o, spec) => lanzarTraspaso(o, spec), alLoop: (c) => loops.dialogo(c), alFila: (c) => filas.dialogo({ tipo: 'consola', id: c.id }), filaDe: (c) => filas.cantidad({ tipo: 'consola', id: c.id }), alConectar: (c) => orq.entrar(c),
  alDiagrama: (c) => diagramas.repo(c), alDiagramaAgente: (c) => diagramas.agente(c), alDiff: (c) => diffUi.abrir(c),
});
// What a `paddock` command may do (permissions: only consoles connected to the caller). The main process brings the requests.
api = crearApi({
  consolas: () => consolas.ordenadas(), equipos: () => equipos.lista(),
  equipoDe: (c) => { const q = equipos.lista().find((t) => t.id === c.equipo); return q ? q.nombre : ''; },
  tecla: (a) => teclasHypr.ejecutar(a),
  externas: () => externasUi.vivas(), enviarExterna: (x, t) => externasUi.enviar(x, t), enfocada: () => itemActual(),
  enviar: (c, t) => consolas.enviar(c, t), dictar: (t) => barraOrden.ponerTexto(t), leer: (c, n) => consolas.leerLineas(c, n),
  alConectar: () => { orq.refrescar(); guardarLuego(); barra(); },
  ahora: () => Date.now(), dormir: (ms) => new Promise((ok) => setTimeout(ok, ms)),
  // `paddock preview <url>`: a Preview linked to the calling console (its own one is reused)
  abrirVista: (origen, url) => { const r = nodos.vista(url, { consola: origen }); if (!r) throw new Error('The board has too many items.'); guardarLuego(); return { url: r.nueva ? r.n.url : url, nueva: r.nueva }; },
  crear: async ({ agente, carpeta, nombre, origen }) => {
    const q = agente.toLowerCase();
    const ag = estado.agentes.find((a) => a.id === q || a.nombre.toLowerCase() === q);
    if (!ag) throw new Error(`There is no agent "${agente}". Available: ${estado.agentes.map((a) => a.id).join(', ')}.`);
    if (!ag.instalado) throw new Error(`${ag.nombre} is not installed or not in the PATH.`);
    const enfocadaAntes = consolas.enfocada;
    const c = consolas.crear(ag, carpeta || origen.cwd, { x: origen.caja.x + origen.caja.w / 2, y: origen.caja.y + origen.caja.h + 260 }, { nombre: nombre || undefined, espacio: origen.espacio });
    const t0 = Date.now();
    while (c.pty == null && c.estado !== 'error' && Date.now() - t0 < 6000) await new Promise((ok) => setTimeout(ok, 100));
    if (c.estado === 'error') throw new Error(`${ag.nombre} could not start. Check its command in Settings.`);
    if (enfocadaAntes && consolas.porId(enfocadaAntes.id)) consolas.enfocar(enfocadaAntes);
    return c;
  },
});
window.paddock.puente.alPeticion(async (id, req) => window.paddock.puente.responder(id, await api.manejar(req)));

const encuadrarTodo = (animar = true) => tablero.encuadrar([CENTRO, ...consolas.cajas(), ...externasUi.cajas()], animar);
// Start-up framing: outside cards and the dock arrive a moment after the window opens, so the view is framed again when the
// number of cards or the size of the dock changes, until the person touches the board (or a few seconds pass).
let arranque = true, cuentaArranque = -1;
function encuadreDeArranque() {
  if (!arranque || !restaurado) return;
  const n = consolas.cajas().length + externasUi.cajas().length;
  if (n === cuentaArranque) return;
  cuentaArranque = n; encuadrarTodo(false);
}
{
  const fin = () => { arranque = false; obs.disconnect(); for (const ev of ['pointerdown', 'wheel', 'keydown']) window.removeEventListener(ev, fin, true); };
  const obs = new ResizeObserver(() => { if (arranque && restaurado) { cuentaArranque = -1; encuadreDeArranque(); } });
  for (const sel of ['.dock-apps', '.barra-orden']) { const el = document.querySelector(sel); if (el) obs.observe(el); }
  for (const ev of ['pointerdown', 'wheel', 'keydown']) window.addEventListener(ev, fin, true);
  setTimeout(fin, 6000);
}
presets = crearPresets({ consolas, espacios, tablero, selector, equipos, encuadrar: () => encuadrarTodo() });
mapa = crearMapa({ consolas, espacios, equipos, home, alIr: (c) => (externasUi.tarjetas().includes(c) ? saltarAExterna(c) : consolas.irA(c)), loops, externas: externasUi, alOrdenar: () => ordenarTablero() });
// Radio: every pending permission or question in one tray, answered without opening the terminal. Keys go by the road each card already
// uses: the pty of a Paddock console, paddock-run for an outside session.
const carpetaCorta = (r) => String(r || '').replace(/\/+$/, '').split('/').pop() || '';
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
radio = crearRadio({
  fuentes: () => ({
    consolas: consolas.lista().map((c) => ({ id: c.id, nombre: c.nombre, color: c.color, proyecto: carpetaCorta(c.proyecto || c.cwd), agente: c.agente, estado: c.congelada ? 'pausada' : c.estado, mensaje: c.mensaje, desde: c.desde,
      vivo: consolas.vivo(c), lineas: c.estado === 'necesita' ? (() => { try { return consolas.leerLineas(c, 10).filter((l) => l.trim()); } catch { return []; } })() : [] })),
    externas: externasUi ? externasUi.tarjetas().map((c) => ({ id: c.id, nombre: c.nombre, color: c.color, proyecto: carpetaCorta(c.proyecto || c.carpeta), estado: c.estado, desde: c.desde, fin: c.fin, tipo: c.tipo, puedeOrdenes: c.puedeOrdenes, pedido: c.vista && c.vista.pedido })) : [],
  }),
  enviar: async (item, pasos) => {
    if (item.origen === 'consola') {
      const c = consolas.porId(item.id);
      if (!c || !consolas.vivo(c) || c.estado !== 'necesita') return false;
      for (const [k, p] of pasos.entries()) {
        if (k) await esperar(260);   // the agent needs a moment to leave its prompt before the text arrives
        if (!consolas.vivo(c)) return false;
        if (p.tipo === 'tecla') window.paddock.pty.escribir(c.pty, p.dato); else if (consolas.enviar(c, p.dato) === 'rechazada') return false;
      }
      return true;
    }
    const c = externasUi.porId(item.id);
    if (!c || c.fin || !c.puedeOrdenes || c.estado !== 'necesita') return false;
    for (const [k, p] of pasos.entries()) {
      if (k) await esperar(260);
      const r = await window.paddock.externas.enviar(c.id, p.dato, ...(p.tipo === 'tecla' ? ['keys'] : [])).catch(() => null);
      if (!r || !r.ok) return false;
    }
    return true;
  },
  abrir: (item) => { if (item.origen === 'consola') { const c = consolas.porId(item.id); if (c) consolas.irA(c); } else { const c = externasUi.porId(item.id); if (c) saltarAExterna(c); } },
  avisar: (t, tipo) => avisoT4(t, tipo, 6000),
});
// Fuel: the context meter in the footer of each card. From 80% it offers Relay to a new session (the Relay that already exists).
const relayNueva = (c) => lanzarTraspaso(c, { agente: c.agente });
combustible = crearCombustible({
  consolas: () => consolas.lista(), externas: () => (externasUi ? externasUi.tarjetas() : []),
  puedeRelay: (c) => consolas.lista().includes(c) && consolas.vivo(c) && !!traspaso, alRelay: relayNueva,
  alCruzar: (c, pct) => {
    const propia = consolas.lista().includes(c);
    avisoT4(S.combustible.aviso(c.nombre, pct), 'mal', 15000, propia && traspaso ? { texto: S.combustible.relay, fn: () => relayNueva(c) } : undefined);
    avisoCelular('combustible', c, S.combustible.avisoCelular(pct));
  },
  alAbrir: (c) => { if (consolas.lista().includes(c)) consolas.irA(c); else saltarAExterna(c); },
});
prioridad = crearPrioridad({
  items: () => mapa.items({ mensajes: false }), alIr: irACarta, consolas, externas: externasUi, equipos, tablero, contenedor: $('#tablero'),
  nodosActivos: () => (nodos ? nodos.lista().filter((n) => n.espacio === espacios.activo) : []),
  ajustes: () => estado.ajustes, avisar: avisoT4, alGuardar: () => guardarLuego(), antesDeOrdenar: () => salirDeFoco(),
  alMas: () => { if (!mapa.abierto) alternarMapa(); }, sinMovimiento,
});
function ordenarTablero() { return prioridad.ordenar(); }
// "While you were away": it only listens to the state of the consoles and the outside cards; a click on a line jumps like the "needs you" strip.
crearAusenciaUi({ consolas, externas: externasUi, alIr: irACarta });
// ---------- plan meter, usage panel, git panel ----------
// Budget alerts (Settings › Notifications): the toast offers "Pause all", but never resumes by mistake.
const pausarDesdeAviso = () => { if (accionFreno({ consolasPausadas: consolas.pausadas().length, lapsRetenidos: freno.lapsRetenidos() }) === 'pausar') alternarPausa(); };
plan = crearPlan({ contenedor: $('#plan'), consolas, perfiles: () => estado.perfiles || [], avisar: (t, tipo, ms, accion) => avisoT4(t, tipo, ms || 5000, accion), notificar: (t, x) => window.paddock.avisar(t, x),
  ajustes: () => estado.ajustes, alPausar: pausarDesdeAviso });
crearPresupuesto({ ajustes: () => estado.ajustes, avisar: avisoT4, notificar: (t, x) => window.paddock.avisar(t, x), alPausar: pausarDesdeAviso });
window.paddock.plan.alUso(({ consola, uso }) => { const c = consolas.porId(consola); if (!c) return; consolas.ponerUso(c, uso); plan.alUso(c, uso); combustible.alUso(c, uso); });
gitUi = crearGit({ consolas, home, avisar: (t, tipo) => avisoT4(t, tipo), alDiff: (c) => diffUi.abrir(c), alDiffCheckpoint: (c, o) => diffUi.abrir(c, o), intervalo: new URLSearchParams(location.search).get('prueba') === '1' ? 1500 : 30000 }); // 30 s (1.5 s in the automatic test)
diffUi = crearDiff({ consolas, externas: externasUi, avisar: (t, tipo) => avisoT4(t, tipo), confirmar });
paralelo = crearParalelo({ consolas, equipos, agentes: () => estado.agentes, recientes: () => estado.ajustes.recientes || [], defecto: () => espacios.actual().cwd, home, nuevoWorktree, diff: diffUi, avisar: (t, tipo, ms) => avisoT4(t, tipo, ms), alCambiar: () => guardarLuego() });
usoPanel = crearUso({ consolas, home, alAbrir: () => { mapa.cerrar(); panel.cerrar(); memoria.cerrar(); } });
// Right rail › Performance: CPU and memory of every terminal (inside and outside) and app block, measured from /proc while open.
const rendimiento = crearRendimiento({
  fuentes: () => [
    ...consolas.ordenadas().filter((c) => Number.isInteger(c.pid)).map((c) => ({ id: c.id, nombre: c.nombre, tipo: /claude/i.test(`${c.agente && c.agente.id} ${c.agente && c.agente.nombre}`) ? 'claude' : 'shell', pid: c.pid })),
    ...externasUi.lista().filter((x) => Number.isInteger(x.pid)).map((x) => ({ id: x.id, nombre: (externasUi.porId(x.id) || x).nombre || x.nombre || '', tipo: x.tipo === 'shell' ? 'shell' : x.tipo === 'app' ? 'app' : 'claude', pid: x.pid })),
  ],
  enfocar: (id) => { const t = externasUi.porId(id); if (t) { saltarAExterna(t); return; } const c = consolas.porId(id); if (c) saltarAItem({ tipo: 'consola', c }); },
  alAbrir: () => { mapa.cerrar(); panel.cerrar(); memoria.cerrar(); usoPanel.cerrar(); },
});
$('#b-rendimiento').addEventListener('click', () => rendimiento.alternar());
// ---------- notes, kanban, drawing, images, diagrams, memory ----------
destino = crearDestino({ consolas });
const ensenar = (n) => tablero.encuadrar([n.caja]);
nodos = crearNodos({
  cables: $('#cables'), mundo: $('#mundo'), tablero, contenedor: $('#tablero'), consolas, espacioActivo: () => espacios.activo,
  alGuardar: () => guardarLuego(), alCaja: () => { if (equipos) equipos.dibujar(); }, alCambiar: () => pintarGuia(),
  // Agents widget = a small Pit wall: consoles on the board plus agents running in outside terminals.
  agentesTablero: (todos, esp) => [
    ...(todos ? consolas.lista() : consolas.delEspacio(esp)).map((c) => ({ id: c.id, nombre: c.nombre, estado: c.estado, cwd: c.cwd, ir: () => consolas.saltarA(c) })),
    ...(externasUi ? externasUi.paraMapa() : []).filter((i) => todos || i.espacioId === esp).map((i) => ({ id: i.id, nombre: i.nombre, estado: i.estado, cwd: i.carpeta, ir: () => saltarAExterna(i.c) }))],
  carpetaEspacio: (id) => (espacios.lista.find((e) => e.id === id) || espacios.actual()).cwd || estado.ajustes.carpeta || home, avisar: avisoT4, acento: () => estado.ajustes.acento, elegirConsola: (ancla, titulo) => destino.elegir(ancla, titulo),
});
// Kanban "Auto-assign": snapshot of the agents (consoles of Paddock + outside sessions that take orders) and delivery through the
// same paths as the order bar (consolas.enviar / externasUi.enviar). Runs on every console state change and on a timer.
const arranqueReparto = Date.now();   // short grace after start so agents can come back before a held card is judged gone
const agentesReparto = () => [
  ...consolas.lista().map((c) => ({ clave: 'c:' + c.id, nombre: c.nombre, estado: c.estado, espacio: c.espacio, fin: c.pty === null || c.pty === undefined, puedeOrdenes: true, ocupado: !!(c.congelada || (c.cola && c.cola.cantidad)) })),
  ...(externasUi ? externasUi.vivas() : []).map((x) => ({ clave: 'x:' + x.id, nombre: x.nombre, estado: x.estado, espacio: x.espacio, fin: !!x.fin, puedeOrdenes: !!x.puedeOrdenes, ocupado: !!x.enCola })),
].sort((a, b) => (a.clave < b.clave ? -1 : 1));
const enviarReparto = async (a, texto) => {
  if (a.clave.startsWith('c:')) { const c = consolas.porId(Number(a.clave.slice(2))); return c ? consolas.enviar(c, texto) : 'rechazada'; }
  const x = externasUi && externasUi.porId(a.clave.slice(2));
  return x ? externasUi.enviar(x, texto) : 'rechazada';
};
function repartoKanban() {
  if (!restaurado || !nodos || !externasUi || Date.now() - arranqueReparto < 15000) return;
  nodos.kanban.repartir(agentesReparto(), enviarReparto);
}
setInterval(repartoKanban, 2000);
nodos.kanban.conectar({ agentes: agentesReparto, enviar: enviarReparto });
guia = crearGuiaVacia({ tablero, terminal: () => abrirTerminal(), agente: () => abrirAgente(), vista: () => nodos.vista() });
diagramas = crearDiagramas({ consolas, nodos, avisar: avisoT4, ver: ensenar });
// A console printed a local address: "Open preview" on its header (never opens by itself).
// A page opened for a console of a team joins that team; inside a team it opens by itself (outside sessions: see autoVistas below).
const vistaEnEquipo = (c, url, auto = false) => {
  const r = nodos.vista(url, { consola: c, quieto: auto });
  if (r && r.nueva && c.equipo) { nodos.asignarEquipo(r.n, c.equipo); if (equipos) equipos.refrescar(); }
  if (r && r.nueva && auto) avisoT4(S.vista.auto(c.nombre, url), '', 5000);
  return r;
};
ofertasVista = crearOfertas({ abrir: (c, url, o = {}) => vistaEnEquipo(c, url, !!o.auto), autoAbrir: (c) => !!c.equipo, yaMostrada: (c, url) => { const n = nodos.vistas.deConsola(c); return !!(n && n.url === url); },
  comprobar: async (texto) => { const r = await window.paddock.vista.archivo(texto); return r && !r.error ? r.url : ''; } });
iniciarDesencimar({ consolas, espacios, externas: () => externasUi, nodos: () => nodos, restaurado: () => restaurado, guardarLuego });
iniciarAutoVistas({ externas: () => externasUi, nodos: () => nodos, vistaEnEquipo });
notaBoveda = crearNotaBoveda({ elegirConsola: (ancla, titulo) => destino.elegir(ancla, titulo), consolas, avisar: avisoT4, notasApp: () => estado.ajustes.notasApp });
memoria = crearMemoria({
  consolas, home, carpetaPorDefecto: () => espacios.actual().cwd || estado.ajustes.carpeta || home, elegirConsola: (ancla, titulo) => destino.elegir(ancla, titulo), avisar: avisoT4,
  elegirBoveda, ajustes: () => estado.ajustes, guardarAjustes: async (c) => { estado.ajustes = await window.paddock.ajustes.guardar(c); return estado.ajustes; },
  alAbrir: () => { mapa.cerrar(); panel.cerrar(); usoPanel.cerrar(); rendimiento.cerrar(); },
});
const alternarAjustes = () => { mapa.cerrar(); usoPanel.cerrar(); memoria.cerrar(); rendimiento.cerrar(); panel.alternar(); };
function abrirAjustesApps() { mapa.cerrar(); usoPanel.cerrar(); memoria.cerrar(); panel.abrirEn('apps'); }
const alternarMapa = () => { if (!mapa.abierto) { panel.cerrar(); usoPanel.cerrar(); memoria.cerrar(); rendimiento.cerrar(); } mapa.alternar(); };
// ---------- first-start welcome (4 short steps, skippable, shown once) and the guided tour ----------
const PANTALLAS_INICIO = { completa: [], limpia: ['lapiz', 'uso', 'memoria'], minima: ['grupo', 'nota', 'vista', 'lapiz', 'presets', 'memoria', 'uso', 'sistema', 'activas', 'dock'] };
const recorrido = crearRecorrido();
let ocultoAntes = null;   // the screen before the welcome's "Make it yours" preview, to put back on Skip
const bienvenida = crearBienvenida({
  estado: () => estado, home, notas: () => obsidian.notas, elegirBoveda, guardarAjustes: async (c) => { estado.ajustes = await window.paddock.ajustes.guardar(c); panel.refrescar(); },
  abrirSelector: () => abrirTerminal(),
  // "Make it yours": Everything / Clean / Minimal hide nothing, a few or most blocks (previewed live; Customize undoes any of it).
  ponerPantalla: async (id) => { if (ocultoAntes === null) ocultoAntes = estado.ajustes.oculto || []; await guardarAj({ oculto: PANTALLAS_INICIO[id] || [], pantalla: '' }); interfaz.aplicar(); },
  alTerminar: async ({ widgets = [], tour = false, saltada = false } = {}) => {
    if (saltada && ocultoAntes !== null) { await guardarAj({ oculto: ocultoAntes }); interfaz.aplicar(); }   // Skip undoes the preview
    ocultoAntes = null;
    estado.ajustes = await window.paddock.ajustes.guardar({ bienvenida: true });
    const nuevos = widgets.map((w) => nodos.widget(w)).filter(Boolean);
    if (nuevos.length) { nodos.seleccionar(null); tablero.encuadrar(nuevos.map((n) => n.caja)); }
    if (tour) setTimeout(() => recorrido.abrir(), widgets.length ? 700 : 250);
  },
});
// ---------- dictation (hold Space or the microphone button) ----------
const voz = crearVoz({ barra: barraOrden, ajustes: () => estado.ajustes, avisar: (t, tipo, ms, acc) => barraOrden.mostrarAviso(t, tipo, ms, acc), abrirAjustes: () => { if (!panel.abierto) alternarAjustes(); panel.abrirEn('voz'); } });
$('#b-uso').addEventListener('click', () => { rendimiento.cerrar(); usoPanel.alternar(); });
$('#b-memoria').addEventListener('click', () => { rendimiento.cerrar(); memoria.alternar(); });
$('#b-terminal').addEventListener('click', () => abrirTerminal());
$('#b-nueva').addEventListener('click', () => abrirAgente());
$('#b-grupo').addEventListener('click', () => abrirGrupo());
$('#b-vista').addEventListener('click', () => nodos.vista());
for (const b of $$('[data-abre-presets]')) b.addEventListener('click', (e) => presets.abrir(e.currentTarget));
$('#b-ajustes').addEventListener('click', alternarAjustes);
$('#activas').addEventListener('click', alternarMapa);
$('#b-pausa').addEventListener('click', () => alternarPausa());   // the "N active" pill opens the Pit wall
// The counter also counts outside cards that are not agents yet (a new Claude asking to trust its folder); the queue skips them, so jump there.
const saltarANecesitaSuelta = () => { const c = externasUi.tarjetas().find((t) => t.estado === 'necesita' && !t.fin); if (c) saltarAExterna(c); return !!c; };
$('#necesitan').addEventListener('click', () => { combustible.cerrar(); radio.alternar(); });   // the pill opens the Radio; N still jumps to the next that needs you
$('#retomar-todas').addEventListener('click', () => consolas.retomarTodas());
$('#b-ayuda').addEventListener('click', () => ayuda.abrir());
// Click on a notification: that outside card (where its answer buttons are), or the next one that needs you.
window.paddock.alSaltar((id) => { const c = id ? externasUi.porId(String(id)) : null; if (c && !c.fin) { saltarAExterna(c); setTimeout(() => { if (c.lineaEl && !c.lineaEl.hidden) c.escEl.focus(); }, 350); } else saltarSiguiente(); });
// Canvas right-click › App (the rail button is gone; the dock opens an app and adds its block): the apps of the dock (open windows and favorites) → shown on the board as a live block; one already there → jump to it.
function menuApps(x, y) {   // opens downwards from (x, y)
  const conf = estado.ajustes.apps || [];
  const lista = dock.lista().filter((a) => a.tipo === 'ventana' || a.auto);
  const enTablero = externasUi.tarjetas().filter((c) => c.tipo === 'app');
  const items = enTablero.map((c) => ({ txt: c.nombre, sub: S.riel.appYaEsta, ic: 'apps', app: c.id, fn: () => saltarAExterna(c) }));
  for (const a of lista) {
    if (enTablero.some((c) => String(c.id).replace(/^ap-/, '') === a.id)) continue;
    items.push({ txt: a.nombre, sub: a.estado === 'closed' ? S.riel.appCerrada : S.riel.appsTitulo, ic: 'apps', app: a.id, fn: () => ponerEnTablero(a.id, a.nombre, true, { avisar: avisoT4, alAjustes: (aj) => { estado.ajustes = aj; panel.refrescar(); } }) });
  }
  items.push({ txt: S.agregarApp.otra, sub: S.agregarApp.otraSub, ic: 'mas', fn: () => abrirAgregarApp({ x: x + 150, y, bloque: true, avisar: avisoT4, alAjustes: (aj) => { estado.ajustes = aj; panel.refrescar(); } }) });
  items.push({ txt: S.riel.appsAjustes, ic: 'ajustes', fn: () => abrirAjustesApps() });
  menuApp(x, y, items, { haciaAbajo: true });
}
// Right rail › System widget.
for (const b of $$('[data-widget]')) b.addEventListener('click', () => nodos.widget(b.dataset.widget));
// Right-click › Image: pick image files; they land where the board was clicked (or in the middle of the view).
const elegirImagen = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', multiple: true, hidden: true });
document.body.append(elegirImagen);
let dondeImagen = null;
elegirImagen.addEventListener('change', () => { const f = [...elegirImagen.files]; elegirImagen.value = ''; if (f.length) nodos.imagenes.agregarArchivos(f, dondeImagen || tablero.centroMundo()); dondeImagen = null; });
const pedirImagen = (pos = null) => { dondeImagen = pos; elegirImagen.click(); };
// Right-click on the empty board: the same "add" menu as the left rail, placed where you clicked.
$('#tablero').addEventListener('contextmenu', (e) => {
  // Anything that is not a card or a control counts as "empty board" (also the empty-vault message in the middle and the notes cloud).
  if (e.target.closest('.consola, .nodo, button, a, input, textarea, select, .flotante, .panel, .mapa, [contenteditable]')) return;
  e.preventDefault();
  const cx = e.clientX, cy = e.clientY, p = tablero.aMundo(cx, cy);
  const crear = (herr) => () => { nodos.usar(herr); $('#tablero').dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: cx, clientY: cy, bubbles: true, cancelable: true })); };
  menuApp(cx + 2, cy + 2, [
    { txt: S.riel.terminal, sub: S.riel.terminalSub, ic: 'nuevaConsola', fn: () => abrirTerminal() },
    { txt: S.riel.agente, sub: S.riel.agenteSub, ic: 'chispa', fn: () => abrirAgente() },
    { txt: S.riel.app, sub: S.riel.appTitulo, ic: 'apps', fn: () => menuApps(cx + 2, cy + 2) },
    { txt: S.riel.vista, sub: S.riel.vistaSub, ic: 'globo', fn: () => nodos.vista('', { donde: p }) },
    { txt: S.riel.nota, ic: 'nota', fn: crear('nota') },
    { txt: S.riel.lista, ic: 'lista', fn: crear('lista') },
    { txt: S.riel.dibujar, ic: 'lapiz', fn: () => nodos.usar('lapiz') },
    { txt: S.riel.imagen, ic: 'imagen', fn: () => pedirImagen(p) },
    { txt: S.prioridad.ordenar, sub: S.prioridad.ordenarSub, ic: 'presets', fn: () => ordenarTablero() },
  ], { haciaAbajo: true });
});
$('#z-mas').addEventListener('click', () => tablero.zoomPaso(1.25));
$('#z-menos').addEventListener('click', () => tablero.zoomPaso(1 / 1.25));
$('#z-pct').addEventListener('click', () => encuadrarTodo());
// Click on the empty board: no focused console and no selection (the keyboard goes back to the board).
$('#tablero').addEventListener('pointerdown', (e) => { if (e.button === 0 && (e.target.id === 'tablero' || e.target.id === 'mundo')) { consolas.enfocar(null); if (!e.shiftKey) equipos.limpiar(); } });

// Window controls (Linux and Windows; on Mac the system traffic lights are used).
if (info.plataforma === 'darwin') $$('#pista kbd').filter((k) => k.textContent === 'Ctrl').forEach((k) => { k.textContent = '⌘'; });
if (info.plataforma !== 'darwin') {
  $('#v-min').addEventListener('click', () => window.paddock.ventana.accion('minimizar'));
  $('#v-max').addEventListener('click', () => window.paddock.ventana.accion('maximizar'));
  $('#v-cerrar').addEventListener('click', () => window.paddock.ventana.accion('cerrar'));
  const ponerMax = ({ maximizada }) => { const b = $('#v-max'); b.replaceChildren(icono(maximizada ? 'restaurar' : 'maximizar', 14)); b.title = maximizada ? S.barra.restaurar : S.barra.maximizar; document.body.classList.toggle('maximizada', maximizada); };
  window.paddock.ventana.alCambiar(ponerMax); window.paddock.ventana.estado().then(ponerMax);
  $('.barra').addEventListener('dblclick', (e) => { if (!e.target.closest('button, .pildora')) window.paddock.ventana.accion('maximizar'); });
} else $('#controles').remove();

// ---------- command palette (Ctrl K on the board, Ctrl Shift E anywhere): every action, console, space, note and catalog agent ----------
// Search past conversations (palette "?" mode): Enter resumes the conversation in a new console of its folder (the same `claude --resume <id>` as the board restore).
function retomarSesion(r) {
  const ag = estado.agentes.find((a) => a.id === 'claude' && a.instalado && a.resume && a.resume.length) || null;
  if (!ag) { avisoT4(S.paleta.sesionSinClaude, 'mal', 4000); return; }
  if (!r.carpetaOk) { avisoT4(S.paleta.sesionSinCarpeta, 'mal', 4000); return; }
  const c = consolas.crear(ag, r.cwd, null, { sessionId: r.id, retomarYa: true, perfil: r.perfil || '' });
  if (c) consolas.saltarA(c);
}
const buscarSesiones = async (q) => (await window.paddock.sesiones.buscar(q)).map((r) => ({ id: 'sesion:' + r.id, grupo: 'sesiones', ic: 'reiniciar',
  txt: (r.cwd || '').split('/').filter(Boolean).pop() || r.carpeta, claves: r.cwd || '',
  sub: `${new Date(r.fecha).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} · ${S.paleta.sesionRol(r.rol)}: ${r.frag}`, fn: () => retomarSesion(r) }));
const ctxPaleta = {
  buscarSesiones: () => paleta.abrir('? '),
  abrirTerminal, abrirAgente, nuevaPorDefecto, nuevaShell, abrirGrupo: () => $('#b-grupo').click(), ordenar: () => ordenarTablero(),
  nodo: (t) => nodos.nuevo(t), dibujar: () => nodos.usar('lapiz'), imagen: () => pedirImagen(), vista: () => nodos.vista(''), musica: () => nodos.musica(), widget: (w) => nodos.widget(w),
  app: () => menuApps(innerWidth / 2 - 140, innerHeight / 3), hayPausa: () => document.body.classList.contains('hay-pausa'), alternarPausa, saltarSiguiente,
  layouts: () => presets.abrir($('#b-presets')), encuadrar: () => encuadrarTodo(), barraOrden: () => barraOrden.enfocar(), nuevoEspacio,
  radio: () => { combustible.cerrar(); radio.abrir(); }, combustible: () => { radio.cerrar(); combustible.abrir(); },
  mapa: () => { if (!mapa.abierto) alternarMapa(); }, memoria: () => { rendimiento.cerrar(); memoria.abrir(); }, uso: () => { rendimiento.cerrar(); usoPanel.abrir(); }, sistema: () => rendimiento.abrir(),
  personalizar: () => interfaz.abrir(), ajustes: (tab) => { if (!tab) { if (!panel.abierto) alternarAjustes(); return; } mapa.cerrar(); usoPanel.cerrar(); memoria.cerrar(); rendimiento.cerrar(); panel.abrirEn(tab); },
  ayuda: (p) => ayuda.abrir(p), recorrido: () => recorrido.abrir(),
  // Queue a prompt for the focused agent (a console, or an outside card that takes orders)
  filaEnfocada: () => { const it = itemActual(); if (!it) { avisoT4(S.filas.sinAgente, 'mal'); return; } filas.dialogo({ tipo: it.tipo, id: it.c.id }); },
  paralelo: () => paralelo.abrirDialogo(), compararParalelo: () => paralelo.abrirComparar(), hayParalelo: () => !!(paralelo && paralelo.hay()),
  worktreeEnfocado: () => !!(consolas.enfocada && consolas.visible(consolas.enfocada) && consolas.enfocada.git && consolas.enfocada.git.worktree),
  revisarWorktree: () => { const f = consolas.enfocada; if (f && f.git && f.git.worktree) diffUi.abrir(f); },
};
const paleta = crearPaleta({
  buscar: buscarSesiones,
  items: () => [
    ...accionesPaleta(ctxPaleta),
    ...consolas.ordenadas().map((c) => ({ id: 'consola:' + c.id, grupo: 'consolas', txt: c.nombre, estado: c.estado, claves: `${(c.agente && c.agente.nombre) || ''} ${c.cwd || ''}`,
      sub: [S.estados[c.estado] || '', (c.agente && c.agente.nombre) || S.paleta.consola, (espacios.porId(c.espacio) || {}).nombre || ''].filter(Boolean).join(' · '), fn: () => consolas.irA(c) })),
    ...externasUi.tarjetas().map((c) => ({ id: 'externa:' + c.id, grupo: 'consolas', txt: c.nombre, estado: c.estado, claves: `${c.carpeta || ''} ${c.tipo || 'claude'}`,
      sub: [S.estados[c.estado] || '', c.tipo === 'app' ? S.riel.app : S.paleta.afuera, (espacios.porId(c.espacio) || {}).nombre || ''].filter(Boolean).join(' · '), fn: () => saltarAExterna(c) })),
    ...espacios.lista.map((e) => ({ id: 'espacio:' + e.id, grupo: 'espacios', txt: e.nombre, ic: 'carpeta', sub: e.id === espacios.activo ? S.paleta.espacioActual : S.paleta.espacio, claves: e.cwd || '', fn: () => cambiarEspacio(e.id) })),
    ...Array.from({ length: obsidian.notas }, (_, i) => obsidian.nota(i)).filter(Boolean).map((n) => ({ id: 'nota:' + n.r, grupo: 'notas', txt: n.t, ic: 'nube', sub: S.paleta.nota(n.c), claves: n.r,
      fn: () => window.paddock.boveda.abrir(n.r).catch((e) => avisoT4(String((e && e.message) || e), 'mal')) })),
  ],
  // Agents of the catalog not added yet: "Add Copilot…" adds it (when installed) and opens the Agent panel.
  extra: async () => (await window.paddock.ajustes.catalogo().catch(() => [])).filter((a) => !a.agregado).map((a) => ({ id: 'catalogo:' + a.id, grupo: 'catalogo', txt: S.paleta.agregar(a.nombre), ic: 'chispa',
    sub: a.instalado ? a.comando : S.paleta.noInstalado, claves: `${a.nombre} ${a.comando} agent`,
    fn: async () => { if (a.instalado) { const l = await window.paddock.ajustes.agregarCatalogo(a.id).catch(() => null); if (l) estado.agentes = l; } abrirAgente(); } })),
});

// ---------- keyboard ----------
// Inside a terminal only Ctrl+Shift shortcuts work (plus Ctrl+T, Ctrl+, and Ctrl+Tab); outside, plain Ctrl and single-key ones work too.
// Ctrl+Shift: F focus mode · arrows / H J K L nearest console · 1…9 console n · T picker · O outside list · B order bar · N next that needs you.
function irAConsola(n) { saltarAItem(itemsActivo()[n - 1]); }
const DIRECCION = { ArrowLeft: 'izq', ArrowRight: 'der', ArrowUp: 'arriba', ArrowDown: 'abajo', h: 'izq', l: 'der', k: 'arriba', j: 'abajo' };
// O: quick way to the outside cards: the one that needs you (or the first). Again: the next one.
function irAExterna() {
  const t = externasUi.delActivo().sort((a, b) => a.n - b.n);
  if (!t.length) return false;
  const act = externasUi.enfocada, necesitan = t.filter((c) => c.estado === 'necesita' && !c.fin);
  const lista = necesitan.length ? necesitan : t, i = lista.indexOf(act);
  saltarAExterna(lista[(i + 1) % lista.length]);
  return true;
}
// Focus mode toggle: leaves it when on, enters it for the focused console otherwise.
function alternarFoco() {
  const fe = externasUi.enFoco || externasUi.enfocada;
  if (consolas.enFoco || (consolas.enfocada && !externasUi.enFoco)) { const f = consolas.enFoco || consolas.enfocada; if (f) consolas.agrandar(f, true); }
  else if (fe) externasUi.agrandar(fe, true);
}
// `paddock key …` (Hyprland binds run the CLI because Hyprland cannot hand Super keys to Paddock while it is focused). See teclas-hypr.js.
const teclasHypr = crearTeclas({
  actual: itemActual, items: itemsActivo, vecina: vecinaUnificada, ir: saltarAItem,
  dialogoAbierto: () => !!document.querySelector('.velo-dialogo'),
  mover: (x, dir) => {
    const c = x.c;
    if (c.antes) return false;   // enlarged / focus mode: it is not on the board grid
    const p = desplazar(c.caja, dir); if (!p) return false;
    if (x.tipo === 'consola') { consolas.mover(c, p.x, p.y); guardarLuego(); } else externasUi.mover(c, p.x, p.y);
    return true;
  },
  cerrar: (x) => (x.tipo === 'consola' ? consolas.cerrarEnfocada() : externasUi.cerrarVentana(x.c)),
  alternarFoco: () => alternarFoco(),
  nueva: () => nuevaPorDefecto(),
  saltar: async (x) => { if (x.c.fin || !x.c.ventana) return false; await externasUi.saltar(x.c); return true; },
});
// The keyboard belongs to the BOARD (not to an xterm) while you navigate with plain keys. Console cards take the keyboard into their
// xterm when they are focused, so after each board action it is handed back to the card itself (Enter puts it in the xterm again).
function alTablero() {
  if (document.querySelector('.velo-dialogo')) return;
  const x = itemActual(); if (!x || !x.c.el) return;
  const a = document.activeElement;
  if (a && a !== x.c.el && a.closest && a.closest('.xterm')) a.blur();
  if (document.activeElement !== x.c.el) x.c.el.focus({ preventScroll: true });
}
// Nothing focused after a close: highlight the first card (keyboard stays on the board).
function enfocarAlgo() {
  if (itemActual()) return;
  const p = itemsActivo()[0]; if (!p) return;
  if (p.tipo === 'consola') consolas.enfocar(p.c, false); else externasUi.enfocar(p.c, false);
}
// Plain key on the board → action (see teclas-tablero.js). Reuses the `paddock key` actions so both doors behave the same.
function teclaTablero(e) {
  const ctx = { ...contextoTeclado(document.activeElement, { dialogo: !!document.querySelector('.velo-dialogo') }), item: itemActual(), modoFoco: !!(consolas.enFoco || externasUi.enFoco) };
  const r = resolverTecla(e, ctx, vigenteAtajos());
  if (!r) return false;
  return correrTablero(r, e, ctx.item);
}
function correrTablero(r, e, x = itemActual()) {
  if (r.accion === 'atajo') { e.preventDefault(); correrAtajo(r.id, e); return true; }
  if (r.accion === 'numero') { e.preventDefault(); irAConsola(r.n); alTablero(); return true; }
  if (r.accion === 'ciclo') { const n = cicloItems(itemsActivo(), x, r.delta); if (!n) return false; e.preventDefault(); saltarAItem(n); alTablero(); return true; }
  if (r.accion === 'teclado') { e.preventDefault(); consolas.enfocar(x.c, true); return true; }
  if (r.accion === 'agrandar') { if (!x) return false; e.preventDefault(); (x.tipo === 'consola' ? consolas : externasUi).agrandar(x.c); return true; }
  if (r.accion === 'scroll') { if (!x || x.tipo !== 'externa') return false; e.preventDefault(); externasUi.desplazar(x.c, r.como); return true; }
  if (r.accion === 'expandir') { e.preventDefault(); if (!(consolas.enFoco || externasUi.enFoco)) alternarFoco(); return true; }
  if (r.accion === 'achicar') { e.preventDefault(); salirDeFoco(); return true; }
  if (r.accion === 'shell') { e.preventDefault(); nuevaShell().catch(() => {}); return true; }
  if (r.accion === 'panelTerminal') { e.preventDefault(); abrirTerminal(); return true; }
  if (r.accion === 'panelAgente') { e.preventDefault(); abrirAgente(); return true; }
  if (r.accion === 'panelGrupo') { e.preventDefault(); abrirGrupo(); return true; }
  if (r.accion === 'ordenar') { e.preventDefault(); ordenarTablero(); return true; }
  if (r.accion === 'close') {   // after the confirmation the keyboard stays on the BOARD, on the next card (never in an xterm)
    e.preventDefault(); if (!x) return true;
    Promise.resolve(x.tipo === 'consola' ? consolas.cerrarEnfocada() : externasUi.cerrarVentana(x.c)).catch(() => {}).then(() => { enfocarAlgo(); alTablero(); });
    return true;
  }
  e.preventDefault();
  teclasHypr.ejecutar({ accion: r.accion, dir: r.dir }).then(() => { if (r.accion !== 'new') alTablero(); }).catch(() => {});
  return true;
}
// After start-up one card has the focus (the first), so Super+arrows work right away. Keyboard stays where it is.
let focoInicialHecho = false;
function asegurarFoco() {
  if (!restaurado || focoInicialHecho) return;
  if (itemActual()) { focoInicialHecho = true; return; }
  const p = itemsActivo()[0];
  if (!p) return;
  focoInicialHecho = true;
  if (p.tipo === 'consola') consolas.enfocar(p.c, false); else externasUi.enfocar(p.c, false);
}
const salirDeFoco = () => { if (consolas.enFoco) consolas.agrandar(consolas.enFoco, true); else if (externasUi.enFoco) externasUi.agrandar(externasUi.enFoco, true); };
// Hint shown while focus mode is on (a button too: click to leave).
$('#tablero').after(h('button', { class: 'aviso-foco', title: S.teclado.modoFocoSalir, on: { click: salirDeFoco } }, h('b', {}, S.teclado.modoFoco), ' · ', S.teclado.modoFocoSalir));
// Ctrl+Tab / Ctrl+Shift+Tab: next / previous workspace (works everywhere, even inside a terminal).
addEventListener('keydown', (e) => {
  if (e.key !== 'Tab' || !(e.ctrlKey || e.metaKey) || e.altKey || document.querySelector('.velo-dialogo')) return;
  e.preventDefault(); e.stopPropagation();
  cambiarEspacio(espacios.vecino(e.shiftKey ? -1 : 1));
}, true);
// Every shortcut the person can change (atajos.js), by action. Card actions (close, focus mode, enlarge…) go through correrTablero.
const HACER_ATAJO = {
  nuevaClaude: () => { selector.cerrar(); nuevaPorDefecto(); },
  panelTerminal: () => abrirTerminal(), panelAgente: () => abrirAgente(), panelGrupo: () => abrirGrupo(), shell: () => nuevaShell().catch(() => {}),
  cerrarConsola: () => { if (consolas.enfocada) consolas.cerrarEnfocada(); },
  modoFoco: () => alternarFoco(), siguiente: () => saltarSiguiente(), externa: () => irAExterna(), pausa: () => alternarPausa(),
  agrupar: () => equipos.agrupar({ renombrar: true }), ordenar: () => ordenarTablero(), dibujar: () => nodos.usar('lapiz'),
  encuadrar: () => encuadrarTodo(), zoomMas: () => tablero.zoomPaso(1.25), zoomMenos: () => tablero.zoomPaso(1 / 1.25), mapa: () => alternarMapa(),
  barraOrden: () => barraOrden.enfocar(), paleta: () => paleta.alternar(), ajustes: () => alternarAjustes(), ayuda: () => ayuda.abrir(),
  radio: () => { combustible.cerrar(); radio.alternar(); },
};
function correrAtajo(id, e) {
  if (ACCION_TABLERO[id]) return correrTablero({ accion: ACCION_TABLERO[id] }, e);
  const f = HACER_ATAJO[id]; if (!f) return false;
  e.preventDefault(); f(); return true;
}
addEventListener('keydown', (e) => {
  if (e.defaultPrevented) return;
  const mod = (e.ctrlKey || e.metaKey) && !e.altKey, k = e.key.toLowerCase();
  if (document.querySelector('.velo-dialogo')) return; // with a dialog open, shortcuts do nothing (Ctrl+T must not open a console behind it)
  const enTerminal = !!(document.activeElement && document.activeElement.closest('.xterm'));
  const escribiendo = !enTerminal && !!(document.activeElement && document.activeElement.closest('input, textarea, .flotante, .panel, .dialogo, .velo-dialogo'));
  if (mod) {
    // fixed Ctrl keys (they never change): keyboard back to the board, focus by direction or by number. Without Shift only outside a terminal.
    if (!escribiendo && (e.shiftKey || !enTerminal)) {
      if (e.shiftKey && e.key === 'Escape') { e.preventDefault(); alTablero(); return; }
      if (e.shiftKey && (DIRECCION[e.key] || DIRECCION[k])) { e.preventDefault(); saltarAItem(vecinaUnificada(DIRECCION[e.key] || DIRECCION[k])); return; }
      const digito = /^Digit([1-9])$/.exec(e.code);
      if (digito) { e.preventDefault(); irAConsola(Number(digito[1])); return; }
    }
    // the changeable ones (Ctrl+T, Ctrl+Shift+A, Ctrl+K…): where each may fire is in atajos.puedeAqui
    const c = comboTecla(e), id = accionDeAtajo(c, vigenteAtajos());
    if (id && puedeAtajoAqui(id, c, { dialogo: false, enTerminal, escribiendo })) correrAtajo(id, e);
    return;
  }
  if (enTerminal || e.altKey) return;
  teclaTablero(e);   // arrows / H J K L, 1…9, Tab, Enter, and every changeable plain key (T, A, Q, D, F, N, M, /, 0, ?, P…)
});
// Esc inside a terminal belongs to the program (vim, etc.); outside it drops a board tool (Note, Draw), leaves focus mode, or drops the focus and the selection and closes the map.
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented || (document.activeElement && document.activeElement.closest('.xterm, input'))) return;
  if (document.querySelector('.velo-dialogo, .flotante')) return;
  if (radio && radio.abierto) { radio.cerrar(); return; }
  if (combustible && combustible.abierto) { combustible.cerrar(); return; }
  if (nodos && nodos.herramienta && nodos.herramienta !== 'seleccionar') { nodos.usar('seleccionar'); return; }   // Esc = Select (the rail has no Select button)
  if (consolas.enFoco || externasUi.enFoco) { salirDeFoco(); return; }
  if (equipos.seleccion.length) { equipos.limpiar(); return; }
  if (mapa.abierto) { mapa.cerrar(); return; }
  consolas.enfocar(null); externasUi.desenfocar();
});

// ---------- reopening: recreate the consoles of the saved board ----------
await restaurarTablero({ guardado, consolas, agentes: () => estado.agentes, filas, paralelo, loops, avisoT4, espacios, tablero, equipos, nodos, encuadrarTodo });
restaurado = true;
// Music moved to the dock: a big Now playing card from the old layout goes (the Widgets drawer still adds one).
if (migrarLayout) { const viejas = nodos.lista().filter((n) => n.tipo === 'sonando'); for (const n of viejas) nodos.borrar(n); if (viejas.length) guardarLuego(); }
setTimeout(() => { avisosListos = true; }, 2500);   // the cards of the first scan are not "new"

barra();
asegurarFoco();
encuadreDeArranque();   // at start-up everything is in view, clear of the dock and the order bar
document.body.classList.add('listo');
if (!estado.ajustes.bienvenida) setTimeout(() => bienvenida.abrir(), 350);

// ---------- hooks for the automatic test (only with ?prueba=1) ----------
if (new URLSearchParams(location.search).get('prueba') === '1') {
  const creadas = []; // in creation order (the list of consoles changes order with focus)
  window.__paddock = {
    voz: { fase: () => voz.fase },
    recargarAjustes: async () => { const e = await window.paddock.ajustes.leer(); estado.ajustes = e.ajustes; estado.agentes = e.agentes; estado.perfiles = e.perfiles; },
    enfocarId: (id) => consolas.enfocar(consolas.porId(id)),
    bienvenida: { abrir: () => bienvenida.abrir(), abierta: () => bienvenida.abierta },
    recorrido: { abrir: () => recorrido.abrir(), abierto: () => recorrido.abierto },
    nuevaConsola: (agId, cwd) => { const ag = estado.agentes.find((a) => a.id === agId); const c = ag && consolas.crear(ag, cwd); if (c) creadas.push(c); return !!c; },
    grupo: (n, agId, cwd) => { const ag = estado.agentes.find((a) => a.id === agId); return ag ? presets.aplicarGrupo(n, ag, cwd).length : 0; },
    escribir: (i, txt) => { const c = creadas[i]; if (c && c.pty) window.paddock.pty.escribir(c.pty, txt); return !!(c && c.pty); },
    texto: (i) => { const c = creadas[i]; if (!c) return ''; const b = c.t.term.buffer.active, l = []; for (let k = 0; k < b.length; k++) l.push(b.getLine(k).translateToString(true)); return l.join('\n'); },
    // Screen rectangle of the cell (col, row) of console i, to simulate the mouse.
    celda: (i, col, fila) => { const c = creadas[i], s = c.el.querySelector('.xterm-screen').getBoundingClientRect(); const w = s.width / c.t.term.cols, hh = s.height / c.t.term.rows; return { x: s.left + (col + 0.5) * w, y: s.top + (fila + 0.5) * hh }; },
    seleccion: (i) => creadas[i].t.term.getSelection(),
    linea: (i, k) => creadas[i].t.term.buffer.active.getLine(k).translateToString(true),
    cables: () => document.querySelectorAll('#cables path:not(.cable-pulso)').length,
    extIds: () => externasUi.tarjetas().map((c) => c.id), equipoExt: (extId, eqId) => { const c = externasUi.porId(extId); if (c) equipos.asignarExt(c, eqId); return !!c; }, extCaja: (extId) => { const c = externasUi.porId(extId); return c ? { ...c.caja, equipo: c.equipo } : null; },
    relay: (a, b, ms) => { relay.mostrar(consolas.porId(a), consolas.porId(b), ms); return relay.cuantas(); }, relayN: () => relay.cuantas(), hilosN: () => hilos.cuantos(), hilosUsos: () => [...hilos.usos()],
    cantidad: () => consolas.lista().length,
    vidrio: () => ({ filtros: vidrio.filtros(), paneles: vidrio.paneles(), conLente: vidrio.conLente(), roto: vidrio.roto }), ponerVidrio: (v) => ponerVidrio(v),
    // In the zoomed-out simple view a header part may be hidden: then the nearest visible ancestor (the header) is measured.
    rect: (i, sel) => { let e = creadas[i].el.querySelector(sel); while (e && !e.getClientRects().length && e.parentElement) e = e.parentElement; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; },
    boton: (i, n) => creadas[i].el.querySelectorAll('.b-cab')[n].click(),
    cols: (i) => creadas[i].t.term.cols,
    renombrar: (i, n) => { const c = creadas[i]; c.nombreEl.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); const inp = c.el.querySelector('.nombre-edit'); inp.value = n; inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return c.nombre; },
    ultima: () => { const l = consolas.lista(); const c = l[l.length - 1]; if (!creadas.includes(c)) creadas.push(c); return creadas.indexOf(c); },
    zoom: () => tablero.z,
    estados: () => creadas.map((c) => ({ id: c.id, nombre: c.nombre, estado: c.estado, caja: c.caja, pty: c.pty, sessionId: c.sessionId, cola: c.cola.cantidad, pendiente: c.pendiente, mensaje: c.mensaje })),
    // All consoles (restored ones too), the order bar and the counter
    todas: () => consolas.ordenadas().map((c) => ({ id: c.id, nombre: c.nombre, agente: c.agente.id, estado: c.estado, pty: c.pty, sessionId: c.sessionId, pendiente: c.pendiente, cola: c.cola.cantidad, caja: c.caja })),
    adoptar: () => { creadas.length = 0; consolas.ordenadas().forEach((c) => creadas.push(c)); return creadas.length; },
    cerrarConsolas: () => { consolas.cerrarTodas(); creadas.length = 0; },
    combustible: () => ({ abierto: combustible.abierto, items: combustible.items() }), combPoner: (id, dato) => combustible.poner(consolas.porId(id), dato), combAbrir: () => combustible.abrir(), combCerrar: () => combustible.cerrar(),
    radio: () => ({ abierto: radio.abierto, items: radio.items().map((i) => ({ clave: i.clave, nombre: i.nombre, tipo: i.tipo, texto: i.texto, puede: i.puede })) }), radioAbrir: () => radio.abrir(), radioCerrar: () => radio.cerrar(), radioHacer: (a) => radio.hacer(a),
    ajustes: () => estado.ajustes,
    barraEscribir: (t) => barraOrden.escribir(t), barraModo: () => barraOrden.modo, barraDestino: () => barraOrden.destino, barraEnfocar: () => barraOrden.enfocar(),
    barraTexto: () => barraOrden.campo.value,
    barraEnfocada: () => barraOrden.enfocada,
    enfocadaId: () => (consolas.enfocada ? consolas.enfocada.id : null),
    contador: () => ({ visible: !$('#necesitan').hidden, n: $('#necesitan-n').textContent }),
    aviso: () => { const a = $('.aviso-barra'); return a && !a.hidden ? a.textContent : ''; },
    restaurados: () => window.__tableroRestaurado,
    ayudaAbierta: () => ayuda.abierta,
    pegadoAbierto: () => !!document.querySelector('.dialogo.pegado'),
    solapadas: () => consolas.solapadas(),
    encuadrar: () => encuadrarTodo(false),
    enfocar: (i) => consolas.enfocar(creadas[i] || null),
    abrirSelector: () => abrirTerminal(),
    abrirAgente: () => abrirAgente(),
    selectorModo: () => selector.modo,
    abrirAjustes: () => panel.abrir(),
    // Workspaces, teams, presets, mission map
    espacios: () => espacios.lista.map((e) => ({ id: e.id, nombre: e.nombre, cwd: e.cwd, n: consolas.delEspacio(e.id).length, vivas: consolas.delEspacio(e.id).filter((c) => c.pty != null).length, activo: e.id === espacios.activo })),
    nuevoEspacio: () => { nuevoEspacio(); return espacios.activo; },
    activarEspacio: (id) => cambiarEspacio(id),
    cerrarEspacio: (id) => cerrarEspacio(id),
    nuevaConsolaEn: (espId, agId, cwd) => { const ag = estado.agentes.find((a) => a.id === agId); const c = ag && consolas.crear(ag, cwd, null, { espacio: espId }); if (c) creadas.push(c); return c ? c.id : 0; },
    textoId: (id) => { const c = consolas.porId(id); if (!c) return ''; const b = c.t.term.buffer.active, l = []; for (let k = 0; k < b.length; k++) l.push(b.getLine(k).translateToString(true)); return l.join('\n'); },
    escribirId: (id, txt) => { const c = consolas.porId(id); if (c && c.pty != null) window.paddock.pty.escribir(c.pty, txt); return !!(c && c.pty != null); },
    indice: (id) => creadas.findIndex((c) => c.id === id),
    carpetaEspacio: (c) => { espacios.actual().cwd = c; barra(); guardarLuego(); },
    ocultas: () => consolas.lista().filter((c) => c.el.classList.contains('oculta')).length,
    pestanas: () => $$('.pestana').map((t) => ({ id: Number(t.dataset.id), nombre: t.querySelector('.p-nombre') ? t.querySelector('.p-nombre').textContent : '', n: t.querySelector('.contador').hidden ? 0 : Number(t.querySelector('.contador').textContent), necesita: !t.querySelector('.p-necesita').hidden, activa: t.classList.contains('activa'), rect: (() => { const r = t.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })() })),
    rectSel: (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; },
    porId: (id) => { const c = consolas.porId(id); return c ? { id: c.id, nombre: c.nombre, espacio: c.espacio, equipo: c.equipo, rol: c.rol, estado: c.estado, caja: { ...c.caja }, pty: c.pty, sel: c.el.classList.contains('sel'), oculta: c.el.classList.contains('oculta') } : null; },
    rectConsola: (id) => { const r = consolas.porId(id).el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; },
    marcar: (id) => equipos.marcar(consolas.porId(id)),
    seleccionEquipo: () => equipos.seleccion,
    agrupar: (ids, nombre, color) => { const e = equipos.agrupar({ ids, nombre, color }); return e ? { id: e.id, nombre: e.nombre, color: e.color } : null; },
    equipos: () => equipos.lista().map((t) => ({ id: t.id, nombre: t.nombre, color: t.color, espacio: t.espacio, miembros: t.miembros.map((c) => c.id) })),
    moverEquipo: (id, dx, dy) => equipos.moverBloque(id, dx, dy),
    desagrupar: (id) => equipos.desagrupar(id),
    rectEquipo: (id) => { const r = equipos.marco(id); return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null; },
    rectEtiqueta: (id) => { const e = equipos.etiqueta(id); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; },
    etiquetaTexto: (id) => { const e = equipos.etiqueta(id); return e ? e.textContent : ''; },
    menuEquipo: (id) => equipos.abrirMenuDe(id),
    presetsIntegrados: () => presets.integrados().map((p) => ({ id: p.id, nombre: p.nombre, n: p.huecos.length })),
    presetAplicar: (id, agId, cwd) => { const p = presets.integrados().find((x) => x.id === id) || presets.guardados().find((x) => x.id === id); const ag = estado.agentes.find((a) => a.id === agId); const cs = presets.aplicar(p, ag, cwd); cs.forEach((c) => creadas.push(c)); return cs.map((c) => c.id); },
    presetsGuardados: () => presets.guardados().map((p) => ({ id: p.id, nombre: p.nombre, n: p.huecos.length, equipo: p.equipo || '' })),
    presetGuardarActual: (n) => presets.guardarActual(n).then((p) => (p ? p.id : null)),
    abrirPresets: () => presets.abrir($('#b-presets')),
    cerrarPresets: () => presets.cerrar(),
    nube: () => ({ x: CENTRO.x, y: CENTRO.y, w: CENTRO.w, h: CENTRO.h }),
    // What is urgent first: the strip (in order, with the time text), Sort and its Undo, calm cards.
    cola: () => [...document.querySelectorAll('.cola-espera:not([hidden]) .ce-chip:not(.ce-mas)')].map((b) => ({ clave: b.dataset.clave, nombre: b.querySelector('b').textContent, tiempo: b.querySelector('time').textContent })),
    clicCola: (k) => { const b = document.querySelectorAll('.cola-espera .ce-chip:not(.ce-mas)')[k]; if (b) b.click(); return !!b; },
    ordenar: () => ordenarTablero(), deshacerOrden: () => prioridad.deshacer(),
    calmas: () => [...document.querySelectorAll('#mundo .consola.calma')].map((e) => e.dataset.id),
    mapaAbrir: () => mapa.abrir(), mapaCerrar: () => mapa.cerrar(), mapaAbierto: () => mapa.abierto,
    mapaGrupos: () => mapa.grupos().map((g) => ({ clave: g.clave, titulo: g.titulo, items: g.items.map((i) => i.nombre) })),
    mapaFilas: () => $$('.mapa-fila').map((f) => ({ id: Number(f.dataset.id), texto: f.textContent })),
    textoDe: (sel) => { const e = document.querySelector(sel); return e ? e.textContent : null; },
    encuadrarTodo: () => encuadrarTodo(false),
    musica: () => nodos.musica(), fijarVista: (v) => tablero.fijar(v), avisoNuevas: () => ({ visible: !avisoNuevas.el.hidden, texto: avisoNuevas.el.textContent, pendientes: avisoNuevas.pendientes }),
    cerrarTodo: () => { selector.cerrar(); panel.cerrar(); mapa.cerrar(); presets.cerrar(); orq.salir(); menuCab.cerrar(); reenvio.ocultar(); usoPanel.cerrar(); gitUi.cerrar(); memoria.cerrar(); notaBoveda.cerrar(); destino.cerrar(); nodos.imagenes.cerrarMenu(); },
    // Outside sessions, focus mode, numbers, spatial moves
    pizarra: async (v) => { estado.ajustes = await window.paddock.ajustes.guardar({ pizarra: v }); ponerPizarra(v); },
    t8: {
      externas: () => externasUi.lista(),
      tarjetas: () => externasUi.tarjetas().map((c) => ({ id: c.id, n: c.n, num: c.numEl.hidden ? '' : c.numEl.textContent, texto: c.el.querySelector('.cab').textContent, estado: c.el.dataset.estado, fin: !!c.fin, caja: { ...c.caja }, espacio: c.espacio,
        vivo: c.vivo.textContent, pedido: !!c.vivo.querySelector('.v-pedido'), sinVentana: !c.ventana })),
      enfocadaExterna: () => (externasUi.enfocada ? externasUi.enfocada.id : null),
      activoEsTarjeta: () => !!(document.activeElement && document.activeElement.closest('.consola.externa')),
      foco: () => { const f = consolas.enFoco; return f ? { id: f.id, caja: { ...f.caja }, z: tablero.z } : null; },
      focoExterna: () => { const f = externasUi.enFoco; return f ? { id: f.id, caja: { ...f.caja }, z: tablero.z } : null; },
      numeros: () => itemsActivo().map((x) => ({ id: x.tipo === 'consola' ? x.c.id : x.c.id, tipo: x.tipo, num: x.c.numEl.hidden ? '' : x.c.numEl.textContent })),
      mover: (dir) => { const x = vecinaUnificada(dir); if (x) saltarAItem(x); return x ? (x.tipo === 'consola' ? x.c.id : x.c.id) : 0; },
      porDefecto: async () => { const c = await nuevaPorDefecto(); if (c) creadas.push(c); return c ? c.id : 0; },
      siguiente: () => saltarSiguiente(),
      necesitanTotal: () => Number($('#necesitan-n').textContent) || 0,
      vista: () => ({ ...tablero.vista }),
      guardado: () => externasUi.serializar(),
      renombrarTarjeta: (id, n) => externasUi.renombrar(externasUi.porId(id), n),
      selectorDentro: () => { const f = document.querySelector('.dentro-opcion'); return f ? f.getAttribute('aria-checked') : null; },
    },
    // Orchestrators, header menu, handoff, forward, loops
    nuevaOrq: (agId, cwd, nombre) => { const ag = estado.agentes.find((a) => a.id === agId); const c = ag && consolas.crear(ag, cwd, null, { orq: true, nombre }); if (c) creadas.push(c); return c ? c.id : 0; },
    nuevaNombre: (agId, cwd, nombre) => { const ag = estado.agentes.find((a) => a.id === agId); const c = ag && consolas.crear(ag, cwd, null, { nombre }); if (c) creadas.push(c); return c ? c.id : 0; },
    conectar: (o, ids) => { const c = consolas.porId(o); ids.forEach((i) => orq.conectar(c, consolas.porId(i))); return [...c.conectadas]; },
    conectadas: (o) => [...consolas.porId(o).conectadas],
    cablesOrq: () => document.querySelectorAll('#cables .cable-orq').length,
    modoConectar: (o) => orq.entrar(consolas.porId(o)), salirConectar: () => orq.salir(), conectando: () => !!orq.conectando,
    menuCab: (id) => { const c = consolas.porId(id); menuCab.abrir(c, c.el.querySelector('.b-cab2[aria-label="More actions"]')); },
    menuDestinos: (id) => { const c = consolas.porId(id); menuCab.abrirDestinos(c, c.el.querySelector('.b-cab2[aria-label="More actions"]')); },
    loopDialogo: (id) => loops.dialogo(consolas.porId(id)),
    loopCrear: (id, datos) => loops.motor.crear({ ...datos, consola: id }).id,
    loopsLista: () => loops.motor.lista().map((l) => ({ id: l.id, consola: l.consola, estado: l.estado, vueltas: l.vueltas, tope: l.tope, fase: l.fase, motivo: l.motivo, alerta: l.alerta, objetivo: l.ultimoObjetivo })),
    loopTick: () => loops.motor.tick(),
    // starts a handoff without waiting for it; its outcome is read later with traspasoResultado()
    traspasoIniciar: (o, d, ag) => { lanzarTraspaso(consolas.porId(o), d ? { consola: consolas.porId(d) } : { agente: estado.agentes.find((a) => a.id === ag) }); return true; },
    traspasoResultado: () => (ultimoTraspaso ? { ok: ultimoTraspaso.ok, motivo: ultimoTraspaso.motivo || '', destino: ultimoTraspaso.destino ? ultimoTraspaso.destino.id : 0, mensaje: ultimoTraspaso.mensaje || '' } : null),
    cerrarId: (id) => { const c = consolas.porId(id); if (c) consolas.cerrarId(c); return !!c; },
    irA: (id) => consolas.irA(consolas.porId(id)),
    mover: (id, x, y) => consolas.mover(consolas.porId(id), x, y),
    reenvioEstado: () => ({ visible: reenvio.visible, menu: reenvio.menuAbierto, texto: reenvio.actual ? reenvio.actual.texto : '' }),
    seleccionar: (i, ini, fin) => { const t = consolas.porId(i).t.term; t.select(ini, fin.fila ?? 0, fin.largo); },
    abrirReenvio: () => reenvio.abrirMenu(),
    // Plan meter, usage panel, git chip, profiles
    planPildoras: () => $$('#plan .pildora.plan').map((b) => ({ texto: b.textContent, clase: b.className, perfil: b.dataset.perfil })),
    contexto: (id) => { const c = consolas.porId(id); return c ? { visible: !c.ctxEl.hidden, ancho: c.ctxEl.style.getPropertyValue('--w'), nivel: c.ctxEl.dataset.nivel || '' } : null; },
    chipEstado: (id) => { const c = consolas.porId(id); return c ? c.chip.lastChild.textContent : ''; },
    usoAbierto: () => usoPanel.abierto, usoAbrir: () => usoPanel.abrir(), usoCerrar: () => usoPanel.cerrar(), usoCargar: () => usoPanel.cargar(), usoDatos: () => { const d = usoPanel.datos; return d ? { archivos: d.archivos, mes: d.mes, carpetas: d.carpetas.length, consolas: d.consolas, modelos: d.modelos } : null; },
    gitActualizar: (id) => gitUi.actualizar(consolas.porId(id)),
    gitChip: (id) => { const c = consolas.porId(id); return c ? { visible: !c.gitEl.hidden, texto: c.gitEl.textContent, titulo: c.gitEl.title } : null; },
    gitAbrir: (id) => gitUi.abrir(consolas.porId(id)), gitCerrar: () => gitUi.cerrar(),
    perfilBadge: (id) => { const c = consolas.porId(id); return c ? { visible: !c.perfilEl.hidden, texto: c.perfilEl.textContent, perfil: c.perfil } : null; },
    nuevaConPerfil: (agId, cwd, perfil, nombre) => { const ag = estado.agentes.find((a) => a.id === agId); const c = ag && consolas.crear(ag, cwd, null, { perfil, nombre }); if (c) creadas.push(c); return c ? c.id : 0; },
    perfiles: () => estado.perfiles,
    consolaInfo: (id) => { const c = consolas.porId(id); return c ? { nombre: c.nombre, orq: c.orq, estado: c.estado, pty: c.pty, agente: c.agente.id, cwd: c.cwd, cola: c.cola.cantidad } : null; },
    // Notes, kanban, pencil, images, diagrams, memory
    t6: {
      vista: () => { const v = tablero.vista; return { ox: tablero.ancho() / 2 + v.x, oy: tablero.alto() / 2 + v.y, z: v.z }; },
      ponerVista: (x, y, z) => { Object.assign(tablero.vista, { x, y, z }); tablero.aplicar(); },
      usar: (k) => nodos.usar(k),
      aMundo: (x, y) => tablero.aMundo(x, y),
      datos: () => nodos.serializar(),
      nodo: (id) => { const n = nodos.porId(id); return n ? JSON.parse(JSON.stringify(n)) : null; },
      herramienta: () => nodos.herramienta, seleccion: () => nodos.seleccion,
      lapiz: () => ({ modo: nodos.lapiz.modo, color: nodos.lapiz.color, grosor: nodos.lapiz.grosor, deshacer: nodos.lapiz.historial.puedeDeshacer, rehacer: nodos.lapiz.historial.puedeRehacer }),
      trazosVisibles: () => document.querySelectorAll('#dibujo path.trazo, .i-trazos path.trazo').length,
      // a sample picture (a fake screenshot) made with a canvas
      imagenDeMuestra: (w = 640, hh = 400) => {
        const c = document.createElement('canvas'); c.width = w; c.height = hh; const g = c.getContext('2d');
        const f = g.createLinearGradient(0, 0, w, hh); f.addColorStop(0, '#1d2433'); f.addColorStop(1, '#2b1d2f'); g.fillStyle = f; g.fillRect(0, 0, w, hh);
        g.fillStyle = '#10141c'; g.fillRect(0, 0, w, 34); for (const [i, col] of ['#ff5f57', '#febc2e', '#28c840'].entries()) { g.fillStyle = col; g.beginPath(); g.arc(18 + i * 20, 17, 6, 0, 7); g.fill(); }
        g.fillStyle = '#e7e2dc'; g.font = '600 22px sans-serif'; g.fillText('Sign in to Paddock', 40, 90);
        g.fillStyle = '#0c0f15'; g.strokeStyle = '#3b4358'; g.lineWidth = 2; for (const y of [120, 190]) { g.fillRect(40, y, w - 80, 48); g.strokeRect(40, y, w - 80, 48); }
        g.fillStyle = '#7d869b'; g.font = '16px sans-serif'; g.fillText('Email', 56, 150); g.fillText('Password', 56, 220);
        g.fillStyle = '#4c6ef5'; g.fillRect(40, 270, 180, 46); g.fillStyle = '#fff'; g.font = '600 16px sans-serif'; g.fillText('Continue', 90, 299);
        g.fillStyle = '#9aa3b8'; g.font = '14px sans-serif'; g.fillText('Forgot your password?', 40, 350);
        return c.toDataURL('image/png');
      },
      pegarImagen: (url) => {
        const bin = atob(url.split(',')[1]), b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
        const dt = new DataTransfer(); dt.items.add(new File([b], 'captura.png', { type: 'image/png' }));
        document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); return true;
      },
      soltarImagen: (url, x, y) => {
        const bin = atob(url.split(',')[1]), b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
        const dt = new DataTransfer(); dt.items.add(new File([b], 'soltada.png', { type: 'image/png' }));
        const t = document.querySelector('#tablero');
        t.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
        t.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true })); return true;
      },
      mandarImagen: (id, consolaId) => nodos.imagenes.mandar(nodos.porId(id), document.body, consolas.porId(consolaId)),
      exportarDiagrama: (id, tipo) => (tipo === 'png' ? nodos.diagramas.exportarPng(nodos.porId(id)) : nodos.diagramas.exportarExcalidraw(nodos.porId(id))),
      repoDiagrama: (consolaId) => diagramas.repo(consolas.porId(consolaId)),
      agenteDiagrama: (consolaId) => diagramas.agente(consolas.porId(consolaId)),
      notaDeNube: (i) => { const n = obsidian.nota(i); const p = obsidian.posicionDe(i); const r = document.querySelector('#nube').getBoundingClientRect(); return n && p ? { nota: n, x: r.left + p[0], y: r.top + p[1] } : null; },
      notaDeNubePorTitulo: (t) => { const total = obsidian.notas; for (let i = 0; i < total; i++) { const n = obsidian.nota(i); if (n && (n.t === t || n.r === t)) { const p = obsidian.posicionDe(i); const r = document.querySelector('#nube').getBoundingClientRect(); return p ? { x: r.left + p[0], y: r.top + p[1], nota: n } : null; } } return null; },
      nubeTotal: () => obsidian.notas,
      memoriaAbierta: () => memoria.abierto, memoriaDatos: () => memoria.datos,
      cerrarMemoria: () => memoria.cerrar(), notaBovedaAbierta: () => notaBoveda.abierta,
      hayDestino: () => destino.abierto,
    },
  };
}

// Each rail is as long as its tools (a stretched pill with space above and below looked bad).
