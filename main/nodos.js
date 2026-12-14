// Board nodes: notes, checklists, kanban boards, big texts, images, pencil strokes and diagrams.
// They live in tablero.json next to the consoles. Everything is validated here, on read and on save: the page is not trusted.
const { esTexto } = require('./ajustes');
const { urlVista } = require('./vista');

const MAX_NODOS = 600;
const MAX_TRAZOS = 3000;
const MAX_PUNTOS = 2500;          // points of one stroke
const MAX_TEXTO = 20000;          // body of a note
const MAX_COLUMNAS = 8, MAX_TARJETAS = 200, MAX_ITEMS = 100;
const MAX_GRAFO_NODOS = 120, MAX_GRAFO_ARISTAS = 600;
const COLORES_NOTA = 6, COLORES_LAPIZ = 6, GROSORES = 3;
const PRIORIDADES = ['', 'low', 'med', 'high'];
const DIRS = ['TD', 'LR', 'BT', 'RL'];
const FORMAS = ['rect', 'round', 'stadium', 'circle', 'rhombus', 'hexagon', 'cylinder', 'subroutine', 'flag'];

const idv = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= 1e9 ? n : 0; };
const ent = (v, min, max, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };
const dec = (v, min, max, def = 0) => { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.min(max, Math.max(min, n)) * 10) / 10 : def; };
const txt = (v, max, uno = false) => {
  if (typeof v !== 'string' || v.includes('\0')) return '';
  const t = v.slice(0, max);
  return uno ? t.replace(/\s+/g, ' ').trim() : t;
};
const fecha = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : '');

function caja(c, def, min = { w: 60, h: 30 }) {
  const o = c && typeof c === 'object' ? c : {};
  return { x: ent(o.x, -1e6, 1e6, def.x), y: ent(o.y, -1e6, 1e6, def.y), w: ent(o.w, min.w, 6000, def.w), h: ent(o.h, min.h, 6000, def.h) };
}

function limpiarKanban(n) {
  const usados = new Set();
  let siguiente = 1;
  const id = (v) => { let i = idv(v); if (!i || usados.has(i)) i = 0; if (!i) { while (usados.has(siguiente)) siguiente++; i = siguiente; } usados.add(i); return i; };
  const columnas = [];
  for (const c of Array.isArray(n.columnas) ? n.columnas : []) {
    if (!c || typeof c !== 'object' || columnas.length >= MAX_COLUMNAS) continue;
    const tarjetas = [];
    for (const t of Array.isArray(c.tarjetas) ? c.tarjetas : []) {
      if (!t || typeof t !== 'object' || tarjetas.length >= MAX_TARJETAS) continue;
      const r = t.reparto && typeof t.reparto === 'object' && txt(t.reparto.clave, 40, true) ? { clave: txt(t.reparto.clave, 40, true), nombre: txt(t.reparto.nombre, 60, true), vio: t.reparto.vio === true, necesita: t.reparto.necesita === true } : null;   // auto-assign: who took the card
      tarjetas.push({ id: id(t.id), titulo: txt(t.titulo, 200, true), nota: txt(t.nota, 4000), prio: PRIORIDADES.includes(t.prio) ? t.prio : '', fecha: fecha(t.fecha), ...(r ? { reparto: r } : {}) });
    }
    columnas.push({ id: id(c.id), nombre: txt(c.nombre, 40, true), tarjetas });
  }
  return columnas;
}

function limpiarGrafo(g) {
  const o = g && typeof g === 'object' ? g : {};
  const ids = new Set(), nodos = [];
  for (const n of Array.isArray(o.nodos) ? o.nodos : []) {
    if (!n || typeof n !== 'object' || nodos.length >= MAX_GRAFO_NODOS) continue;
    const id = txt(n.id, 40, true);
    if (!id || ids.has(id)) continue;
    ids.add(id);
    nodos.push({ id, t: txt(n.t, 80, true), ...(txt(n.s, 60, true) ? { s: txt(n.s, 60, true) } : {}), forma: FORMAS.includes(n.forma) ? n.forma : 'rect',
      x: dec(n.x, -1e5, 1e5), y: dec(n.y, -1e5, 1e5), w: dec(n.w, 20, 600, 120), h: dec(n.h, 16, 400, 44) });
  }
  const aristas = [];
  for (const a of Array.isArray(o.aristas) ? o.aristas : []) {
    if (!a || typeof a !== 'object' || aristas.length >= MAX_GRAFO_ARISTAS) continue;
    const de = txt(a.de, 40, true), hasta = txt(a.a, 40, true);
    if (!ids.has(de) || !ids.has(hasta) || de === hasta) continue;
    aristas.push({ de, a: hasta, ...(txt(a.t, 60, true) ? { t: txt(a.t, 60, true) } : {}), ...(a.n > 1 ? { n: ent(a.n, 1, 1e6, 1) } : {}) });
  }
  return { dir: DIRS.includes(o.dir) ? o.dir : 'TD', nodos, aristas };
}

// ids = Set of workspace ids that exist. Returns the clean node list (strokes whose image is gone are dropped).
const WIDGETS = ['reloj', 'sistema', 'red', 'temporizador', 'calendario', 'agentes', 'git', 'foco', 'cuenta'];
const FECHA = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;
const ZONA = /^[A-Za-z][A-Za-z0-9_+\-]*(\/[A-Za-z0-9_+\-]+){0,2}$/;

function limpiarNodos(lista, ids) {
  const out = [], usados = new Set();
  let trazos = 0;
  for (const n of Array.isArray(lista) ? lista : []) {
    if (!n || typeof n !== 'object' || out.length >= MAX_NODOS + MAX_TRAZOS) continue;
    const id = idv(n.id);
    if (!id || usados.has(id)) continue;
    const espacio = ids.has(Number(n.espacio)) ? Number(n.espacio) : [...ids][0];
    const base = { id, espacio };
    let r = null;
    switch (n.tipo) {
      case 'nota': r = { ...base, tipo: 'nota', caja: caja(n.caja, { x: 0, y: 0, w: 220, h: 160 }, { w: 120, h: 80 }), texto: txt(n.texto, MAX_TEXTO), color: ent(n.color, 0, COLORES_NOTA - 1, 0) }; break;
      case 'lista': {
        const items = [];
        for (const i of Array.isArray(n.items) ? n.items : []) { if (i && typeof i === 'object' && items.length < MAX_ITEMS) items.push({ t: txt(i.t, 300, true), hecho: i.hecho === true }); }
        r = { ...base, tipo: 'lista', caja: caja(n.caja, { x: 0, y: 0, w: 260, h: 220 }, { w: 180, h: 100 }), titulo: txt(n.titulo, 60, true), items };
        break;
      }
      case 'kanban': r = { ...base, tipo: 'kanban', caja: caja(n.caja, { x: 0, y: 0, w: 760, h: 380 }, { w: 300, h: 200 }), titulo: txt(n.titulo, 60, true), columnas: limpiarKanban(n), ...(n.autoasignar === true ? { autoasignar: true } : {}) }; break;
      case 'texto': r = { ...base, tipo: 'texto', caja: caja(n.caja, { x: 0, y: 0, w: 360, h: 56 }, { w: 60, h: 30 }), texto: txt(n.texto, 200, true) }; break;
      case 'vista': {   // preview of a local page: only a localhost URL or a local .html file URL is kept; the console it is linked to, by id
        const url = urlVista(n.url);
        if (!url) break;
        r = { ...base, tipo: 'vista', caja: caja(n.caja, { x: 0, y: 0, w: 720, h: 480 }, { w: 280, h: 180 }), url };
        if (idv(n.consola)) r.consola = idv(n.consola);
        break;
      }
      case 'sonando': r = { ...base, tipo: 'sonando', caja: caja(n.caja, { x: 0, y: 0, w: 340, h: 136 }, { w: 260, h: 120 }) }; break;
      case 'widget': {   // clock, system, network, timer, calendar
        const clase = WIDGETS.includes(n.clase) ? n.clase : '';
        if (!clase) break;
        r = { ...base, tipo: 'widget', clase, caja: caja(n.caja, { x: 0, y: 0, w: 240, h: 150 }, { w: 160, h: 100 }) };
        if (clase === 'temporizador') { r.dur = ent(n.dur, 1000, 24 * 3600000, 25 * 60000); r.resto = ent(n.resto, 0, 24 * 3600000, r.dur); r.fin = ent(n.fin, 0, 4e13, 0); }
        if (clase === 'reloj') { r.h12 = n.h12 === true; r.seg = n.seg !== false; const z = txt(n.zona, 64, true); if (ZONA.test(z)) r.zona = z; const e = txt(n.etiqueta, 40, true); if (e) r.etiqueta = e; }
        if (clase === 'foco') r.texto = txt(n.texto, 200, true);
        if (clase === 'cuenta') { r.titulo = txt(n.titulo, 60, true); const f = txt(n.fecha, 16, true); r.fecha = FECHA.test(f) ? f : ''; }
        if (clase === 'git') { const c = txt(n.carpeta, 1024, true); if (c.startsWith('/') || /^[A-Za-z]:[\\/]/.test(c)) r.carpeta = c; }
        if (clase === 'agentes') r.todos = n.todos === true;
        break;
      }
      case 'imagen': {
        const archivo = typeof n.archivo === 'string' && /^img-[0-9a-f]{16}\.(png|jpg|webp|gif)$/.test(n.archivo) ? n.archivo : '';
        if (!archivo) break;
        const b = n.base && typeof n.base === 'object' ? n.base : {};
        const c = caja(n.caja, { x: 0, y: 0, w: 320, h: 240 }, { w: 60, h: 40 });
        r = { ...base, tipo: 'imagen', caja: c, archivo, base: { w: ent(b.w, 20, 6000, c.w), h: ent(b.h, 20, 6000, c.h) } };
        break;
      }
      case 'diagrama': {
        const grafo = limpiarGrafo(n.grafo);
        if (!grafo.nodos.length) break;
        const b = n.base && typeof n.base === 'object' ? n.base : {};
        const c = caja(n.caja, { x: 0, y: 0, w: 400, h: 300 }, { w: 80, h: 60 });
        r = { ...base, tipo: 'diagrama', caja: c, titulo: txt(n.titulo, 60, true), grafo, base: { w: ent(b.w, 20, 20000, c.w), h: ent(b.h, 20, 20000, c.h) } };
        break;
      }
      case 'trazo': {
        if (trazos >= MAX_TRAZOS) break;
        const pts = [];
        for (const p of Array.isArray(n.pts) ? n.pts : []) {
          if (Array.isArray(p) && pts.length < MAX_PUNTOS && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1]))) pts.push([dec(p[0], -1e6, 1e6), dec(p[1], -1e6, 1e6)]);
        }
        if (!pts.length) break;
        r = { ...base, tipo: 'trazo', color: ent(n.color, 0, COLORES_LAPIZ - 1, 0), grosor: ent(n.grosor, 0, GROSORES - 1, 1), pts, padre: idv(n.padre) || null };
        trazos++;
        break;
      }
      default: break;
    }
    if (!r) continue;
    usados.add(id);
    out.push(r);
  }
  // A stroke attached to an image only makes sense while that image exists (and on the same workspace).
  const imagenes = new Map(out.filter((n) => n.tipo === 'imagen').map((n) => [n.id, n]));
  return out.filter((n) => n.tipo !== 'trazo' || n.padre === null || (imagenes.has(n.padre) && imagenes.get(n.padre).espacio === n.espacio));
}

module.exports = { limpiarNodos, limpiarGrafo, MAX_NODOS, MAX_TRAZOS, MAX_PUNTOS, COLORES_NOTA, COLORES_LAPIZ, GROSORES, FORMAS };
