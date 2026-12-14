// Reopening: recreate the consoles (and queues, runs, loops, nodes) of the saved board. The page awaits it before it marks the board as restored.
import { S } from './strings.js';

export async function restaurarTablero({ guardado, consolas, agentes, filas, paralelo, loops, avisoT4, espacios, tablero, equipos, nodos, encuadrarTodo }) {
  const t = guardado;
  consolas.fijarSiguienteId(t.siguienteId);
  for (const g of t.consolas) {
    const ag = agentes().find((a) => a.id === g.agente);
    if (!ag) continue;
    // Can it be resumed? With {id} the saved session_id is needed; without {id} (e.g. --continue) having "resume" is enough.
    // A Claude session id with no conversation behind it (the console was closed at the trust prompt) is dropped: start fresh instead of "--resume".
    if (g.sessionId && ag.estado === 'hooks-claude' && !(await window.paddock.sesionResumible(g.sessionId, g.cwd).catch(() => true))) g.sessionId = null;
    const retomable = !!(ag.resume && ag.resume.length && (!ag.resume.some((x) => x.includes('{id}')) || g.sessionId));
    // one bad saved console must not stop the start-up (and with it every later save)
    try { consolas.crear(ag, g.cwd, null, { id: g.id, caja: g.caja, nombre: g.nombre, color: g.color, sessionId: g.sessionId, retomable, espacio: g.espacio, equipo: g.equipo, rol: g.rol, orq: g.orq, conectadas: g.conectadas, perfil: g.perfil }); }
    catch (err) { console.error('restore console', g.id, err); }
  }
  try { if (t.filas && t.filas.length) { const n = filas.restaurar(t.filas); if (n) setTimeout(() => avisoT4(S.filas.restauradas(n)), 900); } } catch (err) { console.error('restore queues', err); }
  try { if (t.paralelos && t.paralelos.length) paralelo.restaurar(t.paralelos); } catch (err) { console.error('restore parallel runs', err); }
  try { if (t.loops && t.loops.length) { loops.motor.restaurar(t.loops); setTimeout(() => avisoT4(S.loops.avisoPausadoRestaurar(t.loops.length)), 600); } } catch (err) { console.error('restore loops', err); }
  const v = espacios.actual().vista;
  if (v) { Object.assign(tablero.vista, v); tablero.aplicar(); }
  consolas.mostrarEspacio(); equipos.refrescar();
  try { nodos.restaurar(t.nodos, t.siguienteNodo); } catch (err) { console.error('restore nodes', err); }
  consolas.enfocar(null);
  window.__tableroRestaurado = t.consolas.length;
  if (!v && consolas.delActivo().length) encuadrarTodo(false);
}
