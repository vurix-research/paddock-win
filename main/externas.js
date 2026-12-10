// "Outside" Claude Code sessions: the ones running in other terminals (not inside a Paddock console). Claude writes one
// <claude dir>/sessions/<pid>.json per session; this module lists the live interactive ones with their state and, when
// Hyprland is there, the window that hosts them. Cheap on purpose: readdir + stat every tick, JSON only when the file
// changed, /proc reads, and one `hyprctl clients -j` every few seconds (or when the set of sessions changes).
const fs = require('fs');
const path = require('path');
const os = require('os');
const T = require('./transcripto');
const LR = require('./paddockrun');
const TM = require('./terminales');
const AT = require('./atasco-core');

const ID = /^[A-Za-z0-9_-]{1,100}$/;
const RE_PERMISO = /permis|permission|approv|aprob|allow/i;
const RE_PREGUNTA = /pregunt|question/i;
const MAX_SESIONES = 50;
const MAX_PASOS = 64;           // ancestors walked when looking for a window or a Paddock pty
const VENTANAS_MS = 3000;       // how old the window list may get while the sessions stay the same

const corto = (s, n) => String(s || '').replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);   // display text: no control characters
const rutaCruda = (s) => (typeof s === 'string' && !s.includes('\0') ? s.slice(0, 1024) : '');   // a path stays as it is
const base = (ruta) => (ruta ? String(ruta).replace(/[\\/]+$/, '').split(/[\\/]/).pop() || '' : '');

// What a waiting session asks for: 'pregunta' (a question) or 'permiso' (a permission).
function tipoPedido(waitingFor) {
  const w = typeof waitingFor === 'string' ? waitingFor : '';
  return RE_PREGUNTA.test(w) && !RE_PERMISO.test(w) ? 'pregunta' : 'permiso';
}

// s = content of sessions/<pid>.json → { estado: 'necesita' | 'trabajando' | 'listo', necesita: 'permiso' | 'pregunta' | null, desde: ms | null }
function estadoSesion(s) {
  s = s && typeof s === 'object' ? s : {};
  const espera = s.status === 'waiting';
  // 'shell' = the turn ended but a background shell it launched is still running (a build, a render): not Ready yet.
  const fondo = s.status === 'shell';
  const estado = espera ? 'necesita' : s.status === 'busy' || fondo ? 'trabajando' : 'listo';
  const desde = Number.isFinite(s.statusUpdatedAt) && s.statusUpdatedAt > 0 ? s.statusUpdatedAt : null;
  return { estado, fondo, necesita: espera ? tipoPedido(s.waitingFor) : null, desde };
}

// /proc/<pid>/stat → { ppid, inicio } or null. The command name sits in parentheses and may hold spaces: cut after the last ")".
function leerStat(pid, proc = '/proc') {
  if (process.platform === 'win32' && proc === '/proc') {   // Windows: the background process snapshot of main/windows-ayudante.js
    const x = require('./windows-ayudante').procesos().get(pid);
    return x ? { ppid: x.ppid, inicio: x.inicio } : null;
  }
  try {
    const t = fs.readFileSync(`${proc}/${pid}/stat`, 'utf8');
    const r = t.slice(t.lastIndexOf(')') + 1).trim().split(/\s+/);   // [state, ppid, ..., starttime (index 19)]
    const ppid = Number(r[1]), inicio = r[19];
    return Number.isInteger(ppid) && inicio !== undefined ? { ppid, inicio } : null;
  } catch { return null; }
}
// Same pid AND same start time (a reused pid is a different process).
// Windows: Claude's procStart is not in the same unit as the snapshot's creation ticks, so a live pid is enough there.
const procesoVivo = (s, proc) => { const st = leerStat(s.pid, proc); return !!st && (st.inicio === String(s.procStart) || (process.platform === 'win32' && proc === '/proc')); };

// The pids from `pid` up to the root (pid first). Stops on loops and on very long chains.
let memo = null;   // per-tick cache of chains (set by conMemo around one synchronous pass)
function conMemo(fn) { memo = new Map(); try { return fn(); } finally { memo = null; } }
function cadena(pid, proc = '/proc') {
  const k = memo ? `${proc}|${pid}` : '';
  if (memo && memo.has(k)) return memo.get(k);
  const r = cadenaSinCache(pid, proc);
  if (memo) memo.set(k, r);
  return r;
}
function cadenaSinCache(pid, proc = '/proc') {
  const r = [], visto = new Set();
  for (let p = pid, i = 0; Number.isInteger(p) && p > 1 && !visto.has(p) && i < MAX_PASOS; i++) {
    visto.add(p); r.push(p);
    const st = leerStat(p, proc);
    if (!st) break;
    p = st.ppid;
  }
  return r;
}
// Does `pid` descend from any pid of `raices` (Set of numbers)? A pid that is itself a root counts.
const descendeDe = (pid, raices, proc) => cadena(pid, proc).some((p) => raices.has(p));

// First client of `hyprctl clients -j` whose pid is in the ancestor chain of `pid` (closest ancestor wins).
function ventanaDe(pid, clientes, proc) {
  const porPid = new Map();
  for (const c of Array.isArray(clientes) ? clientes : []) if (c && Number.isInteger(c.pid) && typeof c.address === 'string') porPid.set(c.pid, c);
  for (const p of cadena(pid, proc)) if (porPid.has(p)) return porPid.get(p);
  return null;
}
const infoVentana = (c) => c && /^0x[0-9a-f]+$/.test(c.address) ? {
  address: c.address,
  ws: c.workspace && Number.isInteger(c.workspace.id) ? c.workspace.id : null,
  wsNombre: corto(c.workspace && c.workspace.name, 30),
  clase: corto(c.class || c.initialClass, 40),
  maximizada: c.fullscreen === 1,
} : null;

// Reads <dir>/*.json. `cache` (Map file → { mtime, size, s }) saves re-parsing files that did not change.
function leerSesiones(dir, { proc = '/proc', cache = new Map() } = {}) {
  let nombres;
  try { nombres = fs.readdirSync(dir).filter((n) => /^\d+\.json$/.test(n)); } catch { cache.clear(); return []; }
  const salida = [], vistos = new Set();
  for (const n of nombres.slice(0, 500)) {
    const f = path.join(dir, n); vistos.add(f);
    let st; try { st = fs.statSync(f); } catch { continue; }
    let c = cache.get(f);
    if (!c || c.mtime !== st.mtimeMs || c.size !== st.size) {
      let s = null; try { s = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
      c = { mtime: st.mtimeMs, size: st.size, s };
      cache.set(f, c);
    }
    const s = c.s;
    if (!s || typeof s !== 'object' || !Number.isInteger(s.pid) || s.pid < 2 || typeof s.sessionId !== 'string' || !ID.test(s.sessionId)) continue;
    if (!['interactive', 'bg'].includes(s.kind || 'interactive') || s.procStart === undefined || !procesoVivo(s, proc)) continue;
    salida.push(s);
  }
  for (const f of cache.keys()) if (!vistos.has(f)) cache.delete(f);
  return salida;
}

// Sub-agents a Claude session launched (Agent tool): <projects>/<slug>/<session>/subagents/agent-<id>.{jsonl,meta.json}.
// Running = meta without `finished` and the transcript written in the last 30 min (a killed session never writes `finished`);
// a finished one stays 10 min (grey, with a check) so you see what it did. cache = Map file → { mtime, m } (meta parsed only when it changed).
const SUB_VIVO_MS = 30 * 60000, SUB_FIN_MS = 10 * 60000, MAX_SUB = 12;
function leerSubagentes(dir, { cache = new Map(), ahora = Date.now() } = {}) {
  let nombres;
  try { nombres = fs.readdirSync(dir).filter((n) => /^agent-[A-Za-z0-9_-]{1,100}\.meta\.json$/.test(n)); } catch { return []; }
  const r = [];
  for (const n of nombres.slice(-300)) {
    const f = path.join(dir, n), id = n.slice(6, -10);
    let st, sj; try { st = fs.statSync(f); } catch { continue; }
    try { sj = fs.statSync(path.join(dir, `agent-${id}.jsonl`)); } catch { sj = st; }
    const ultimo = Math.max(st.mtimeMs, sj.mtimeMs);
    let c = cache.get(f);
    if (!c || c.mtime !== st.mtimeMs) { let m = null; try { m = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {} c = { mtime: st.mtimeMs, m }; cache.set(f, c); }
    const m = c.m && typeof c.m === 'object' ? c.m : {};
    const fin = m.finished === true;
    if (fin ? ahora - ultimo > SUB_FIN_MS : ahora - ultimo > SUB_VIVO_MS) continue;
    r.push({ id, desc: corto(m.description, 60) || 'Sub-agent', tipo: corto(m.agentType, 30), modelo: corto(m.model, 20), fin,
      desde: Math.round(sj.birthtimeMs || sj.ctimeMs || ultimo) });
  }
  r.sort((a, b) => a.desde - b.desde);
  return r.slice(-MAX_SUB);
}

// Builds the list the app shows. propios = Set of pids (Paddock's pty processes and Paddock itself): sessions under them are not "outside".
function armarLista(sesiones, { propios = new Set(), clientes = null, proc = '/proc', sockets = new Map() } = {}) {
  const l = [];
  // A session sent to the background: the interactive one keeps `parkedJobId`, the "bg" one that does the work has that `jobId`.
  // ONE card: state, transcript and sub-agents of the bg session, the window (and board place) of the terminal it came from.
  const porJob = new Map(sesiones.filter((s) => s.kind === 'bg' && typeof s.jobId === 'string' && s.jobId).map((s) => [s.jobId, s]));
  const origen = new Map(), aparcadas = new Set();   // bg sessionId → interactive session; interactive sessions folded into their bg card
  for (const s of sesiones) {
    const bg = (s.kind || 'interactive') === 'interactive' && typeof s.parkedJobId === 'string' && porJob.get(s.parkedJobId);
    if (bg && !origen.has(bg.sessionId) && !descendeDe(s.pid, propios, proc)) { origen.set(bg.sessionId, s); aparcadas.add(s); }
  }
  for (const s of sesiones) {
    if (aparcadas.has(s) || descendeDe(s.pid, propios, proc)) continue;
    const o = origen.get(s.sessionId);
    const e = estadoSesion(s), v = clientes ? infoVentana(ventanaDe((o || s).pid, clientes, proc)) : null;
    l.push({ id: s.sessionId, pid: s.pid, orden: Number((o || s).procStart) || 0, ...(o ? { pendId: o.sessionId } : {}), nombre: corto(s.name, 40) || base(s.cwd) || 'Claude', carpeta: rutaCruda(s.cwd),
      estado: e.estado, fondo: e.fondo, necesita: e.necesita, desde: e.desde, espera: corto(s.waitingFor, 200), ventana: v,
      puedeOrdenes: !!LR.socketDe(s.pid, sockets, proc), nombreSesion: corto(s.name, 120), fuenteNombre: corto(s.nameSource, 20) });
  }
  l.sort((a, b) => a.orden - b.orden || a.pid - b.pid);
  return l.slice(0, MAX_SESIONES).map(({ orden, ...x }, i) => ({ n: i + 1, ...x }));
}

// What goes to a session that "needs you" (a permission or a question): a single digit 1-9 or y/n is ONE key (no Enter), anything else is
// typed text + Enter. → { tipo: 'keys' | 'text', dato }
function respuestaPara(texto) {
  const t = String(texto == null ? '' : texto).trim();
  return /^[1-9]$/.test(t) || /^[yn]$/i.test(t) ? { tipo: 'keys', dato: t } : { tipo: 'text', dato: String(texto) };
}

// Sockets of `paddock-run` whose agent has no session file yet (it is starting): a pending card, so a new Claude shows up at once.
// sockets = pid → path; lista = sessions already listed. Sessions that own a socket get `pendId` (the card is renamed in place on the board).
const pendIdDe = (ruta) => { const m = /(\d+)\.sock$/.exec(String(ruta)); return m ? `pend-${m[1]}` : ''; };
// Claude asks "Do you trust the files in this folder?" before it writes its session file: the card says so and lets you answer.
// Trusted = the folder or one of its parents has hasTrustDialogAccepted in Claude's config (the home folder is never saved there).
function crearConfianza(archivo) {
  let mtime = -1, proyectos = {};
  return (carpeta) => {
    if (!carpeta) return true;
    try { const st = fs.statSync(archivo); if (st.mtimeMs !== mtime) { mtime = st.mtimeMs; const j = JSON.parse(fs.readFileSync(archivo, 'utf8')); proyectos = (j && typeof j.projects === 'object' && j.projects) || {}; } } catch { return true; }
    for (let d = path.resolve(carpeta), i = 0; i < MAX_PASOS; i++) {
      const p = proyectos[d] || (path.sep === '\\' ? proyectos[d.replace(/\\/g, '/')] : null);   // Windows: Claude saves keys with forward slashes
      if (p && p.hasTrustDialogAccepted === true) return true;
      const arriba = path.dirname(d); if (arriba === d) break; d = arriba;
    }
    return false;
  };
}
function armarPendientes(lista, sockets, { propios = new Set(), clientes = null, proc = '/proc', visto = new Map(), ahora = Date.now(), maxMs = 90000, carpetaDe = () => '', confiada = () => true, desde = 1 } = {}) {
  const tomadas = new Set();
  for (const x of lista) { const r = LR.socketDe(x.pid, sockets, proc); if (r) { tomadas.add(r); x.pendId = pendIdDe(r); } }
  const salida = [];
  for (const [pid, ruta] of sockets) {
    if (tomadas.has(ruta)) continue;
    if (descendeDe(pid, propios, proc)) continue;
    if (!visto.has(pid)) visto.set(pid, ahora);
    const carpeta = carpetaDe(pid) || '';
    const confiar = !!carpeta && !confiada(carpeta);   // waiting on the trust question: it never times out
    if (!confiar && ahora - visto.get(pid) > maxMs) continue;
    salida.push({ id: pendIdDe(ruta), tipo: 'pendiente', pid, nombre: 'Claude', carpeta, estado: confiar ? 'necesita' : 'trabajando', necesita: confiar ? 'confianza' : null, confiar, desde: visto.get(pid), espera: '', tarea: 'Starting…',
      ventana: clientes ? infoVentana(ventanaDe(pid, clientes, proc)) : null, puedeOrdenes: true });
  }
  for (const pid of [...visto.keys()]) if (!sockets.has(pid)) visto.delete(pid);
  salida.sort((a, b) => a.pid - b.pid);
  return salida.map((x, i) => ({ ...x, n: desde + i }));
}

// Next outside session that needs you after the one with number `ultimo` (wraps around). null when none does.
function proximaQueNecesita(lista, ultimo = 0) {
  const n = lista.filter((x) => x.estado === 'necesita');
  return n.find((x) => x.n > ultimo) || n[0] || null;
}

// The poller. hypr = { disponible: boolean, run(args[]) → Promise<stdout> } (see zoom.js). alCambiar(lista) runs when something visible changed.
function crearExternas({ dirClaude = process.env.PADDOCK_CLAUDE_DIR || process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), propios = () => [], hypr = null,
  alCambiar = () => {}, alVista = () => {}, umbralAtasco = () => AT.DEFECTO, clasesTerminal = () => TM.CLASES_TERMINAL, bloques = () => [], proc = '/proc', dirSockets, intervaloMs = 1000, lentoMs = 3000, lenta = () => TM.ventanaLenta(), ahora = Date.now } = {}) {
  const dir = path.join(dirClaude, 'sessions'), cache = new Map();
  const esAgente = (x) => !x.tipo;
  const vigia = AT.crearVigia();   // stuck detector: one record per session
  const tails = new Map(), vistas = new Map();   // id → { t, ruta, buscadoMs } / id → firma of the last view sent
  const confiada = crearConfianza(process.env.CLAUDE_CONFIG_DIR ? path.join(dirClaude, '.claude.json') : path.join(path.dirname(dirClaude), '.claude.json'));
  const pendVisto = new Map(), proyectos = new Map();   // pending sockets: pid → first seen · folder → project (git root)
  let lista = [], firma = '', clientes = null, clientesMs = 0, pidsAntes = '', reloj = null, ocupado = false, ultimoTick = 0, hijosCache = null;   // hijosCache: { t, m } the /proc process tree, reused for a couple of seconds

  async function leerClientes() {
    if (!hypr || !hypr.disponible) { clientes = null; return; }
    try { const j = JSON.parse(await hypr.run(['clients', '-j'])); clientes = Array.isArray(j) ? j : null; } catch { clientes = null; }
    clientesMs = ahora();
  }
  // One pass. forzar: refresh the window list even if it is recent (after a jump).
  async function tick({ forzar = false } = {}) {
    if (ocupado) return lista;
    ocupado = true;
    ultimoTick = ahora();
    if (forzar) hijosCache = null;
    try {
      const ses = leerSesiones(dir, { proc, cache });
      const pids = ses.map((s) => s.pid).sort((a, b) => a - b).join(',');
      if (forzar || pids !== pidsAntes || ahora() - clientesMs > VENTANAS_MS) await leerClientes();
      pidsAntes = pids;
      const raices = new Set([...propios(), process.pid].filter((p) => Number.isInteger(p) && p > 1));
      const sockets = LR.socketsActivos(dirSockets, { proc });
      lista = conMemo(() => {
        const ag = armarLista(ses, { propios: raices, clientes, proc, sockets });
        const proyecto = (c) => { if (!c) return ''; if (!proyectos.has(c)) { if (proyectos.size > 500) proyectos.clear(); proyectos.set(c, TM.proyectoDe(c)); } return proyectos.get(c); };
        for (const x of ag) x.proyecto = proyecto(x.carpeta);
        const carpetaPid = (pid) => { try { return fs.readlinkSync(`${proc}/${pid}/cwd`); } catch { return ''; } };
        const pend = armarPendientes(ag, sockets, { propios: raices, clientes, proc, visto: pendVisto, ahora: ahora(), carpetaDe: carpetaPid, confiada, desde: ag.length + 1 });
        for (const x of pend) x.proyecto = proyecto(x.carpeta);
        const previas = [...ag, ...pend];
        let sh = [];
        if (clientes) {
          const cl = clasesTerminal();
          const hijos = clientes.some((c) => TM.esTerminal(c, cl)) ? arbolProcesos() : new Map();
          sh = TM.armarShells(clientes, previas, { clases: cl, carpetaDe: (pid) => TM.carpetaDeShell(pid, hijos, proc), cadena: (p) => cadena(p, proc), proyecto, desde: previas.length + 1 }).slice(0, MAX_SESIONES);
        }
        let ap = [];
        if (clientes) { try { ap = require('./apps').armarBloques(bloques(), clientes, previas.length + sh.length + 1); } catch {} }
        return [...previas, ...sh, ...ap].slice(0, MAX_SESIONES);
      });
      leerTails();   // titles come from the transcripts: read them before deciding whether the list changed
      for (const x of lista) { if (!esAgente(x)) continue; const w = tails.get(x.id); x.tarea = T.tareaDe(w && w.t, x.nombreSesion, x.fuenteNombre); delete x.nombreSesion; delete x.fuenteNombre; }
      // Stuck?: working, but the transcript has not grown for N minutes (a running Bash tool gets twice as long).
      let min = AT.DEFECTO; try { min = umbralAtasco(); } catch {}
      vigia.limpiar(new Set(lista.map((x) => x.id)));
      for (const x of lista) {
        if (!esAgente(x)) continue;
        const w = tails.get(x.id), o = w && w.ruta ? AT.obsDeTail(w.t) : { tam: null, herramientaLarga: false };
        if (vigia.evaluar(x.id, { trabajando: x.estado === 'trabajando' && !x.fondo, ...o, ahora: ahora() }, min).atascado) x.atascado = true;
      }
      const f = JSON.stringify(lista);
      if (f !== firma) { firma = f; try { alCambiar(lista); } catch {} }
      emitirVistas();
    } finally { ocupado = false; }
    return lista;
  }
  // The /proc process tree is walked once per tick at most, and reused for 2 s (a new shell shows its folder a moment later).
  function arbolProcesos() {
    if (!hijosCache || ahora() - hijosCache.t > 2000) hijosCache = { t: ahora(), m: TM.hijosPorPid(proc) };
    return hijosCache.m;
  }
  // Transcript tails: one stat per session per tick; a view goes out only when its text or its "needs you" block changed.
  function leerTails() {
    const ids = new Set(lista.filter(esAgente).map((x) => x.id));
    for (const id of [...tails.keys()]) if (!ids.has(id)) { tails.delete(id); vistas.delete(id); }
    for (const x of lista) {
      if (!esAgente(x)) continue;
      let w = tails.get(x.id);
      if (!w) { w = { t: T.nuevoTail(), ruta: '', buscadoMs: 0, fallos: 0 }; tails.set(x.id, w); }
      // No transcript yet: look again with a growing pause (3 s … 60 s); the whole projects folder is listed only from the 3rd miss on.
      if (!w.ruta && ahora() - w.buscadoMs > Math.min(60000, 3000 * 2 ** w.fallos)) {
        w.buscadoMs = ahora(); w.ruta = T.rutaTranscripto(dirClaude, x.id, x.carpeta, w.fallos >= 2); if (!w.ruta) w.fallos++;
      }
      if (w.ruta) { T.leerNuevo(w.t, w.ruta); if (!w.subCache) w.subCache = new Map(); x.subagentes = leerSubagentes(w.ruta.replace(/\.jsonl$/, '') + path.sep + 'subagents', { cache: w.subCache, ahora: ahora() }); x.tareas = T.tareasDe(w.t, Date.now()); }
      // Idle, but a background sub-agent or shell task it launched is still running: it is not done, it is waiting on that.
      if (x.estado === 'listo' && [...(x.subagentes || []), ...(x.tareas || [])].some((y) => !y.fin)) { x.estado = 'trabajando'; x.fondo = true; }
    }
  }
  function emitirVistas() {
    for (const x of lista) {
      if (!esAgente(x)) continue;
      const w = tails.get(x.id);
      if (!w) continue;
      const f = `${w.t.rev}|${x.estado}|${x.necesita}|${x.espera}`;   // what the view depends on: no clone when nothing changed
      if (vistas.get(x.id) === f) continue;
      vistas.set(x.id, f); try { alVista({ id: x.id, ...T.vista(w.t, x) }); } catch {}
    }
  }
  function vistaDe(id) {
    const x = lista.find((y) => y.id === id), w = tails.get(id);
    return x && w && esAgente(x) ? { id, ...T.vista(w.t, x) } : null;
  }
  // Only real Claude sessions have a transcript and take orders (shell and pending cards do not).
  // Sends an order to an outside session through its paddock-run socket (looked up fresh: it may have appeared since the last tick).
  async function enviarOrden(id, texto, tipo = 'text') {
    const x = lista.find((y) => y.id === id);
    if (!x) return { ok: false, error: 'That session is gone.' };
    const ruta = LR.socketDe(x.pid, LR.socketsActivos(dirSockets, { proc }), proc);
    if (!ruta) return { ok: false, error: 'This agent was not started with paddock-run, so it is read-only.' };
    const t = String(texto == null ? '' : texto);
    if (!t || t.length > 100000) return { ok: false, error: 'The text is empty or too long.' };
    // An order to a session that "needs you" is an answer: 1-9 / y / n go as one key, anything else as text + Enter.
    if (x.tipo === 'pendiente' && !(tipo === 'keys' && x.confiar && t === '\r')) return { ok: false, error: 'Claude is still starting.' };   // only "trust this folder" goes now
    // Claude's trust question lists "No, exit" first and selected: a bare Enter quits Claude. Down picks "Yes, I trust this folder", then Enter.
    if (x.tipo === 'pendiente') {
      const e = await LR.enviar(ruta, { type: 'keys', data: '\x1b[B' });
      if (!e.ok) return e;
      await new Promise((ok) => setTimeout(ok, 150));
      return LR.enviar(ruta, { type: 'keys', data: '\r' });
    }
    if (tipo !== 'keys' && x.estado === 'necesita') {
      const r = respuestaPara(t);
      const e = await LR.enviar(ruta, r.tipo === 'keys' ? { type: 'keys', data: r.dato } : { type: 'text', text: r.dato });
      return e.ok ? { ok: true, respuesta: true } : e;
    }
    return LR.enviar(ruta, tipo === 'keys' ? { type: 'keys', data: t } : { type: 'text', text: t });
  }
  const iniciar = () => { if (reloj) return; tick().catch(() => {}); reloj = setInterval(() => { let l = false; try { l = lenta(); } catch {} if (l && ahora() - ultimoTick < lentoMs) return; tick().catch(() => {}); }, intervaloMs); if (reloj.unref) reloj.unref(); };
  const parar = () => { if (reloj) clearInterval(reloj); reloj = null; };
  return { tick, iniciar, parar, vistaDe, enviarOrden, lista: () => lista, porId: (id) => lista.find((x) => x.id === id) || null, porNumero: (n) => lista.find((x) => x.n === n) || null };
}

module.exports = { leerSubagentes, respuestaPara, crearConfianza, armarPendientes, pendIdDe, tipoPedido, estadoSesion, leerStat, procesoVivo, cadena, descendeDe, ventanaDe, infoVentana, leerSesiones, armarLista, proximaQueNecesita, crearExternas };
