// Command palette (Ctrl K): the pure part. Fuzzy matching, ranking, grouping and the "recently used" list. No DOM, so tests import it.
//
// An item is { id, grupo, txt, sub?, claves?, atajo?, ic?, fn }. `id` is stable ("accion:terminal", "consola:3", "nota:path"),
// `grupo` is one of GRUPOS, `claves` are extra words that also match (shown nowhere).

export const GRUPOS = ['recientes', 'acciones', 'consolas', 'espacios', 'notas', 'catalogo'];
export const MAX_RECIENTES = 8;
export const MAX_POR_GRUPO = 8;

const SEPARA = /[\s\-_./›·:@()]/;

// Score of `consulta` against `texto`: -1 = no match; higher is better.
// A substring beats a scattered subsequence; matches at the start of a word and consecutive letters count more.
export function puntuar(consulta, texto) {
  const q = String(consulta || '').toLowerCase().trim(), t = String(texto || '').toLowerCase();
  if (!q) return 0;
  if (!t) return -1;
  const i = t.indexOf(q);
  if (i >= 0) {
    const inicioPalabra = i === 0 || SEPARA.test(t[i - 1]);
    return 1000 + (i === 0 ? 300 : inicioPalabra ? 150 : 0) - Math.min(i, 50) - Math.min(t.length - q.length, 50) / 5;
  }
  let p = 0, pos = 0, anterior = -2;
  for (const ch of q) {
    if (ch === ' ') continue;
    const j = t.indexOf(ch, pos);
    if (j < 0) return -1;
    p += 10;
    if (j === 0 || SEPARA.test(t[j - 1])) p += 15;   // start of a word
    if (j === anterior + 1) p += 8;                   // right after the previous letter
    else if (anterior >= 0) p -= Math.min(j - anterior - 1, 10);   // gap
    anterior = j; pos = j + 1;
  }
  return Math.max(1, p);
}

// Best score of an item: its name counts fully, its keywords a bit less, its subtitle less still and only as a plain substring
// (scattered letters across a long sentence would match almost anything).
export function puntuarItem(consulta, it) {
  const a = puntuar(consulta, it.txt);
  const b = it.claves ? puntuar(consulta, it.claves) : -1;
  const c = it.sub && String(it.sub).toLowerCase().includes(String(consulta).toLowerCase().trim()) ? puntuar(consulta, it.sub) : -1;
  return Math.max(a, b >= 0 ? b * 0.85 : -1, c >= 0 ? c * 0.6 : -1);
}

// Ranked and grouped list: [{ grupo, items }]. Empty query: "recientes" first (newest first), then every group in its own order.
// With a query: only the items that match, groups ordered by their best item, items by score (recently used breaks ties).
export function ordenar(items, consulta, recientes = [], { maxPorGrupo = MAX_POR_GRUPO } = {}) {
  const lista = (items || []).filter((it) => it && it.id && it.txt);
  const rec = new Map((recientes || []).map((id, i) => [id, i]));
  const q = String(consulta || '').trim();
  if (!q) {
    const recItems = lista.filter((it) => rec.has(it.id)).sort((a, b) => rec.get(a.id) - rec.get(b.id)).slice(0, MAX_RECIENTES);
    const usados = new Set(recItems.map((it) => it.id));
    const out = recItems.length ? [{ grupo: 'recientes', items: recItems }] : [];
    for (const g of GRUPOS) {
      if (g === 'recientes') continue;
      const de = lista.filter((it) => it.grupo === g && !usados.has(it.id));
      if (de.length) out.push({ grupo: g, items: g === 'acciones' ? de : de.slice(0, maxPorGrupo) });
    }
    return out;
  }
  const con = [];
  lista.forEach((it, i) => { const p = puntuarItem(q, it); if (p > 0) con.push({ it, p: p + (rec.has(it.id) ? 20 - Math.min(rec.get(it.id), 19) : 0), i }); });
  con.sort((a, b) => b.p - a.p || a.i - b.i);
  const porGrupo = new Map();
  for (const x of con) {
    if (!porGrupo.has(x.it.grupo)) porGrupo.set(x.it.grupo, []);
    const l = porGrupo.get(x.it.grupo);
    if (l.length < maxPorGrupo) l.push(x.it);
  }
  return [...porGrupo].map(([grupo, its]) => ({ grupo, items: its }));   // Map keeps insertion order = best item first
}

// The flat order that the arrow keys walk through.
export const plano = (grupos) => grupos.flatMap((g) => g.items);

// Puts `id` at the front of the recently used list (no repeats, capped).
export function anotarReciente(lista, id, max = 20) {
  return [id, ...(Array.isArray(lista) ? lista : []).filter((x) => x !== id && typeof x === 'string')].slice(0, max);
}
