// T16: notes like Sticky Notes (task boxes that tick, Ctrl+B that ends, empty marks dropped) and Chromium web-app icons in the dock.
import test from 'node:test';
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { abiertaAntes, alternarTarea, limpiarMarcas } from '../renderer/js/nodos-core.js';
const require = createRequire(import.meta.url);
const { webApp, iconoDeApp } = require('../main/iconos-app.js');

test('alternarTarea ticks and unticks the i-th task only', () => {
  const t = 'Shop\n- [ ] eggs\n- [x] milk\n* [ ] bread\nend';
  assert.strictEqual(alternarTarea(t, 0), 'Shop\n- [x] eggs\n- [x] milk\n* [ ] bread\nend');
  assert.strictEqual(alternarTarea(t, 1), 'Shop\n- [ ] eggs\n- [ ] milk\n* [ ] bread\nend');
  assert.strictEqual(alternarTarea(t, 2), 'Shop\n- [ ] eggs\n- [x] milk\n* [x] bread\nend');
  assert.strictEqual(alternarTarea(t, 3), null);
  assert.strictEqual(alternarTarea('', 0), null);
});

test('abiertaAntes counts the marks of a line', () => {
  assert.strictEqual(abiertaAntes('Buy **milk', '**'), true);
  assert.strictEqual(abiertaAntes('Buy **milk** and', '**'), false);
  assert.strictEqual(abiertaAntes('plain', '**'), false);
  assert.strictEqual(abiertaAntes('~~gone', '~~'), true);
});

test('limpiarMarcas drops empty bold / strike pairs and keeps real ones', () => {
  assert.strictEqual(limpiarMarcas('a **** b'), 'a  b');
  assert.strictEqual(limpiarMarcas('x~~~~'), 'x');
  assert.strictEqual(limpiarMarcas('**ok** and *it*'), '**ok** and *it*');
  assert.strictEqual(limpiarMarcas('*****'), '*****');   // a longer run is the user's own text
});

test('webApp recognizes Chromium web-app window classes', () => {
  assert.strictEqual(webApp('chrome-cinhimbnkkaeohfgghhklpknlkffjgod-Default').navegador, 'Chrome');
  assert.strictEqual(webApp('chrome-cinhimbnkkaeohfgghhklpknlkffjgod-profile_2').navegador, 'Chrome');
  assert.strictEqual(webApp('crx_cinhimbnkkaeohfgghhklpknlkffjgod').navegador, 'Chrome');
  assert.strictEqual(webApp('brave-cinhimbnkkaeohfgghhklpknlkffjgod-Default').navegador, 'Brave');
  assert.strictEqual(webApp('msedge-cinhimbnkkaeohfgghhklpknlkffjgod-Default').navegador, 'Edge');
  assert.strictEqual(webApp('google-chrome'), null);
  assert.strictEqual(webApp('chrome-short-Default'), null);
});

test('a Chrome web app without its own icon falls back to the browser icon; its own icon wins when it has one', async () => {
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'webapp-'));
  const png = (f) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from('89504e470d0a1a0a', 'hex')); };
  png(path.join(raiz, 'icons/hicolor/128x128/apps/google-chrome.png'));
  const opc = { dirsDesktop: [path.join(raiz, 'apps')], dirsIconos: [path.join(raiz, 'icons')], dirsPixmaps: [] };
  const app = { id: 'auto-chrome-x', auto: true, clases: ['chrome-cinhimbnkkaeohfgghhklpknlkffjgod-default'] };
  const browser = iconoDeApp(app, opc);
  assert.ok(browser && browser.startsWith('data:image/png'));
  fs.writeFileSync(path.join(raiz, 'icons/hicolor/128x128/apps/chrome-cinhimbnkkaeohfgghhklpknlkffjgod-Default.png'), Buffer.from('89504e470d0a1a0a00', 'hex'));
  const propio = iconoDeApp(app, opc);
  assert.ok(propio && propio !== browser, 'the web app own icon (case of the profile restored) wins');
  assert.strictEqual(iconoDeApp({ id: 'auto-x', auto: true, clases: ['some-app'] }, opc), null);
  fs.rmSync(raiz, { recursive: true, force: true });
});
