// The page: the security policy (CSP) must allow the importmap, and IPC exposes no commands.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const html = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'index.html'), 'utf8');

test('el hash del importmap en la CSP coincide (si se toca el importmap, hay que actualizarlo)', () => {
  const m = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html);
  const hash = crypto.createHash('sha256').update(m[1]).digest('base64');
  assert.ok(html.includes(`'sha256-${hash}'`), `poné 'sha256-${hash}' en la CSP de renderer/index.html`);
});

test('las rutas del importmap existen', () => {
  const mapa = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(html)[1]).imports;
  for (const r of Object.values(mapa)) assert.ok(fs.existsSync(path.join(__dirname, '..', 'renderer', r)), r);
});

test('el preload no deja mandar un comando para ejecutar', () => {
  const p = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8').replace(/^\s*\/\/.*$/gm, ''); // without comments
  assert.match(p, /pty:crear', \{ agenteId: String\(agenteId\)/);
  // Exception: loop goals ("objetivo") run a shell command the user typed in the loop dialog. It is the ONLY path that executes
  // something chosen in the page, and the main process asks the user to confirm each new command in a native dialog.
  // Second exception: the dock's own-command shortcut. Same rule: main shows a native "Allow / Cancel" dialog with the command first.
  const sinObjetivo = p.split('\n').filter((l) => !/^\s*objetivo: \{ correr:/.test(l) && !/^\s*agregarPropia: \(o\) => ipcRenderer\.invoke\('apps:agregarPropia'/.test(l)).join('\n');
  assert.doesNotMatch(sinObjetivo, /comando|exec|spawn/);
  assert.strictEqual(p.split('\n').filter((l) => /objetivo:correr/.test(l)).length, 1);
  const main = require('./fuente-main').fuenteMain();
  assert.match(main, /apps:agregarPropia[\s\S]{0,600}r\.comando && !PADDOCK_PRUEBA[\s\S]{0,200}showMessageBox/, 'the own-command shortcut asks a native confirmation');
  assert.match(main, /manejar\('objetivo:correr'[\s\S]*?showMessageBox[\s\S]*?correrObjetivo/);
});
