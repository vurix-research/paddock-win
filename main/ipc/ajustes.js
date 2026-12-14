// IPC: app info, settings read and profiles. Handlers moved as they were from main/index.js; `ctx` carries what they need (see registrarIpc there).
const { app } = require('electron');
const { NOMBRE_VISIBLE } = require('../constantes');
const A = require('../ajustes');
const G = require('../agentes');
const PF = require('../perfiles');
const os = require('os');

function registrar(ctx) {
  const { manejar, datos, conInstalado, conRuta, terminalesInstaladas } = ctx;
  manejar('app:info', () => ({ nombre: NOMBRE_VISIBLE, version: app.getVersion(), plataforma: process.platform, home: os.homedir(), sinSandbox: process.env.PADDOCK_SIN_SANDBOX === '1' }));
  manejar('ajustes:leer', () => { const ags = G.leerAgentes(datos()); return { ajustes: A.leerAjustes(datos()), agentes: conInstalado(ags), perfiles: conRuta(PF.leerPerfiles(datos(), ags)), terminales: terminalesInstaladas() }; });
  manejar('perfiles:guardar', (lista) => conRuta(PF.guardarPerfiles(datos(), lista, G.leerAgentes(datos()))));
}

module.exports = { registrar };
