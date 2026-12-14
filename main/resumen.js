// One-sentence summaries for the Pit wall: what you asked an agent and what it answered. Made by Claude Haiku through the
// user's own `claude` command (their plan, no API key here). Never a shell: execFile with fixed arguments, and the
// conversation goes in through stdin. No tools, no hooks, no MCP servers, nothing saved as a session.
const { execFile } = require('child_process');
const crypto = require('crypto');
const os = require('os');

const SISTEMA = 'You summarize what a person is doing with a coding agent, for a status panel. Answer in the language the person writes in. '
  + 'Return exactly two lines and nothing else: "P: <what the person is asking for, one sentence, at most 14 words>" and '
  + '"R: <what the agent answered or did, one sentence, at most 16 words; "-" when there is no answer yet>". '
  + 'Use the earlier requests and the session title only as context: P is about the latest request.';
const ARGS = ['-p', '--model', 'haiku', '--tools', '', '--no-session-persistence', '--strict-mcp-config', '--disable-slash-commands',
  '--settings', '{"disableAllHooks":true}', '--system-prompt', SISTEMA];
const MAX_CACHE = 300;
const recorte = (t, n) => { const s = String(t || '').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };

// What goes to the model: the session title, the last requests (oldest first) and the agent's last answer.
function armarTexto({ titulo = '', pedidos = [], respuesta = '' } = {}) {
  const ps = (Array.isArray(pedidos) ? pedidos : []).map((p) => recorte(p, 700)).filter(Boolean).slice(-3);
  if (!ps.length) return '';
  return [titulo ? `SESSION TITLE: ${recorte(titulo, 120)}` : '', ...ps.map((p, i) => `${i === ps.length - 1 ? 'LATEST REQUEST' : 'EARLIER REQUEST'}: ${p}`),
    `AGENT ANSWER: ${recorte(respuesta, 1500) || '-'}`].filter(Boolean).join('\n\n');
}

// "P: …" / "R: …" → { p, r }; null when the model did not follow the format.
function leerSalida(out) {
  let p = '', r = '';
  for (const l of String(out || '').split(/\r?\n/)) {
    const m = l.trim().match(/^([PR])\s*:\s*(.*)$/);
    if (m && m[1] === 'P' && !p) p = m[2].trim();
    else if (m && m[1] === 'R' && !r) r = m[2].trim();
  }
  if (r === '-') r = '';
  return p ? { p: recorte(p, 160), r: recorte(r, 180) } : null;
}

function crearResumen({ comando = () => 'claude', env = () => process.env, ejecutar = execFile, max = 2 } = {}) {
  const cache = new Map();   // hash of the text → Promise<{ p, r } | null> (a failure is kept too: the same text is not retried)
  let activos = 0, sinComando = false;
  const cola = [];
  function correr(texto) {
    return new Promise((listo) => {
      const ir = () => {
        activos++;
        const e = { ...env() };
        for (const k of Object.keys(e)) if (k.startsWith('CLAUDE_CODE_') || k === 'CLAUDECODE' || k.startsWith('ELECTRON_')) delete e[k];
        let hijo;
        const fin = (err, out) => {
          activos--; const sig = cola.shift(); if (sig) sig();
          if (err && err.code === 'ENOENT') sinComando = true;
          listo(err ? null : leerSalida(out));
        };
        try { hijo = ejecutar(comando(), ARGS, { env: e, cwd: os.tmpdir(), timeout: 60000, maxBuffer: 1 << 20, windowsHide: true }, fin); } catch (err) { fin(err); return; }
        try { hijo.stdin.end(texto); } catch {}
      };
      if (activos < max) ir(); else cola.push(ir);
    });
  }
  function pedir(datos) {
    if (sinComando) return Promise.resolve(null);
    const texto = armarTexto(datos);
    if (!texto) return Promise.resolve(null);
    const k = crypto.createHash('sha1').update(texto).digest('hex');
    if (!cache.has(k)) {
      if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
      cache.set(k, correr(texto));
    }
    return cache.get(k);
  }
  return { pedir };
}

module.exports = { crearResumen, armarTexto, leerSalida, ARGS };
