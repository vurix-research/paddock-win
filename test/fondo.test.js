const test = require('node:test');
const assert = require('node:assert');
const A = require('../main/ajustes');

test('wallpaper setting: only a saved board image name or empty; anything else keeps the default', () => {
  assert.strictEqual(A.DEFECTO.fondo, '');
  assert.strictEqual(A.limpiar({ fondo: 'img-0123456789abcdef.jpg' }).fondo, 'img-0123456789abcdef.jpg');
  assert.strictEqual(A.limpiar({ fondo: '' }).fondo, '');
  for (const malo of ['../../etc/passwd', '/home/x/a.png', 'img-zz.png', 'url(x)', 42, null]) assert.strictEqual(A.limpiar({ fondo: malo }).fondo, '');
});
