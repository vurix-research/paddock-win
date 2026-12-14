// Consoles with a Claude session in the same git repo (main/coord.js): a teal line between each pair and an "N in repo" badge in the header.
import { analizar as analizarRepos } from './repos-core.js';
import { S } from './strings.js';
import { cadaSiVisible } from './dom.js';

export function iniciarRepos({ consolas, hilos }) {
  let reposActivos = [];
  function pintarRepos() {
    const { pares, por } = analizarRepos(reposActivos, (id) => !!consolas.porId(id));
    hilos.repos(pares);
    for (const c of consolas.lista()) {
      const i = por.get(c.id);
      c.repoEl.hidden = !i;
      if (!i) continue;
      c.repoEl.textContent = S.repo.insignia(i.total);
      c.repoEl.title = S.repo.titulo(i.nombre, i.otras.map((id) => consolas.porId(id).nombre), i.fuera);
    }
  }
  if (window.paddock.coord) {
    const nuevos = (l) => { reposActivos = Array.isArray(l) ? l : []; pintarRepos(); };
    window.paddock.coord.alCambiar(nuevos);
    window.paddock.coord.leer().then(nuevos).catch(() => {});
    cadaSiVisible(2000, pintarRepos);   // consoles opened or closed since the last event
  }
}
