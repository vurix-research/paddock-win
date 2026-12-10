// Automatic groups (no DOM; the tests import this file): two or more agents (Paddock consoles or outside Claude sessions) working on
// the same project form a team by themselves, so the board shows they belong together even if nobody grouped them.
// An automatic team = { id, nombre, color, auto: true, proyecto }. Manual teams are never touched.

// Folder name of a project root: "/srv/code/acme/" → "acme".
export const nombreProyecto = (p) => String(p || '').replace(/\/+$/, '').split('/').pop() || String(p || '');

// The home folder (or /) is not a project: sessions merely started there have nothing in common, so they never group or link.
export const esCarpetaGeneral = (p) => /^\/(?:home\/[^/]+|root|Users\/[^/]+)?\/*$/.test(String(p || ''));
const sinGeneral = (ms) => ms.map((m) => (m.proyecto && esCarpetaGeneral(m.proyecto) ? { ...m, proyecto: '' } : m));

// miembros = live agents of ONE workspace: [{ key, proyecto, equipo }] · equipos = that workspace's teams
// vetados = projects whose automatic team the user took apart (they stay apart) · sueltos = keys the user took out of an automatic team
// → { crear: [{ proyecto, keys }], asignar: [{ equipo, keys }], soltar: [{ equipo, keys, disolver }] }
export function planAutoGrupos({ miembros = [], equipos = [], vetados = [], sueltos = [] }) {
  const veto = new Set(vetados), suelto = new Set(sueltos), porProy = new Map();
  miembros = sinGeneral(miembros);
  for (const m of miembros) if (m.proyecto) (porProy.get(m.proyecto) || porProy.set(m.proyecto, []).get(m.proyecto)).push(m);
  const crear = [], asignar = [], soltar = [];
  for (const [p, ms] of porProy) {
    if (ms.length < 2 || veto.has(p)) continue;
    const libres = ms.filter((m) => !m.equipo && !suelto.has(m.key));
    if (!libres.length) continue;
    const eq = equipos.find((e) => e.auto && e.proyecto === p && ms.some((m) => m.equipo === e.id));
    if (eq) asignar.push({ equipo: eq.id, keys: libres.map((m) => m.key) });
    else if (libres.length >= 2) crear.push({ proyecto: p, keys: libres.map((m) => m.key) });
  }
  // An automatic team with fewer than two live members of its project comes apart; a member that moved to another project leaves it.
  for (const e of equipos) {
    if (!e.auto) continue;
    const vivos = miembros.filter((m) => m.equipo === e.id), delProy = vivos.filter((m) => m.proyecto === e.proyecto);
    if (delProy.length < 2) soltar.push({ equipo: e.id, keys: vivos.map((m) => m.key), disolver: true });
    else { const fuera = vivos.filter((m) => m.proyecto !== e.proyecto); if (fuera.length) soltar.push({ equipo: e.id, keys: fuera.map((m) => m.key), disolver: false }); }
  }
  return { crear, asignar, soltar };
}

// Lines inside a team: a chain from left to right (n - 1 lines, not every pair, so a big team stays readable).
// items = [{ key, caja }] → [[keyA, keyB], ...]
export function cadena(items) {
  const o = [...items].sort((a, b) => a.caja.x + a.caja.w / 2 - (b.caja.x + b.caja.w / 2) || a.caja.y - b.caja.y);
  const r = [];
  for (let i = 1; i < o.length; i++) r.push([o[i - 1].key, o[i].key]);
  return r;
}

// ---------- gathering a team ----------
// Members that sit far from their team move next to it. fijos = boxes that stay (the team as it is), moviles = [{ key, caja }] that may
// move, ocupadas = every other box of the space, libre(ocupadas, tam, cerca) = the free-spot search (geometria.lugarLibre).
// A member already near the team (gap ≤ cerca px to some fixed box) stays. → [{ key, x, y }]
export const CERCA_EQUIPO = 160;
const hueco = (a, b) => Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w), Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h));
export function juntar({ fijos = [], moviles = [], ocupadas = [], libre, cerca = CERCA_EQUIPO }) {
  if (!fijos.length) return [];
  const quedan = [...fijos], obst = [...ocupadas, ...fijos], out = [];
  for (const m of moviles) {
    if (quedan.some((f) => hueco(f, m.caja) <= cerca)) { quedan.push(m.caja); continue; }
    const cx = quedan.reduce((s, c) => s + c.x + c.w / 2, 0) / quedan.length, cy = quedan.reduce((s, c) => s + c.y + c.h / 2, 0) / quedan.length;
    const p = libre(obst, { w: m.caja.w, h: m.caja.h }, { x: cx, y: cy });
    out.push({ key: m.key, x: p.x, y: p.y });
    const nueva = { ...m.caja, x: p.x, y: p.y };
    quedan.push(nueva); obst.push(nueva);
  }
  return out;
}

// ---------- two sessions editing the same file ----------
export const VENTANA_CHOQUE = 15 * 60 * 1000;
// a, b = [[path, ms], ...] (files each session edited and when) → names of the files BOTH edited in the last `ventana` ms.
export function archivosEnComun(a = [], b = [], ahora = Date.now(), ventana = VENTANA_CHOQUE) {
  const reciente = (l) => new Set((Array.isArray(l) ? l : []).filter(([, t]) => ahora - t <= ventana).map(([p]) => p));
  const A = reciente(a), B = reciente(b);
  return [...A].filter((p) => B.has(p)).map((p) => String(p).split('/').pop()).sort();
}

// ---------- local pages an outside session mentions ----------
// Local URLs (localhost / 127.0.0.1) in the assistant's text entries of a session's live view, oldest first.
export function urlsEnVista(vista, extraer) {
  const out = [];
  for (const e of (vista && vista.entradas) || []) if (e && e.k === 'a') for (const u of extraer(e.t)) if (!out.includes(u)) out.push(u);
  return out;
}

// ---------- who works with whom inside a project ----------
// Inside one project, sessions that talk to each other (SendMessage) or touch the same files form their own team, apart from the
// rest of the project. Its key = project + SEP + an id, so planAutoGrupos treats it like any other "project".
export const SEP = '\u0001';
export const VENTANA_TEMA = 60 * 60 * 1000;
const norm = (s) => String(s || '').toLowerCase().replace(/…$/, '').replace(/\s+/g, ' ').trim();
const mismoNombre = (a, b) => { a = norm(a); b = norm(b); if (!a || !b) return false; if (a === b) return true; const [c, l] = a.length < b.length ? [a, b] : [b, a]; return c.length >= 12 && l.startsWith(c); };
const esCluster = (p, proyecto) => typeof p === 'string' && p.startsWith(proyecto + SEP);

// miembros = [{ key, proyecto, nombres: [title, …], contactos: [[name, ms]], editados: [[path, ms]] }]
// → [{ a, b, tipo: 'msg' | 'tema', archivos }] (pairs of the same project only)
export function vinculos(miembros, ahora = Date.now(), ventana = VENTANA_TEMA) {
  const out = [];
  miembros = sinGeneral(miembros);
  for (let i = 0; i < miembros.length; i++) for (let j = i + 1; j < miembros.length; j++) {
    const A = miembros[i], B = miembros[j];
    if (!A.proyecto || A.proyecto !== B.proyecto) continue;
    const habla = (X, Y) => (X.contactos || []).some(([n]) => (Y.nombres || []).some((y) => mismoNombre(n, y)));
    if (habla(A, B) || habla(B, A)) { out.push({ a: A.key, b: B.key, tipo: 'msg', archivos: [] }); continue; }
    // Only files of the project itself count: every session writing the same diary or notes elsewhere is not a shared topic.
    const raiz = A.proyecto.replace(/\/+$/, '') + '/', delProy = (l) => (Array.isArray(l) ? l : []).filter(([p]) => String(p).startsWith(raiz));
    const archivos = archivosEnComun(delProy(A.editados), delProy(B.editados), ahora, ventana);
    if (archivos.length) out.push({ a: A.key, b: B.key, tipo: 'tema', archivos });
  }
  return out;
}

// Which automatic team key each member belongs to. A member already in a talk/topic team keeps it (no jumping around when the
// time window runs out); the others go to their connected group (reusing a team one of them already has) or to the whole project.
// equipos = the space's teams. → { clave: Map(key → team key), nombre: Map(team key → label) }
export function clavesAuto({ miembros = [], equipos = [], ahora = Date.now() }) {
  const porId = new Map(equipos.map((e) => [e.id, e])), clave = new Map(), nombre = new Map();
  miembros = sinGeneral(miembros);
  const padre = new Map(miembros.map((m) => [m.key, m.key]));
  const raiz = (k) => { while (padre.get(k) !== k) k = padre.get(k); return k; };
  const links = vinculos(miembros, ahora);
  for (const l of links) padre.set(raiz(l.a), raiz(l.b));
  const comp = new Map();
  for (const m of miembros) (comp.get(raiz(m.key)) || comp.set(raiz(m.key), []).get(raiz(m.key))).push(m);
  const pista = (ms) => {
    const ks = new Set(ms.map((m) => m.key)), mios = links.filter((l) => ks.has(l.a) && ks.has(l.b));
    if (mios.some((l) => l.tipo === 'msg')) return 'talking';
    const cuenta = new Map(); for (const l of mios) for (const a of l.archivos) cuenta.set(a, (cuenta.get(a) || 0) + 1);
    return [...cuenta].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0]?.[0] || 'topic';
  };
  for (const ms of comp.values()) {
    const proy = ms[0].proyecto;
    const enCluster = (m) => { const e = porId.get(m.equipo); return e && e.auto && esCluster(e.proyecto, proy) ? e : null; };
    for (const m of ms) { const e = enCluster(m); if (e) { clave.set(m.key, e.proyecto); if (!nombre.has(e.proyecto)) nombre.set(e.proyecto, e.nombre); } }
    const libres = ms.filter((m) => !clave.has(m.key));
    if (ms.length >= 2 && proy) {
      const yaEq = ms.map(enCluster).find(Boolean);
      const k = yaEq ? yaEq.proyecto : proy + SEP + ms.map((m) => m.key).sort()[0];
      if (!nombre.has(k)) nombre.set(k, `${nombreProyecto(proy)} · ${pista(ms)}`);
      for (const m of libres) clave.set(m.key, k);
    } else for (const m of libres) { clave.set(m.key, proy); if (proy && !nombre.has(proy)) nombre.set(proy, nombreProyecto(proy)); }
  }
  return { clave, nombre };
}

// ---------- tidy layout of a team ----------
// The members in a grid of equal cells (cell = the biggest member), up to 3 per row, `gap` px apart, as one block placed on a free
// spot near `ancla` (its current center). cajas = [{ key, w, h }] in the order they should read. → [{ key, x, y }]
export function acomodar({ cajas = [], ocupadas = [], libre, ancla = { x: 0, y: 0 }, gap = 48, porFila = 3 }) {
  if (!cajas.length) return [];
  const cols = Math.min(porFila, Math.ceil(Math.sqrt(cajas.length)) + (cajas.length > 2 ? 0 : 1), cajas.length);
  const filas = Math.ceil(cajas.length / cols);
  const cw = Math.max(...cajas.map((c) => c.w)), ch = Math.max(...cajas.map((c) => c.h));
  const tam = { w: cols * cw + (cols - 1) * gap, h: filas * ch + (filas - 1) * gap };
  const p = libre(ocupadas, tam, ancla);
  return cajas.map((c, i) => ({ key: c.key, x: Math.round(p.x + (i % cols) * (cw + gap)), y: Math.round(p.y + Math.floor(i / cols) * (ch + gap)) }));
}
