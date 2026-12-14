// IPC: agents list, folder picker and vault reading. Handlers moved as they were from main/index.js; `ctx` carries what they need (see registrarIpc there).
const { dialog } = require('electron');
const G = require('../agentes');

function registrar(ctx) {
  const { manejar, datos, conInstalado, bovedaActual, PADDOCK_PRUEBA } = ctx;
  // A command that was not in the list before is a program the app will launch: native confirmation, and a cancel keeps the old list.
  manejar('agentes:guardar', async (lista) => {
    const antes = G.leerAgentes(datos()), nuevos = G.limpiarLista(lista);
    // The whole command line counts (command, args, resume args, profile variable), not just the program: `$SHELL -c <anything>` is new too.
    const firma = (a) => JSON.stringify([a.comando, a.args || [], a.resume || [], a.perfilEnv || '']);
    const linea = (a) => [a.comando, ...(a.args || [])].map((x) => (/[\s'"]/.test(x) ? JSON.stringify(x) : x)).join(' ');
    const conocidos = new Set(antes.map(firma));
    const cmdNuevos = nuevos.filter((a) => !conocidos.has(firma(a))).map(linea);
    if (cmdNuevos.length && !PADDOCK_PRUEBA) {
      const r = await dialog.showMessageBox(ctx.ventana, { type: 'question', buttons: ['Allow', 'Cancel'], defaultId: 1, cancelId: 1, title: 'Agents',
        message: 'Run these commands to open agents?', detail: cmdNuevos.join('\n') });
      if (r.response !== 0) return conInstalado(antes);
    }
    return conInstalado(G.guardarAgentes(datos(), nuevos));
  });
  // Catalog (Copilot, Aider…): known commands from main/agentes.js, so adding one needs no extra confirmation.
  manejar('agentes:catalogo', () => { const l = G.leerAgentes(datos()); return G.CATALOGO.map(({ id, nombre, comando, icono, color, instalar, web }) => ({ id, nombre, comando, icono, color, instalar, web,
    instalado: !!G.buscarComando(comando, ctx.pathTexto), agregado: l.some((a) => a.id === id || a.comando === comando) })); });
  manejar('agentes:agregar-catalogo', (id) => conInstalado(G.agregarDelCatalogo(datos(), String(id))));
  manejar('agentes:restaurar', () => conInstalado(G.guardarAgentes(datos(), G.AGENTES_DEFECTO)));
  manejar('dialogo:carpeta', async (titulo) => {
    const r = await dialog.showOpenDialog(ctx.ventana, { title: typeof titulo === 'string' ? titulo.slice(0, 80) : 'Choose folder', properties: ['openDirectory', 'createDirectory'] });
    return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
  });
  manejar('boveda:leer', () => bovedaActual());
}

module.exports = { registrar };
