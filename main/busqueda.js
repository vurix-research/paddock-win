// Search past Claude Code conversations: user prompts and assistant text inside <claude dir>/projects/<slug>/<session>.jsonl
// (and the same folders of the profiles). Streams each file in chunks, newest file first, with hard caps on files, time and results.
// One result per conversation (its first match). Sidechain (sub-agent) lines and lines over 1 MB are skipped.
const fs = require('fs');
const path = require('path');
const { StringDecoder } = require('string_decoder');
const T = require('./transcripto');

const MAX_CONSULTA = 200;
const MIN_CONSULTA = 2;
const MAX_ARCHIVOS = 300;
const MAX_MS = 2000;
const MAX_RESULTADOS = 50;
const MAX_LINEA = 1024 * 1024;
const CHUNK = 256 * 1024;
const ID = /^[A-Za-z0-9_-]{1,100}$/;

const limpiarConsulta = (q) => (typeof q === 'string' ? q.replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_CONSULTA) : '');

// The text a line offers to the search: a real user prompt, or the text blocks of an assistant answer. '' for anything else.
function textoDeLinea(e) {
  if (!e || typeof e !== 'object' || e.isSidechain) return '';
  if (e.type === 'user') return T.textoPrompt(e);
  if (e.type !== 'assistant') return '';
  const c = e.message && e.message.content;
  if (typeof c === 'string') return c;
  return Array.isArray(c) ? c.map((b) => (b && b.type === 'text' && typeof b.text === 'string' ? b.text : '')).filter(Boolean).join('\n') : '';
}

// ~120 characters around the first match, on one line.
function fragmento(texto, i, largo) {
  const a = Math.max(0, i - 50), b = Math.min(texto.length, i + largo + 70);
  return (a > 0 ? '…' : '') + texto.slice(a, b).replace(/\s+/g, ' ').trim() + (b < texto.length ? '…' : '');
}

// Reads one file in chunks; resolves { frag, cwd, rol } for the first matching line or null. Gives up at `limite` (ms clock value).
async function buscarEnArchivo(ruta, q, limite, ahora) {
  let fh;
  try {
    fh = await fs.promises.open(ruta, 'r');
    const buf = Buffer.alloc(CHUNK), dec = new StringDecoder('utf8');
    let resto = '', pos = 0, saltando = false, cwd = '';
    const mirar = (l) => {
      if (!l || l.length > MAX_LINEA || !(l.includes('"user"') || l.includes('"assistant"'))) return null;
      let e; try { e = JSON.parse(l); } catch { return null; }
      if (e && typeof e.cwd === 'string' && !e.isSidechain && !cwd) cwd = e.cwd.slice(0, 1024);
      const t = textoDeLinea(e);
      const i = t ? t.toLowerCase().indexOf(q) : -1;
      return i >= 0 ? { frag: fragmento(t, i, q.length), cwd: (e.cwd && typeof e.cwd === 'string' ? e.cwd.slice(0, 1024) : cwd), rol: e.type === 'user' ? 'u' : 'a' } : null;
    };
    for (;;) {
      if (ahora() > limite) return null;
      const { bytesRead: n } = await fh.read(buf, 0, CHUNK, pos);
      if (n <= 0) break;
      pos += n;
      const trozos = (resto + dec.write(buf.subarray(0, n))).split('\n');
      resto = trozos.pop();
      for (const l of trozos) {
        if (saltando) { saltando = false; continue; }   // the rest of an over-long line
        const r = mirar(l); if (r) return r;
      }
      if (resto.length > MAX_LINEA) { resto = ''; saltando = true; }
    }
    return saltando ? null : mirar(resto);
  } catch { return null; } finally { if (fh) await fh.close().catch(() => {}); }
}

// Every top-level transcript under the roots, newest first, capped. raices = [{ ruta: '<...>/projects', perfil?: id }]
function listarArchivos(raices, max = MAX_ARCHIVOS) {
  const todos = [];
  for (const r of raices) {
    let dirs; try { dirs = fs.readdirSync(r.ruta, { withFileTypes: true }); } catch { continue; }
    for (const d of dirs) {
      if (!d.isDirectory()) continue;
      let fs_; try { fs_ = fs.readdirSync(path.join(r.ruta, d.name)); } catch { continue; }
      for (const n of fs_) {
        if (!n.endsWith('.jsonl') || !ID.test(n.slice(0, -6))) continue;
        const ruta = path.join(r.ruta, d.name, n);
        let st; try { st = fs.statSync(ruta); } catch { continue; }
        if (st.isFile()) todos.push({ ruta, id: n.slice(0, -6), carpeta: d.name, perfil: r.perfil || '', mtime: st.mtimeMs });
      }
    }
  }
  todos.sort((a, b) => b.mtime - a.mtime);
  return todos.slice(0, max);
}

// → [{ id, cwd, carpeta (project folder name), perfil, fecha (ms), frag, rol }]
async function buscar(raices, consulta, { ahora = Date.now, maxArchivos = MAX_ARCHIVOS, maxMs = MAX_MS, maxResultados = MAX_RESULTADOS } = {}) {
  const q = limpiarConsulta(consulta).toLowerCase();
  if (q.length < MIN_CONSULTA) return [];
  const limite = ahora() + maxMs, salida = [];
  for (const f of listarArchivos(raices, maxArchivos)) {
    if (ahora() > limite || salida.length >= maxResultados) break;
    const r = await buscarEnArchivo(f.ruta, q, limite, ahora);
    if (r) salida.push({ id: f.id, cwd: r.cwd, carpeta: f.carpeta, perfil: f.perfil, fecha: Math.round(f.mtime), frag: r.frag, rol: r.rol });
  }
  return salida;
}

module.exports = { MAX_CONSULTA, MAX_ARCHIVOS, MAX_MS, MAX_RESULTADOS, limpiarConsulta, textoDeLinea, listarArchivos, buscarEnArchivo, buscar };
