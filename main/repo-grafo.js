// Repo diagram (no AI): walks a folder, reads the imports of every source file (`require`, `import`, `from x import`) and
// builds a graph: files (or folders when there are too many) as boxes, imports as arrows. At most ~60 boxes.
const fs = require('fs');
const path = require('path');

const IGNORAR = new Set(['node_modules', '.git', 'dist', 'build', 'out', 'coverage', '.next', '.nuxt', 'target', 'venv', '.venv', 'env', '__pycache__', '.cache', '.idea', '.vscode', 'vendor', 'bower_components', '.pytest_cache', '.mypy_cache']);
const EXT_JS = ['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.mts', '.cts'];
const EXT_PY = ['.py'];
const MAX_ARCHIVOS = 4000, MAX_BYTES = 300 * 1024, MAX_PROFUNDIDAD = 14, MAX_NODOS = 60;

const esJs = (f) => EXT_JS.includes(path.extname(f).toLowerCase());
const esPy = (f) => EXT_PY.includes(path.extname(f).toLowerCase());
const esCodigo = (f) => esJs(f) || esPy(f);

// Import specifiers found in a source text (strings exactly as written). ext = ".js", ".py", …
function extraerImports(texto, ext) {
  const out = [], visto = new Set();
  const poner = (s) => { if (s && !visto.has(s)) { visto.add(s); out.push(s); } };
  const t = String(texto || '');
  if (ext === '.py') {
    for (const linea of t.split(/\r?\n/)) {
      let m = /^\s*from\s+(\.*[\w.]*)\s+import\s+(.+)$/.exec(linea);
      if (m) {
        const mod = m[1];
        if (/^\.+$/.test(mod)) { // from . import a, b  → the names are modules of that package
          for (const n of m[2].replace(/[()]/g, '').split('#')[0].split(',')) { const nombre = n.trim().split(/\s+as\s+/)[0].trim(); if (/^\w+$/.test(nombre)) poner(mod + nombre); }
        } else poner(mod);
        continue;
      }
      m = /^\s*import\s+([\w.,\s]+?)(?:\s*#.*)?$/.exec(linea);
      if (m) for (const n of m[1].split(',')) poner(n.trim().split(/\s+as\s+/)[0].trim());
    }
    return out;
  }
  // JS / TS: block comments and whole-line comments are removed first (a "//" inside a string such as a URL is left alone)
  const limpio = t.replace(/\/\*[\s\S]*?\*\//g, ' ').split(/\r?\n/).filter((l) => !/^\s*\/\//.test(l)).join('\n');
  const res = [
    /\brequire\s*\(\s*(['"`])([^'"`\n]+)\1\s*\)/g,
    /\bimport\s+(?:type\s+)?(?:[\w*${},\s]+?\s+from\s+)?(['"])([^'"\n]+)\1/g,
    /\bexport\s+(?:type\s+)?(?:\*|\{[^}]*\})\s*(?:as\s+\w+\s*)?from\s+(['"])([^'"\n]+)\1/g,
    /\bimport\s*\(\s*(['"])([^'"\n]+)\1\s*\)/g,
  ];
  for (const re of res) { let m; while ((m = re.exec(limpio))) poner(m[2]); }
  return out;
}

// Resolves one specifier written in file `de` to a file of the repo (both repo-relative, "/" separated), or null (external package).
function resolver(de, spec, existentes) {
  const dir = path.posix.dirname(de);
  const prueba = (c) => (existentes.has(c) ? c : null);
  if (esPy(de)) {
    let base, resto;
    const m = /^(\.+)(.*)$/.exec(spec);
    if (m) {
      let b = dir; for (let i = 1; i < m[1].length; i++) b = path.posix.dirname(b);
      base = [b === '.' ? '' : b]; resto = m[2].replace(/\./g, '/');
    } else { base = ['', 'src', dir === '.' ? '' : dir]; resto = spec.replace(/\./g, '/'); }
    for (const b of base) {
      const r = path.posix.join(b, resto);
      if (!resto) { const i = prueba(path.posix.join(b, '__init__.py')); if (i) return i; continue; }
      const f = prueba(r + '.py') || prueba(path.posix.join(r, '__init__.py'));
      if (f) return f;
    }
    return null;
  }
  if (!spec.startsWith('.')) return null;
  const r = path.posix.normalize(path.posix.join(dir, spec));
  if (r.startsWith('..')) return null;
  const hit = prueba(r);
  if (hit && esCodigo(hit)) return hit;
  for (const e of EXT_JS) { const f = prueba(r + e); if (f) return f; }
  for (const e of EXT_JS) { const f = prueba(path.posix.join(r, 'index' + e)); if (f) return f; }
  const sinExt = r.replace(/\.(m|c)?jsx?$/, ''); // TypeScript writes "./x.js" for x.ts
  if (sinExt !== r) for (const e of ['.ts', '.tsx', '.mts', '.cts']) { const f = prueba(sinExt + e); if (f) return f; }
  return null;
}

async function recorrer(raiz) {
  const archivos = [], pila = [['', 0]];
  while (pila.length && archivos.length < MAX_ARCHIVOS) {
    const [rel, prof] = pila.pop();
    let entradas;
    try { entradas = await fs.promises.readdir(path.join(raiz, rel), { withFileTypes: true }); } catch { continue; }
    entradas.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entradas) {
      if (e.name.startsWith('.') || IGNORAR.has(e.name) || e.isSymbolicLink()) continue;
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) { if (prof < MAX_PROFUNDIDAD) pila.push([r, prof + 1]); }
      else if (e.isFile() && esCodigo(e.name)) { archivos.push(r); if (archivos.length >= MAX_ARCHIVOS) break; }
    }
  }
  return archivos.sort();
}

// → [{ r: "main/index.js", imports: ["./x", "fs"] }]
async function escanear(raiz) {
  const lista = await recorrer(raiz), out = [];
  for (const r of lista) {
    let texto = '';
    try {
      const fh = await fs.promises.open(path.join(raiz, r), 'r');
      try { const buf = Buffer.alloc(MAX_BYTES); const { bytesRead } = await fh.read(buf, 0, MAX_BYTES, 0); texto = buf.toString('utf8', 0, bytesRead); } finally { await fh.close(); }
    } catch { continue; }
    out.push({ r, imports: extraerImports(texto, path.extname(r).toLowerCase()) });
  }
  return out;
}

const dirDe = (r) => (r.includes('/') ? r.slice(0, r.lastIndexOf('/')) : '.');

// Boxes: every file when there are few; otherwise folders, and the biggest folders are opened into files while the total stays ≤ max.
function armarGrafo(archivos, { max = MAX_NODOS, nombre = '' } = {}) {
  const existentes = new Set(archivos.map((a) => a.r));
  const aristasArchivo = [];
  for (const a of archivos) {
    const vistos = new Set();
    for (const spec of a.imports) { const d = resolver(a.r, spec, existentes); if (d && d !== a.r && !vistos.has(d)) { vistos.add(d); aristasArchivo.push([a.r, d]); } }
  }
  const nombres = archivos.map((a) => a.r);
  let unidad = new Map(); // file → unit key
  let agrupado = false;
  if (nombres.length <= max) for (const r of nombres) unidad.set(r, 'f:' + r);
  else {
    agrupado = true;
    const dirs = [...new Set(nombres.map(dirDe))];
    const prof = (d) => (d === '.' ? 0 : d.split('/').length);
    let d = Math.max(...dirs.map(prof)), mapa = new Map(dirs.map((x) => [x, x]));
    const corto = (x, n) => (x === '.' ? '.' : x.split('/').slice(0, n).join('/'));
    while (new Set(dirs.map((x) => mapa.get(x))).size > max && d > 1) { d--; mapa = new Map(dirs.map((x) => [x, corto(x, d)])); }
    for (const r of nombres) unidad.set(r, 'd:' + mapa.get(dirDe(r)));
    // more than `max` top-level folders: the smallest ones merge into one box
    const claves = new Map();
    for (const r of nombres) claves.set(unidad.get(r), (claves.get(unidad.get(r)) || 0) + 1);
    if (claves.size > max) {
      const mayores = new Set([...claves.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, max - 1).map((x) => x[0]));
      for (const r of nombres) if (!mayores.has(unidad.get(r))) unidad.set(r, 'd:(others)');
    }
    // open the smallest folders into files while it fits (a folder with one file is always opened: it costs nothing)
    for (;;) {
      const cuenta = new Map();
      for (const r of nombres) { const k = unidad.get(r); if (k.startsWith('d:')) cuenta.set(k, (cuenta.get(k) || 0) + 1); }
      const total = new Set(unidad.values()).size;
      const cand = [...cuenta.entries()].filter(([k, n]) => k !== 'd:(others)' && total - 1 + n <= max).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))[0];
      if (!cand) break;
      for (const r of nombres) if (unidad.get(r) === cand[0]) unidad.set(r, 'f:' + r);
    }
  }
  // build nodes in a stable order
  const orden = [...new Set(nombres.map((r) => unidad.get(r)))].sort((a, b) => (a < b ? -1 : 1));
  const miembros = new Map(orden.map((k) => [k, []]));
  for (const r of nombres) miembros.get(unidad.get(r)).push(r);
  const baseDe = (r) => r.split('/').pop();
  const repetidos = new Set(); const vistoBase = new Set();
  for (const k of orden) if (k.startsWith('f:')) { const b = baseDe(k.slice(2)); if (vistoBase.has(b)) repetidos.add(b); vistoBase.add(b); }
  const idDe = new Map(orden.map((k, i) => [k, 'n' + (i + 1)]));
  const nodos = orden.map((k) => {
    const n = miembros.get(k).length, id = idDe.get(k);
    if (k.startsWith('f:')) {
      const r = k.slice(2), b = baseDe(r);
      return { id, t: repetidos.has(b) ? r.split('/').slice(-2).join('/') : b, s: dirDe(r) === '.' ? '' : dirDe(r), tipo: 'archivo', ruta: r, n: 1 };
    }
    const d = k.slice(2);
    return { id, t: d === '.' ? (nombre || 'root') : d.split('/').slice(-2).join('/'), s: `${n} ${n === 1 ? 'file' : 'files'}`, tipo: 'carpeta', ruta: d, n };
  });
  const peso = new Map();
  for (const [a, b] of aristasArchivo) {
    const ua = idDe.get(unidad.get(a)), ub = idDe.get(unidad.get(b));
    if (ua === ub) continue;
    const k = ua + '>' + ub; peso.set(k, (peso.get(k) || 0) + 1);
  }
  const aristas = [...peso.entries()].map(([k, n]) => { const [de, a] = k.split('>'); return { de, a, ...(n > 1 ? { n } : {}) }; });
  return { nodos, aristas, archivos: nombres.length, agrupado };
}

async function grafoDeCarpeta(raiz, opciones = {}) {
  const archivos = await escanear(raiz);
  return armarGrafo(archivos, { max: MAX_NODOS, nombre: path.basename(raiz), ...opciones });
}

module.exports = { extraerImports, resolver, escanear, armarGrafo, grafoDeCarpeta, MAX_NODOS, IGNORAR };
