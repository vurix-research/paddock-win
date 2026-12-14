// Real-desktop check of window control (used by .github/workflows/release.yml on a live X11 or KDE Plasma session):
//   ELECTRON_RUN_AS_NODE=1 <app>/paddock-terminal-dashboard prueba/probar-escritorio.js <x11|kde> <app folder> <terminal class regex>
// With the code of the INSTALLED app: finds a terminal window, focuses it, maximizes it (zoom.js), minimizes and restores it, jumps back,
// closes it. Exit 0 only if every step worked on the real desktop.
const path = require('path');
const [modo, dirApp, claseTxt = 'xterm|foot|konsole'] = process.argv.slice(2);
const main = path.join(path.resolve(dirApp), 'resources', 'app.asar.unpacked', 'main');
const E = require(path.join(main, 'escritorio.js'));
const { crearZoom } = require(path.join(main, 'zoom.js'));
const clase = new RegExp(claseTxt, 'i');
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
let fallos = 0;
const paso = (ok, texto) => { console.log(`${ok ? 'OK  ' : 'FAIL'}  ${texto}`); if (!ok) fallos++; return ok; };
async function hasta(fn, ms = 15000) { const fin = Date.now() + ms; let v; while (Date.now() < fin) { try { v = await fn(); if (v) return v; } catch {} await espera(300); } return v; }

(async () => {
  const esc = E.crearEscritorio();
  if (!paso(esc.disponible && esc.nombre === modo, `desktop detected as ${esc.nombre} ${esc.motivo ? '(' + esc.motivo + ')' : ''}`)) process.exit(1);
  const clientes = async () => JSON.parse(await esc.run(['clients', '-j']));
  const w = await hasta(async () => (await clientes()).find((c) => clase.test(c.class) || clase.test(c.initialClass || '')));
  if (!paso(!!w, `terminal window listed${w ? `: ${w.class} pid ${w.pid} ${w.address}` : ''}`)) process.exit(1);
  paso(Number.isInteger(w.pid) && w.pid > 0, 'it has the pid of its process (outside cards need it)');
  const panel = await hasta(async () => (await clientes()).find((c) => /paddock/i.test(c.class)), 3000);
  console.log(`      Paddock window ${panel ? 'listed: ' + panel.address : 'not running (fine for this check)'}`);

  const zoom = crearZoom({ hypr: esc, archivoEstado: path.join(require('os').tmpdir(), `zoom-${process.pid}.json`), clasePanel: 'paddock-terminal-dashboard' });
  let ok = true;
  try { await zoom.ir(w.address); } catch (e) { ok = false; console.log('      ' + e.message); }
  paso(ok, 'jump: focus + maximize the terminal (zoom.ir)');
  paso((await hasta(async () => JSON.parse(await esc.run(['activewindow', '-j'])).address === w.address, 5000)) === true, 'the terminal is the focused window');
  if (modo === 'x11') {
    const { execFileSync } = require('child_process');
    const estado = execFileSync('xprop', ['-id', w.address, '_NET_WM_STATE'], { encoding: 'utf8' });
    paso(/MAXIMIZED_VERT/.test(estado) && /MAXIMIZED_HORZ/.test(estado), `really maximized (${estado.trim().split('=').pop().trim()})`);
  }
  paso((await esc.run(['dispatch', `hl.dsp.window.move({ workspace = "${E.MINIMIZADO}", window = "address:${w.address}", follow = false })`])) === 'ok', 'minimize (apps dock)');
  paso((await esc.run(['dispatch', `hl.dsp.window.move({ workspace = "1", window = "address:${w.address}", follow = false })`])) === 'ok', 'restore');
  ok = true;
  try { await zoom.volver(); } catch (e) { ok = false; console.log('      ' + e.message); }
  paso(ok, 'back (zoom.volver) undoes the maximize');
  paso((await esc.run(['dispatch', `hl.dsp.window.close({ window = "address:${w.address}" })`])) === 'ok', 'close the terminal');
  paso(!!(await hasta(async () => !(await clientes()).some((c) => c.address === w.address), 8000)), 'it is gone from the list');
  console.log(fallos ? `\n${fallos} step(s) failed on ${modo}.` : `\nWindow control works on a real ${modo} desktop.`);
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
