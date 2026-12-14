// Outside sessions of a team that mention a new local page (a dev server they started): it opens inside the team by itself.
// The pages already in a card's history when Paddock first sees it never open (no flood of old servers at start).
// externas and nodos are getters: they are assigned after this starts.
import { cadaSiVisible } from './dom.js';
import { urlsLocales } from './vista-core.js';
import { urlsEnVista } from './autogrupos-core.js';

export function iniciarAutoVistas({ externas, nodos, vistaEnEquipo }) {
  const vistas = new Map();   // card id → Set of URLs already seen
  cadaSiVisible(2000, () => {
    if (!externas() || !nodos()) return;
    const vivas = new Set();
    for (const c of externas().tarjetas()) {
      if (c.fin || c.tipo || !c.vista) continue;
      vivas.add(c.id);
      const urls = urlsEnVista(c.vista, urlsLocales);
      let vistos = vistas.get(c.id);
      if (!vistos) { vistas.set(c.id, new Set(urls)); continue; }
      for (const u of urls) {
        if (vistos.has(u)) continue;
        vistos.add(u);
        if (c.equipo && !(nodos().vistas.deConsola(c) && nodos().vistas.deConsola(c).url === u)) vistaEnEquipo(c, u, true);
      }
    }
    for (const id of [...vistas.keys()]) if (!vivas.has(id)) vistas.delete(id);
  });
}
