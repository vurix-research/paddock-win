// IPC: board and presets. Handlers moved as they were from main/index.js; `ctx` carries what they need (see registrarIpc there).
const { dialog, ipcMain } = require('electron');
const { NOMBRE_VISIBLE } = require('../constantes');
const T = require('../tablero');
const P = require('../presets');

function registrar(ctx) {
  const { manejar, deLaApp, datos } = ctx;
  manejar('tablero:leer', () => T.leerTablero(datos()));
  // A failed write (disk full, no permission) is said once every few minutes: otherwise the next start would quietly show an old board.
  let avisoGuardar = 0;
  // Returns { ok } (or { ok: false, motivo }) so the renderer can stop retrying; the dialog stays throttled.
  function guardarTableroRes(t) {
    try { T.guardarTablero(datos(), t); return { ok: true }; } catch (e) {
      console.error('board save failed:', e);
      if (Date.now() - avisoGuardar >= 5 * 60e3 && ctx.ventana) {
        avisoGuardar = Date.now();
        dialog.showMessageBox(ctx.ventana, { type: 'warning', buttons: ['OK'], title: NOMBRE_VISIBLE, message: 'The board could not be saved.', detail: String((e && e.message) || e).slice(0, 300) }).catch(() => {});
      }
      return { ok: false, motivo: String((e && e.message) || e).slice(0, 300) };
    }
  }
  manejar('tablero:guardar', (t) => guardarTableroRes(t));
  // Synchronous variant for beforeunload / quit: the renderer may be gone right after, so the write must be done before it returns.
  ipcMain.on('tablero:guardar-sync', (ev, t) => { ev.returnValue = deLaApp(ev) ? guardarTableroRes(t) : { ok: false }; });
  manejar('presets:leer', () => P.leerPresets(datos()));
  manejar('presets:guardar', (lista) => P.guardarPresets(datos(), lista));
}

module.exports = { registrar };
