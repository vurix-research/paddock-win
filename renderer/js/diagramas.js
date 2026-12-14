// Repo diagrams: from a console's header menu. "Repo diagram" maps the folder without AI (imports → arrows).
// "Ask the agent for a diagram" sends a fixed order; when the console is Ready and its file is there, the Mermaid in it is drawn the same way.
import { h, base } from './dom.js';
import { S } from './strings.js';
import { icono } from './iconos.js';
import { armarDiagrama, parsearMermaid } from './diagrama-core.js';

const limpio = (e) => String(e && e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

export function crearDiagramas({ consolas, nodos, avisar, ver = () => {}, opciones = {} }) {
  const activos = new Map(); // console id → { cancelado, insignia }

  const sitio = (c) => ({ x: c.caja.x, y: c.caja.y + c.caja.h + 90 });

  async function repo(c) {
    avisar(S.diagrama.escaneando(c.nombre), '', 5000);
    let g;
    try { g = await window.paddock.repo.grafo(c.cwd); } catch (e) { avisar(`${S.diagrama.error}: ${limpio(e)}`, 'mal'); return null; }
    if (!g.nodos.length) { avisar(S.diagrama.vacio, 'mal'); return null; }
    const spec = armarDiagrama({ dir: 'TD', nodos: g.nodos.map((n) => ({ id: n.id, t: n.t, ...(n.s ? { s: n.s } : {}), forma: n.tipo === 'carpeta' ? 'subroutine' : 'rect' })), aristas: g.aristas }, { maxFila: 9 });
    const n = nodos.diagramas.crear(spec, sitio(c), S.diagrama.titulo(base(c.cwd) || 'repo'));
    if (n) { ver(n); avisar(S.diagrama.listo(g.nodos.length, g.aristas.length) + (g.agrupado ? ` · ${S.diagrama.agrupado(g.archivos)}` : ''), '', 5000); }
    return n;
  }

  async function agente(c) {
    if (activos.has(c.id)) { avisar(S.diagrama.ocupada(c.nombre), 'mal'); return null; }
    if (!consolas.vivo(c)) { avisar(S.diagrama.detenida(c.nombre), 'mal'); return null; }
    const estado = { cancelado: false };
    estado.insignia = h('span', { class: 'insignia-cab traspaso', title: S.diagrama.esperando },
      icono('diagrama', 11), h('span', {}, S.diagrama.menu),
      h('button', { class: 'ib-x', title: S.diagrama.cancelar, 'aria-label': S.diagrama.cancelar, on: { click: (e) => { e.stopPropagation(); estado.cancelado = true; } } }, icono('cerrar', 9)));
    c.insignias.append(estado.insignia);
    activos.set(c.id, estado);
    let ruta = '';
    try {
      ruta = await window.paddock.traspaso.archivo();
      const r = consolas.enviar(c, S.diagrama.orden(ruta, base(c.cwd) || 'repo'));
      if (r === 'rechazada') { avisar(S.diagrama.detenida(c.nombre), 'mal'); return null; }
      avisar(S.diagrama.pidiendo(c.nombre), '', 4000);
      const limite = Date.now() + (opciones.esperaMs ?? 8 * 60 * 1000);
      for (;;) {
        await new Promise((ok) => setTimeout(ok, opciones.intervaloMs ?? 700));
        if (estado.cancelado || !consolas.porId(c.id)) return null;
        if (Date.now() > limite) { avisar(S.diagrama.sinArchivo, 'mal'); return null; }
        if (c.estado === 'listo' && (await window.paddock.traspaso.existe(ruta))) break;
        if (c.estado === 'detenida' || c.estado === 'error') { if (await window.paddock.traspaso.existe(ruta)) break; avisar(S.diagrama.detenida(c.nombre), 'mal'); return null; }
      }
      const texto = await window.paddock.traspaso.leer(ruta);
      const g = parsearMermaid(texto);
      if (g.error) { avisar(S.diagrama.mermaidError(g.error), 'mal', 6000); return null; }
      const n = nodos.diagramas.crear(armarDiagrama(g), sitio(c), S.diagrama.titulo(c.nombre));
      if (n) { ver(n); avisar(S.diagrama.leido(c.nombre)); }
      return n;
    } catch (e) {
      avisar(`${S.diagrama.error}: ${limpio(e)}`, 'mal'); return null;
    } finally {
      estado.insignia.remove(); activos.delete(c.id);
      if (ruta) window.paddock.traspaso.borrar(ruta);
    }
  }
  return { repo, agente, activos: () => activos.size };
}
