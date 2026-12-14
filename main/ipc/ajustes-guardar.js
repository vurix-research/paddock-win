// IPC: saving settings (whitelist + native confirmations). Handlers moved as they were from main/index.js; `ctx` carries what they need (see registrarIpc there).
const { dialog } = require('electron');
const A = require('../ajustes');
const VZ = require('../voz');
const NT = require('../notion');
const fs = require('fs');

function registrar(ctx) {
  const { manejar, datos, enviar, carpetaValida, bovedaActual, mirar, PADDOCK_PRUEBA, externas, appsMain, voz, opacidadSegunTema } = ctx;
  manejar('ajustes:guardar', async (cambios) => {
    if (!cambios || typeof cambios !== 'object') throw new Error('invalid settings');
    const antes = A.leerAjustes(datos());
    const permitidos = {};
    for (const k of ['atenuar', 'fondo', 'boveda', 'carpeta', 'letra', 'acento', 'tema', 'vidrio', 'notificaciones', 'atasco', 'avisoPlan', 'avisoUsd', 'guiaVacia', 'avisarPegado', 'pizarra', 'oculto', 'rielWidgets', 'atajos', 'orden', 'posiciones', 'pantallas', 'pantalla', 'interfazVersion', 'abrirAgentes', 'espacioAgentes', 'terminal', 'memoriaSub', 'voz', 'bienvenida', 'apps', 'terminalesClases', 'memoriaAuto', 'fuenteNotas', 'notasApp', 'notasComando', 'avisoCelular']) if (k in cambios) permitidos[k] = cambios[k];
    // Notion as the second brain: the vault becomes the local copy of the pages (made now if it is not there yet).
    if (permitidos.fuenteNotas === 'notion') { const d = NT.carpetaNotion(datos()); fs.mkdirSync(d, { recursive: true }); permitidos.boveda = d; }
    else if (permitidos.fuenteNotas === 'carpeta' && antes.fuenteNotas === 'notion' && !('boveda' in permitidos)) permitidos.boveda = '';
    // The vault and the default folder must be existing directories (or empty).
    for (const k of ['boveda', 'carpeta']) if (k in permitidos && permitidos[k] !== '' && !carpetaValida(permitidos[k])) throw new Error(`That ${k === 'boveda' ? 'vault' : 'folder'} does not exist.`);
    // The terminal command is a program Paddock will launch: a new one needs a native confirmation too.
    if ('terminal' in permitidos) {
      const nueva = A.limpiar({ terminal: permitidos.terminal }).terminal;
      if (nueva !== antes.terminal && nueva !== A.DEFECTO.terminal && !PADDOCK_PRUEBA) {
        const r = await dialog.showMessageBox(ctx.ventana, { type: 'question', buttons: ['Use this terminal', 'Cancel'], defaultId: 1, cancelId: 1, title: 'Terminal',
          message: 'Open new agents with this terminal?', detail: `${nueva}\n\nPaddock will run it to open agents outside, with their folder.` });
        if (r.response !== 0) permitidos.terminal = antes.terminal;
      }
    }
    // The command that opens notes is a program Paddock will launch too: same native confirmation for a new one.
    if ('notasComando' in permitidos) {
      const nuevo = A.limpiar({ notasComando: permitidos.notasComando }).notasComando;
      if (nuevo && nuevo !== antes.notasComando && !PADDOCK_PRUEBA) {
        const r = await dialog.showMessageBox(ctx.ventana, { type: 'question', buttons: ['Use this command', 'Cancel'], defaultId: 1, cancelId: 1, title: 'Notes',
          message: 'Open your notes with this command?', detail: `${nuevo}\n\n{file} becomes the path of the note.` });
        if (r.response !== 0) permitidos.notasComando = antes.notasComando;
      }
    }
    // The transcription command is the one setting that makes the app run a program: a new one needs a native confirmation.
    if ('voz' in permitidos) {
      permitidos.voz = VZ.limpiarVoz(permitidos.voz);
      if (permitidos.voz.modo === 'command' && permitidos.voz.comando && (permitidos.voz.comando !== antes.voz.comando || antes.voz.modo !== 'command') && !PADDOCK_PRUEBA) {
        const r = await dialog.showMessageBox(ctx.ventana, { type: 'question', buttons: ['Use this command', 'Cancel'], defaultId: 1, cancelId: 1, title: 'Voice',
          message: 'Run this command to transcribe your dictation?', detail: `${permitidos.voz.comando}\n\nIt receives the path of the recorded audio and must print the text.` });
        if (r.response !== 0) { permitidos.voz = antes.voz; }
      }
      // A new API URL while a key is stored would send that key to the new server: same native confirmation.
      if (permitidos.voz !== antes.voz && permitidos.voz.url !== antes.voz.url && voz.clave.existe() && !PADDOCK_PRUEBA) {
        const r = await dialog.showMessageBox(ctx.ventana, { type: 'warning', buttons: ['Use this URL', 'Cancel'], defaultId: 1, cancelId: 1, title: 'Voice',
          message: 'Send your stored API key to this server?', detail: `${permitidos.voz.url}\n\nYour saved dictation API key will be sent there with every recording.` });
        if (r.response !== 0) permitidos.voz = { ...permitidos.voz, url: antes.voz.url };
      }
    }
    // An app card of type 'ventana' runs a command: a command that was not in the list before needs a native confirmation too.
    if ('apps' in permitidos) {
      const limpias = A.limpiar({ apps: permitidos.apps }).apps, conocidos = new Set([...antes.apps, ...A.DEFECTO.apps].filter((x) => x.tipo === 'ventana').map((x) => x.abrir));
      const nuevos = limpias.filter((x) => x.tipo === 'ventana' && !conocidos.has(x.abrir));
      if (nuevos.length && !PADDOCK_PRUEBA) {
        const r = await dialog.showMessageBox(ctx.ventana, { type: 'question', buttons: ['Allow', 'Cancel'], defaultId: 1, cancelId: 1, title: 'App icons',
          message: 'Run these commands to open app icons?', detail: nuevos.map((x) => x.abrir).join('\n') });
        if (r.response !== 0) permitidos.apps = antes.apps;
      }
    }
    const a = A.guardarAjustes(datos(), permitidos);
    if ('terminalesClases' in permitidos) ctx.invalidarClases();
    if ('tema' in permitidos && opacidadSegunTema) opacidadSegunTema(a.tema);
    if ('apps' in permitidos) { ctx.invalidarApps(); appsMain.tick().catch(() => {}); externas.tick({ forzar: true }).catch(() => {}); }
    if (a.boveda !== antes.boveda) { mirar(); bovedaActual().then((b) => enviar('boveda:cambio', b)).catch(() => {}); }
    return a;
  });
}

module.exports = { registrar };
