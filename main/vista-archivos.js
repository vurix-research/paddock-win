// Preview cards of local files: a website made of plain files (some-site/index.html) shown in a Preview card.
// The page is NOT loaded from file://. Each opened folder gets its own private origin, paddock-file://<random token>/, served by
// a handler on the preview session that only reads files inside that folder:
//  - "../" cannot leave it: the URL parser clamps it at the origin root, and every path is checked again against the folder;
//  - a symlink that points outside the folder is refused (the real path must stay inside the folder's real path);
//  - the page gets a normal origin (relative links, fetch of its own JSON, ES modules work, unlike file://), separate from
//    any other previewed folder; the token is random, so a page cannot guess another folder's origin;
//  - file:// itself is answered 403 inside the preview session (main/vista.js), so no page can reach any other local file.
// Live reload: while a guest shows a folder, the folder is watched (debounced, node_modules and .git ignored) and the guest reloads.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pathToFileURL, fileURLToPath } = require('url');

const ESQUEMA = 'paddock-file';
const PRIVILEGIOS = { standard: true, secure: true, supportFetchAPI: true, stream: true };   // corsEnabled stays false
const HTML = /\.html?$/i;
const IGNORADAS = new Set(['node_modules', '.git']);
const MAX_CARPETAS = 400;   // folders watched one by one where there is no recursive watch (Linux)
const ESPERA_MS = 300;
const TIPOS = { html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8', map: 'application/json; charset=utf-8', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', xml: 'application/xml', svg: 'image/svg+xml',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', bmp: 'image/bmp',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', wasm: 'application/wasm', mp4: 'video/mp4', webm: 'video/webm', ogg: 'audio/ogg', mp3: 'audio/mpeg', wav: 'audio/wav', pdf: 'application/pdf' };

// Is `ruta` the folder `raiz` itself or something inside it? (both absolute)
function dentroDe(raiz, ruta) {
  const rel = path.relative(raiz, ruta);
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
}

// What a person or agent typed → an absolute path, or '' when it is not a path. Accepts file:///… URLs, "~/…", absolute paths and,
// only when a cwd is given (the CLI, run inside a console), relative ones. Surrounding quotes are dropped.
function rutaDeTexto(texto, { home = '', cwd = '' } = {}) {
  let t = String(texto ?? '').trim();
  if (/^(["']).*\1$/.test(t) && t.length > 1) t = t.slice(1, -1);
  if (!t || t.length > 4096 || t.includes('\0')) return '';
  if (/^file:/i.test(t)) { try { return path.normalize(fileURLToPath(new URL(t))); } catch { return ''; } }
  if (t === '~' || t.startsWith('~/') || t.startsWith('~' + path.sep)) return home ? path.join(home, t.slice(1)) : '';
  if (path.isAbsolute(t)) return path.normalize(t);
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t)) return '';   // another scheme (https://…): not a path
  return cwd ? path.resolve(cwd, t) : '';
}

// An absolute path → { archivo } (an existing .html/.htm; a folder means its index.html) or { error: 'noExiste'|'noHtml'|'raiz' }.
// 'raiz': the page's folder would be the whole disk or the home folder, which is too much to hand a page.
function archivoHtml(ruta, { home = '', fsx = fs } = {}) {
  if (!ruta) return { error: 'noExiste' };
  let st; try { st = fsx.statSync(ruta); } catch { return { error: 'noExiste' }; }
  let archivo = ruta;
  if (st.isDirectory()) { archivo = path.join(ruta, 'index.html'); try { st = fsx.statSync(archivo); } catch { return { error: 'noExiste' }; } }
  if (!st.isFile()) return { error: 'noExiste' };
  if (!HTML.test(archivo)) return { error: 'noHtml' };
  const raiz = path.dirname(archivo);
  if (path.parse(raiz).root === raiz || (home && path.resolve(raiz) === path.resolve(home))) return { error: 'raiz' };
  return { archivo };
}

// The path a request of the page asks for (the URL pathname, still percent-encoded) → the absolute path inside raiz, or ''.
// No symlink check here (servir() does it with the real paths).
function rutaPedida(raiz, pathname) {
  let dec; try { dec = decodeURIComponent(String(pathname || '/')); } catch { return ''; }
  if (dec.includes('\0')) return '';
  const partes = dec.split('/').filter(Boolean);
  // Hidden files and folders (.env, .git, .ssh…) are never served: a previewed page could read them and send them away.
  if (partes.some((p) => p.startsWith('.'))) return '';
  const r = path.join(raiz, ...partes);
  return dentroDe(raiz, r) ? r : '';
}

// The served file: the real path must stay inside the folder's real path (a symlink leading out is refused); a folder → its index.html.
function rutaReal(raiz, pathname, fsx = fs) {
  const r = rutaPedida(raiz, pathname); if (!r) return '';
  let raizReal, real;
  try { raizReal = fsx.realpathSync(raiz); real = fsx.realpathSync(r); } catch { return ''; }
  if (!dentroDe(raizReal, real)) return '';
  try { if (fsx.statSync(real).isDirectory()) return rutaReal(raiz, path.posix.join(String(pathname || '/'), 'index.html'), fsx); } catch { return ''; }
  return real;
}

const tipoDe = (ruta) => TIPOS[path.extname(ruta).slice(1).toLowerCase()] || 'application/octet-stream';

// Watches one folder and its subfolders (not node_modules or .git) and calls alCambio once a burst of changes settles.
function vigilarCarpeta(raiz, alCambio, { fsx = fs, plataforma = process.platform, espera = ESPERA_MS } = {}) {
  let reloj = null, cerrado = false;
  const ignorar = (nombre) => !!nombre && String(nombre).split(/[\\/]/).some((p) => IGNORADAS.has(p));
  const disparar = (nombre) => {
    if (cerrado || ignorar(nombre)) return;
    clearTimeout(reloj);
    reloj = setTimeout(() => { if (cerrado) return; if (sincronizar) sincronizar(); alCambio(); }, espera);
  };
  let unico = null, porCarpeta = null, sincronizar = null;
  if (plataforma === 'darwin' || plataforma === 'win32') {
    try { unico = fsx.watch(raiz, { recursive: true }, (_e, nombre) => disparar(nombre)); unico.on('error', () => {}); } catch {}
  } else {
    // Linux: Node's recursive watch would also walk node_modules, so each folder is watched on its own (capped).
    porCarpeta = new Map();
    sincronizar = () => {
      const quedan = new Set(), pila = [raiz];
      while (pila.length && quedan.size < MAX_CARPETAS) {
        const d = pila.pop(); quedan.add(d);
        let hijos = []; try { hijos = fsx.readdirSync(d, { withFileTypes: true }); } catch {}
        for (const h of hijos) if (h.isDirectory() && !IGNORADAS.has(h.name)) pila.push(path.join(d, h.name));
      }
      for (const [d, w] of porCarpeta) if (!quedan.has(d)) { try { w.close(); } catch {} porCarpeta.delete(d); }
      for (const d of quedan) if (!porCarpeta.has(d)) {
        try { const w = fsx.watch(d, (_e, nombre) => disparar(nombre)); w.on('error', () => {}); porCarpeta.set(d, w); } catch {}
      }
    };
    sincronizar();
  }
  return {
    cerrar() { cerrado = true; clearTimeout(reloj); if (unico) try { unico.close(); } catch {} if (porCarpeta) { for (const w of porCarpeta.values()) try { w.close(); } catch {} porCarpeta.clear(); } },
    carpetas: () => (porCarpeta ? [...porCarpeta.keys()] : [raiz]),
  };
}

// The registry of opened folders (token ↔ folder), the request handler, and the live reload of the guests that show them.
function crearArchivos({ fsx = fs, home = '', vigilar = vigilarCarpeta } = {}) {
  const porTok = new Map(), porRaiz = new Map();
  const tokDe = (u) => { try { const x = new URL(u); return x.protocol === ESQUEMA + ':' && porTok.has(x.hostname) ? x.hostname : ''; } catch { return ''; } };

  // Typed text / a file URL → { url (file:// of the page, what is shown and saved), interna (paddock-file:// to load), raiz (file:// of
  // the folder, ends in /), origen } or { error, ruta }.
  function abrir(texto, { cwd = '' } = {}) {
    const ruta = rutaDeTexto(texto, { home, cwd });
    if (!ruta) return { error: 'noRuta', ruta: '' };
    const r = archivoHtml(ruta, { home, fsx });
    if (r.error) return { error: r.error, ruta };
    const raiz = path.dirname(r.archivo);
    let tok = porRaiz.get(raiz);
    if (!tok) { tok = crypto.randomBytes(9).toString('hex'); porRaiz.set(raiz, tok); porTok.set(tok, raiz); }
    const origen = `${ESQUEMA}://${tok}`;
    const rel = path.relative(raiz, r.archivo).split(path.sep).map(encodeURIComponent).join('/');
    let raizUrl = pathToFileURL(raiz).href; if (!raizUrl.endsWith('/')) raizUrl += '/';
    return { url: pathToFileURL(r.archivo).href, interna: `${origen}/${rel}`, raiz: raizUrl, origen };
  }

  // The protocol handler of the preview session.
  async function servir(pedido) {
    const tok = tokDe(pedido.url);
    if (!tok) return new Response('Not found', { status: 404 });
    const real = rutaReal(porTok.get(tok), new URL(pedido.url).pathname, fsx);
    if (!real) return new Response('Not found', { status: 404 });
    try {
      const datos = await fsx.promises.readFile(real);
      return new Response(datos, { status: 200, headers: { 'content-type': tipoDe(real), 'cache-control': 'no-store' } });
    } catch { return new Response('Not found', { status: 404 }); }
  }

  // Live reload: each followed guest says which folder it shows; a folder is watched while at least one guest shows it.
  const guests = new Set(), vigias = new Map();
  function repasar() {
    const activos = new Set();
    for (const wc of guests) { let u = ''; try { u = wc.getURL(); } catch {} const t = tokDe(u); if (t) activos.add(t); }
    for (const [t, v] of vigias) if (!activos.has(t)) { v.cerrar(); vigias.delete(t); }
    for (const t of activos) if (!vigias.has(t)) vigias.set(t, vigilar(porTok.get(t), () => recargar(t)));
  }
  function recargar(t) {
    for (const wc of guests) { let u = ''; try { u = wc.getURL(); } catch {} if (tokDe(u) === t) try { wc.reloadIgnoringCache(); } catch {} }
  }
  function seguir(wc) {
    guests.add(wc);
    wc.on('did-navigate', repasar);
    wc.on('destroyed', () => { guests.delete(wc); repasar(); });
  }

  return {
    abrir, servir, seguir, repasar,
    conocida: (u) => !!tokDe(u),
    // Same folder (same token) as the page the guest shows now: a link inside the site.
    mismaCarpeta: (u, actual) => { const t = tokDe(u); return !!t && t === tokDe(actual); },
    vigiladas: () => [...vigias.keys()].map((t) => porTok.get(t)),
    cerrar() { for (const v of vigias.values()) v.cerrar(); vigias.clear(); },
  };
}

module.exports = { ESQUEMA, PRIVILEGIOS, dentroDe, rutaDeTexto, archivoHtml, rutaPedida, rutaReal, tipoDe, vigilarCarpeta, crearArchivos };
