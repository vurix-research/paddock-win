// IPC: vault notes, memory, images, repo diagram, exports. Handlers moved as they were from main/index.js; `ctx` carries what they need (see registrarIpc there).
const { dialog, shell } = require('electron');
const { NOMBRE_APP } = require('../constantes');
const A = require('../ajustes');
const G = require('../agentes');
const { entornoPara } = require('../pty');
const MEM = require('../memoria');
const IMG = require('../imagenes');
const RG = require('../repo-grafo');
const AN = require('../abrir-notas');
const path = require('path');
const fs = require('fs');
const os = require('os');

function registrar(ctx) {
  const { manejar, datos, carpetaValida, PADDOCK_PRUEBA, exportador } = ctx;
  // ---- vault notes (preview, open in Obsidian), memory, images, repo diagram, exports ----
  manejar('boveda:nota', (rel) => { const aj = A.leerAjustes(datos()); return MEM.leerNota(aj.boveda, rel); });
  // "Open note with…" (Settings › Second brain): Obsidian, the system's app for .md, VS Code, the file manager or the user's own command.
  manejar('obsidian:abrir', async (rel) => {
    const aj = A.leerAjustes(datos());
    const abs = MEM.rutaEnBoveda(aj.boveda, rel);
    if (!abs) throw new Error('That note is not inside the vault.');
    const plan = AN.planAbrir(aj.notasApp, aj.notasComando, abs);
    if (plan.tipo === 'error') throw new Error(plan.error);
    if (PADDOCK_PRUEBA) return plan.url || plan.ruta || plan.exe;
    if (plan.tipo === 'url') await shell.openExternal(plan.url);
    else if (plan.tipo === 'ruta') { const e = await shell.openPath(plan.ruta); if (e) throw new Error(e); }
    else if (plan.tipo === 'mostrar') shell.showItemInFolder(plan.ruta);
    else {
      const exe = G.buscarComando(plan.exe, ctx.pathTexto);
      if (!exe) throw new Error(`"${plan.exe}" is not installed or not in the PATH.`);
      const { spawn } = require('child_process');
      const h = spawn(exe, plan.args, { cwd: path.dirname(abs), detached: true, stdio: 'ignore', env: entornoPara(process.env, ctx.pathTexto, NOMBRE_APP) });
      h.on('error', () => {}); h.unref();
    }
    return plan.url || plan.ruta || plan.exe;
  });
  manejar('memoria:leer', (cwd) => {
    const aj = A.leerAjustes(datos());
    if (!aj.boveda) return { boveda: false, sub: aj.memoriaSub };
    return { boveda: true, sub: aj.memoriaSub, global: MEM.leerMemoria(aj.boveda, aj.memoriaSub, ''), proyecto: carpetaValida(cwd) ? { ...MEM.leerMemoria(aj.boveda, aj.memoriaSub, cwd), carpeta: cwd } : null };
  });
  manejar('memoria:guardar', (ambito, cwd, texto) => {
    const aj = A.leerAjustes(datos());
    if (!aj.boveda) throw new Error('Pick an Obsidian vault first (Settings).');
    if (ambito === 'proyecto' && !carpetaValida(cwd)) throw new Error('That project folder does not exist.');
    return MEM.guardarMemoria(aj.boveda, aj.memoriaSub, ambito === 'proyecto' ? cwd : '', texto);
  });
  manejar('imagenes:guardar', (dataUrl) => IMG.guardarImagen(datos(), dataUrl));
  manejar('imagenes:leer', (archivo) => IMG.leerImagen(datos(), archivo));
  manejar('imagenes:exportar', (base64) => ({ ruta: exportador.exportarPng(base64) }));
  manejar('repo:grafo', async (cwd) => {
    if (!carpetaValida(cwd)) throw new Error('That folder does not exist anymore.');
    return RG.grafoDeCarpeta(cwd);
  });
  // Diagram export: the user picks the file (native dialog). In the automatic test it goes to PADDOCK_EXPORT_DIR instead.
  manejar('exportar:guardar', async (nombre, tipo, contenido) => {
    const datosArchivo = IMG.contenidoExport(String(tipo), contenido);
    const sugerido = IMG.nombreExport(nombre, String(tipo));
    let ruta;
    if (PADDOCK_PRUEBA) ruta = path.join(process.env.PADDOCK_EXPORT_DIR || os.tmpdir(), sugerido);
    else {
      const r = await dialog.showSaveDialog(ctx.ventana, { title: 'Export diagram', defaultPath: path.join(os.homedir(), sugerido), filters: [{ name: String(tipo) === 'png' ? 'PNG image' : 'Excalidraw', extensions: [IMG.EXPORTABLES[String(tipo)].ext.slice(1)] }] });
      if (r.canceled || !r.filePath) return null;
      ruta = r.filePath;
    }
    fs.writeFileSync(ruta, datosArchivo);
    return { ruta };
  });
}

module.exports = { registrar };
