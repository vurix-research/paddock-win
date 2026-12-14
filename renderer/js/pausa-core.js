// Pause all / Resume all (no DOM; the tests import this file). The emergency brake freezes every Paddock console
// (SIGSTOP in the main process) and pauses every running lap. It remembers which laps it paused itself, so
// Resume all never resumes a lap the user had paused before (or paused again by hand in the meantime).
export const MOTIVO_FRENO = 'Pause all';

const vivo = (c) => c.pty !== null && c.pty !== undefined;
// Consoles the brake can freeze: alive (a pty), not already paused, not stopped or in error.
export const congelables = (consolas) => consolas.filter((c) => vivo(c) && !c.congelada && c.estado !== 'detenida' && c.estado !== 'error');
// Consoles to resume: the ones that are paused.
export const congeladas = (consolas) => consolas.filter((c) => vivo(c) && c.congelada);

// motor = the loops engine (lista, pausar(id, motivo), reanudar(id), porId).
export function crearFreno(motor) {
  const laps = new Set();   // ids of the laps this brake paused
  const retenido = (l) => l && l.estado === 'pausado' && l.motivoPausa === MOTIVO_FRENO;
  return {
    // Pauses every running lap. → how many.
    pausarLaps() {
      let n = 0;
      for (const l of [...motor.lista()]) if (l.estado === 'activo' && motor.pausar(l.id, MOTIVO_FRENO)) { laps.add(l.id); n++; }
      return n;
    },
    // Resumes only the laps it paused that are still paused by it. → how many.
    reanudarLaps() {
      let n = 0;
      for (const id of laps) if (retenido(motor.porId(id)) && motor.reanudar(id)) n++;
      laps.clear();
      return n;
    },
    // Laps still held by the brake (the user may have resumed or stopped some by hand).
    lapsRetenidos() { let n = 0; for (const id of laps) if (retenido(motor.porId(id))) n++; return n; },
  };
}

// The top-bar control: 'reanudar' while a console or a lap is held by the brake, else 'pausar'.
export const accionFreno = ({ consolasPausadas = 0, lapsRetenidos = 0 }) => (consolasPausadas + lapsRetenidos > 0 ? 'reanudar' : 'pausar');
