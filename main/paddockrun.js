// Talking to `bin/paddock-run`: a Claude (or any agent) started with `paddock-run claude` listens on
// $XDG_RUNTIME_DIR/paddock-run/<childpid>.sock. This module finds those sockets and sends orders through them.
// Paddock is never needed for the agent to run; if there is no socket, the card is read-only.
const fs = require('fs');
const net = require('net');
const path = require('path');
const X = () => require('./externas');   // lazy: externas.js requires this file

// Same folder rule as bin/paddock-run.
function carpetaSockets(env = process.env) {
  if (env.PADDOCK_RUN_DIR && path.isAbsolute(env.PADDOCK_RUN_DIR)) return env.PADDOCK_RUN_DIR;   // tests only
  const base = env.XDG_RUNTIME_DIR;
  if (base && fs.existsSync(base)) return path.join(base, 'paddock-run');
  return path.join('/tmp', `paddock-run-${process.getuid ? process.getuid() : 0}`);
}
// The /tmp fallback is shared ground: only trust a real directory (not a link) that is ours and private.
function carpetaSegura(dir) {
  try {
    const st = fs.lstatSync(dir);
    return st.isDirectory() && !st.isSymbolicLink() && (!process.getuid || st.uid === process.getuid()) && (st.mode & 0o077) === 0;
  } catch { return false; }
}

// pid → socket path, for the sockets whose process is still alive and whose file is a socket we own.
function socketsActivos(dir, { proc = '/proc' } = {}) {
  if (dir === undefined) dir = carpetaSockets();
  const r = new Map();
  if (path.dirname(dir) === '/tmp' && !carpetaSegura(dir)) return r;
  let nombres; try { nombres = fs.readdirSync(dir); } catch { return r; }
  for (const n of nombres) {
    const m = /^(\d+)\.sock$/.exec(n);
    if (!m) continue;
    const pid = Number(m[1]), ruta = path.join(dir, n);
    try { const st = fs.lstatSync(ruta); if (!st.isSocket() || (process.getuid && st.uid !== process.getuid())) continue; } catch { continue; }
    if (!X().leerStat(pid, proc)) continue;
    r.set(pid, ruta);
  }
  return r;
}

// The socket of a session: its pid is the paddock-run child, or the child is one of its ancestors (a wrapper script in between).
function socketDe(pidSesion, sockets, proc = '/proc') {
  if (!sockets.size) return '';
  for (const p of X().cadena(pidSesion, proc)) if (sockets.has(p)) return sockets.get(p);
  return '';
}

// Sends { type: 'text', text } (typed + Enter ~120 ms later by paddock-run) or { type: 'keys', data }. Resolves { ok, error? }.
function enviar(ruta, mensaje, { timeoutMs = 3000 } = {}) {
  return new Promise((ok) => {
    let listo = false, buf = '';
    const fin = (r) => { if (listo) return; listo = true; clearTimeout(t); try { c.destroy(); } catch {} ok(r); };
    const c = net.createConnection(ruta);
    const t = setTimeout(() => fin({ ok: false, error: 'paddock-run did not answer.' }), timeoutMs);
    c.on('connect', () => c.write(JSON.stringify(mensaje) + '\n'));
    c.on('data', (d) => {
      buf += d.toString('utf8');
      const i = buf.indexOf('\n');
      if (i < 0) return;
      let j; try { j = JSON.parse(buf.slice(0, i)); } catch { j = null; }
      fin(j && j.ok ? { ok: true } : { ok: false, error: (j && j.error) || 'paddock-run refused the order.' });
    });
    c.on('error', (e) => fin({ ok: false, error: e && e.code === 'ENOENT' ? 'This agent was not started with paddock-run.' : String((e && e.message) || e) }));
    c.on('close', () => fin({ ok: false, error: 'paddock-run closed the connection.' }));
  });
}

module.exports = { carpetaSegura, carpetaSockets, socketsActivos, socketDe, enviar };
