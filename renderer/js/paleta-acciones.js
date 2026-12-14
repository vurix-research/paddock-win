// Command palette: the ONE registry of actions. To add an action, add a line to ACCIONES: the palette lists it, searches it and
// shows its shortcut. `hacer(ctx)` calls a function app.js already has (ctx is built there); `si(ctx)` hides it when it does not apply.
// No DOM here, so tests can check the registry with a fake ctx.
import { S } from './strings.js';
import { primera, texto, vigente } from './atajos.js';
// palette action → shortcut action (atajos.js): its hint shows the key the person uses now, not the factory one
const DE_ATAJO = { terminal: 'panelTerminal', claude: 'nuevaClaude', shell: 'shell', agente: 'panelAgente', dibujar: 'dibujar', pausa: 'pausa', siguiente: 'siguiente', encuadrar: 'encuadrar', orden: 'barraOrden', mapa: 'mapa', radio: 'radio', ajustes: 'ajustes', atajos: 'ayuda' };

const P = S.paleta;
// { id, txt, sub?, claves?, atajo?, ic, hacer(ctx), si?(ctx) }. txt may be a function of ctx (Pause all / Resume all).
export const ACCIONES = [
  // add to the board
  { id: 'terminal', txt: S.riel.terminal, sub: S.riel.terminalSub, claves: 'new console shell claude code codex gemini', atajo: 'T', ic: 'nuevaConsola', hacer: (c) => c.abrirTerminal() },
  { id: 'claude', txt: P.nuevaClaude, claves: 'new agent claude code now', atajo: 'Ctrl T', ic: 'nuevaConsola', hacer: (c) => c.nuevaPorDefecto() },
  { id: 'shell', txt: P.nuevaShell, claves: 'new terminal bash zsh plain', atajo: 'Shift T', ic: 'nuevaConsola', hacer: (c) => c.nuevaShell() },
  { id: 'agente', txt: S.riel.agente, sub: S.riel.agenteSub, claves: 'new agent copilot aider catalog', atajo: 'A', ic: 'chispa', hacer: (c) => c.abrirAgente() },
  { id: 'grupo', txt: S.riel.grupo, sub: P.grupoSub, claves: 'team several terminals', ic: 'equipo', hacer: (c) => c.abrirGrupo() },
  { id: 'nota', txt: S.riel.nota, sub: P.notaSub, claves: 'sticky text', ic: 'nota', hacer: (c) => c.nodo('nota') },
  { id: 'lista', txt: S.riel.lista, sub: P.listaSub, claves: 'todo tasks checklist', ic: 'lista', hacer: (c) => c.nodo('lista') },
  { id: 'dibujar', txt: S.riel.dibujar, sub: P.dibujarSub, claves: 'pencil pen sketch', atajo: 'P', ic: 'lapiz', hacer: (c) => c.dibujar() },
  { id: 'imagen', txt: S.riel.imagen, sub: S.riel.imagenTitulo, claves: 'picture photo file', ic: 'imagen', hacer: (c) => c.imagen() },
  { id: 'vista', txt: S.riel.vista, sub: S.riel.vistaSub, claves: 'browser web localhost html page', ic: 'globo', hacer: (c) => c.vista() },
  { id: 'app', txt: S.riel.app, sub: S.riel.appTitulo, claves: 'window dock program', ic: 'apps', hacer: (c) => c.app() },
  { id: 'musica', txt: S.cajon.nombres.musica, sub: P.musicaSub, claves: 'song player now playing', ic: 'musica', hacer: (c) => c.musica() },
  { id: 'w-reloj', txt: S.riel.reloj, sub: P.widget, claves: 'time widget', ic: 'reloj', hacer: (c) => c.widget('reloj') },
  { id: 'w-temporizador', txt: S.riel.temporizador, sub: P.widget, claves: 'pomodoro countdown widget', ic: 'temporizador', hacer: (c) => c.widget('temporizador') },
  { id: 'w-calendario', txt: S.riel.calendario, sub: P.widget, claves: 'date widget', ic: 'calendario', hacer: (c) => c.widget('calendario') },
  { id: 'w-red', txt: S.riel.red, sub: P.widget, claves: 'internet traffic widget', ic: 'red', hacer: (c) => c.widget('red') },
  // run and arrange
  { id: 'pausa', txt: (c) => (c.hayPausa() ? S.pausa.reanudar : S.pausa.pausar), sub: P.pausaSub, claves: 'pause all resume all freeze stop brake', atajo: 'Ctrl Shift P', ic: 'pausa', hacer: (c) => c.alternarPausa() },
  { id: 'siguiente', txt: P.siguiente, claves: 'needs you waiting next', atajo: 'N', ic: 'siguiente', hacer: (c) => c.saltarSiguiente() },
  { id: 'fila', txt: S.filas.paleta, sub: S.filas.paletaSub, claves: 'queue prompt next later agent line up', ic: 'lista', hacer: (c) => c.filaEnfocada() },
  { id: 'ordenar', txt: P.ordenar, claves: 'sort order cards', ic: 'presets', hacer: (c) => c.ordenar(), si: (c) => typeof c.ordenar === 'function' },
  { id: 'layouts', txt: S.riel.ordenar, sub: P.layoutsSub, claves: 'presets arrange grid', ic: 'presets', hacer: (c) => c.layouts() },
  { id: 'encuadrar', txt: P.encuadrar, claves: 'zoom fit all view', atajo: '0', ic: 'maximizar', hacer: (c) => c.encuadrar() },
  { id: 'orden', txt: P.barraOrden, claves: 'order bar send prompt @', atajo: '/', ic: 'chispa', hacer: (c) => c.barraOrden() },
  { id: 'buscar-sesiones', txt: P.buscarSesiones, sub: P.buscarSesionesSub, claves: P.claveBuscar, ic: 'mira', hacer: (c) => c.buscarSesiones() },
  { id: 'revisar-worktree', txt: S.diff.revisarPaleta, claves: S.diff.revisarClaves, ic: 'rama', hacer: (c) => c.revisarWorktree(), si: (c) => typeof c.worktreeEnfocado === 'function' && c.worktreeEnfocado() },
  { id: 'paralelo', txt: S.paralelo.paleta, sub: S.paralelo.paletaSub, claves: S.paralelo.paletaClaves, ic: 'rama', hacer: (c) => c.paralelo(), si: (c) => typeof c.paralelo === 'function' },
  { id: 'comparar-paralelo', txt: S.paralelo.compararPaleta, sub: S.paralelo.compararSub, claves: S.paralelo.paletaClaves, ic: 'rama', hacer: (c) => c.compararParalelo(), si: (c) => typeof c.hayParalelo === 'function' && c.hayParalelo() },
  { id: 'espacio-nuevo', txt: P.espacioNuevo, claves: 'workspace tab new', ic: 'mas', hacer: (c) => c.nuevoEspacio() },
  // panels
  { id: 'radio', txt: S.radio.titulo, sub: S.radio.sub, claves: 'radio inbox permissions questions answer waiting needs you', atajo: 'I', ic: 'ondas', hacer: (c) => c.radio() },
  { id: 'combustible', txt: S.combustible.titulo, sub: S.combustible.sub, claves: 'fuel context window tokens full compact relay meter', ic: 'rayo', hacer: (c) => c.combustible() },
  { id: 'mapa', txt: S.riel.mapa, sub: P.mapaSub, claves: 'mission map every console state', atajo: 'M', ic: 'pulso', hacer: (c) => c.mapa() },
  { id: 'memoria', txt: S.riel.memoria, sub: P.memoriaSub, claves: 'claude.md project memory brain', ic: 'cerebro', hacer: (c) => c.memoria() },
  { id: 'uso', txt: S.riel.uso, sub: P.usoSub, claves: 'tokens limits plan usage', ic: 'barras', hacer: (c) => c.uso() },
  { id: 'sistema', txt: S.riel.rendimiento, sub: P.sistemaSub, claves: 'performance cpu memory monitor', ic: 'rendimiento', hacer: (c) => c.sistema() },
  { id: 'personalizar', txt: S.interfaz.titulo, sub: P.personalizarSub, claves: 'customize hide blocks brush layout screen', ic: 'pincel', hacer: (c) => c.personalizar() },
  { id: 'ajustes', txt: S.riel.ajustes, claves: 'settings preferences options', atajo: 'Ctrl ,', ic: 'ajustes', hacer: (c) => c.ajustes() },
  ...S.ajustes.pestanas.map(([tab, nombre]) => ({ id: 'ajustes-' + tab, txt: `${S.riel.ajustes} › ${nombre}`, claves: 'settings tab ' + tab, ic: 'ajustes', hacer: (c) => c.ajustes(tab) })),
  { id: 'atajos', txt: S.ayuda.titulo, claves: 'shortcuts keys help', atajo: '?', ic: 'pregunta', hacer: (c) => c.ayuda('atajos') },
  { id: 'guia', txt: P.guia, claves: 'help guide how what is', ic: 'libro', hacer: (c) => c.ayuda('guia') },
  { id: 'recorrido', txt: S.recorrido.boton, claves: 'tour help start', ic: 'mira', hacer: (c) => c.recorrido() },
];

// The registry as palette items for this moment (labels that depend on state are read now).
export function accionesPaleta(ctx) {
  return ACCIONES.filter((a) => !a.si || a.si(ctx)).map((a) => ({
    id: 'accion:' + a.id, grupo: 'acciones', txt: typeof a.txt === 'function' ? a.txt(ctx) : a.txt, sub: a.sub || '', claves: a.claves || '', atajo: DE_ATAJO[a.id] ? texto(primera(DE_ATAJO[a.id], vigente())) : a.atajo || '', ic: a.ic,
    fn: () => a.hacer(ctx),
  }));
}
