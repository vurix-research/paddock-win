// T8 · pure logic of the page: nearest console in a direction, the shared "needs you" cycle, labels, and the shortcut texts.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { vecinaEn } from '../renderer/js/geometria.js';
import { etiquetaEstado, candidatasExternas, siguienteNecesita, nuevasQueNecesitan, ORDEN_EXTERNAS } from '../renderer/js/externas-core.js';
import { S } from '../renderer/js/strings.js';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const caja = (x, y, w = 600, h = 372) => ({ x, y, w, h });
const it = (id, x, y, w, h) => ({ id, caja: caja(x, y, w, h) });

test('vecinaEn: the nearest console in each direction; nothing that way = null', () => {
  //   A(0,0)  B(700,0)  C(1400,0)
  //   D(0,500)          E(1400,500)
  const A = it('A', 0, 0), B = it('B', 700, 0), C = it('C', 1400, 0), D = it('D', 0, 500), E = it('E', 1400, 500);
  const todas = [A, B, C, D, E], sin = (x) => todas.filter((y) => y !== x);
  assert.strictEqual(vecinaEn(A.caja, sin(A), 'der').id, 'B');
  assert.strictEqual(vecinaEn(B.caja, sin(B), 'der').id, 'C');
  assert.strictEqual(vecinaEn(C.caja, sin(C), 'izq').id, 'B');
  assert.strictEqual(vecinaEn(A.caja, sin(A), 'abajo').id, 'D');
  assert.strictEqual(vecinaEn(D.caja, sin(D), 'arriba').id, 'A');
  assert.strictEqual(vecinaEn(C.caja, sin(C), 'abajo').id, 'E');
  assert.strictEqual(vecinaEn(A.caja, sin(A), 'izq'), null);
  assert.strictEqual(vecinaEn(A.caja, sin(A), 'arriba'), null);
  assert.strictEqual(vecinaEn(A.caja, [], 'der'), null);
  // from D going right the one on its own row (E, far) beats the one that is diagonal (B, closer)
  assert.strictEqual(vecinaEn(D.caja, sin(D), 'der').id, 'E');
});

test('vecinaEn: prefers the one that lines up over a closer one that is off to the side', () => {
  const yo = caja(0, 0), alineada = it('alineada', 900, 10), torcida = it('torcida', 700, 420);
  assert.strictEqual(vecinaEn(yo, [torcida, alineada], 'der').id, 'alineada');
  assert.strictEqual(vecinaEn(caja(0, 0, 100, 100), [it('x', 0, 0, 100, 100)], 'der'), null, 'same place is not a neighbour');
});

const ext = (n, estado, extra = {}) => ({ n, id: 's' + n, nombre: 'p' + n, estado, necesita: estado === 'necesita' ? 'permiso' : null, ...extra });

test('labels: Working / Ready / Needs you · permission|question', () => {
  assert.strictEqual(etiquetaEstado(ext(1, 'trabajando')), 'Working');
  assert.strictEqual(etiquetaEstado(ext(1, 'listo')), 'Ready');
  assert.strictEqual(etiquetaEstado(ext(1, 'necesita')), 'Needs you · permission');
  assert.strictEqual(etiquetaEstado(ext(1, 'necesita', { necesita: 'pregunta' })), 'Needs you · question');
});

test('the N cycle goes over Paddock consoles first, then outside sessions, one at a time, and wraps', () => {
  const cands = [{ tipo: 'consola', id: 3, orden: 3 }, { tipo: 'consola', id: 7, orden: 7 }, ...candidatasExternas([ext(1, 'listo'), ext(2, 'necesita'), ext(3, 'necesita')])];
  assert.deepStrictEqual(cands.map((c) => c.orden), [3, 7, ORDEN_EXTERNAS + 2, ORDEN_EXTERNAS + 3]);
  let ultimo = 0; const vistos = [];
  for (let i = 0; i < 5; i++) { const c = siguienteNecesita(cands, ultimo); vistos.push(`${c.tipo}:${c.id}`); ultimo = c.orden; }
  assert.deepStrictEqual(vistos, ['consola:3', 'consola:7', 'externa:s2', 'externa:s3', 'consola:3']);
  assert.strictEqual(siguienteNecesita([], 5), null);
  // the one visited stopped needing you: the cycle goes on from its place, not from the start
  assert.strictEqual(siguienteNecesita([{ tipo: 'consola', id: 3, orden: 3 }, { tipo: 'consola', id: 9, orden: 9 }], 7).id, 9);
});

test('notices only for sessions that START needing you (never on the first list)', () => {
  const antes = [ext(1, 'trabajando'), ext(2, 'necesita')], ahora = [ext(1, 'necesita'), ext(2, 'necesita'), ext(3, 'necesita'), ext(4, 'listo')];
  assert.deepStrictEqual(nuevasQueNecesitan(antes, ahora).map((x) => x.n), [1, 3]);
  assert.deepStrictEqual(nuevasQueNecesitan(null, ahora), []);
});

test('the shortcut sheet and the README list the T8 keys; Ctrl+Shift+K is no longer the order bar', () => {
  const hoja = JSON.stringify(S.ayuda.grupos);
  const readme = fs.readFileSync(path.join(RAIZ, 'docs/guide.md'), 'utf8');
  for (const k of ['Ctrl Shift F', 'Ctrl Shift T', 'Ctrl Shift H J K L', 'Ctrl Shift 1…9', 'Ctrl Shift O', 'paddock jump', 'paddock back']) {
    assert.ok(hoja.includes(k), `help sheet mentions ${k}`);
    assert.ok(readme.includes(k) || readme.includes(k.replace(/ /g, ' ')), `README mentions ${k}`);
  }
  assert.ok(!/Ctrl Shift W \/ K/.test(hoja));
  assert.ok(S.ayuda.grupos.some(([t]) => t === 'Outside sessions'));
});

test('the terminal lets the app keep every Ctrl+Shift chord of T8 (so none of them reaches the program)', () => {
  const t = fs.readFileSync(path.join(RAIZ, 'renderer/js/terminal.js'), 'utf8');
  for (const k of ["k === 'h'", "k === 'j'", "k === 'l'", 'Arrow(Left|Right|Up|Down)', 'tomaEnTerminal(e, vigente())']) assert.ok(t.includes(k), k);
});
