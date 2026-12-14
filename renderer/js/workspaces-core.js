// Workspaces: pure state (no DOM; node --test imports this file).
// A workspace = { id, nombre, cwd, vista, equipos }: its own board view, default folder and teams.
// The consoles live in the consoles module and point to their workspace with c.espacio.
import { S } from './strings.js';

export const MAX_ESPACIOS = 12;
const limpio = (n, max = 24) => String(n ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export function crearEspacios(datos = {}) {
  const lista = (datos.espacios && datos.espacios.length ? datos.espacios : [{ id: 1, nombre: `${S.espacios.nombreBase} 1`, cwd: '', vista: null, equipos: [] }])
    .map((e) => ({ id: e.id, nombre: e.nombre, cwd: e.cwd || '', vista: e.vista ? { ...e.vista } : null, equipos: (e.equipos || []).map((q) => ({ ...q })), sinAuto: Array.isArray(e.sinAuto) ? [...e.sinAuto] : [] }));
  let activo = lista.some((e) => e.id === datos.activo) ? datos.activo : lista[0].id;
  let sigEspacio = Math.max(datos.siguienteEspacio || 1, ...lista.map((e) => e.id + 1));
  let sigEquipo = Math.max(datos.siguienteEquipo || 1, ...lista.flatMap((e) => e.equipos.map((q) => q.id + 1)), 1);

  const porId = (id) => lista.find((e) => e.id === id) || null;
  const nombreLibre = (base) => {
    const usados = new Set(lista.map((e) => e.nombre.toLowerCase()));
    for (let k = 1; ; k++) { const n = `${base} ${k}`; if (!usados.has(n.toLowerCase())) return n; }
  };
  return {
    lista,
    get activo() { return activo; },
    actual: () => porId(activo),
    porId,
    puedeCrear: () => lista.length < MAX_ESPACIOS,
    crear(nombre) {
      if (lista.length >= MAX_ESPACIOS) return null;
      const e = { id: sigEspacio++, nombre: limpio(nombre) || nombreLibre(S.espacios.nombreBase), cwd: '', vista: null, equipos: [] };
      lista.push(e); return e;
    },
    activar(id) { if (!porId(id)) return false; activo = id; return true; },
    renombrar(id, nombre) {
      const e = porId(id), n = limpio(nombre);
      if (!e || !n) return false;
      e.nombre = n; return true;
    },
    // Closes a workspace; the active one moves to the neighbour. Returns false for the last one.
    cerrar(id) {
      const i = lista.findIndex((e) => e.id === id);
      if (i < 0 || lista.length < 2) return false;
      lista.splice(i, 1);
      if (activo === id) activo = lista[Math.min(i, lista.length - 1)].id;
      return true;
    },
    // Moves a workspace to position `indice` (0-based, after removing it from its old place).
    mover(id, indice) {
      const i = lista.findIndex((e) => e.id === id);
      if (i < 0) return false;
      const [e] = lista.splice(i, 1);
      lista.splice(Math.max(0, Math.min(lista.length, indice)), 0, e);
      return true;
    },
    // Neighbour of the active workspace (dir = 1 next, -1 previous; wraps around).
    vecino(dir) {
      const i = lista.findIndex((e) => e.id === activo);
      return lista[(i + (dir < 0 ? -1 : 1) + lista.length) % lista.length].id;
    },
    nuevoEquipoId: () => sigEquipo++,
    todosLosEquipos: () => lista.flatMap((e) => e.equipos.map((q) => ({ ...q, espacio: e.id }))),
    serializar: () => ({ activo, siguienteEspacio: sigEspacio, siguienteEquipo: sigEquipo, espacios: lista.map((e) => ({ id: e.id, nombre: e.nombre, cwd: e.cwd, vista: e.vista, equipos: e.equipos, ...(e.sinAuto && e.sinAuto.length ? { sinAuto: e.sinAuto } : {}) })) }),
  };
}
