// "Same repo" links (no DOM; the tests import this file). main/coord.js reads the claude-coord files and sends, per repo with two or more
// active Claude sessions, [{ repo, consolas: [ids], fuera: sessions with no console in Paddock }]. Here: which consoles to join and what each badge says.

// Repo label from the claude-coord file name (the repo path with "/" turned into "_"): its last piece, best effort.
export const nombreRepo = (repo) => String(repo || '').replace(/\.json$/, '').split('_').filter(Boolean).pop() || String(repo || '');

// lista = what main sent · existe(id) = is that console on the board.
// → { pares: [[a, b], ...] (every pair of consoles in one repo, a < b), por: Map id → { repo, nombre, otras: [ids], fuera, total } }
export function analizar(lista, existe = () => true) {
  const pares = [], por = new Map(), vistos = new Set();
  for (const e of Array.isArray(lista) ? lista : []) {
    if (!e || !Array.isArray(e.consolas)) continue;
    const ids = [...new Set(e.consolas.filter((id) => Number.isInteger(id) && existe(id)))].sort((a, b) => a - b);
    const fuera = Math.max(0, Number(e.fuera) || 0) + (e.consolas.length - ids.length);   // a closed console counts as outside
    if (ids.length + fuera < 2) continue;
    for (let i = 0; i < ids.length; i++) {
      por.set(ids[i], { repo: e.repo, nombre: nombreRepo(e.repo), otras: ids.filter((x) => x !== ids[i]), fuera, total: ids.length + fuera });
      for (let j = i + 1; j < ids.length; j++) { const k = `${ids[i]}|${ids[j]}`; if (!vistos.has(k)) { vistos.add(k); pares.push([ids[i], ids[j]]); } }
    }
  }
  return { pares, por };
}
