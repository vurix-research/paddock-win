// Reads the Obsidian vault: each .md is a note (title = file name) and each [[link]] joins two notes.
// Returns the same shape as the old cerebro.json: { notas: [{ t, c }], enlaces: [[a, b]] } (c = top-level folder).
const fs = require('fs');
const path = require('path');

const IGNORAR = new Set(['.obsidian', '.trash', '.git', 'node_modules']);
const MAX_NOTAS = 4000;            // cap, in case a huge folder is picked
const MAX_BYTES = 512 * 1024;      // at most 512 KB is read from each note

// [[Nota]], [[Nota|alias]], [[Nota#título]], [[carpeta/Nota]] and ![[Nota]] → "nota" (lowercase, for comparison).
function enlacesDe(texto) {
  const r = new Set(), re = /!?\[\[([^\]\n]+?)\]\]/g;
  let m;
  while ((m = re.exec(texto))) {
    let dest = m[1].split('|')[0].split('#')[0].split('^')[0].trim();
    if (!dest) continue;
    dest = dest.replace(/\\/g, '/').split('/').pop().replace(/\.md$/i, '').trim().toLowerCase();
    if (dest) r.add(dest);
  }
  return r;
}

async function recorrer(raiz) {
  const archivos = [], pila = [''];
  while (pila.length && archivos.length < MAX_NOTAS) {
    const rel = pila.pop();
    let entradas;
    try { entradas = await fs.promises.readdir(path.join(raiz, rel), { withFileTypes: true }); } catch { continue; }
    entradas.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entradas) {
      if (e.name.startsWith('.') || IGNORAR.has(e.name)) continue;
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) pila.push(r);
      else if (e.isFile() && /\.md$/i.test(e.name)) { archivos.push(r); if (archivos.length >= MAX_NOTAS) break; }
    }
  }
  return archivos.sort((a, b) => a.localeCompare(b));
}

async function leerBoveda(raiz) {
  if (!raiz) return null;
  try { if (!(await fs.promises.stat(raiz)).isDirectory()) return null; } catch { return null; }
  const archivos = await recorrer(raiz);
  const notas = archivos.map((r) => {
    const partes = r.split('/');
    return { t: partes[partes.length - 1].replace(/\.md$/i, ''), c: partes.length > 1 ? partes[0] : '', r };
  });
  // Index by title (if two notes share a name, the first one wins, as Obsidian does with the shortest path).
  const porTitulo = new Map();
  notas.forEach((n, i) => { const k = n.t.toLowerCase(); if (!porTitulo.has(k)) porTitulo.set(k, i); });
  const vistos = new Set(), enlaces = [];
  for (let i = 0; i < archivos.length; i++) {
    let texto = '';
    try {
      const fh = await fs.promises.open(path.join(raiz, archivos[i]), 'r');
      try { const buf = Buffer.alloc(MAX_BYTES); const { bytesRead } = await fh.read(buf, 0, MAX_BYTES, 0); texto = buf.toString('utf8', 0, bytesRead); }
      finally { await fh.close(); }
    } catch { continue; }
    for (const dest of enlacesDe(texto)) {
      const j = porTitulo.get(dest);
      if (j === undefined || j === i) continue;
      const k = i < j ? i + ':' + j : j + ':' + i;
      if (vistos.has(k)) continue;
      vistos.add(k); enlaces.push(i < j ? [i, j] : [j, i]);
    }
  }
  return { notas, enlaces, raiz, nombre: path.basename(raiz) };
}

// Calls back (after a short delay) when any .md in the vault changes. Returns a function that stops watching.
// If the folder does not exist yet, it retries every `reintentoMs` until it appears (and notifies once when it attaches).
function mirarBoveda(raiz, alCambiar, demora = 1500, reintentoMs = 10000) {
  let reloj = null, w = null, reintento = null, parado = false;
  const enganchar = () => {
    try {
      w = fs.watch(raiz, { recursive: true }, (_ev, archivo) => {
        const f = String(archivo || '');
        if (f && (!/\.md$/i.test(f) || f.split(/[\\/]/).some((p) => IGNORAR.has(p)))) return;
        clearTimeout(reloj); reloj = setTimeout(alCambiar, demora);
      });
      w.on('error', () => {});
      return true;
    } catch { w = null; return false; }
  };
  if (!enganchar()) {
    reintento = setInterval(() => {
      if (parado || !enganchar()) return;
      clearInterval(reintento); reintento = null;
      clearTimeout(reloj); reloj = setTimeout(alCambiar, demora);
    }, reintentoMs);
    reintento.unref?.();
  }
  return () => { parado = true; clearInterval(reintento); clearTimeout(reloj); try { w && w.close(); } catch {} };
}

module.exports = { leerBoveda, mirarBoveda, enlacesDe, MAX_NOTAS };
