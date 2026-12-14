// The apps installed on this computer (their .desktop files) and the changes the user makes to the dock from the dock itself:
// add an installed app, add their own command or a website, remove an icon, move it left or right.
// Everything here is pure except listarInstaladas (it reads folders, given as a parameter so tests use fixtures).
const fs = require('fs');
const path = require('path');
const { dirsDesktopPorDefecto } = require('./iconos-app');
const { limpiarApps, MAX_APPS } = require('./apps');

const MAX_INSTALADAS = 600;
const txt = (v, max) => (typeof v === 'string' ? v.replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const idDe = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

// [Desktop Entry] of a .desktop text → the keys the catalog needs (first value wins; localized keys like Name[es] are ignored).
function leerEntrada(texto) {
  const r = { type: '', name: '', exec: '', icon: '', wmclass: '', nodisplay: false, hidden: false, terminal: false };
  let dentro = false;
  for (const l of String(texto || '').split(/\r?\n/)) {
    const t = l.trim();
    if (t.startsWith('[')) { if (dentro) break; dentro = t === '[Desktop Entry]'; continue; }
    if (!dentro || !t || t.startsWith('#')) continue;
    const i = t.indexOf('='); if (i < 0) continue;
    const k = t.slice(0, i).trim(), v = t.slice(i + 1).trim();
    if (k === 'Type' && !r.type) r.type = v;
    else if (k === 'Name' && !r.name) r.name = v;
    else if (k === 'Exec' && !r.exec) r.exec = v;
    else if (k === 'Icon' && !r.icon) r.icon = v;
    else if (k === 'StartupWMClass' && !r.wmclass) r.wmclass = v;
    else if (k === 'NoDisplay') r.nodisplay = v === 'true';
    else if (k === 'Hidden') r.hidden = v === 'true';
    else if (k === 'Terminal') r.terminal = v === 'true';
  }
  return r;
}

// Exec= → a command the dock can start without a shell (it is split on spaces): field codes (%u, %F…) go, plain quotes around one word go.
// '' when it cannot be run that way (a quoted argument with spaces, shell syntax, a line break).
function limpiarExec(exec) {
  if (/[\r\n\0;&|`$<>]/.test(String(exec || ''))) return '';
  const e = String(exec).replace(/%[fFuUdDnNickvm]/g, ' ').replace(/%%/g, '%').replace(/\s+/g, ' ').trim();
  if (!e || e.length > 300) return '';
  const partes = e.split(' ').map((p) => (/^"[^"\s]*"$|^'[^'\s]*'$/.test(p) ? p.slice(1, -1) : p));
  if (partes.some((p) => /["'\\]/.test(p))) return '';
  return partes.join(' ');
}

// Every app a person would see in a launcher: Type=Application, not hidden, not a terminal program, with a command the dock can run.
// The user's own folder comes first, so its .desktop wins over the system one with the same file name. → [{ id, nombre, clase, abrir, archivo }]
function listarInstaladas(dirs = dirsDesktopPorDefecto()) {
  const vistos = new Set(), r = [];
  for (const dir of dirs) {
    let nombres = []; try { nombres = fs.readdirSync(dir).filter((n) => n.endsWith('.desktop')).sort(); } catch { continue; }
    for (const n of nombres) {
      if (r.length >= MAX_INSTALADAS) break;
      const id = n.slice(0, -8);
      if (vistos.has(id)) continue;
      vistos.add(id);
      let d; try { d = leerEntrada(fs.readFileSync(path.join(dir, n), 'utf8')); } catch { continue; }
      if (d.type !== 'Application' || d.nodisplay || d.hidden || d.terminal || !d.name) continue;
      const abrir = limpiarExec(d.exec); if (!abrir) continue;
      const clase = (d.wmclass || path.basename(abrir.split(' ')[0]) || id).toLowerCase();
      r.push({ id, nombre: txt(d.name, 30), clase, abrir, archivo: path.join(dir, n) });
    }
  }
  return r.sort((a, b) => a.nombre.localeCompare(b.nombre));
}

function idLibre(lista, base) {
  const b = idDe(base) || 'app';
  let id = b; for (let k = 2; lista.some((a) => a.id === id); k++) id = `${b.slice(0, 36)}-${k}`;
  return id;
}
const lleno = (lista) => (lista.length >= MAX_APPS ? { error: `The dock holds ${MAX_APPS} apps at most. Remove one first.` } : null);

// An installed app (from listarInstaladas, never from the page) → added at the end of the dock, or as a board block. → new list | { error }
function agregarInstalada(apps, inst, { bloque = false } = {}) {
  const lista = limpiarApps(apps);
  if (!inst || !inst.abrir) return { error: 'That app is not installed.' };
  const ya = lista.find((a) => a.tipo === 'ventana' && (a.abrir === inst.abrir || (a.clases || []).includes(inst.clase)));
  if (ya) return limpiarApps(lista.map((a) => (a === ya ? { ...a, activa: true, ...(bloque ? { bloque: true } : {}) } : a)));
  const err = lleno(lista); if (err) return err;
  const clases = [...new Set([inst.clase, idDe(inst.id)].filter(Boolean))];
  lista.push({ id: idLibre(lista, inst.id.split('.').pop() || inst.nombre), nombre: inst.nombre, tipo: 'ventana', clases, abrir: inst.abrir, activa: true, ...(bloque ? { bloque: true } : {}) });
  return limpiarApps(lista);
}

// The user's own shortcut: a command (its window is matched by the command's name) or a website (opened in the browser).
// → { lista, comando } (comando: what needs a native confirmation, '' for a website) | { error }
function agregarPropia(apps, { nombre, comando, url } = {}) {
  const lista = limpiarApps(apps);
  const n = txt(nombre, 30);
  if (!n) return { error: 'Give it a name.' };
  const err = lleno(lista); if (err) return err;
  if (url) {
    let u = ''; try { const x = new URL(String(url).trim()); if (x.protocol === 'https:' || x.protocol === 'http:') u = x.href; } catch {}
    if (!u) return { error: 'The website must start with https:// or http://' };
    const id = idLibre(lista, n);
    lista.push({ id, nombre: n, tipo: 'navegador', titulo: n, abrir: u, activa: true });
    const r = limpiarApps(lista); return r.some((a) => a.id === id) ? { lista: r, comando: '' } : { error: 'Could not add that website.' };
  }
  const c = limpiarExec(comando);
  if (!c) return { error: 'Write the command as you would type it (no quotes, pipes or $).' };
  const clase = path.basename(c.split(' ')[0]).toLowerCase();
  lista.push({ id: idLibre(lista, n), nombre: n, tipo: 'ventana', clases: [clase], abrir: c, activa: true });
  return { lista: limpiarApps(lista), comando: c };
}

const quitarApp = (apps, id) => limpiarApps(apps).filter((a) => a.id !== id);
// Undo of a removal: the app goes back to where it was (kept in the main process, never sent by the page). → new list | { error }
function restaurarApp(apps, app, indice) {
  const lista = limpiarApps(apps);
  if (!app || !app.id) return { error: 'Nothing to undo.' };
  if (lista.some((a) => a.id === app.id)) return lista;
  const err = lleno(lista); if (err) return err;
  const i = Math.max(0, Math.min(lista.length, Number(indice) || 0));
  return limpiarApps([...lista.slice(0, i), app, ...lista.slice(i)]);
}
// Move an icon one place left (-1) or right (+1).
function moverApp(apps, id, dir) {
  const l = limpiarApps(apps), i = l.findIndex((a) => a.id === id), j = i + (dir < 0 ? -1 : 1);
  if (i < 0 || j < 0 || j >= l.length) return l;
  [l[i], l[j]] = [l[j], l[i]];
  return l;
}

module.exports = { leerEntrada, limpiarExec, listarInstaladas, agregarInstalada, agregarPropia, quitarApp, restaurarApp, moverApp };
