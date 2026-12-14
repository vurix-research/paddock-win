// Dock › right-click › "Show on the board": configured apps get their flag, apps the dock found by themselves become configured ones
// (opened again with their own process command line). Shift+T is a plain shell, and a shell opens outside with no paddock-run.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const AP = require('../main/apps');
const { viejas } = require('./fixtures/apps-viejas');
const AF = require('../main/abrir-fuera');

test('marcarBloque: a configured window app gets bloque on/off; a process app is refused', () => {
  const apps = AP.limpiarApps(viejas());
  let r = AP.marcarBloque(apps, 'spotify', true);
  assert.ok(Array.isArray(r)); assert.strictEqual(r.find((a) => a.id === 'spotify').bloque, true);
  r = AP.marcarBloque(r, 'spotify', false);
  assert.strictEqual(r.find((a) => a.id === 'spotify').bloque, false);
  assert.match(AP.marcarBloque(apps, 'topbar', true).error, /window/);
  assert.strictEqual(apps.find((a) => a.id === 'spotify').bloque, undefined, 'the input list is not changed');
});

test('marcarBloque: an auto app becomes a configured block app with its process command line, and survives the settings cleanup', () => {
  const proc = fs.mkdtempSync(path.join(os.tmpdir(), 'proc-'));
  fs.mkdirSync(path.join(proc, '4321'));
  fs.writeFileSync(path.join(proc, '4321', 'cmdline'), 'python3\0/opt/u/bin/voice-app\0--background\0');
  assert.strictEqual(AP.comandoDeProceso(4321, proc), 'python3 /opt/u/bin/voice-app --background');
  fs.writeFileSync(path.join(proc, '4321', 'cmdline'), 'app\0my file\0');
  assert.strictEqual(AP.comandoDeProceso(4321, proc), '', 'an argument with a space cannot be split back');
  const auto = [{ id: 'auto-org-example-voice', nombre: 'Voice Agent', tipo: 'ventana', auto: true, clase: 'org.example.voice', pid: 4321 }];
  const r = AP.marcarBloque(viejas(), 'auto-org-example-voice', true, auto, () => 'python3 /x/voice-app --background');
  const a = r.find((x) => x.clases && x.clases.includes('org.example.voice'));
  assert.deepStrictEqual({ id: a.id, nombre: a.nombre, abrir: a.abrir, bloque: a.bloque }, { id: 'org-example-voice', nombre: 'Voice Agent', abrir: 'python3 /x/voice-app --background', bloque: true });
  const limpio = AP.limpiarApps(r).find((x) => x.id === 'org-example-voice');
  assert.strictEqual(limpio.bloque, true);
  // it becomes a board block while its window is open
  const b = AP.armarBloques(limpio ? [limpio] : [], [{ address: '0xabc', class: 'org.example.voice', initialClass: 'org.example.voice', title: 'Voice', pid: 4321, workspace: { id: 8, name: '8' }, mapped: true }]);
  assert.strictEqual(b.length, 1); assert.strictEqual(b[0].nombre, 'Voice Agent');
  assert.match(AP.marcarBloque(viejas(), 'auto-gone', true, auto).error, /not open/);
});

test('Shift+T is "new shell"; a shell opens outside with no paddock-run in front of it', async () => {
  const { resolver } = await import('../renderer/js/teclas-tablero.js');
  const ctx = { dialogo: false, enTerminal: false, escribiendo: false };
  assert.deepStrictEqual(resolver({ key: 'T', shiftKey: true }, ctx), { accion: 'shell' });
  assert.deepStrictEqual(resolver({ key: 't' }, ctx), { accion: 'panelTerminal' });
  assert.deepStrictEqual(resolver({ key: 'a' }, ctx), { accion: 'panelAgente' });
  const linea = AF.lineaComando({ terminal: 'alacritty', exeTerminal: '/usr/bin/alacritty', carpeta: '/srv/u', paddockRun: null, comando: '/usr/bin/fish', args: ['-l'] });
  assert.strictEqual(linea, "'/usr/bin/alacritty' '--working-directory' '/srv/u' '-e' '/usr/bin/fish' '-l'");
});
