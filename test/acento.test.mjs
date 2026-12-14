import test from 'node:test';
import assert from 'node:assert/strict';
import { colorSobreAcento, contraste, hexARgb } from '../renderer/js/acento-core.js';

const PRESETS = ['#E5484D', '#D6409F', '#F76B15', '#FFC53D', '#30A46C', '#3E63DD', '#8E4EC6'];

test('accent: text on every preset and on free colors reads at 4.5:1 or better', () => {
  for (const c of [...PRESETS, '#ffffff', '#000000', '#7f7f7f', '#abc', '#00FF00']) {
    const { solido, texto } = colorSobreAcento(c);
    assert.ok(contraste(hexARgb(solido), hexARgb(texto)) >= 4.5, `${c} → ${solido}/${texto}`);
  }
});

test('accent: white stays when it reads, red gets only a little darker, amber gets dark text', () => {
  assert.deepEqual(colorSobreAcento('#3E63DD'), { solido: '#3E63DD', texto: '#FFFFFF' });
  const rojo = colorSobreAcento('#E5484D');
  assert.equal(rojo.texto, '#FFFFFF');
  assert.ok(hexARgb(rojo.solido)[0] >= 0.85 * 0xE5, 'the brand red is not turned brown');
  assert.equal(colorSobreAcento('#FFC53D').texto, '#18181B');
  assert.equal(colorSobreAcento('#FFC53D').solido, '#FFC53D');
});

test('accent: a value that is not a hex color is passed through with white text', () => {
  assert.deepEqual(colorSobreAcento('red'), { solido: 'red', texto: '#FFFFFF' });
  assert.deepEqual(colorSobreAcento(undefined), { solido: undefined, texto: '#FFFFFF' });
});

test('accent as text: reads on the dark and the light surfaces for every preset', async () => {
  const { colorTextoAcento, FONDO_TEXTO } = await import('../renderer/js/acento-core.js');
  for (const c of [...PRESETS, '#ffffff', '#000000']) for (const tema of ['oscuro', 'claro']) {
    const t = colorTextoAcento(c, tema);
    assert.ok(contraste(hexARgb(t), FONDO_TEXTO[tema]) >= 4.5, `${c} ${tema} → ${t}`);
  }
  assert.equal(colorTextoAcento('red'), null);
});
