// IPC: dock apps and board widgets of the computer. Handlers moved as they were from main/index.js; `ctx` carries what they need (see registrarIpc there).
const { dialog } = require('electron');
const A = require('../ajustes');
const AP = require('../apps');
const IA = require('../iconos-app');
const CAT = require('../catalogo-apps');
const SIS = require('../sistema');
const fs = require('fs');

function registrar(ctx) {
  const { manejar, datos, PADDOCK_PRUEBA, externas, appsMain } = ctx;
  // Outside sessions: the page asks for the list and clicks a card (by session id; the window address never comes from the page).
  manejar('apps:lista', () => appsMain.lista());
  manejar('apps:ir', (id) => appsMain.ir(String(id)));
  manejar('apps:minimizar', async (id) => { const r = await appsMain.minimizar(String(id)); externas.tick({ forzar: true }).catch(() => {}); return r; });
  // Right-click on a dock icon › "Show on the board": the command saved for an auto app comes from its own running process (read here, not
  // sent by the page), so it needs no confirmation.
  manejar('apps:tablero', (id, on) => {
    const antes = A.leerAjustes(datos());
    const r = AP.marcarBloque(antes.apps, String(id), on === true, appsMain.lista());
    if (!Array.isArray(r)) return { ok: false, error: r.error };
    const a = A.guardarAjustes(datos(), { apps: r });
    ctx.invalidarApps(); appsMain.tick().catch(() => {}); externas.tick({ forzar: true }).catch(() => {});
    return { ok: true, ajustes: a };
  });
  // The user edits the dock from the dock: installed apps (read here; the page only sends the .desktop id), their own command (native
  // confirmation, like Settings), a website, remove and move. Every change is saved in ajustes.json `apps` and the dock repaints.
  let instaladasCache = { t: 0, v: [] };
  const instaladas = () => { if (Date.now() - instaladasCache.t > 30000) instaladasCache = { t: Date.now(), v: CAT.listarInstaladas() }; return instaladasCache.v; };
  const guardarApps = (r) => {
    if (!Array.isArray(r)) return { ok: false, error: (r && r.error) || 'Could not change the dock.' };
    const a = A.guardarAjustes(datos(), { apps: r });
    ctx.invalidarApps(); appsMain.tick().catch(() => {}); externas.tick({ forzar: true }).catch(() => {});
    return { ok: true, ajustes: a };
  };
  // Board widgets (System, Network): whole-computer numbers, asked every 2 s only while such a widget is on screen.
  const medirSistema = SIS.crearSistema();
  manejar('sistema:medir', () => medirSistema());
  manejar('apps:instaladas', () => instaladas().map(({ id, nombre }) => ({ id, nombre })));
  manejar('apps:iconoInstalada', (id) => { const x = instaladas().find((i) => i.id === String(id)); if (!x) return null; try { return IA.iconoDeApp({ id: x.id, clases: [x.clase], abrir: x.abrir }); } catch { return null; } });
  manejar('apps:agregar', (id, bloque) => { const x = instaladas().find((i) => i.id === String(id)); return guardarApps(CAT.agregarInstalada(A.leerAjustes(datos()).apps, x, { bloque: bloque === true })); });
  manejar('apps:agregarPropia', async (op) => {
    const o = op && typeof op === 'object' ? op : {};
    const r = CAT.agregarPropia(A.leerAjustes(datos()).apps, { nombre: String(o.nombre || ''), comando: o.comando ? String(o.comando) : '', url: o.url ? String(o.url) : '' });
    if (r.error) return { ok: false, error: r.error };
    if (r.comando && !PADDOCK_PRUEBA) {
      const d = await dialog.showMessageBox(ctx.ventana, { type: 'question', buttons: ['Allow', 'Cancel'], defaultId: 1, cancelId: 1, title: 'Dock', message: 'Run this command when you click the new icon?', detail: r.comando, noLink: true });
      if (d.response !== 0) return { ok: false, cancelado: true, error: 'Cancelled.' };
    }
    return guardarApps(r.lista);
  });
  const quitadas = [];   // [{ app, indice }]: icons removed from the dock (newest last, up to 10), each one's notice can bring it back
  manejar('apps:quitar', (id) => {
    const antes = A.leerAjustes(datos()).apps, i = antes.findIndex((a) => a.id === String(id));
    const r = guardarApps(CAT.quitarApp(antes, String(id)));
    if (r.ok && i >= 0) { for (let k = quitadas.length - 1; k >= 0; k--) if (quitadas[k].app.id === antes[i].id) quitadas.splice(k, 1); quitadas.push({ app: antes[i], indice: i }); if (quitadas.length > 10) quitadas.shift(); }
    return r;
  });
  manejar('apps:deshacerQuitar', (id) => {
    const k = id == null || id === '' ? quitadas.length - 1 : quitadas.findIndex((q) => q.app.id === String(id));
    if (k < 0) return { ok: false, error: 'Nothing to undo.' };
    const [q] = quitadas.splice(k, 1);
    return guardarApps(CAT.restaurarApp(A.leerAjustes(datos()).apps, q.app, q.indice));
  });
  manejar('apps:mover', (id, dir) => guardarApps(CAT.moverApp(A.leerAjustes(datos()).apps, String(id), Number(dir) < 0 ? -1 : 1)));
  // The real icon of an app as a data URL (null: the page draws a monogram). Cached per app; the page asks once per app.
  const iconosApps = new Map();
  manejar('apps:icono', (id) => {
    const pedido = String(id).replace(/^ap-/, '');   // a board block asks with its card id
    let a = A.leerAjustes(datos()).apps.find((x) => x.id === pedido);
    if (!a) { const e = appsMain.lista().find((x) => x.auto && x.id === String(id)); if (e) { let exe = ''; try { if (Number.isInteger(e.pid) && e.pid > 1) exe = fs.readlinkSync(`/proc/${e.pid}/exe`); } catch {} a = { id: e.id, clases: [e.clase], auto: true, exe }; } }   // automatic entry: icon by window class
    if (!a) return null;
    const k = `${a.id}|${(a.clases || []).join(',')}|${a.abrir || ''}|${a.proceso || ''}|${a.icono || ''}|${a.exe || ''}`;
    if (!iconosApps.has(k)) { let u = null; try { u = IA.iconoDeApp(a); } catch {} if (iconosApps.size >= 80) iconosApps.delete(iconosApps.keys().next().value); iconosApps.set(k, u); }   // capped: one entry per window class seen
    return iconosApps.get(k);
  });
}

module.exports = { registrar };
