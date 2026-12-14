// IPC: notifications, clipboard and window actions. Handlers moved as they were from main/index.js; `ctx` carries what they need (see registrarIpc there).
const path = require('path');
const { clipboard, Notification, nativeImage } = require('electron');
const { NOMBRE_APP } = require('../constantes');
const A = require('../ajustes');
// Paddock's own logo on every desktop notification (without it the notification daemon draws a generic letter).
let LOGO = null;
function logo() { if (!LOGO) { try { LOGO = nativeImage.createFromPath(path.join(__dirname, '..', '..', 'build', 'icon.png')).resize({ width: 256 }); } catch {} } return LOGO || undefined; }

function registrar(ctx) {
  const { manejar, escuchar, datos, enviar, hyprDirecto } = ctx;
  // Bring Paddock's own window to the front even when it sits on another Hyprland workspace (focus() alone does not switch workspaces there).
  async function traerVentana() {
    if (!hyprDirecto.disponible) return;
    try {
      const w = JSON.parse((await hyprDirecto.run(['clients', '-j'])) || '[]').find((c) => String(c.class || '').toLowerCase() === NOMBRE_APP.toLowerCase());
      if (w && /^0x[0-9a-f]+$/.test(String(w.address))) await hyprDirecto.run(['dispatch', `hl.dsp.focus({ window = "address:${w.address}" })`]);
    } catch {}
  }
  escuchar('aviso:mostrar', (titulo, texto, id) => {
    if (!A.leerAjustes(datos()).notificaciones || !Notification.isSupported()) return;
    if (!ctx.ventana || ctx.ventana.isFocused()) return;
    try {
      const n = new Notification({ title: String(titulo).slice(0, 80), body: String(texto).slice(0, 200), icon: logo(), silent: false });
      // A click shows Paddock on the card that asked (its permission buttons are there); without an id, the next one that needs you.
      const cual = typeof id === 'string' && id.length < 200 ? id : '';
      n.on('click', () => { if (ctx.ventana) { if (ctx.ventana.isMinimized()) ctx.ventana.restore(); ctx.ventana.focus(); traerVentana(); enviar('saltar:necesita', cual); } });
      n.show();
    } catch {}
  });
  // Capped: a compromised page cannot pull a huge clipboard through IPC. (The renderer does not call this today; xterm pastes natively.)
  manejar('portapapeles:leer', () => clipboard.readText().slice(0, 1e6));
  escuchar('portapapeles:escribir', (t) => { if (typeof t === 'string' && t.length < 1e7) clipboard.writeText(t); });
  escuchar('ventana:accion', (accion) => {
    if (!ctx.ventana) return;
    if (accion === 'minimizar') ctx.ventana.minimize();
    else if (accion === 'maximizar') ctx.ventana.isMaximized() ? ctx.ventana.unmaximize() : ctx.ventana.maximize();
    else if (accion === 'cerrar') ctx.ventana.close();
  });
  manejar('ventana:estado', () => ({ maximizada: !!ctx.ventana && ctx.ventana.isMaximized() }));
}

module.exports = { registrar };
