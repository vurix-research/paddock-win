// Fuel (pure): the numbers the meter and the panel show. The reading of the transcript is in main/combustible.js.
export const AVISO = 80;      // from here the meter is red and offers Relay
export const REARME = 70;     // below this the warning may fire again (after a /compact or a /clear)
export const nivel = (pct) => (pct >= AVISO ? 'rojo' : '');
export const pctDe = (ctx, ventana) => (ventana > 0 && ctx > 0 ? Math.max(0, Math.min(100, Math.round((ctx / ventana) * 100))) : 0);
export const fmtTokens = (n) => { const v = Math.max(0, Number(n) || 0); return v >= 999500 ? `${(v / 1e6).toFixed(1)}M` : v >= 1000 ? `${Math.round(v / 1000)}k` : String(Math.round(v)); };

// Did it just cross the line? `avisado` = the warning already fired for this tank. → { avisar, avisado }
export function cruce(pct, avisado) {
  if (pct >= AVISO) return { avisar: !avisado, avisado: true };
  return { avisar: false, avisado: pct >= REARME ? !!avisado : false };
}

// The three rows of the breakdown, largest first, each with its share of the window. d = the answer of combustible:desglose.
export function filasDesglose(d) {
  if (!d || !d.partes || !d.ventana) return [];
  return ['conversacion', 'archivos', 'sistema'].map((id) => ({ id, tokens: d.partes[id] || 0, pct: Math.round(((d.partes[id] || 0) / d.ventana) * 1000) / 10 }))
    .sort((a, b) => b.tokens - a.tokens);
}

// One line per agent for the panel, fullest first. items: [{ clave, nombre, color, proyecto, pct, ctx, ventana, relay }]
export const ordenar = (items) => [...items].filter((i) => i && i.pct > 0).sort((a, b) => b.pct - a.pct || String(a.nombre).localeCompare(String(b.nombre)));
