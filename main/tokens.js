// Token usage from Claude Code's transcripts (~/.claude/projects/**/*.jsonl and the same folder of every profile's CLAUDE_CONFIG_DIR).
// Each line with `message.usage` is added per day (local time) and per model. Every file is summarised once and cached by size + mtime.
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { costoModelos } = require('./precios');

const VERSION_CACHE = 1;
const MAX_PROFUNDIDAD = 4;

const entero = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
const claveDia = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Adds one transcript line to `datos` ({ cwd, dias: { 'YYYY-MM-DD': { modelo: [input, output, cacheRead, cacheCreation] } } }).
// `vistos` (a Map key → { v, fila, datos }) collapses the repeated entries Claude Code writes while a message streams. `usage` is cumulative
// within a message, so the repeat with the largest counts wins (the earlier contribution is replaced, not added). The same Map is shared
// across the files of one scan so history copied into a resumed session is not counted twice.
function sumarLinea(datos, linea, vistos) {
  if (!linea.includes('"usage"')) { if (!datos.cwd && linea.includes('"cwd"')) tomarCwd(datos, linea); return; }
  let o; try { o = JSON.parse(linea); } catch { return; }
  if (!o || typeof o !== 'object') return;
  if (!datos.cwd && typeof o.cwd === 'string' && o.cwd) datos.cwd = o.cwd;
  const m = o.message;
  if (!m || typeof m !== 'object' || !m.usage || typeof m.usage !== 'object') return;
  const modelo = typeof m.model === 'string' && m.model ? m.model : 'unknown';
  if (modelo === '<synthetic>') return;
  const t = new Date(o.timestamp);
  if (Number.isNaN(t.getTime())) return;
  const u = m.usage, dia = claveDia(t);
  const nueva = [entero(u.input_tokens), entero(u.output_tokens), entero(u.cache_read_input_tokens), entero(u.cache_creation_input_tokens)];
  if (m.id && vistos) {
    const k = `${m.id}:${o.requestId || ''}`, previo = vistos.get(k);
    if (previo) {
      if (previo.datos !== datos) return;   // already counted from another file of this scan (copied history): never touch that file's rows
      // Keep the max per component; subtract what was already added and add the new max.
      const max = nueva.map((n, i) => Math.max(n, previo.v[i]));
      const fp = previo.fila;
      for (let i = 0; i < 4; i++) fp[i] += max[i] - previo.v[i];
      previo.v = max;
      return;
    }
    const fila = ((datos.dias[dia] = datos.dias[dia] || {})[modelo] = datos.dias[dia][modelo] || [0, 0, 0, 0]);
    for (let i = 0; i < 4; i++) fila[i] += nueva[i];
    vistos.set(k, { v: nueva, fila, datos });
    return;
  }
  const fila = ((datos.dias[dia] = datos.dias[dia] || {})[modelo] = datos.dias[dia][modelo] || [0, 0, 0, 0]);
  for (let i = 0; i < 4; i++) fila[i] += nueva[i];
}
function tomarCwd(datos, linea) { try { const o = JSON.parse(linea); if (o && typeof o.cwd === 'string' && o.cwd) datos.cwd = o.cwd; } catch {} }

// Session id of a transcript: its file name; sub-agent transcripts (<session>/subagents/x.jsonl) belong to the session folder.
function sesionDe(archivo) {
  const partes = archivo.split(path.sep), n = partes.length;
  if (n > 2 && partes[n - 2] === 'subagents') return partes[n - 3];
  return path.basename(archivo, '.jsonl');
}

async function resumirArchivo(archivo, vistos = new Map()) {
  const datos = { sesion: sesionDe(archivo), cwd: '', dias: {} };
  const rl = readline.createInterface({ input: fs.createReadStream(archivo, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const linea of rl) sumarLinea(datos, linea, vistos);
  return datos;
}

function listar(raiz, prof = 0, salida = []) {
  let ents; try { ents = fs.readdirSync(raiz, { withFileTypes: true }); } catch { return salida; }
  for (const e of ents) {
    const p = path.join(raiz, e.name);
    if (e.isDirectory() && prof < MAX_PROFUNDIDAD) listar(p, prof + 1, salida);
    else if (e.isFile() && e.name.endsWith('.jsonl')) salida.push(p);
  }
  return salida;
}

function leerCache(archivo) {
  try { const j = JSON.parse(fs.readFileSync(archivo, 'utf8')); if (j && j.v === VERSION_CACHE && j.archivos && typeof j.archivos === 'object') return j.archivos; } catch {}
  return {};
}
function guardarCache(archivo, archivos) {
  try {
    fs.mkdirSync(path.dirname(archivo), { recursive: true });
    const tmp = archivo + '.tmp-' + process.pid;
    fs.writeFileSync(tmp, JSON.stringify({ v: VERSION_CACHE, archivos }), { mode: 0o600 });
    fs.renameSync(tmp, archivo);
  } catch {}
}

// raices: [{ ruta, perfil }] → { archivos: [{ ruta, perfil, ...datos }], leidos, delCache }
async function escanear({ raices, cache }) {
  const previo = cache ? leerCache(cache) : {}, nuevo = {}, salida = [];
  let leidos = 0, delCache = 0;
  const vistos = new Map();   // message.id:requestId shared by every file read in this scan
  for (const r of raices) {
    for (const f of listar(r.ruta)) {
      let st; try { st = fs.statSync(f); } catch { continue; }
      let e = previo[f];
      if (e && e.size === st.size && e.mtimeMs === st.mtimeMs) delCache++;
      else { try { e = { size: st.size, mtimeMs: st.mtimeMs, datos: await resumirArchivo(f, vistos) }; leidos++; } catch { continue; } }
      nuevo[f] = e;
      salida.push({ ruta: f, perfil: r.perfil || '', ...e.datos });
    }
  }
  if (cache) guardarCache(cache, nuevo);
  return { archivos: salida, leidos, delCache };
}

const sumar = (a, b) => { for (let i = 0; i < 4; i++) a[i] += b[i]; return a; };

// Chart data. archivos = escanear().archivos; sesiones = { sessionId: console name }; hoy = Date.
// → { dias: [{ dia, porConsola: { name: [4] }, porModelo: { model: [4] } }] (oldest first),
//     mes: { etiqueta, total: [4] }, carpetas: [{ ruta, total: [4] }] (top 5, last N days), consolas: [names], modelos: [models] }
function resumir(archivos, { sesiones = {}, hoy = new Date(), dias = 30, otras = 'Other sessions' } = {}) {
  const lista = [];
  for (let i = dias - 1; i >= 0; i--) lista.push(claveDia(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - i)));
  const idx = new Map(lista.map((d, i) => [d, i]));
  const salida = lista.map((dia) => ({ dia, porConsola: {}, porModelo: {} }));
  const mesPrefijo = claveDia(hoy).slice(0, 7), mes = [0, 0, 0, 0], mesModelos = {}, carp = new Map();
  const totConsola = new Map(), totModelo = new Map();
  for (const a of archivos) {
    const nombre = sesiones[a.sesion] || otras;
    for (const [dia, modelos] of Object.entries(a.dias)) {
      const enMes = dia.startsWith(mesPrefijo), i = idx.get(dia);
      if (!enMes && i === undefined) continue;
      for (const [modelo, v] of Object.entries(modelos)) {
        if (enMes) { sumar(mes, v); sumar(mesModelos[modelo] = mesModelos[modelo] || [0, 0, 0, 0], v); }
        if (i === undefined) continue;
        const d = salida[i];
        sumar(d.porConsola[nombre] = d.porConsola[nombre] || [0, 0, 0, 0], v);
        sumar(d.porModelo[modelo] = d.porModelo[modelo] || [0, 0, 0, 0], v);
        const peso = v[0] + v[1] + v[2] + v[3];
        totConsola.set(nombre, (totConsola.get(nombre) || 0) + peso); totModelo.set(modelo, (totModelo.get(modelo) || 0) + peso);
        if (a.cwd) sumar(carp.get(a.cwd) || carp.set(a.cwd, [0, 0, 0, 0]).get(a.cwd), v);
      }
    }
  }
  const orden = (m) => [...m.entries()].sort((x, y) => y[1] - x[1]).map(([k]) => k);
  const carpetas = [...carp.entries()].map(([ruta, total]) => ({ ruta, total })).sort((x, y) => y.total.reduce((s, n) => s + n, 0) - x.total.reduce((s, n) => s + n, 0)).slice(0, 5);
  // Estimated USD per day and for the month (see precios.js); costoParcial = some tokens belong to a model with no known price.
  for (const d of salida) { const c = costoModelos(d.porModelo); d.costo = c.usd; d.costoParcial = c.sinPrecio; }
  const cMes = costoModelos(mesModelos);
  return { dias: salida, mes: { etiqueta: mesPrefijo, total: mes, costo: cMes.usd, costoParcial: cMes.sinPrecio }, carpetas, consolas: orden(totConsola), modelos: orden(totModelo) };
}

module.exports = { sumarLinea, sesionDe, resumirArchivo, escanear, resumir, claveDia };
