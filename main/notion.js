// Second brain from Notion (optional, off by default). The user makes an internal connection at notion.com/my-integrations, shares the
// pages they want with it and pastes its secret in Settings (stored encrypted, like the dictation key). Paddock copies those pages as .md
// files into a local folder (<data>/notion) and uses that folder as the vault: the cloud, previews and memory work the same as with Obsidian.
// Read-only: nothing is ever written to Notion. Only api.notion.com is contacted, and only when the user syncs (button or every 30 min).
const fs = require('fs');
const path = require('path');

const API = 'https://api.notion.com/v1';
const VERSION = '2026-03-11';
const MAX_PAGINAS = 2000;
const INDICE = '.paddock-notion.json';     // { id: { archivo, editado } } of the pages copied last time (only these files are ever deleted)

const carpetaNotion = (datos) => path.join(datos, 'notion');

// A page title → a safe file name ("Q3 / plan?" → "Q3 - plan").
function nombreArchivo(titulo) {
  const t = String(titulo || '').replace(/[\\/:*?"<>|\0\r\n\t]+/g, ' - ').replace(/\s+/g, ' ').replace(/^[.\s-]+|[.\s-]+$/g, '').slice(0, 100);
  return t || 'Untitled';
}
function tituloDe(pagina) {
  const props = (pagina && pagina.properties) || {};
  for (const k of Object.keys(props)) {
    const p = props[k];
    if (p && p.type === 'title' && Array.isArray(p.title)) return p.title.map((x) => x.plain_text || '').join('').trim();
  }
  return '';
}

// fetch with the secret, JSON in and out, and the 429/529 Retry-After that Notion asks for (a few times at most).
function crearCliente({ token, fetchFn = globalThis.fetch, esperar = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  return async function pedir(metodo, ruta, cuerpo) {
    for (let intento = 0; ; intento++) {
      const r = await fetchFn(API + ruta, {
        method: metodo,
        headers: { Authorization: `Bearer ${token}`, 'Notion-Version': VERSION, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
        body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      });
      if ((r.status === 429 || r.status === 529) && intento < 4) {
        const s = Number(r.headers && r.headers.get ? r.headers.get('retry-after') : NaN);
        await esperar((Number.isFinite(s) && s > 0 ? Math.min(s, 60) : 2 ** intento) * 1000);
        continue;
      }
      let j = null;
      try { j = await r.json(); } catch {}
      if (r.status === 401) throw new Error('Notion did not accept the secret. Copy it again from your connection.');
      if (!r.ok) throw new Error(`Notion answered ${r.status}${j && j.message ? ': ' + String(j.message).slice(0, 200) : ''}`);
      return j;
    }
  };
}

// Every page shared with the connection. → [{ id, titulo, editado, url }]
async function listarPaginas(pedir) {
  const out = [];
  let cursor;
  do {
    const j = await pedir('POST', '/search', { filter: { property: 'object', value: 'page' }, page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) });
    for (const p of (j && j.results) || []) {
      if (!p || p.object !== 'page' || p.in_trash || p.archived) continue;
      out.push({ id: String(p.id), titulo: tituloDe(p), editado: String(p.last_edited_time || ''), url: String(p.url || '') });
      if (out.length >= MAX_PAGINAS) return out;
    }
    cursor = j && j.has_more ? j.next_cursor : null;
  } while (cursor);
  return out;
}

const leerIndice = (dir) => { try { const j = JSON.parse(fs.readFileSync(path.join(dir, INDICE), 'utf8')); return j && typeof j === 'object' ? j : {}; } catch { return {}; } };

// Copies the shared pages into `dir`. Unchanged pages (same last_edited_time) are not downloaded again; pages no longer shared are removed
// (only files this sync made: the rest of the folder, like Paddock's memory notes, is never touched). → { paginas, nuevas, borradas, errores }
async function sincronizar({ token, dir, fetchFn, esperar, alProgreso = () => {} }) {
  if (typeof token !== 'string' || !token.trim()) throw new Error('Paste the secret of your Notion connection first.');
  const pedir = crearCliente({ token: token.trim(), fetchFn, esperar });
  fs.mkdirSync(dir, { recursive: true });
  const antes = leerIndice(dir), ahora = {};
  const paginas = await listarPaginas(pedir);
  const usados = new Set();
  let nuevas = 0, errores = 0;
  for (const [i, p] of paginas.entries()) {
    let base = nombreArchivo(p.titulo), archivo = base + '.md', n = 2;
    while (usados.has(archivo.toLowerCase())) archivo = `${base} (${n++}).md`;
    usados.add(archivo.toLowerCase());
    const viejo = antes[p.id];
    if (viejo && viejo.editado === p.editado && viejo.archivo === archivo && fs.existsSync(path.join(dir, archivo))) { ahora[p.id] = viejo; continue; }
    try {
      const j = await pedir('GET', `/pages/${encodeURIComponent(p.id)}/markdown?markdown_version=v2`);
      const md = String((j && j.markdown) || '');
      const cab = `---\nnotion: ${p.url.replace(/[\r\n]/g, '')}\nedited: ${p.editado.replace(/[\r\n]/g, '')}\n---\n`;
      const tmp = path.join(dir, archivo + '.tmp-' + process.pid);
      fs.writeFileSync(tmp, cab + md + (md.endsWith('\n') ? '' : '\n'));
      fs.renameSync(tmp, path.join(dir, archivo));
      if (viejo && viejo.archivo !== archivo) { try { fs.unlinkSync(path.join(dir, viejo.archivo)); } catch {} }
      ahora[p.id] = { archivo, editado: p.editado };
      nuevas++;
    } catch { errores++; if (viejo) ahora[p.id] = viejo; }
    alProgreso(i + 1, paginas.length);
  }
  let borradas = 0;
  const vigentes = new Set(Object.values(ahora).map((x) => x.archivo));
  for (const [id, x] of Object.entries(antes)) {
    if (ahora[id] || !x || typeof x.archivo !== 'string' || vigentes.has(x.archivo) || x.archivo.includes('/') || x.archivo.includes('\\')) continue;
    try { fs.unlinkSync(path.join(dir, x.archivo)); borradas++; } catch {}
  }
  fs.writeFileSync(path.join(dir, INDICE), JSON.stringify(ahora, null, 1));
  return { paginas: paginas.length, nuevas, borradas, errores };
}

module.exports = { API, VERSION, carpetaNotion, nombreArchivo, tituloDe, crearCliente, listarPaginas, sincronizar };
