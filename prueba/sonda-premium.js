// Headless probe for the "premium" layer (Liquid Glass, order palette, type tokens, Radio, phone notices, Fuel, color per agent).
// Opens the app under Electron with a throwaway data folder, drives it through window.__paddock and checks: no console errors,
// the glass has a lens filter (or its fallback), nothing of the floating chrome overlaps, and each new surface renders with content.
// Usage: node prueba/sonda-premium.js   (re-launches itself under Electron; screenshots go to prueba/sonda-*.png)
// Inside a container or a sandbox where Chromium cannot start its own sandbox: PADDOCK_SONDA_SIN_SANDBOX=1 node prueba/sonda-premium.js
const path = require('path');
const fs = require('fs');
const os = require('os');

if (!process.versions.electron) {
  const electron = require('electron');
  const { spawnSync } = require('child_process');
  const r = spawnSync(electron, [__filename, '--ozone-platform=headless', '--ozone-override-screen-size=1600,1000', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--password-store=basic', ...(process.env.PADDOCK_SONDA_SIN_SANDBOX ? ['--no-sandbox'] : [])], { stdio: ['ignore', 'inherit', 'pipe'], timeout: 240000 });
  const err = String(r.stderr || '').split('\n').filter((l) => l && !/dbus|Fontconfig|gl_display|egl|viz_main|gpu_init|command_buffer|ozone/i.test(l));
  if (err.length) process.stderr.write(err.join('\n') + '\n');
  process.exit(r.status === null ? 1 : r.status);
}

const { app, BrowserWindow } = require('electron');
const RAIZ = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-sonda-'));
const datos = path.join(tmp, 'datos');
fs.mkdirSync(datos, { recursive: true });
fs.writeFileSync(path.join(datos, 'ajustes.json'), JSON.stringify({ carpeta: RAIZ, bienvenida: true, abrirAgentes: 'dentro', voz: { modo: 'off' } }));
fs.writeFileSync(path.join(datos, 'ventana.json'), JSON.stringify({ width: 1600, height: 1000 }));
{
  const G = require(path.join(RAIZ, 'main/agentes.js'));
  const base = G.AGENTES_DEFECTO.map((a) => ({ ...a, args: [...a.args], ...(a.resume ? { resume: [...a.resume] } : {}) }));
  base.push({ id: 'claude-sim', nombre: 'Claude (sim)', comando: 'bash', args: ['-c', 'echo CLAUDE-SIM; cat', 'sim'], icono: 'chispa', color: '#D97757', estado: 'hooks-claude' });
  fs.writeFileSync(path.join(datos, 'agentes.json'), JSON.stringify(base));
}
process.env.PADDOCK_DATOS = datos;
process.env.PADDOCK_CLAUDE_DIR = path.join(tmp, 'claude');
process.env.PADDOCK_RUN_DIR = path.join(tmp, 'paddock-run');
const zdot = path.join(tmp, 'zsh');
fs.mkdirSync(zdot, { recursive: true });
fs.writeFileSync(path.join(zdot, '.zshrc'), "PROMPT='%1~ > '\n");
process.env.ZDOTDIR = zdot;
process.env.PADDOCK_PRUEBA = '1';

const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function hasta(fn, ms = 15000, cada = 150) {
  const t0 = Date.now();
  for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timeout'); await espera(cada); }
}
const fallas = [];
const ok = (cond, msj) => { if (cond) console.log('  ok ·', msj); else { console.log('  FALLA ·', msj); fallas.push(msj); } };
async function foto(win, nombre) { const img = await win.webContents.capturePage(); fs.writeFileSync(path.join(__dirname, nombre), img.toPNG()); console.log('  foto', path.join('prueba', nombre)); return img; }
// Rectangles of the floating chrome that are visible now; two of them must never overlap.
const CROMO = `(() => { const sel = ['.barra .izq', '.barra .der', '.riel', '.zoom', '.dock-apps', '.orden-pildora', '.radio', '.combustible'];
  const r = []; for (const s of sel) for (const e of document.querySelectorAll(s)) { const b = e.getBoundingClientRect(); if (b.width > 1 && b.height > 1 && getComputedStyle(e).visibility !== 'hidden') r.push({ s, x: b.left, y: b.top, w: b.width, h: b.height }); }
  const enc = []; for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) { const a = r[i], b = r[j];
    if (a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1) enc.push(a.s + ' × ' + b.s); }
  return { n: r.length, enc }; })()`;

require(path.join(RAIZ, 'main/index.js'));
const errores = [];
app.whenReady().then(async () => {
  let bien = false;
  try {
    const win = await hasta(async () => BrowserWindow.getAllWindows()[0]);
    win.webContents.on('console-message', (e) => { const m = e.message || ''; if (e.level === 'error' || e.level === 3) errores.push(m); });
    const js = (c) => win.webContents.executeJavaScript(c);
    await hasta(() => js('!!(window.__paddock && document.body.classList.contains("listo"))'));
    await espera(500);
    for (const ag of ['claude-sim', 'claude-sim', 'shell', 'shell']) { await js(`__paddock.nuevaConsola(${JSON.stringify(ag)}, ${JSON.stringify(RAIZ)})`); await espera(250); }
    await hasta(async () => (await js('__paddock.estados()')).every((c) => c.pty));
    await espera(1500);
    await js('__paddock.encuadrar && __paddock.encuadrar()'); await espera(800);
    const pasos = require(process.env.PADDOCK_SONDA_PASOS || './sonda-premium-pasos.js');
    await pasos({ win, js, ok, foto, espera, hasta, CROMO });
    const c = await js(CROMO);
    ok(c.enc.length === 0, `chrome: ${c.n} blocks, none overlapping${c.enc.length ? ' → ' + c.enc.join(', ') : ''}`);
    ok(errores.length === 0, `console errors: ${errores.length}${errores.length ? ' → ' + errores.slice(0, 3).join(' | ') : ''}`);
    bien = fallas.length === 0;
  } catch (e) { console.error('sonda:', e && e.stack || e); }
  console.log(bien ? 'SONDA OK' : `SONDA CON FALLAS (${fallas.length})`);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  app.exit(bien ? 0 : 1);
});
