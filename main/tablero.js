// tablero.json in userData (format v2): workspaces (each with its own view and teams) and consoles
// (id, agent, folder, name, box, session id, workspace, team, role). Everything is validated on read and on save.
// The old v1 format (a flat list of consoles plus one view) is migrated into a single workspace.
const path = require('path');
const { leerJsonEstricto, escribirJson, esTexto } = require('./ajustes');
const { ID_SESION } = require('./estado');
const { limpiarNodos } = require('./nodos');

const MAX_CONSOLAS = 32;
const MAX_ESPACIOS = 12;
const MAX_ROL = 16;
const MAX_NOMBRE_ESPACIO = 24;
const MAX_NOMBRE_EQUIPO = 20;
const COLORES_EQUIPO = 6;
const MAX_LOOPS = 50;
const MAX_EXTERNAS = 100;
const MAX_FILAS = 100, MAX_ITEMS_FILA = 50, MAX_TEXTO_FILA = 4000;
const MAX_PARALELOS = 10, MAX_MIEMBROS = 4, MAX_TAREA = 4000;
const TOPE_DEFECTO = 5, TOPE_MAX = 50, MAX_HORA_DEFECTO = 20;
const num = (v, min, max, def) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def; };
const entero = (v, def = 0) => (Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 1e9 ? Number(v) : def);
const texto = (v, max) => (esTexto(v, max * 4) && typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

function limpiarVista(v) {
  if (v && typeof v === 'object' && Number.isFinite(Number(v.x)) && Number.isFinite(Number(v.y)) && Number.isFinite(Number(v.z))) {
    return { x: Math.round(Number(v.x)), y: Math.round(Number(v.y)), z: Math.min(3, Math.max(0.15, Number(v.z))) };
  }
  return null;
}

// Loops: always come back paused, with the rounds already done. The round cap is mandatory (1..50, default 5).
function limpiarLoops(lista, ids) {
  const out = [], usados = new Set();
  for (const l of Array.isArray(lista) ? lista : []) {
    if (!l || typeof l !== 'object' || out.length >= MAX_LOOPS) continue;
    const id = entero(l.id), consola = entero(l.consola);
    if (!id || usados.has(id) || !ids.has(consola)) continue;
    const instruccion = esTexto(l.instruccion, 4000) && typeof l.instruccion === 'string' ? l.instruccion.trim() : '';
    if (!instruccion) continue;
    const d = l.disparador && typeof l.disparador === 'object' ? l.disparador : {};
    let disparador;
    if (d.tipo === 'idle') disparador = { tipo: 'idle' };
    else if (d.tipo === 'salida') {
      const patron = esTexto(d.patron, 300) && typeof d.patron === 'string' ? d.patron : '';
      if (patron.length < 2) continue;
      disparador = { tipo: 'salida', patron, regex: d.regex === true };
    } else disparador = { tipo: 'cada', minutos: num(d.minutos, 1, 1440, 15) };
    const tope = num(l.tope, 1, TOPE_MAX, TOPE_DEFECTO);
    usados.add(id);
    out.push({
      id, consola, instruccion, disparador, tope, vueltas: num(l.vueltas, 0, tope, 0),
      objetivo: esTexto(l.objetivo, 1000) && typeof l.objetivo === 'string' ? l.objetivo.trim() : '',
      maxHora: num(l.maxHora, 1, 1000, MAX_HORA_DEFECTO),
    });
  }
  return out;
}

// Prompt queues: one per target (console id or outside session id). Always restored paused.
function limpiarFilas(lista, ids, exIds) {
  const out = [], vistos = new Set();
  for (const f of Array.isArray(lista) ? lista : []) {
    if (!f || typeof f !== 'object' || out.length >= MAX_FILAS) continue;
    const d = f.destino && typeof f.destino === 'object' ? f.destino : {};
    let destino;
    if (d.tipo === 'consola' && Number.isInteger(d.id) && ids.has(d.id)) destino = { tipo: 'consola', id: d.id };
    else if (d.tipo === 'externa' && typeof d.id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(d.id) && exIds.has(d.id)) destino = { tipo: 'externa', id: d.id };
    else continue;
    const clave = `${destino.tipo}:${destino.id}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    const items = [], usados = new Set();
    for (const it of Array.isArray(f.items) ? f.items : []) {
      if (!it || typeof it !== 'object' || items.length >= MAX_ITEMS_FILA) continue;
      const t = typeof it.texto === 'string' && it.texto.length <= MAX_TEXTO_FILA * 4 ? it.texto.trim().slice(0, MAX_TEXTO_FILA) : '';
      const id = entero(it.id);
      if (!t || !id || usados.has(id)) continue;
      usados.add(id);
      items.push({ id, texto: t });
    }
    if (items.length) out.push({ destino, pausada: true, items });
  }
  return out;
}

// Parallel runs (same task in N agents): members whose console no longer exists are dropped; a group with no members is dropped.
const rutaAbs = (v) => typeof v === 'string' && v.length > 0 && v.length <= 1024 && !v.includes('\0') && path.isAbsolute(v);
function limpiarParalelos(lista, ids, eqIds) {
  const out = [], vistos = new Set();
  for (const g of Array.isArray(lista) ? lista : []) {
    if (!g || typeof g !== 'object' || out.length >= MAX_PARALELOS) continue;
    const id = entero(g.id);
    if (!id || vistos.has(id) || !rutaAbs(g.repo)) continue;
    const tarea = typeof g.tarea === 'string' && g.tarea.length <= MAX_TAREA * 4 ? g.tarea.trim().slice(0, MAX_TAREA) : '';
    if (!tarea) continue;
    const miembros = [], usadas = new Set();
    for (const m of Array.isArray(g.miembros) ? g.miembros : []) {
      if (!m || typeof m !== 'object' || miembros.length >= MAX_MIEMBROS) continue;
      const consola = entero(m.consola), rama = texto(m.rama, 100);
      if (!ids.has(consola) || usadas.has(consola) || !rama || !rutaAbs(m.carpeta)) continue;
      usadas.add(consola);
      miembros.push({ consola, rama, carpeta: m.carpeta });
    }
    if (!miembros.length) continue;
    vistos.add(id);
    const eq = entero(g.equipo);
    out.push({ id, tarea, repo: g.repo, base: texto(g.base, 100), equipo: eq && (!eqIds || eqIds.has(eq)) ? eq : null, miembros, estado: g.estado === 'cerrado' ? 'cerrado' : 'activo' });
  }
  return out;
}

function limpiarTablero(o) {
  const r = { version: 2, activo: 1, espacios: [], consolas: [], externas: [], loops: [], filas: [], paralelos: [], nodos: [], siguienteNodo: 1, siguienteId: 1, siguienteEspacio: 1, siguienteEquipo: 1 };
  const origen = o && typeof o === 'object' ? o : {};

  // ---- workspaces (v1 has none: everything goes into "Space 1" with the old view)
  const idsEsp = new Set(), idsEq = new Set();
  const lista = Array.isArray(origen.espacios) ? origen.espacios : [];
  for (const e of lista) {
    if (!e || typeof e !== 'object' || r.espacios.length >= MAX_ESPACIOS) continue;
    const id = entero(e.id);
    if (!id || idsEsp.has(id)) continue;
    idsEsp.add(id);
    const equipos = [];
    for (const q of Array.isArray(e.equipos) ? e.equipos : []) {
      if (!q || typeof q !== 'object') continue;
      const qid = entero(q.id);
      if (!qid || idsEq.has(qid)) continue;
      idsEq.add(qid);
      equipos.push({ id: qid, nombre: texto(q.nombre, MAX_NOMBRE_EQUIPO) || `Team ${qid}`, color: num(q.color, 0, COLORES_EQUIPO - 1, 0) });
    }
    r.espacios.push({
      id, nombre: texto(e.nombre, MAX_NOMBRE_ESPACIO) || `Space ${id}`,
      cwd: esTexto(e.cwd, 1024) ? e.cwd : '', vista: limpiarVista(e.vista), equipos,
    });
  }
  if (!r.espacios.length) {
    idsEsp.clear(); idsEq.clear();
    r.espacios.push({ id: 1, nombre: 'Space 1', cwd: '', vista: limpiarVista(origen.vista), equipos: [] });
    idsEsp.add(1);
  }
  const primero = r.espacios[0].id;
  r.activo = idsEsp.has(Number(origen.activo)) ? Number(origen.activo) : primero;

  // ---- consoles
  const ids = new Set();
  let perdidas = 0;   // consoles beyond MAX_CONSOLAS (reported, not dropped silently)
  for (const c of Array.isArray(origen.consolas) ? origen.consolas : []) {
    if (!c || typeof c !== 'object') continue;
    if (r.consolas.length >= MAX_CONSOLAS) { perdidas++; continue; }
    const id = Number(c.id);
    if (!Number.isInteger(id) || id < 1 || id > 1e9 || ids.has(id)) continue;
    if (typeof c.agente !== 'string' || !/^[a-z0-9][a-z0-9-]{0,31}$/.test(c.agente)) continue;
    const caja = c.caja || {};
    const espacio = idsEsp.has(Number(c.espacio)) ? Number(c.espacio) : primero;
    const eq = r.espacios.find((e) => e.id === espacio).equipos.some((q) => q.id === Number(c.equipo)) ? Number(c.equipo) : null;
    ids.add(id);
    r.consolas.push({
      id, agente: c.agente,
      cwd: esTexto(c.cwd, 1024) ? c.cwd : '',
      nombre: esTexto(c.nombre, 23) && c.nombre.trim() ? c.nombre.trim() : `Console ${id}`,
      caja: { x: num(caja.x, -1e6, 1e6, 0), y: num(caja.y, -1e6, 1e6, 0), w: num(caja.w, 340, 4000, 600), h: num(caja.h, 200, 3000, 372) },
      sessionId: typeof c.sessionId === 'string' && ID_SESION.test(c.sessionId) ? c.sessionId : null,
      espacio, equipo: eq, rol: texto(c.rol, MAX_ROL),
      ...(typeof c.perfil === 'string' && /^[a-z0-9][a-z0-9-]{0,31}$/.test(c.perfil) ? { perfil: c.perfil } : {}),
      ...(typeof c.color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(c.color) ? { color: c.color.toUpperCase() } : {}),   // its color on the board (renderer/js/color-agente-core.js)
      ...(c.orq === true ? { orq: true, conectadas: Array.isArray(c.conectadas) ? c.conectadas : [] } : {}),
    });
  }
  if (perdidas) r.perdidas = perdidas;
  // Outside sessions: where their cards sit, by session id
  const exId = new Set();
  for (const x of Array.isArray(origen.externas) ? origen.externas : []) {
    if (!x || typeof x !== 'object' || r.externas.length >= MAX_EXTERNAS) continue;
    if (typeof x.id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(x.id) || exId.has(x.id)) continue;
    const caja = x.caja || {};
    exId.add(x.id);
    r.externas.push({ id: x.id, caja: { x: num(caja.x, -1e6, 1e6, 0), y: num(caja.y, -1e6, 1e6, 0), w: num(caja.w, 340, 4000, 600), h: num(caja.h, 200, 3000, 372) }, espacio: idsEsp.has(Number(x.espacio)) ? Number(x.espacio) : primero,
      ...(texto(x.nombre, 23) ? { nombre: texto(x.nombre, 23) } : {}) });   // the short name given to that session
  }
  // Orchestrators: only existing consoles other than themselves can be connected.
  for (const c of r.consolas) {
    if (c.orq) c.conectadas = [...new Set(c.conectadas.map(Number))].filter((i) => i !== c.id && ids.has(i));
  }
  r.loops = limpiarLoops(origen.loops, ids);
  r.filas = limpiarFilas(origen.filas, ids, exId);
  r.paralelos = limpiarParalelos(origen.paralelos, ids, new Set(r.espacios.flatMap((e) => e.equipos.map((q) => q.id))));
  r.nodos = limpiarNodos(origen.nodos, idsEsp);   // notes, kanban, strokes, images, diagrams
  r.siguienteNodo = Math.max(num(origen.siguienteNodo, 1, 1e9, 1), ...r.nodos.map((n) => n.id + 1), 1);
  // Teams without any console are dropped.
  for (const e of r.espacios) e.equipos = e.equipos.filter((q) => r.consolas.some((c) => c.equipo === q.id));

  const todosEq = r.espacios.flatMap((e) => e.equipos.map((q) => q.id));
  r.siguienteId = Math.max(num(origen.siguienteId, 1, 1e9, 1), ...r.consolas.map((c) => c.id + 1));
  r.siguienteEspacio = Math.max(num(origen.siguienteEspacio, 1, 1e9, 1), ...r.espacios.map((e) => e.id + 1));
  r.siguienteEquipo = Math.max(num(origen.siguienteEquipo, 1, 1e9, 1), ...todosEq.map((i) => i + 1), 1);
  return r;
}

const rutaTablero = (dir) => path.join(dir, 'tablero.json');
// If the file exists but cannot be read, saving is refused (otherwise the empty board would overwrite the real data).
let falloCarga = null;
function leerTablero(dir) {
  const { datos, fallo } = leerJsonEstricto(rutaTablero(dir));
  falloCarga = fallo || null;
  const t = limpiarTablero(datos);
  if (fallo) t.falloCarga = String(fallo.message || fallo).slice(0, 300);
  if (t.perdidas) console.warn(`tablero.json: ${t.perdidas} console(s) over the limit of ${MAX_CONSOLAS} were left out`);
  return t;
}
function guardarTablero(dir, datos) {
  if (falloCarga) throw new Error(`board file could not be read at start (${falloCarga.message || falloCarga}); not overwriting it`);
  const t = limpiarTablero(datos); escribirJson(rutaTablero(dir), t); return t;
}

module.exports = { limpiarTablero, limpiarFilas, limpiarParalelos, leerTablero, guardarTablero, rutaTablero, MAX_CONSOLAS, MAX_ESPACIOS, MAX_ROL, COLORES_EQUIPO };
