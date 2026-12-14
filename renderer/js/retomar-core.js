// "Resume" on an ended outside Claude card (pure logic; the tests import this file).
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const HEREDA_MS = 90 * 1000;   // a new card in the same folder this soon after Resume takes the old card's place and name

export const esUuid = (id) => typeof id === 'string' && UUID.test(id);
// Only a real Claude session card that ended (not a shell, a pending card or an app block) with a known folder.
export const puedeRetomar = (c) => !!c && !c.tipo && !!c.fin && esUuid(c.id) && typeof c.carpeta === 'string' && c.carpeta.startsWith('/');

const carpetaClave = (p) => String(p || '').replace(/\/+$/, '');
// Remembers where the old card was: list of { carpeta, caja, espacio, nombre, equipo, t }.
export function recordarRetomada(lista, c, ahora = Date.now()) {
  const nueva = lista.filter((x) => ahora - x.t < HEREDA_MS && carpetaClave(x.carpeta) !== carpetaClave(c.carpeta));
  nueva.push({ carpeta: c.carpeta, caja: { ...c.caja }, espacio: c.espacio, nombre: c.nombre || '', equipo: c.equipo || null, t: ahora });
  return nueva;
}
// The new card (agent or starting) of that folder: { guardada, lista } with the entry taken out; guardada is null when nothing matches.
export function heredar(lista, x, ahora = Date.now()) {
  if (!x || (x.tipo && x.tipo !== 'pendiente')) return { guardada: null, lista };
  const i = lista.findIndex((e) => ahora - e.t < HEREDA_MS && carpetaClave(e.carpeta) === carpetaClave(x.carpeta));
  if (i < 0) return { guardada: null, lista };
  const e = lista[i];
  return { guardada: { caja: { ...e.caja }, espacio: e.espacio, nombre: e.nombre, fija: false, equipo: e.equipo }, lista: lista.filter((_, j) => j !== i) };
}
