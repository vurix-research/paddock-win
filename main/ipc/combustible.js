// IPC: fuel (main/combustible.js). The page gives a session id and its folder; the answer is numbers only, never transcript text.
const path = require('path');
const T = require('../transcripto');
const CB = require('../combustible');

function registrar(ctx) {
  const { manejar, raicesBusqueda, carpetaValida } = ctx;
  const leer = CB.crearLector();
  manejar('combustible:desglose', async (sessionId, cwd) => {
    if (typeof sessionId !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(sessionId)) return { ok: false };
    const carpeta = typeof cwd === 'string' && carpetaValida(cwd) ? cwd : '';
    for (const r of raicesBusqueda()) {
      const ruta = T.rutaTranscripto(path.dirname(r.ruta), sessionId, carpeta);
      if (!ruta) continue;
      try { return { ok: true, ...(await leer(ruta)) }; } catch { return { ok: false }; }
    }
    return { ok: false };
  });
}

module.exports = { registrar };
