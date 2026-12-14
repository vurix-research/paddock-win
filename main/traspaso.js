// Temporary files of a handoff: the origin console writes its summary into one of them and the app reads it.
// Only paths issued here can be read or deleted (the page cannot ask for any other file).
const fs = require('fs');
const os = require('os');
const path = require('path');

const MAX_BYTES = 200 * 1024;

function crearTraspasos({ tmp = os.tmpdir() } = {}) {
  const emitidas = new Map(); // file → its folder
  function nuevo() {
    const dir = fs.mkdtempSync(path.join(tmp, 'paddock-handoff-'));
    const archivo = path.join(dir, 'handoff.md');
    emitidas.set(archivo, dir);
    return archivo;
  }
  const valida = (r) => typeof r === 'string' && emitidas.has(r);
  function existe(r) {
    if (!valida(r)) return false;
    try { const s = fs.statSync(r); return s.isFile() && s.size > 0; } catch { return false; }
  }
  function leer(r) {
    if (!valida(r)) throw new Error('Unknown handoff file.');
    const fd = fs.openSync(r, 'r');
    try { const b = Buffer.alloc(MAX_BYTES); const n = fs.readSync(fd, b, 0, MAX_BYTES, 0); return b.subarray(0, n).toString('utf8'); } finally { fs.closeSync(fd); }
  }
  function borrar(r) {
    if (!valida(r)) return false;
    const dir = emitidas.get(r); emitidas.delete(r);
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    return true;
  }
  const borrarTodo = () => { for (const r of [...emitidas.keys()]) borrar(r); };
  return { nuevo, existe, leer, borrar, borrarTodo, cantidad: () => emitidas.size };
}

module.exports = { crearTraspasos, MAX_BYTES };
