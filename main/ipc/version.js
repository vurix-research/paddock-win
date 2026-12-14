// IPC: new version notice. Asks GitHub for the latest release 20 s after start and every 6 h; the bar shows a pill when it is newer.
// Only this one public request goes out (no data about you or your agents); in test mode nothing is asked.
const { app, net, shell } = require('electron');
const V = require('../version-core');

const PRIMERA_MS = 20000, CADA_MS = 6 * 3600000;

function registrar(ctx) {
  const { manejar, enviar, PADDOCK_PRUEBA } = ctx;
  let nueva = null;
  async function revisar() {
    try {
      const r = await net.fetch(V.URL_API, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Paddock' }, signal: AbortSignal.timeout(15000) });
      if (!r.ok) return;
      const n = V.nuevaDe(app.getVersion(), await r.json());
      if (n && (!nueva || n.version !== nueva.version)) { nueva = n; enviar('version:nueva', n); }
    } catch {}   // offline or rate-limited: try again next time
  }
  if (!PADDOCK_PRUEBA) { setTimeout(revisar, PRIMERA_MS).unref?.(); setInterval(revisar, CADA_MS).unref?.(); }
  manejar('version:leer', () => ({ actual: app.getVersion(), nueva }));
  // Opens only the release page this module found (or the releases list), never an address from the page.
  manejar('version:abrir', async () => { if (PADDOCK_PRUEBA) return true; await shell.openExternal(nueva ? nueva.url : V.URL_RELEASES + 'latest'); return true; });
}

module.exports = { registrar };
