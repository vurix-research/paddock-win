// Handoff (UI side): asks the origin console for a summary file, waits for it, and hands it to the target console.
// The logic lives in traspaso-core.js; here are the I/O (board + temp file through the main process) and the header badge.
import { h } from './dom.js';
import { S } from './strings.js';
import { icono } from './iconos.js';
import { ejecutarTraspaso } from './traspaso-core.js';

export function crearTraspaso({ consolas, avisar, relay = null, opciones = {} }) {
  const activos = new Map(); // origin id → { cancelado, insignia }

  async function iniciar(origen, spec) {
    if (activos.has(origen.id)) return avisar(S.traspaso.esperando(origen.nombre), 'mal');
    if (spec.consola && spec.consola === origen) return;
    const nombreDest = spec.consola ? spec.consola.nombre : spec.agente.nombre;
    const estado = { cancelado: false };
    estado.insignia = h('span', { class: 'insignia-cab traspaso', title: S.traspaso.badge(nombreDest) },
      icono('traspaso', 11), h('span', {}, S.traspaso.badge(nombreDest)),
      h('button', { class: 'ib-x', title: S.traspaso.cancelar, 'aria-label': S.traspaso.cancelar, on: { click: (e) => { e.stopPropagation(); estado.cancelado = true; } } }, icono('cerrar', 9)));
    origen.insignias.append(estado.insignia);
    activos.set(origen.id, estado);
    avisar(S.traspaso.pidiendo(origen.nombre));
    let ruta = '';
    try {
      ruta = await window.paddock.traspaso.archivo();
      const nuevo = !spec.consola;
      const r = await ejecutarTraspaso({
        origen, ruta,
        io: {
          enviar: (c, t) => consolas.enviar(c, t),
          estado: (c) => (consolas.porId(c.id) ? c.estado : null),
          existe: (r2) => window.paddock.traspaso.existe(r2),
          leer: (r2) => window.paddock.traspaso.leer(r2),
          borrar: (r2) => window.paddock.traspaso.borrar(r2),
          crearDestino: async () => {
            if (spec.consola) { if (!consolas.porId(spec.consola.id)) throw new Error(`${spec.consola.nombre} was closed.`); if (relay) relay.mostrar(origen, spec.consola); return spec.consola; }
            const nueva = consolas.crear(spec.agente, origen.cwd, { x: origen.caja.x + origen.caja.w * 1.4, y: origen.caja.y + origen.caja.h / 2 }, { espacio: origen.espacio });
            if (relay && nueva) relay.mostrar(origen, nueva);
            return nueva;
          },
          // A console just opened accepts text once it is Ready and quiet; an existing one is always fine (the delivery queues).
          destinoListo: (c) => !nuevo || (consolas.vivo(c) && c.estado === 'listo' && Date.now() - c.creadoEn > (opciones.arranqueMs ?? 3000) && performance.now() - c.ultimoDato > 1200),
          ahora: () => Date.now(), dormir: (ms) => new Promise((ok) => setTimeout(ok, ms)), cancelado: () => estado.cancelado,
        },
        ...opciones.core,
      });
      if (r.ok) avisar(r.resultado === 'en cola' ? S.traspaso.colaTexto(r.destino.nombre) : S.traspaso.listo(origen.nombre, r.destino.nombre));
      else avisar(r.mensaje, r.motivo === 'cancelado' ? '' : 'mal');
      return r;
    } catch (e) {
      avisar(String(e && e.message || e), 'mal');
      return { ok: false, motivo: 'error', mensaje: String(e && e.message || e) };
    } finally {
      estado.insignia.remove(); activos.delete(origen.id); if (relay) relay.quitar(origen);
      if (ruta) window.paddock.traspaso.borrar(ruta);
    }
  }
  return { iniciar, activos: () => activos.size };
}
