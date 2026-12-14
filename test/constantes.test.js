// The app name, in one place (main/constantes.js).
const test = require('node:test');
const assert = require('node:assert');
const C = require('../main/constantes');

test('names: the technical name gives the data folder and window class, the visible name is for people', () => {
  assert.strictEqual(C.NOMBRE_APP, 'paddock-terminal-dashboard');
  assert.strictEqual(C.NOMBRE_VISIBLE, 'Paddock-Terminal-Dashboard');
  assert.strictEqual(C.ID_APP, 'site.vurix.paddock-terminal-dashboard');
});
