// Live view of an outside Claude Code session, built from its transcript: <claude dir>/projects/<cwd-slug>/<sessionId>.jsonl.
// The file is only TAILED: the first read takes the last INICIO_BYTES, later reads take what was appended since the last offset
// (never the whole file again). What is kept in memory is a short ring of display entries, not the file.
// Helpers: es_prompt (a real user message, not a tool result or an internal notice),
// detalle (what a tool is touching, short) and the pending tool_use / tool_result bookkeeping.
const fs = require('fs');
const path = require('path');
const { StringDecoder } = require('string_decoder');
const { costoUso } = require('./precios');

const MAX_ENTRADAS = 80;           // display entries kept per session
const INICIO_BYTES = 192 * 1024;   // first read: the end of the file
const MAX_LECTURA = 2 * 1024 * 1024; // most bytes read in one pass (a huge jump skips ahead)
const MAX_LINEA = 1024 * 1024;     // a longer line (image data, a huge tool result) is skipped
const MAX_PENDIENTES = 64;
const MAX_COSTOS = 4000;           // message ids remembered to price each message once (the log repeats a message while it streams)
const MAX_EDITADOS = 40;          // files a session edited, newest kept (to warn when two sessions touch the same file)
const EDITORES = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const MAX_TAREAS = 8, TAREA_FIN_MS = 10 * 60000, TAREA_VIVA_MS = 2 * 3600000;   // background shell tasks: kept, shown after finishing, longest running
const ID_TAREA = /^[A-Za-z0-9_-]{4,40}$/;

const corto = (s, n) => { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length <= n ? s : s.slice(0, n - 1) + '…'; };
const recorte = (s, n) => { s = String(s == null ? '' : s).replace(/\r/g, '').replace(/[ \t]+$/gm, '').trim(); return s.length <= n ? s : s.slice(0, n - 1) + '…'; };
const nombreArchivo = (p) => String(p).split(/[\\/]/).pop();

// What a tool is touching, short: the file, the command, the pattern.
function detalle(nombre, inp) {
  inp = inp && typeof inp === 'object' ? inp : {};
  if (inp.file_path || inp.notebook_path) return nombreArchivo(inp.file_path || inp.notebook_path);
  if (nombre === 'Bash') return corto(inp.command || inp.description, 90);
  return corto(inp.description || inp.pattern || inp.query || inp.url || inp.command || inp.prompt, 90);
}
const resumenHerramienta = (nombre, inp) => `${nombre}(${detalle(nombre, inp)})`;

// A real message from the user (not a tool result, a meta line or an internal notice). Returns its text or ''.
function textoPrompt(e) {
  if (!e || e.type !== 'user' || e.isMeta) return '';
  let c = e.message && e.message.content;
  if (Array.isArray(c)) {
    if (c.some((x) => x && x.type === 'tool_result')) return '';
    c = c.map((x) => (x && x.type === 'text' ? x.text || '' : '')).join('');
  }
  c = typeof c === 'string' ? c.trim() : '';
  return !c || c.startsWith('<') || c.startsWith('[Request interrupted') ? '' : c;
}

function nuevoTail() {
  return { entradas: [], pendientes: new Map(), rev: 0, pos: 0, ino: null, resto: '', ruta: '', lecturas: 0, editados: new Map(), contactos: new Map(), tituloUsuario: '', tituloIA: '', ultimoPrompt: '', ctx: 0, ctxMax: 0, costo: 0, costos: new Map(), costoParcial: false };
}
function empujar(t, e) { t.entradas.push(e); if (t.entradas.length > MAX_ENTRADAS) t.entradas.splice(0, t.entradas.length - MAX_ENTRADAS); t.rev++; }

// One parsed transcript line → entries.
function aplicar(t, e) {
  if (!e || typeof e !== 'object' || e.isSidechain) return;
  // Titles Claude Code stores in the transcript: the one the user typed (/rename) wins over the generated one.
  if (e.type === 'custom-title') { t.tituloUsuario = corto(e.customTitle, 120); return; }
  if (e.type === 'ai-title' || e.type === 'agent-name') { const v = corto(e.type === 'ai-title' ? e.aiTitle : e.agentName, 120); if (v) t.tituloIA = v; return; }
  if (e.type === 'attachment') {   // a message from another session that waited in the queue
    const q = e.attachment && typeof e.attachment.prompt === 'string' ? e.attachment.prompt : '';
    if (q.includes('from-name="')) for (const [, n] of q.matchAll(/from-name="([^"]{1,200})"/g)) contacto(t, n, e.timestamp);
    if (q.includes('<task-notification>')) finTareas(t, q, e.timestamp);
    return;
  }
  if (e.type === 'user') {
    const m = e.message && e.message.content;
    // A message from another Claude session arrives as text with from-name="<its title>": remember who talks to this one.
    const crudo = typeof m === 'string' ? m : Array.isArray(m) ? m.map((b) => (b && typeof b.text === 'string' ? b.text : '')).join('\n') : '';
    if (crudo.includes('from-name="')) for (const [, n] of crudo.matchAll(/from-name="([^"]{1,200})"/g)) contacto(t, n, e.timestamp);
    if (crudo.includes('<task-notification>')) finTareas(t, crudo, e.timestamp);
    const bg = e.toolUseResult && typeof e.toolUseResult === 'object' ? e.toolUseResult.backgroundTaskId : null;
    if (Array.isArray(m)) for (const b of m) {
      if (!b || b.type !== 'tool_result') continue;
      const p = t.pendientes.get(b.tool_use_id);
      if (typeof bg === 'string' && ID_TAREA.test(bg)) nuevaTarea(t, bg, p ? p.desc || p.resumen : '', e.timestamp);
      if (!p) continue;
      t.pendientes.delete(b.tool_use_id);
      for (let i = t.entradas.length - 1; i >= 0; i--) if (t.entradas[i].id === b.tool_use_id) { t.entradas[i] = { ...t.entradas[i], ok: b.is_error ? false : true }; t.rev++; break; }
    }
    const p = textoPrompt(e);
    if (p) { empujar(t, { k: 'u', t: recorte(p, 600) }); t.ultimoPrompt = p.slice(0, 400); }
    return;
  }
  if (e.type !== 'assistant') return;
  // Context in use = what the last answer read (input + cached) plus what it wrote.
  const u = e.message && e.message.usage;
  if (u && typeof u === 'object') {
    const n = ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens'].reduce((s, k) => s + (Number.isFinite(u[k]) && u[k] > 0 ? u[k] : 0), 0);
    if (n > 0 && n !== t.ctx) { t.ctx = n; if (n > t.ctxMax) t.ctxMax = n; t.rev++; }
    // Estimated cost: each message once (a repeated id replaces its earlier line, the last one has the final output count).
    const usd = costoUso(e.message.model, u), id = typeof e.message.id === 'string' ? e.message.id : '';
    if (usd !== null && usd > 0) {
      const previo = id && t.costos ? t.costos.get(id) || 0 : 0;
      if (id && t.costos) { t.costos.delete(id); t.costos.set(id, usd); if (t.costos.size > MAX_COSTOS) t.costos.delete(t.costos.keys().next().value); }
      if (usd !== previo) { t.costo = Math.max(0, (t.costo || 0) + usd - previo); t.rev++; }
    }
  }
  const c = e.message && e.message.content;
  if (typeof c === 'string') { if (c.trim()) empujar(t, { k: 'a', t: recorte(c, 1200) }); return; }
  if (!Array.isArray(c)) return;
  for (const b of c) {
    if (!b || typeof b !== 'object') continue;
    if (b.type === 'text' && typeof b.text === 'string' && b.text.trim()) empujar(t, { k: 'a', t: recorte(b.text, 1200) });
    else if (b.type === 'tool_use' && typeof b.name === 'string') {
      const id = typeof b.id === 'string' ? b.id.slice(0, 80) : '';
      const entrada = { k: 'h', t: resumenHerramienta(b.name, b.input), id };
      if (b.name === 'AskUserQuestion') entrada.q = true;
      empujar(t, entrada);
      const ruta = b.input && typeof b.input === 'object' ? b.input.file_path || b.input.notebook_path : '';
      if (EDITORES.has(b.name) && typeof ruta === 'string' && ruta && ruta.length < 1024) {
        const cuando = Date.parse(e.timestamp) || Date.now();
        t.editados.delete(ruta); t.editados.set(ruta, cuando);
        if (t.editados.size > MAX_EDITADOS) t.editados.delete(t.editados.keys().next().value);
      }
      if (b.name === 'SendMessage' && b.input && typeof b.input.to === 'string') contacto(t, b.input.to, e.timestamp);
      if (id) {
        const inp = b.input && typeof b.input === 'object' ? b.input : {};
        t.pendientes.set(id, { nombre: b.name, resumen: entrada.t, orden: t.rev, desc: corto(inp.description || inp.command || '', 80), ...(b.name === 'AskUserQuestion' ? { preguntas: preguntasDe(inp) } : { detalle: recorte(inp.command || inp.file_path || inp.url || inp.pattern || '', 300) }) });
        if (t.pendientes.size > MAX_PENDIENTES) t.pendientes.delete(t.pendientes.keys().next().value);
      }
    }
  }
}
// Background shell tasks (Bash run_in_background): born with the tool result's backgroundTaskId, finished by a <task-notification>.
function nuevaTarea(t, id, desc, ts) {
  if (!t.tareas) t.tareas = new Map();
  if (t.tareas.has(id)) return;
  t.tareas.set(id, { id, desc: corto(desc, 80) || 'Background task', desde: Date.parse(ts) || Date.now(), fin: 0, estado: '' });
  if (t.tareas.size > MAX_TAREAS) t.tareas.delete(t.tareas.keys().next().value);
  t.rev++;
}
function finTareas(t, texto, ts) {
  if (!t.tareas || !t.tareas.size) return;
  for (const [, bloque] of String(texto).matchAll(/<task-notification>([\s\S]{0,4000}?)<\/task-notification>/g)) {
    const id = (bloque.match(/<task-id>([^<]{1,60})<\/task-id>/) || [])[1], estado = (bloque.match(/<status>([a-z_]{1,20})<\/status>/) || [])[1];
    const x = id && t.tareas.get(id.trim());
    if (!x || !estado || x.fin) continue;
    x.fin = Date.parse(ts) || Date.now(); x.estado = estado; t.rev++;
  }
}
// Tasks to show: running ones (up to 2 h) and the ones that finished in the last 10 minutes.
function tareasDe(t, ahora = Date.now()) {
  if (!t.tareas) return [];
  return [...t.tareas.values()].filter((x) => (x.fin ? ahora - x.fin < TAREA_FIN_MS : ahora - x.desde < TAREA_VIVA_MS))
    .map((x) => ({ id: x.id, desc: x.desc, desde: x.desde, fin: !!x.fin, mal: !!x.fin && x.estado !== 'completed' }));
}
// Another session this one sent a message to or got one from (by its name, as ListAgents shows it), newest kept.
function contacto(t, nombre, ts) {
  const n = corto(String(nombre).replace(/\s*\[[0-9a-f]{4,}\]\s*$/i, ''), 120);
  if (!n || n.startsWith('uds:') || n === '*') return;
  if (!t.contactos) t.contactos = new Map();
  t.contactos.delete(n); t.contactos.set(n, Date.parse(ts) || Date.now());
  if (t.contactos.size > MAX_EDITADOS) t.contactos.delete(t.contactos.keys().next().value);
  t.rev++;
}
// AskUserQuestion input → [{ pregunta, opciones: [{ label, descripcion }] }] (a few of each).
function preguntasDe(inp) {
  const qs = Array.isArray(inp.questions) ? inp.questions : [];
  return qs.slice(0, 3).map((q) => ({
    pregunta: corto(q && q.question, 400),
    opciones: (Array.isArray(q && q.options) ? q.options : []).slice(0, 6).map((o) => ({ label: corto(o && o.label, 80), descripcion: corto(o && o.description, 160) })).filter((o) => o.label),
  })).filter((q) => q.pregunta);
}

function aplicarTexto(t, texto) {
  const lineas = (t.resto + texto).split('\n');
  t.resto = lineas.pop();
  if (t.resto.length > MAX_LINEA) t.resto = '';
  for (const l of lineas) {
    if (!l || l.length > MAX_LINEA) continue;
    let e; try { e = JSON.parse(l); } catch { continue; }
    aplicar(t, e);
  }
}

// Reads what is new in `ruta`. Returns true when something was added. Cheap when the file did not change (one stat).
function leerNuevo(t, ruta) {
  let st; try { st = fs.statSync(ruta); } catch { if (t.ruta === ruta && t.pos) reiniciar(t); return false; }
  if (t.ruta !== ruta || (t.ino !== null && st.ino !== t.ino) || st.size < t.pos) reiniciar(t);
  t.ruta = ruta; t.ino = st.ino;
  if (st.size === t.pos && t.lecturas) return false;
  let desde = t.pos, saltarPrimera = false;
  if (!t.lecturas) { desde = Math.max(0, st.size - INICIO_BYTES); saltarPrimera = desde > 0; }
  else if (st.size - desde > MAX_LECTURA) { desde = st.size - MAX_LECTURA; saltarPrimera = true; t.resto = ''; }
  const n = st.size - desde;
  if (desde > 0 && (!t.lecturas || saltarPrimera)) t.costoParcial = true;   // the cost only counts what was read
  t.lecturas++;
  if (n <= 0) { t.pos = st.size; return false; }
  let fd;
  try {
    fd = fs.openSync(ruta, 'r');
    const buf = Buffer.alloc(n);
    const leidos = fs.readSync(fd, buf, 0, n, desde);
    if (!t.dec || saltarPrimera || desde !== t.pos) t.dec = new StringDecoder('utf8');   // a character cut between two reads is finished by the next one
    let texto = t.dec.write(buf.subarray(0, leidos));
    if (saltarPrimera) { const i = texto.indexOf('\n'); texto = i < 0 ? '' : texto.slice(i + 1); }   // the first line is cut in the middle
    const antes = t.rev;
    aplicarTexto(t, texto);
    t.pos = desde + leidos;
    return t.rev !== antes;
  } catch { return false; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch {} }
}
function reiniciar(t) { t.tituloUsuario = ''; t.tituloIA = ''; t.ultimoPrompt = ''; t.entradas = []; t.pendientes = new Map(); t.pos = 0; t.ino = null; t.resto = ''; t.dec = null; t.lecturas = 0; t.editados = new Map(); t.contactos = new Map(); t.costo = 0; t.costos = new Map(); t.costoParcial = false; t.rev++; }

// Where the transcript of a session lives. The folder name is the cwd with every non-alphanumeric character as "-"; when that
// guess is wrong, every project folder is looked at once (the answer is cached by the caller).
function rutaTranscripto(dirClaude, sessionId, cwd, escanear = true) {
  const raiz = path.join(dirClaude, 'projects');
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(String(sessionId))) return '';
  if (cwd) { const p = path.join(raiz, String(cwd).replace(/[^A-Za-z0-9]/g, '-'), `${sessionId}.jsonl`); if (fs.existsSync(p)) return p; }
  if (!escanear) return '';
  let dirs; try { dirs = fs.readdirSync(raiz); } catch { return ''; }
  for (const d of dirs) { const p = path.join(raiz, d, `${sessionId}.jsonl`); if (fs.existsSync(p)) return p; }
  return '';
}

// The first `n` words of a text (for "what it is working on" when the session has no title).
const palabras = (s, n = 5) => { const w = String(s || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean); return w.slice(0, n).join(' ') + (w.length > n ? '…' : ''); };

// What a session is working on, short: the title the user gave (transcript or session file), else the generated title, else the last prompt in ~5 words.
// nombreSesion = the `name` of sessions/<pid>.json and fuente = its `nameSource` ('derived' = made up from the folder: not a real title).
function tareaDe(t, nombreSesion = '', fuente = 'derived') {
  const deSesion = fuente && fuente !== 'derived' ? corto(nombreSesion, 120) : '';
  const v = (t && t.tituloUsuario) || deSesion || (t && t.tituloIA) || palabras(t && t.ultimoPrompt, 5);
  return corto(v, 60);
}

// Can a Claude conversation be resumed? The transcript <projects>/<slug>/<id>.jsonl must exist and hold at least one real user message
// (a session closed at the trust prompt writes a file with no conversation: `claude --resume` then says "No conversation found").
// raices = [<claude dir>/projects, ...] (profiles have their own).
function tieneConversacion(raices, sessionId, cwd) {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(String(sessionId))) return false;
  for (const r of raices) {
    const ruta = rutaTranscripto(path.dirname(r), sessionId, cwd);
    if (!ruta) continue;
    let fd;
    try {
      fd = fs.openSync(ruta, 'r');
      const buf = Buffer.alloc(256 * 1024);
      let resto = '', pos = 0, n;
      const dec = new StringDecoder('utf8');
      while ((n = fs.readSync(fd, buf, 0, buf.length, pos)) > 0) {
        pos += n;
        const trozos = (resto + dec.write(buf.subarray(0, n))).split('\n');
        resto = trozos.pop();
        for (const l of trozos) {
          if (!l.includes('"user"')) continue;
          let e; try { e = JSON.parse(l); } catch { continue; }
          if (e && !e.isSidechain && textoPrompt(e)) return true;
        }
        if (pos > 64 * 1024 * 1024) break;
      }
      if (resto.includes('"user"')) { try { if (textoPrompt(JSON.parse(resto))) return true; } catch {} }
    } catch {} finally { if (fd !== undefined) try { fs.closeSync(fd); } catch {} }
  }
  return false;
}

// What the session asks for right now, from the pending tool uses and the state of the session.
//   estado: { estado: 'necesita'|..., necesita: 'permiso'|'pregunta'|null, espera: waitingFor text }
// → null | { tipo: 'pregunta', preguntas: [...] } | { tipo: 'permiso', texto, detalle }
function pedido(t, estado) {
  if (!estado || estado.estado !== 'necesita') return null;
  const pend = [...t.pendientes.values()];
  if (estado.necesita === 'pregunta') {
    const q = [...pend].reverse().find((p) => p.nombre === 'AskUserQuestion' && p.preguntas && p.preguntas.length);
    return q ? { tipo: 'pregunta', preguntas: q.preguntas } : { tipo: 'pregunta', preguntas: [{ pregunta: corto(estado.espera, 400) || 'Claude has a question for you.', opciones: [] }] };
  }
  const p = [...pend].reverse().find((x) => x.nombre !== 'AskUserQuestion');
  return { tipo: 'permiso', texto: p ? p.resumen : corto(estado.espera, 200) || 'Permission needed', detalle: p ? p.detalle || '' : '', espera: corto(estado.espera, 200) };
}

// The view sent to the page.
// ctx: tokens in use; ventana: 200k unless the session has gone past that (then it runs with the 1M window).
const vista = (t, estado) => ({ rev: t.rev, entradas: t.entradas.map((e) => ({ ...e })), pedido: pedido(t, estado), editados: [...(t.editados || new Map())], contactos: [...(t.contactos || new Map())], ...(t.ctx ? { ctx: t.ctx, ventana: t.ctxMax > 200000 ? 1000000 : 200000 } : {}), ...(t.costo > 0 ? { costo: Math.round(t.costo * 10000) / 10000, costoParcial: !!t.costoParcial } : {}) });

module.exports = { tareasDe, palabras, tareaDe, tieneConversacion, MAX_ENTRADAS, INICIO_BYTES, detalle, resumenHerramienta, textoPrompt, nuevoTail, aplicar, aplicarTexto, leerNuevo, rutaTranscripto, pedido, vista, preguntasDe };
