// Real icons of the apps in the dock: the `Icon=` of the app's .desktop file, resolved to a png/svg in the hicolor theme or in
// /usr/share/pixmaps, and served to the page as a data URL (the CSP allows `img-src data:`). The folders are parameters (tests use fixtures).
const fs = require('fs');
const os = require('os');
const path = require('path');

const MAX_BYTES = 400 * 1024;
const TAMANOS = [128, 96, 256, 64, 48, 512, 32, 24, 22, 16];   // preferred png sizes: big first, so icons stay sharp on HiDPI screens (34 px × 2 = 68)

const dirsDesktopPorDefecto = (home = os.homedir()) => [path.join(home, '.local/share/applications'), '/usr/share/applications', '/usr/local/share/applications',
  '/var/lib/flatpak/exports/share/applications', path.join(home, '.local/share/flatpak/exports/share/applications')];
const dirsIconosPorDefecto = (home = os.homedir()) => [path.join(home, '.local/share/icons'), path.join(home, '.icons'), '/usr/share/icons', '/usr/local/share/icons',
  '/var/lib/flatpak/exports/share/icons', path.join(home, '.local/share/flatpak/exports/share/icons')];
const dirsPixmapsPorDefecto = () => ['/usr/share/pixmaps'];

// Text of a .desktop file → { name, icon, wmclass, exec } (only the [Desktop Entry] group; first value of each key wins).
function leerDesktop(texto) {
  const r = { name: '', icon: '', wmclass: '', exec: '' };
  let dentro = false;
  for (const l of String(texto || '').split(/\r?\n/)) {
    const t = l.trim();
    if (t.startsWith('[')) { dentro = t === '[Desktop Entry]'; continue; }
    if (!dentro || !t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i < 0) continue;
    const k = t.slice(0, i).trim(), v = t.slice(i + 1).trim();
    if (k === 'Name' && !r.name) r.name = v;
    else if (k === 'Icon' && !r.icon) r.icon = v;
    else if (k === 'StartupWMClass' && !r.wmclass) r.wmclass = v;
    else if (k === 'Exec' && !r.exec) r.exec = v;
  }
  return r;
}
const primerComando = (exec) => { const p = String(exec || '').trim().split(/\s+/)[0] || ''; return path.basename(p.replace(/^["']|["']$/g, '')).toLowerCase(); };

// The .desktop that belongs to an app: by file name (id / window class / command), by StartupWMClass, or by the first word of Exec.
// app = { id, clases?, abrir?, icono? }. → { archivo, d } | null
function buscarDesktop(app, dirs) {
  const claves = new Set([app.id, ...(app.clases || []), String(app.abrir || '').trim().split(/\s+/)[0], app.proceso].filter(Boolean).map((x) => path.basename(String(x)).toLowerCase()));
  const clases = new Set((app.clases || []).map((x) => String(x).toLowerCase()));
  let porExec = null, porClase = null;
  for (const dir of dirs) {
    let nombres; try { nombres = fs.readdirSync(dir).filter((n) => n.endsWith('.desktop')); } catch { continue; }
    for (const n of nombres) {
      const base = n.slice(0, -8).toLowerCase();
      const ultimo = base.split('.').pop();
      if (claves.has(base) || claves.has(ultimo)) { const d = leerDesktopArchivo(path.join(dir, n)); if (d && d.icon) return { archivo: path.join(dir, n), d }; }
    }
    for (const n of nombres) {
      if (porClase && porExec) break;
      const d = leerDesktopArchivo(path.join(dir, n));
      if (!d || !d.icon) continue;
      if (!porClase && d.wmclass && clases.has(d.wmclass.toLowerCase())) porClase = { archivo: path.join(dir, n), d };
      if (!porExec && claves.has(primerComando(d.exec))) porExec = { archivo: path.join(dir, n), d };
    }
  }
  return porClase || porExec;
}
function leerDesktopArchivo(f) { try { return leerDesktop(fs.readFileSync(f, 'utf8')); } catch { return null; } }

// An icon name (or an absolute path) → the path of the best file, or null. hicolor first (the size closest to 48-128, svg after pngs of a
// good size), then the other theme folders at the same depth, then pixmaps.
function resolverIcono(nombre, { dirsIconos = dirsIconosPorDefecto(), dirsPixmaps = dirsPixmapsPorDefecto() } = {}) {
  const n = String(nombre || '').trim();
  if (!n || n.includes('\0')) return null;
  if (path.isAbsolute(n)) return /\.(png|svg)$/i.test(n) && existe(n) ? n : null;
  if (n.includes('/') || n.includes('..')) return null;
  for (const raiz of dirsIconos) {
    const tema = path.join(raiz, 'hicolor');
    for (const t of TAMANOS) { const f = path.join(tema, `${t}x${t}`, 'apps', `${n}.png`); if (existe(f)) return f; }
    const sv = path.join(tema, 'scalable', 'apps', `${n}.svg`); if (existe(sv)) return sv;
    // other sizes present (e.g. 40x40, 192x192): the biggest png up to 256, else the smallest
    let carpetas = []; try { carpetas = fs.readdirSync(tema).map((x) => /^(\d+)x\1$/.exec(x)).filter(Boolean).map((m) => Number(m[1])).sort((a, b) => a - b); } catch {}
    const buenos = carpetas.filter((t) => t <= 256 && !TAMANOS.includes(t));
    for (const t of [...buenos.reverse(), ...carpetas.filter((t) => t > 256)]) { const f = path.join(tema, `${t}x${t}`, 'apps', `${n}.png`); if (existe(f)) return f; }
  }
  for (const d of dirsPixmaps) for (const ext of ['png', 'svg']) { const f = path.join(d, `${n}.${ext}`); if (existe(f)) return f; }
  return null;
}
function existe(f) { try { return fs.statSync(f).isFile(); } catch { return false; } }

// File → data URL (png / svg only, small), or null.
function datosUrl(f) {
  try {
    const m = /\.(png|svg)$/i.exec(f);
    if (!m || fs.statSync(f).size > MAX_BYTES) return null;
    const b = fs.readFileSync(f);
    return `data:${m[1].toLowerCase() === 'png' ? 'image/png' : 'image/svg+xml'};base64,${b.toString('base64')}`;
  } catch { return null; }
}

// Programs that ship without a .desktop file (Electron apps unpacked in a folder, AppImage-style installs) usually carry their
// icon next to the executable: resources/icon.png, icon.png… exe = absolute path of the real program (symlinks resolved).
const JUNTO = ['resources/icon.png', 'icon.png', 'resources/app/icon.png', 'resources/icons/icon.png', 'resources/assets/icon.png', 'assets/icon.png'];
function iconoJuntoAlPrograma(exe) {
  if (!exe || !path.isAbsolute(String(exe))) return null;
  let real; try { real = fs.realpathSync(String(exe)); } catch { return null; }
  const dir = path.dirname(real);
  if (['/usr/bin', '/bin', '/usr/local/bin', '/usr/sbin'].includes(dir)) return null;   // shared folders: an icon there is not this app's
  for (const r of JUNTO) { const f = path.join(dir, r); const u = existe(f) && datosUrl(f); if (u) return u; }
  return null;
}
// The command of an app → absolute path of its program (PATH lookup), or ''.
function programaDe(comando, { PATH = process.env.PATH || '' } = {}) {
  const c = String(comando || '').trim().split(/\s+/)[0];
  if (!c) return '';
  if (path.isAbsolute(c)) return existe(c) ? c : '';
  if (c.includes('/')) return '';
  // An app started from the session (Hyprland, a launcher) often has a PATH without the user's own bin folders: look there too.
  const extra = [path.join(os.homedir(), '.local/bin'), '/usr/local/bin', '/opt/bin'];
  for (const d of [...PATH.split(':'), ...extra]) { if (!d) continue; const f = path.join(d, c); if (existe(f)) return f; }
  return '';
}

// Web apps installed from a Chromium browser ("Install page as app": YouTube Music, Gmail…) get a window class of their own,
// chrome-<32 letters>-<Profile> (crx_<id> on older builds). → { navegador, iconos } so they can fall back to the browser's icon, or null.
const NAVEGADOR_WEBAPP = Object.freeze({ chrome: { navegador: 'Chrome', iconos: ['google-chrome', 'google-chrome-stable', 'chromium'] }, crx: { navegador: 'Chrome', iconos: ['google-chrome', 'chromium'] },
  chromium: { navegador: 'Chromium', iconos: ['chromium', 'google-chrome'] }, brave: { navegador: 'Brave', iconos: ['brave-browser', 'brave'] }, msedge: { navegador: 'Edge', iconos: ['microsoft-edge', 'microsoft-edge-stable'] },
  vivaldi: { navegador: 'Vivaldi', iconos: ['vivaldi', 'vivaldi-stable'] }, opera: { navegador: 'Opera', iconos: ['opera'] } });
function webApp(clase) {
  const m = /^(chrome|chromium|brave|msedge|vivaldi|opera)-[a-p]{32}(-|$)|^(crx)_[a-p]{32}$/i.exec(String(clase || ''));
  return m ? NAVEGADOR_WEBAPP[(m[1] || m[3]).toLowerCase()] : null;
}

// The icon of an app as a data URL, or null (the page then draws a monogram).
// app.exe (optional): absolute path of the running program (from /proc/<pid>/exe), used when nothing else gives an icon.
function iconoDeApp(app, { dirsDesktop = dirsDesktopPorDefecto(), dirsIconos, dirsPixmaps } = {}) {
  const opc = { ...(dirsIconos ? { dirsIconos } : {}), ...(dirsPixmaps ? { dirsPixmaps } : {}) };
  const candidatos = [];
  if (app.icono) candidatos.push(app.icono);
  const h = buscarDesktop(app, dirsDesktop);
  if (h) candidatos.push(h.d.icon);
  candidatos.push(app.id, ...(app.clases || []), String(app.abrir || '').trim().split(/\s+/)[0]);
  // a web app's own icon is saved as chrome-<id>-Default (the class reaches here lower-cased), else the browser's icon
  for (const c of app.clases || []) { const w = webApp(c); if (!w) continue; candidatos.push(String(c).replace(/-(default|profile_(\d+))$/i, (x, p, n) => (n ? `-Profile_${n}` : '-Default')), ...w.iconos); }
  // Automatic entries take their class from a live window (any program can set it): an absolute / path-like class is never a file to read.
  const sinRutas = (c) => !app.auto && !String(app.id || '').startsWith('auto-') ? true : !(path.isAbsolute(String(c)) || String(c).includes('/') || String(c).includes('..'));
  for (const c of candidatos) {
    if (c && !sinRutas(c)) continue;
    const f = c ? resolverIcono(path.isAbsolute(c) ? c : path.basename(String(c)), opc) : null;
    const u = f && datosUrl(f);
    if (u) return u;
  }
  // Last chance: the icon shipped next to the program (the configured command, or the running process).
  const exes = [!app.auto ? programaDe(app.abrir) : '', app.exe || ''];
  for (const e of exes) { const u = iconoJuntoAlPrograma(e); if (u) return u; }
  return null;
}

module.exports = { webApp, leerDesktop, buscarDesktop, resolverIcono, datosUrl, iconoDeApp, iconoJuntoAlPrograma, programaDe, dirsDesktopPorDefecto, dirsIconosPorDefecto };
