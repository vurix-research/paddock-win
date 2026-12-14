// Memory: global memory and per-project memory, kept as plain markdown notes inside the Obsidian vault the user picked
// (subfolder "Paddock/Memory" by default), so they also show up in the cloud at the center of the board.
// Nothing here talks to a console: the user pushes text to a console from the panel.
const fs = require('fs');
const path = require('path');

const SUB_DEFECTO = 'Paddock/Memory';
const MAX_BYTES = 200 * 1024;
const NOMBRE_GLOBAL = 'Global memory';

// Subfolder inside the vault: relative, "/" separated, plain segments only (no "..", no absolute paths).
function limpiarSub(v) {
  if (typeof v !== 'string') return SUB_DEFECTO;
  const partes = v.replace(/\\/g, '/').split('/').map((p) => p.trim()).filter(Boolean);
  if (!partes.length || partes.length > 6 || partes.some((p) => p === '.' || p === '..' || p.startsWith('.') || p.length > 60 || /[<>:"|?*\0]/.test(p))) return SUB_DEFECTO;
  return partes.join('/');
}

const carpetaMemoria = (boveda, sub) => path.join(boveda, ...limpiarSub(sub).split('/'));
const rutaGlobal = (boveda, sub) => path.join(carpetaMemoria(boveda, sub), NOMBRE_GLOBAL + '.md');

const nombreBase = (carpeta) => (String(carpeta).replace(/[\\/]+$/, '').split(/[\\/]/).pop() || 'root').replace(/[\\/:*?"<>|\0]/g, '-').trim() || 'root';

// "---\nfolder: /abs/path\n---\nbody" → { carpeta, cuerpo }
function partir(texto) {
  const m = /^---\r?\nfolder:[ \t]*(.*?)\r?\n---\r?\n?([\s\S]*)$/.exec(texto);
  return m ? { carpeta: m[1].trim(), cuerpo: m[2] } : { carpeta: '', cuerpo: texto };
}
const unir = (carpeta, cuerpo) => `---\nfolder: ${String(carpeta).replace(/[\r\n]+/g, ' ')}\n---\n${cuerpo}`;

function leerArchivo(ruta) {
  try {
    const fd = fs.openSync(ruta, 'r');
    try { const b = Buffer.alloc(MAX_BYTES); const n = fs.readSync(fd, b, 0, MAX_BYTES, 0); return b.subarray(0, n).toString('utf8'); } finally { fs.closeSync(fd); }
  } catch { return null; }
}

// The note of a project folder: "Project - <name>.md"; if another folder already uses that name, "Project - <name> (2).md", …
function rutaProyecto(boveda, sub, carpeta) {
  const dir = carpetaMemoria(boveda, sub), base = 'Project - ' + nombreBase(carpeta);
  for (let i = 1; i < 100; i++) {
    const ruta = path.join(dir, (i === 1 ? base : `${base} (${i})`) + '.md');
    const t = leerArchivo(ruta);
    if (t === null || partir(t).carpeta === carpeta) return ruta;
  }
  return path.join(dir, base + ' (x).md');
}

// → { ruta, rel, titulo, texto, existe }. carpeta = '' for the global memory.
function leerMemoria(boveda, sub, carpeta) {
  const ruta = carpeta ? rutaProyecto(boveda, sub, carpeta) : rutaGlobal(boveda, sub);
  const t = leerArchivo(ruta);
  return { ruta, rel: path.relative(boveda, ruta).split(path.sep).join('/'), titulo: path.basename(ruta, '.md'), texto: t === null ? '' : (carpeta ? partir(t).cuerpo : t), existe: t !== null };
}

function guardarMemoria(boveda, sub, carpeta, texto) {
  if (typeof texto !== 'string' || texto.length > MAX_BYTES / 2 || texto.includes('\0')) throw new Error('The memory text is too long.');
  try { if (!fs.statSync(boveda).isDirectory()) throw 0; } catch { throw new Error('The vault folder does not exist.'); }
  const m = leerMemoria(boveda, sub, carpeta);
  fs.mkdirSync(path.dirname(m.ruta), { recursive: true });
  const tmp = m.ruta + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, carpeta ? unir(carpeta, texto) : texto);
  fs.renameSync(tmp, m.ruta);
  return { ...m, texto, existe: true };
}

// A path inside the vault (for previews and "Open in Obsidian"): relative, ends in .md, never leaves the vault.
function rutaEnBoveda(boveda, rel) {
  if (typeof boveda !== 'string' || !boveda || typeof rel !== 'string' || !/\.md$/i.test(rel) || rel.includes('\0')) return null;
  const abs = path.resolve(boveda, rel), raiz = path.resolve(boveda);
  if (!abs.startsWith(raiz + path.sep)) return null;
  // Symlinks: the real target must also be inside the real vault (a missing file is fine, it fails later on read).
  try {
    const real = fs.realpathSync(abs), realRaiz = fs.realpathSync(raiz);
    if (!real.startsWith(realRaiz + path.sep)) return null;
  } catch (e) { if (!e || e.code !== 'ENOENT') return null; }
  return abs;
}
const urlObsidian = (abs) => 'obsidian://open?path=' + encodeURIComponent(abs);

function leerNota(boveda, rel) {
  const abs = rutaEnBoveda(boveda, rel);
  if (!abs) throw new Error('That note is not inside the vault.');
  const t = leerArchivo(abs);
  if (t === null) throw new Error('The note could not be read.');
  return { titulo: path.basename(abs, '.md'), texto: partir(t).cuerpo.slice(0, 60000), ruta: abs };
}

module.exports = { SUB_DEFECTO, NOMBRE_GLOBAL, limpiarSub, carpetaMemoria, rutaGlobal, rutaProyecto, leerMemoria, guardarMemoria, rutaEnBoveda, urlObsidian, leerNota, partir, nombreBase };
