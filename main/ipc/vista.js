// IPC: preview cards. Handlers moved as they were from main/index.js; `ctx` carries what they need (see registrarIpc there).
const { dialog, shell } = require('electron');
const VISTA = require('../vista');

function registrar(ctx) {
  const { manejar, PADDOCK_PRUEBA, archivosVista } = ctx;
  // ---- preview cards: open the page in the browser (local URLs only) and the inspector of one preview (only our own webviews) ----
  manejar('vista:abrirFuera', async (u) => {
    const local = VISTA.urlLocal(String(u || ''));
    const archivo = local ? null : archivosVista.abrir(VISTA.urlArchivo(String(u || '')));
    const url = local || (archivo && !archivo.error ? archivo.url : '');
    if (!url) throw new Error('Only pages on this computer (localhost) or local .html files can be opened from a preview.');
    if (!PADDOCK_PRUEBA) await shell.openExternal(url);
    return url;
  });
  // A local .html file typed in a preview, picked in the file dialog or printed by a console → its file:// URL and the private origin
  // to load it from, or { error } (noRuta, noExiste, noHtml, raiz).
  manejar('vista:archivo', (texto) => archivosVista.abrir(String(texto || '').slice(0, 4096)));
  manejar('vista:elegirArchivo', async (titulo) => {
    const r = await dialog.showOpenDialog(ctx.ventana, { title: typeof titulo === 'string' ? titulo.slice(0, 80) : 'Open an HTML file', properties: ['openFile'], filters: [{ name: 'HTML', extensions: ['html', 'htm'] }] });
    return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
  });
  manejar('vista:inspector', (id) => {
    const { webContents } = require('electron');
    const wc = Number.isInteger(id) ? webContents.fromId(id) : null;
    if (!wc || wc.getType() !== 'webview' || !ctx.ventana || wc.hostWebContents !== ctx.ventana.webContents) return false;
    if (wc.isDevToolsOpened()) { wc.closeDevTools(); return false; }
    wc.openDevTools({ mode: 'detach', title: `Inspector · ${VISTA.urlLocal(wc.getURL()) || 'preview'}` });
    return true;
  });
}

module.exports = { registrar };
