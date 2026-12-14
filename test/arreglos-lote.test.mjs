// Fixes batch: queued one-key answers, idle loops resumed while Ready, token dedup (streaming + shared across files).
import test from 'node:test';
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { crearCola, entregables } from '../renderer/js/cola.js';
import { crearMotor } from '../renderer/js/loops-core.js';
const require = createRequire(import.meta.url);
const TK = require('../main/tokens.js');

test('cola: a queued key is delivered only while the console still needs you, never as a prompt', () => {
  const c = crearCola();
  c.encolar('1', 'tecla'); c.encolar('hola');
  assert.deepStrictEqual(c.pendientes(), ['1', 'hola']);
  const items = c.vaciarItems();
  assert.deepStrictEqual(entregables(items, 'listo'), [{ texto: 'hola', tipo: 'texto' }]);
  assert.deepStrictEqual(entregables(items, 'trabajando').map((x) => x.texto), ['hola']);
  assert.deepStrictEqual(entregables(items, 'necesita').map((x) => x.texto), ['1', 'hola']);
  c.encolar('y', 'tecla'); assert.deepStrictEqual(c.vaciar(), ['y']);
});

function banco(estado = 'listo') {
  const b = { t: 1e6, estado, enviadas: [], objetivos: [] };
  b.motor = crearMotor({ io: { estado: () => b.estado, enviar: (id, t) => { b.enviadas.push(t); return 'enviada'; }, objetivo: async (id, cmd) => { b.objetivos.push(cmd); return b.codigo ?? 1; } }, ahora: () => b.t });
  return b;
}
const datosLoop = (extra = {}) => ({ consola: 1, instruccion: 'go', disparador: { tipo: 'idle' }, tope: 5, ...extra });

test('loops: an idle loop resumed (or restored) while the console is Ready fires', () => {
  const b = banco('listo');
  const l = b.motor.crear(datosLoop());
  b.motor.pausar(l.id);
  b.t += 10000;
  assert.strictEqual(b.motor.reanudar(l.id), true);
  assert.strictEqual(b.enviadas.length, 1);
  // restored from tablero.json (always paused) then resumed
  const c = banco('listo');
  c.motor.restaurar([{ id: 7, consola: 1, instruccion: 'go', disparador: { tipo: 'idle' }, tope: 5, objetivo: '', maxHora: 20, vueltas: 0 }]);
  c.motor.reanudar(7); assert.strictEqual(c.enviadas.length, 1);
  // not Ready: waits for the change to Ready
  const d = banco('trabajando'); const x = d.motor.crear(datosLoop()); d.motor.pausar(x.id); d.motor.reanudar(x.id);
  assert.strictEqual(d.enviadas.length, 0);
});

test('loops: pause + resume while the goal check runs does not double-fire', async () => {
  const b = banco('trabajando');
  const l = b.motor.crear(datosLoop({ objetivo: 'npm test' }));
  b.estado = 'listo'; b.motor.alEstado(1, 'listo');          // round 1 sent
  assert.strictEqual(b.enviadas.length, 1);
  b.t += 10000; b.motor.alEstado(1, 'trabajando'); b.motor.alEstado(1, 'listo');   // round ends → goal check in flight
  assert.strictEqual(l.fase, 'objetivo');
  b.motor.pausar(l.id); b.t += 10000; b.motor.reanudar(l.id);   // Ready → fires from resume
  const antes = b.enviadas.length;
  await new Promise((r) => setTimeout(r, 5));                 // stale goal answer arrives: must be ignored
  assert.strictEqual(b.enviadas.length, antes);
});

const linea = (id, out, extra = {}) => JSON.stringify({ timestamp: '2026-12-10T12:00:00Z', requestId: 'r1', message: { id, model: 'claude-sonnet-5-5', usage: { input_tokens: 100, output_tokens: out, ...extra } } });
const total = (d) => Object.values(d.dias).flatMap((m) => Object.values(m));

test('tokens: a streamed message counts once, with its largest (final) usage', () => {
  const d = { cwd: '', dias: {} }, v = new Map();
  for (const o of [5, 50, 400]) TK.sumarLinea(d, linea('m1', o), v);
  TK.sumarLinea(d, linea('m2', 7), v);
  assert.deepStrictEqual(total(d), [[200, 407, 0, 0]]);
  // a later, smaller repeat never lowers it
  TK.sumarLinea(d, linea('m1', 10), v);
  assert.deepStrictEqual(total(d), [[200, 407, 0, 0]]);
});

test('tokens: history copied into a resumed session (another file, same scan) is not counted twice', () => {
  const v = new Map(), a = { cwd: '', dias: {} }, b = { cwd: '', dias: {} };
  TK.sumarLinea(a, linea('m1', 300), v);
  TK.sumarLinea(b, linea('m1', 300), v); TK.sumarLinea(b, linea('m9', 20), v);
  assert.deepStrictEqual(total(a), [[100, 300, 0, 0]]);
  assert.deepStrictEqual(total(b), [[100, 20, 0, 0]]);
});
