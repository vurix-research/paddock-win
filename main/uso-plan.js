// Plan usage from the JSON Claude Code hands to its statusline (rate_limits + context_window). Pure functions.
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const pct = (x) => { const n = num(x); return n === null ? null : Math.min(100, Math.max(0, n)); };

// → { modelo, contexto, cinco: { pct, reinicia }, semana: { pct, reinicia } } ; "reinicia" = epoch ms. Missing data stays out (never invented).
function extraerUso(entrada) {
  const e = entrada && typeof entrada === 'object' ? entrada : {};
  const r = {};
  const modelo = e.model && typeof e.model === 'object' ? e.model.display_name : null;
  if (typeof modelo === 'string' && modelo.trim()) r.modelo = modelo.trim().slice(0, 40);
  const ctx = pct(e.context_window && e.context_window.used_percentage);
  if (ctx !== null) r.contexto = ctx;
  const lim = e.rate_limits && typeof e.rate_limits === 'object' ? e.rate_limits : {};
  for (const [origen, destino] of [['five_hour', 'cinco'], ['seven_day', 'semana']]) {
    const v = lim[origen] && typeof lim[origen] === 'object' ? lim[origen] : {};
    const usado = pct(v.used_percentage), reinicia = num(v.resets_at);
    // resets_at is in epoch seconds
    if (usado !== null) r[destino] = { pct: usado, reinicia: reinicia ? Math.round(reinicia * 1000) : null };
  }
  return r;
}

// The short line the statusline prints: "Opus 4 · ctx 34 %".
function lineaStatusline(r) {
  const p = [];
  if (r.modelo) p.push(r.modelo);
  if (r.contexto !== undefined) p.push(`ctx ${Math.round(r.contexto)} %`);
  return p.join(' · ');
}

// What the socket server accepts from statusline.js: { c: console id, u: extracted usage } with every field re-validated.
function limpiarUso(u) {
  const o = u && typeof u === 'object' ? u : {}, r = {};
  if (typeof o.modelo === 'string' && o.modelo.trim()) r.modelo = o.modelo.trim().slice(0, 40);
  if (pct(o.contexto) !== null) r.contexto = pct(o.contexto);
  for (const k of ['cinco', 'semana']) {
    const v = o[k];
    if (v && typeof v === 'object' && pct(v.pct) !== null) r[k] = { pct: pct(v.pct), reinicia: num(v.reinicia) && v.reinicia > 0 ? Math.round(v.reinicia) : null };
  }
  return r;
}
function leerMensajeUso(m) {
  if (!m || typeof m !== 'object' || !m.u || typeof m.u !== 'object') return null;
  const consola = Number(m.c);
  if (!Number.isInteger(consola) || consola < 1 || consola > 1e9) return null;
  return { consola, uso: limpiarUso(m.u) };
}

module.exports = { extraerUso, lineaStatusline, limpiarUso, leerMensajeUso };
