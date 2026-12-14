// Fuel: how full the context window of a session is, and what fills it. Read from the transcript (the .jsonl Claude Code writes).
//   ctx      = what the last answer read: input + cache read + cache written (the exact count the API reported)
//   ventana  = 200k, or 1M once the session has gone past 200k
//   partes   = an ESTIMATE of what fills it since the last compaction (characters / 4): conversation, what tools brought in
//              (files read, command output), and the rest (system prompt, tool definitions, memory files)
//   vueltas  = context after each of your prompts; from the growth of the last ones, how many more fit ("laps left")
// Pure except leerDesglose (reads the file) and crearLector (keeps the last answer per file while it has not changed).
const fs = require('fs');
const readline = require('readline');

const VENTANA = 200000, VENTANA_1M = 1000000;
const AVISO = 80;                 // from this % the card turns red and offers Relay
const CHARS_POR_TOKEN = 4;
const tokensDe = (u) => (u && typeof u === 'object' ? ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens'].reduce((s, k) => s + (Number.isFinite(u[k]) && u[k] > 0 ? u[k] : 0), 0) : 0);
const ventanaDe = (maximo) => (maximo > VENTANA ? VENTANA_1M : VENTANA);
const porcentaje = (ctx, ventana) => (ventana > 0 ? Math.max(0, Math.min(100, Math.round((ctx / ventana) * 100))) : 0);

function largo(x) {
  if (typeof x === 'string') return x.length;
  if (Array.isArray(x)) return x.reduce((s, y) => s + largo(y), 0);
  if (x && typeof x === 'object') {
    if (x.type === 'text') return largo(x.text);
    if (x.type === 'thinking') return largo(x.thinking);
    if (x.type === 'tool_use') return largo(x.name) + JSON.stringify(x.input || {}).length;
    if (x.type === 'tool_result') return largo(x.content);
    if (x.type === 'image' || x.type === 'document') return 6000;   // about 1.5k tokens each
    return 0;
  }
  return 0;
}

// Feed it the transcript one parsed line at a time, then ask for the result.
function crearAcumulador() {
  let ctx = 0, maximo = 0, conv = 0, herr = 0, modelo = '', vueltas = [], pendiente = false;
  return {
    linea(e) {
      if (!e || typeof e !== 'object' || e.isSidechain) return;
      // a compaction starts the count again: what came before is no longer in the window (only its summary is)
      if (e.isCompactSummary || (e.type === 'system' && e.subtype === 'compact_boundary')) { conv = e.isCompactSummary ? largo(e.message && e.message.content) : 0; herr = 0; return; }
      const m = e.message;
      if (e.type === 'user' && m) {
        const c = m.content, bloques = Array.isArray(c) ? c : [c];
        const deHerramienta = bloques.filter((b) => b && typeof b === 'object' && b.type === 'tool_result');
        herr += largo(deHerramienta); conv += largo(bloques.filter((b) => !deHerramienta.includes(b)));
        if (!e.isMeta && deHerramienta.length < bloques.length) pendiente = true;   // a prompt of yours: the next answer closes a lap
        return;
      }
      if (e.type === 'assistant' && m) {
        conv += largo(m.content);
        if (typeof m.model === 'string' && m.model && m.model !== '<synthetic>') modelo = m.model;
        const n = tokensDe(m.usage);
        if (n > 0) { ctx = n; if (n > maximo) maximo = n; if (pendiente) { vueltas.push(n); pendiente = false; } else if (vueltas.length) vueltas[vueltas.length - 1] = n; }
      }
    },
    resultado() { return desglose({ ctx, maximo, conv, herr, vueltas, modelo }); },
  };
}

// → { ctx, ventana, pct, partes: { conversacion, archivos, sistema }, vueltas, porVuelta, restantes, modelo }
function desglose({ ctx = 0, maximo = 0, conv = 0, herr = 0, vueltas = [], modelo = '' } = {}) {
  const ventana = ventanaDe(Math.max(maximo, ctx));
  let c = Math.round(conv / CHARS_POR_TOKEN), a = Math.round(herr / CHARS_POR_TOKEN);
  // the estimate can never say more than what the API counted
  if (c + a > ctx) { const k = ctx / (c + a || 1); c = Math.round(c * k); a = Math.min(ctx - c, Math.round(a * k)); }
  const sistema = Math.max(0, ctx - c - a);
  const { porVuelta, restantes } = vueltasRestantes(vueltas, ctx, ventana);
  return { ctx, ventana, pct: porcentaje(ctx, ventana), partes: { conversacion: c, archivos: a, sistema }, vueltas: vueltas.length, porVuelta, restantes, modelo };
}

// Average growth of the last (up to) 5 laps → how many more fit. null when it cannot be told (fewer than 2 laps, or not growing).
function vueltasRestantes(vueltas, ctx, ventana) {
  const v = (vueltas || []).slice(-6);
  if (v.length < 2) return { porVuelta: 0, restantes: null };
  const saltos = []; for (let i = 1; i < v.length; i++) if (v[i] > v[i - 1]) saltos.push(v[i] - v[i - 1]);   // a drop is a compaction, not a lap
  if (!saltos.length) return { porVuelta: 0, restantes: null };
  const porVuelta = Math.round(saltos.reduce((s, x) => s + x, 0) / saltos.length);
  return { porVuelta, restantes: porVuelta > 0 ? Math.max(0, Math.floor((ventana - ctx) / porVuelta)) : null };
}

const MAX_BYTES = 256 * 1024 * 1024;
async function leerDesglose(ruta) {
  const st = await fs.promises.stat(ruta);
  if (!st.isFile() || st.size > MAX_BYTES) throw new Error('transcript too large');
  const ac = crearAcumulador();
  const rl = readline.createInterface({ input: fs.createReadStream(ruta, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const l of rl) { if (l.length < 2) continue; let e; try { e = JSON.parse(l); } catch { continue; } ac.linea(e); }
  return ac.resultado();
}

// The same file is not read again while its size and date are the same.
function crearLector({ leer = leerDesglose, stat = (r) => fs.promises.stat(r), max = 40 } = {}) {
  const cache = new Map();
  return async function desgloseDe(ruta) {
    const st = await stat(ruta), firma = `${st.size}:${st.mtimeMs}`, c = cache.get(ruta);
    if (c && c.firma === firma) return c.valor;
    const valor = await leer(ruta);
    cache.delete(ruta); cache.set(ruta, { firma, valor });
    if (cache.size > max) cache.delete(cache.keys().next().value);
    return valor;
  };
}

module.exports = { VENTANA, VENTANA_1M, AVISO, tokensDe, ventanaDe, porcentaje, largo, crearAcumulador, desglose, vueltasRestantes, leerDesglose, crearLector };
