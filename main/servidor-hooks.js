// Socket server where hook.js events arrive. One JSON line per connection.
const net = require('net');
const fs = require('fs');
const path = require('path');
const { leerLinea } = require('./estado');
const { leerMensajeUso } = require('./uso-plan');

// alPeticion(msg) → Promise<respuesta>: requests of the `paddock` CLI ({ paddock: 1, c, cmd, args }) share this socket; the answer
// goes back as one JSON line on the same connection (which can stay open for a long `paddock wait`).
// alUso({ consola, uso }): plan usage sent by statusline.js ({ c, u }).
function crearServidor({ ruta, alEvento, alPeticion, alUso }) {
  if (process.platform !== 'win32') {
    // Fallback folder in the temp dir (`paddock-<uid>`): must be ours and private, or we do not listen there.
    const d = path.dirname(ruta), uid = process.getuid ? process.getuid() : 0;
    if (path.basename(d) === `paddock-${uid}`) {
      try {
        fs.mkdirSync(d, { recursive: true, mode: 0o700 });
        const st = fs.lstatSync(d);
        if (!st.isDirectory() || st.uid !== uid || (st.mode & 0o077) !== 0) return Promise.resolve(null);
      } catch { return Promise.resolve(null); }
    }
    try { fs.unlinkSync(ruta); } catch {}
  }
  const srv = net.createServer((sock) => {
    let buf = '';
    sock.setEncoding('utf8');
    sock.on('data', (d) => {
      buf += d;
      if (buf.length > 1e6) return sock.destroy();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const linea = buf.slice(0, i); buf = buf.slice(i + 1);
        let m = null;
        try { m = JSON.parse(linea); } catch {}
        if (m && typeof m === 'object' && m.paddock === 1) {
          if (!alPeticion) { sock.end(JSON.stringify({ ok: false, error: 'Paddock is not accepting commands.' }) + '\n'); continue; }
          Promise.resolve().then(() => alPeticion(m)).catch((err) => ({ ok: false, error: String(err && err.message || err) }))
            .then((r) => { if (!sock.destroyed) sock.end(JSON.stringify(r) + '\n'); });
          continue;
        }
        if (m && typeof m === 'object' && m.u !== undefined) { const u = leerMensajeUso(m); if (u && alUso) { try { alUso(u); } catch {} } continue; }
        const e = leerLinea(linea);
        if (e) { try { alEvento(e); } catch {} }
      }
    });
    sock.on('error', () => {});
  });
  srv.on('error', () => {});
  return new Promise((ok) => {
    // bind() happens inside listen(): a restrictive umask means the socket is born 0600 (no window where others could connect).
    const umaskAntes = process.platform !== 'win32' ? process.umask(0o177) : null;
    try { srv.listen(ruta, () => { if (process.platform !== 'win32') { try { fs.chmodSync(ruta, 0o600); } catch {} } ok({ ruta, cerrar: () => { try { srv.close(); } catch {} if (process.platform !== 'win32') { try { fs.unlinkSync(ruta); } catch {} } } }); }); }
    finally { if (umaskAntes !== null) process.umask(umaskAntes); }
    srv.once('error', () => ok(null));
  });
}

module.exports = { crearServidor };
