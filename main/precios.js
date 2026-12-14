// Estimated API-equivalent cost of Claude tokens (USD). Pure functions; the price table is an editable constant.
// Prices are list prices per million tokens, as of 2026-12 (edit here when Anthropic changes them).
// Cache write = 1.25x the input price (5-minute cache), cache read = 0.1x.
// Models are matched by the most specific pattern first (generation inside a family differs: Opus 4/4.1 = 15/75, Opus 4.5+ = 5/25;
// Haiku 3 = 0.25/1.25, Haiku 3.5 = 0.8/4, Haiku 4.5 = 1/5), then by bare family substring (newest generation's price).
const OPUS_VIEJO = /claude-3-opus|opus-4(?:[-.]([01])(?!\d)|-\d{8}|(?![-.\d]))/;
const FAMILIAS = Object.freeze([
  { clave: 'opus-legacy', patron: OPUS_VIEJO, entrada: 15, salida: 75 },
  { clave: 'opus', patron: /opus/, entrada: 5, salida: 25 },
  { clave: 'sonnet', patron: /sonnet/, entrada: 3, salida: 15 },
  { clave: 'haiku-3', patron: /claude-3-haiku|haiku-3(?![-.]?5)/, entrada: 0.25, salida: 1.25 },
  { clave: 'haiku-3.5', patron: /claude-3[-.]5-haiku|haiku-3[-.]5/, entrada: 0.8, salida: 4 },
  { clave: 'haiku', patron: /haiku/, entrada: 1, salida: 5 },
]);
const ESCRITURA_CACHE = 1.25, LECTURA_CACHE = 0.1;

// Model id → { entrada, salida, escritura, lectura } (USD per MTok) or null when the family is unknown.
function precioDe(modelo) {
  const m = String(modelo || '').toLowerCase();
  const f = FAMILIAS.find((x) => x.patron.test(m));
  return f ? { entrada: f.entrada, salida: f.salida, escritura: f.entrada * ESCRITURA_CACHE, lectura: f.entrada * LECTURA_CACHE } : null;
}

// v = [input, output, cacheRead, cacheCreation] tokens → USD, or null for an unknown model.
function costoFila(modelo, v) {
  const p = precioDe(modelo);
  if (!p || !Array.isArray(v)) return null;
  const n = (i) => (Number.isFinite(v[i]) && v[i] > 0 ? v[i] : 0);
  return (n(0) * p.entrada + n(1) * p.salida + n(2) * p.lectura + n(3) * p.escritura) / 1e6;
}

// A usage object as Claude writes it (input_tokens, output_tokens, cache_read_input_tokens, cache_creation_input_tokens) → USD or null.
function costoUso(modelo, u) {
  if (!u || typeof u !== 'object') return null;
  return costoFila(modelo, [u.input_tokens, u.output_tokens, u.cache_read_input_tokens, u.cache_creation_input_tokens]);
}

// { model: [4] } → { usd, sinPrecio } (sinPrecio = some tokens belong to a model with no known price).
function costoModelos(porModelo) {
  let usd = 0, sinPrecio = false;
  for (const [modelo, v] of Object.entries(porModelo || {})) {
    const c = costoFila(modelo, v);
    if (c === null) { if (Array.isArray(v) && v.some((x) => x > 0)) sinPrecio = true; } else usd += c;
  }
  return { usd, sinPrecio };
}

module.exports = { FAMILIAS, ESCRITURA_CACHE, LECTURA_CACHE, precioDe, costoFila, costoUso, costoModelos };
