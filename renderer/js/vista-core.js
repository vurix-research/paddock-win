// Preview cards, the pure part (the tests import this file): which addresses a preview may show and how a local URL or .html file
// is found in a console's output. Same allow-list as main/vista.js (a test keeps both in step): http(s) to localhost, 127.0.0.1 or
// [::1], or a local .html/.htm file (file://, which main serves from a private paddock-file:// origin, see main/vista-archivos.js).

const HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const MAX_URL = 2048;

// "http://localhost:5173/x" → the normalized URL; anything not local, with a user/password, or too long → ''.
export function urlLocal(u) {
  if (typeof u !== 'string' || !u || u.length > MAX_URL || /[\s\0]/.test(u)) return '';
  let x; try { x = new URL(u); } catch { return ''; }
  if (x.protocol !== 'http:' && x.protocol !== 'https:') return '';
  if (!HOSTS.has(x.hostname.toLowerCase()) || x.username || x.password) return '';
  return x.href;
}
export const esLocal = (u) => !!urlLocal(u);
// "file:///srv/site/index.html" → the normalized URL of a local .html/.htm file, or '' (only the shape; main checks the file).
export function urlArchivo(u) {
  if (typeof u !== 'string' || !u || u.length > MAX_URL || /[\0\r\n]/.test(u)) return '';
  let x; try { x = new URL(u); } catch { return ''; }
  if (x.protocol !== 'file:' || x.hostname || x.username || x.password || !/\.html?$/i.test(x.pathname)) return '';
  return x.href;
}
export const esArchivo = (u) => !!urlArchivo(u);
// What a preview may keep as its address: a local URL or a local .html file.
export const urlVista = (u) => urlLocal(u) || urlArchivo(u);

// Typed text that names a file rather than a server: file:///…, an absolute path (/…, C:\…), ~/…, or anything ending in .html/.htm.
export const pareceArchivo = (texto) => {
  const t = String(texto ?? '').trim().replace(/^(["'])(.*)\1$/, '$2');
  return /^file:/i.test(t) || /^[/~]/.test(t) || /^[a-z]:[\\/]/i.test(t) || /\.html?([?#].*)?$/i.test(t);
};

// A file preview loads its page from a private origin (paddock-file://<token>/…); the card shows and saves the file:// URL.
// base = { origen: 'paddock-file://<token>', raiz: 'file:///…/folder/' } → the file:// URL of a page of that origin, or ''.
export function deInterna(url, base) {
  if (!base || typeof url !== 'string' || !url.startsWith(base.origen + '/')) return '';
  return base.raiz + url.slice(base.origen.length + 1);
}

// What a person types in the address field: "5173", ":5173", "5173/app", "localhost:3000/app" or a full URL → the local URL, or ''.
export function normalizarUrl(texto) {
  const t = String(texto ?? '').trim();
  const puerto = /^:?(\d{1,5})([/?#]\S*)?$/.exec(t);   // "5173" or "5173/app"
  if (puerto) { const n = Number(puerto[1]); return n >= 1 && n <= 65535 ? urlLocal(`http://localhost:${n}${puerto[2] || '/'}`) : ''; }
  if (/^(localhost|127\.0\.0\.1|\[::1\])([:/?#]|$)/i.test(t)) return urlLocal('http://' + t);
  return urlLocal(t);
}

// Terminal output → plain text (colors, cursor moves and OSC titles / hyperlinks removed).
export const sinAnsi = (s) => String(s ?? '')
  .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
  .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
  .replace(/\x1b[()][A-Za-z0-9]/g, '')
  .replace(/\x1b[@-Z\\-_=>]/g, '');

// Local URLs printed in some plain text ("Local: http://localhost:5173/"), in order, without repeats.
// completas: skip a URL that touches the end of the text (the rest of it may still be on its way).
export function urlsLocales(texto, { completas = false } = {}) {
  const out = [], t = String(texto ?? '');
  for (const m of t.matchAll(/\bhttps?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?(?:[/?#][^\s"'<>`)\]}]*)?[.,;!?]*(?=[\s"'<>`)\]}]|$)/gi)) {
    if (completas && m.index + m[0].length >= t.length) continue;
    const u = urlLocal(m[0].replace(/[.,;:!?]+$/, ''));
    if (u && !out.includes(u)) out.push(u);
  }
  return out;
}

// Local .html files printed in some plain text: file:///…/x.html URLs and absolute paths (/…/x.html, ~/…/x.html), in order,
// without repeats. Only the text is checked: the page asks main whether the file exists before offering it.
export function archivosEn(texto, { completas = false } = {}) {
  const out = [], t = String(texto ?? '');
  for (const m of t.matchAll(/(?:^|[\s"'(<=`\[])((?:file:\/\/|~\/|\/)[^\s"'<>`)\]}]*?\.html?)(?=[\s"'<>`)\]}.,;:!?#]|$)/gi)) {
    const v = m[1], fin = m.index + m[0].length;
    if (completas && fin >= t.length) continue;
    if (/^file:/i.test(v) ? !urlArchivo(v) : v.startsWith('//')) continue;
    const u = /^file:/i.test(v) ? urlArchivo(v) : v;
    if (!out.includes(u)) out.push(u);
  }
  return out;
}

// Watches the output of one console for a local URL or .html file. Chunks can cut a URL in two, so a short tail of the previous
// chunk is kept. alimentar(chunk) → the newest local URL or file (a file:// URL or a path) seen in this chunk (or '' when none).
export function crearDetector(cola = 240) {
  let resto = '';
  return {
    alimentar(chunk) {
      const t = resto + sinAnsi(chunk);
      resto = t.slice(-cola);
      const hayUrl = /localhost|127\.0\.0\.1|\[::1\]/i.test(t), hayHtml = /\.html?/i.test(t);
      if (!hayUrl && !hayHtml) return '';
      // The newest of either kind, by where it ends in the text.
      let mejor = '', fin = -1;
      for (const u of hayUrl ? urlsLocales(t, { completas: true }) : []) { const i = t.lastIndexOf(u.replace(/\/$/, '')); if (i >= fin) { fin = i; mejor = u; } }
      for (const a of hayHtml ? archivosEn(t, { completas: true }) : []) { const i = t.lastIndexOf(a.startsWith('file:') ? a.slice(0, 12) : a); if (i >= fin) { fin = i; mejor = a; } }
      return mejor;
    },
  };
}
