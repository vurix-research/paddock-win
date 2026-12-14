// Source text of the main process for the tests that grep it: main/index.js plus the IPC handlers that live in main/ipc/*.js.
const fs = require('fs');
const path = require('path');
const RAIZ = path.join(__dirname, '..');
function fuenteMain() {
  const dir = path.join(RAIZ, 'main', 'ipc');
  const ipc = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort().map((f) => fs.readFileSync(path.join(dir, f), 'utf8'));
  return [fs.readFileSync(path.join(RAIZ, 'main', 'index.js'), 'utf8'), ...ipc].join('\n');
}
module.exports = { fuenteMain };

// All the renderer styles in link order: renderer/css/*.css (numbered files; the numbers are the cascade order).
function estilosCss() {
  const dir = path.join(RAIZ, 'renderer', 'css');
  return fs.readdirSync(dir).filter((f) => f.endsWith('.css')).sort().map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('');
}
module.exports.estilosCss = estilosCss;
