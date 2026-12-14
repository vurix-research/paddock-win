// Token chart helpers (no DOM: the tests import this file).
// A "segment" is [input, output, cacheRead, cacheCreation]; the metric decides which of those count.
export const METRICAS = ['todo', 'io', 'salida'];
export function pesoSegmento(v, metrica = 'todo') {
  if (!Array.isArray(v)) return 0;
  if (metrica === 'salida') return v[1] || 0;
  if (metrica === 'io') return (v[0] || 0) + (v[1] || 0);
  return (v[0] || 0) + (v[1] || 0) + (v[2] || 0) + (v[3] || 0);
}
// 1234 → "1.2k", 3_400_000 → "3.4M"
export function formatoTokens(n) {
  n = Math.round(n || 0);
  if (n < 1000) return String(n);
  if (n < 1e6) return (n < 1e4 ? (n / 1e3).toFixed(1) : String(Math.round(n / 1e3))) + 'k';
  if (n < 1e9) return (n < 1e7 ? (n / 1e6).toFixed(1) : String(Math.round(n / 1e6))) + 'M';
  return (n / 1e9).toFixed(1) + 'B';
}
// USD → "$1.23" ("<$0.01" for a tiny amount, no cents from $1000). Not a number → ''.
export function formatoUsd(n) {
  if (!Number.isFinite(n) || n < 0) return '';
  if (n > 0 && n < 0.01) return '<$0.01';
  return '$' + (n >= 1000 ? Math.round(n).toLocaleString('en-US') : n.toFixed(2));
}
// Rounded axis maximum so the grid lines land on clean numbers: 3_400_000 → 4_000_000.
export function techo(max) {
  if (!(max > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(max))), f = max / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 4 ? 4 : f <= 5 ? 5 : 10) * p;
}
// Stacked bars: dias = resumen().dias, modo 'consolas' | 'modelos', claves = the series in legend order (the rest goes into "Other").
// → { barras: [{ dia, total, partes: [{ clave, valor }] }], max }
export function armarBarras(dias, modo, claves, metrica = 'todo', maxSeries = 6) {
  const usadas = claves.slice(0, maxSeries), hayOtras = claves.length > maxSeries;
  const barras = dias.map((d) => {
    const fuente = modo === 'modelos' ? d.porModelo : d.porConsola, partes = [];
    let otras = 0, total = 0;
    for (const [k, v] of Object.entries(fuente)) {
      const w = pesoSegmento(v, metrica); total += w;
      if (usadas.includes(k)) partes.push({ clave: k, valor: w }); else otras += w;
    }
    partes.sort((a, b) => usadas.indexOf(a.clave) - usadas.indexOf(b.clave));
    if (hayOtras && otras > 0) partes.push({ clave: null, valor: otras });
    return { dia: d.dia, total, partes };
  });
  return { barras, max: Math.max(0, ...barras.map((b) => b.total)), series: usadas, hayOtras };
}
