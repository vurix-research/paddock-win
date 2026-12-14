// IPC: token usage and process measurements. Handlers moved as they were from main/index.js; `ctx` carries what they need (see registrarIpc there).
const RENDIMIENTO = require('../rendimiento');
const TK = require('../tokens');

function registrar(ctx) {
  const { manejar, leerTokens } = ctx;
  manejar('uso:leer', async (sesiones, otras) => {
    const limpias = {};
    if (sesiones && typeof sesiones === 'object') for (const [k, v] of Object.entries(sesiones).slice(0, 200)) if (/^[A-Za-z0-9_-]{1,100}$/.test(k) && typeof v === 'string') limpias[k] = v.slice(0, 40);
    const r = await leerTokens();
    if (!r.ok) return { ok: false, error: r.error };
    return { ok: true, ...TK.resumir(r.archivos, { sesiones: limpias, otras: typeof otras === 'string' ? otras.slice(0, 40) : undefined }), archivos: r.archivos.length };
  });
  manejar('rendimiento:medir', (lista) => {
    const filas = (Array.isArray(lista) ? lista : []).slice(0, 300).filter((x) => x && Number.isInteger(x.pid) && x.pid > 1);
    const m = RENDIMIENTO.medir(filas.map((x) => x.pid));
    return { filas: filas.map((x) => ({ id: x.id, cpu: m[x.pid] ? m[x.pid].cpu : null, rss: m[x.pid] ? m[x.pid].rss : 0, vivo: !!m[x.pid] })), sistema: RENDIMIENTO.sistema() };
  });
}

module.exports = { registrar };
