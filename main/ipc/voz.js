// IPC: dictation, Notion and local voice model. Handlers moved as they were from main/index.js; `ctx` carries what they need (see registrarIpc there).
const VL = require('../voz-local');
const NT = require('../notion');

function registrar(ctx) {
  const { manejar, datos, enviar, sincronizarNotion, voz, modeloLocal, motorLocal, claveNotion, localeSistema } = ctx;
  // Voice: the page sends the recording (bytes) and gets text back; the API key is write-only from the page.
  manejar('voz:transcribir', (bytes, mime) => {
    if (!(bytes instanceof ArrayBuffer || ArrayBuffer.isView(bytes))) return { ok: false, error: 'Invalid recording.' };
    return voz.transcribir(bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes, typeof mime === 'string' ? mime.slice(0, 60) : '');
  });
  manejar('notion:estado', async () => ({ ...ctx.notionEstado, hay: claveNotion.existe(), seguro: await claveNotion.seguro(), carpeta: NT.carpetaNotion(datos()) }));
  manejar('notion:clave-guardar', async (k) => { await claveNotion.guardar(k); return { hay: true }; });
  manejar('notion:clave-borrar', async () => { claveNotion.borrar(); return { hay: false }; });
  manejar('notion:sincronizar', () => sincronizarNotion());
  manejar('voz:local-estado', () => ({ ...modeloLocal.estado(), carpeta: modeloLocal.carpeta, idiomaSistema: VL.idiomaWhisper('', localeSistema()) }));
  manejar('voz:local-bajar', () => { modeloLocal.descargar((e) => enviar('voz:local-estado', e)); return modeloLocal.estado(); });
  manejar('voz:local-cancelar', () => { modeloLocal.cancelar(); return true; });
  manejar('voz:local-borrar', async () => { motorLocal.parar(); const e = await modeloLocal.borrar(); enviar('voz:local-estado', e); return e; });
  manejar('voz:clave', async () => ({ hay: voz.clave.existe(), seguro: await voz.clave.seguro() }));
  manejar('voz:clave-guardar', async (k) => { await voz.clave.guardar(k); return { hay: true, seguro: true }; });
  manejar('voz:clave-borrar', async () => { voz.clave.borrar(); return { hay: false, seguro: await voz.clave.seguro() }; });
}

module.exports = { registrar };
