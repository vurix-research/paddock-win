// "Open note with…": which app opens a note of the second brain. The user picks it in Settings (notasApp, notasComando).
// Pure: returns WHAT to do; index.js does it (shell.openExternal / openPath / showItemInFolder / spawn).
const path = require('path');

const APPS_NOTAS = Object.freeze(['obsidian', 'sistema', 'vscode', 'carpeta', 'comando']);

// "logseq {file}", "code -r {file}", "typora" (the file goes last when there is no {file}). → { exe, args } | null
function partirComando(cmd, archivo) {
  const p = String(cmd || '').trim().split(/\s+/).filter(Boolean);
  if (!p.length || p.length > 12 || p.some((x) => x.includes('\0') || x.length > 300)) return null;
  const conArchivo = p.some((x) => x.includes('{file}'));
  const args = p.slice(1).map((x) => x.split('{file}').join(archivo));
  if (p[0].includes('{file}')) return null;
  return { exe: p[0], args: conArchivo ? args : [...args, archivo] };
}

// → { tipo: 'url', url } | { tipo: 'ruta', ruta } | { tipo: 'mostrar', ruta } | { tipo: 'cmd', exe, args } | { tipo: 'error', error }
function planAbrir(app, comando, abs) {
  if (typeof abs !== 'string' || !path.isAbsolute(abs) || abs.includes('\0')) return { tipo: 'error', error: 'Invalid note path.' };
  switch (APPS_NOTAS.includes(app) ? app : 'obsidian') {
    case 'sistema': return { tipo: 'ruta', ruta: abs };
    case 'carpeta': return { tipo: 'mostrar', ruta: abs };
    case 'vscode': return { tipo: 'url', url: 'vscode://file' + encodeURI(abs.split(path.sep).join('/').replace(/^(?!\/)/, '/')) };
    case 'comando': {
      const c = partirComando(comando, abs);
      return c ? { tipo: 'cmd', ...c } : { tipo: 'error', error: 'Set the command that opens your notes in Settings › Second brain.' };
    }
    default: return { tipo: 'url', url: 'obsidian://open?path=' + encodeURIComponent(abs) };
  }
}

module.exports = { APPS_NOTAS, partirComando, planAbrir };
