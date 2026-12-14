// Text on the accent color (no DOM). Any accent can be picked (Amber, a free color…), and white text on a light accent
// cannot be read. Returns the fill to use behind text and the text color, aiming at WCAG AA (4.5:1) for small text:
// - white already reads → the accent as it is, white text;
// - a little darker reads (at most 25 % toward black: the red, orange and green presets) → that darker fill, white text;
// - otherwise (amber, light free colors) → the accent as it is, near-black text.
const lineal = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export function luminancia([r, g, b]) { return 0.2126 * lineal(r / 255) + 0.7152 * lineal(g / 255) + 0.0722 * lineal(b / 255); }
export const contraste = (a, b) => { const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
export function hexARgb(c) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c || '').trim());
  if (!m) return null;
  const s = m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
}
const aHex = (rgb) => '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
const BLANCO = [255, 255, 255], OSCURO = [24, 24, 27];
export function colorSobreAcento(acento, { minimo = 4.5, maxOscurecer = 0.25 } = {}) {
  const rgb = hexARgb(acento);
  if (!rgb) return { solido: acento, texto: '#FFFFFF' };
  for (let t = 0; t <= maxOscurecer + 1e-9; t += 0.01) {
    const c = rgb.map((v) => v * (1 - t));
    if (contraste(c, BLANCO) >= minimo) return { solido: t ? aHex(c) : aHex(rgb), texto: '#FFFFFF' };
  }
  return { solido: aHex(rgb), texto: aHex(OSCURO) };
}

// The accent as TEXT on the board's own surfaces. Dark theme: a little lighter than the accent (as before), lighter still if
// needed; light theme: darker until it reads on light gray. Measured against the hardest surface of each theme.
export const FONDO_TEXTO = { oscuro: [42, 42, 45], claro: [234, 234, 237] };   // claro = the light board (--fondo #EAEAED in html.claro)
export function colorTextoAcento(acento, tema = 'oscuro', { minimo = 4.5 } = {}) {
  const rgb = hexARgb(acento);
  if (!rgb) return null;
  const claro = tema === 'claro', fondo = claro ? FONDO_TEXTO.claro : FONDO_TEXTO.oscuro, hacia = claro ? 0 : 255;
  for (let t = claro ? 0 : 0.18; t <= 1.0001; t += 0.02) {
    const c = rgb.map((v) => v + (hacia - v) * t);
    if (contraste(c, fondo) >= minimo) return aHex(c);
  }
  return claro ? '#18181B' : '#FFFFFF';
}
