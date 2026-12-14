// Prompt queue engine: grace period, echo of Ready after a send, blocking by other senders, pause, reorder, rejection, restore.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearFilas, MAX_ITEMS } from '../renderer/js/filas-core.js';

const D = { tipo: 'consola', id: 1 };
function montar(extra = {}) {
  let t = 1_000_000;
  const est = { estado: 'listo', ocupada: false, respuesta: 'enviada', enviados: [] };
  const eventos = [];
  const f = crearFilas({
    io: { estado: () => est.estado, ocupada: () => est.ocupada, enviar: (d, x) => { est.enviados.push(x); return est.respuesta; } },
    ahora: () => t, alEvento: (e) => eventos.push(e), ...extra,
  });
  return { f, est, eventos, avanzar: (ms) => { t += ms; } };
}

test('waits for the grace period of Ready before sending, then sends the head only', () => {
  const { f, est, avanzar } = montar();
  f.agregar(D, 'one'); f.agregar(D, 'two');
  f.tick(); assert.deepEqual(est.enviados, []);
  avanzar(2000); f.tick(); assert.deepEqual(est.enviados, []);
  avanzar(600); f.tick(); assert.deepEqual(est.enviados, ['one']);
  avanzar(5000); f.tick(); assert.deepEqual(est.enviados, ['one']);   // the echo Ready: no second send
  assert.equal(f.cantidad(D), 1);
});

test('after a send the next goes only once the agent was seen working', () => {
  const { f, est, avanzar } = montar();
  f.agregar(D, 'one'); f.agregar(D, 'two');
  f.tick(); avanzar(3000); f.tick();
  est.estado = 'trabajando'; avanzar(1000); f.tick();
  est.estado = 'listo'; avanzar(100); f.tick(); avanzar(3000); f.tick();
  assert.deepEqual(est.enviados, ['one', 'two']);
});

test('echo rule: without seeing working, the next waits ecoMs', () => {
  const { f, est, avanzar } = montar({ ecoMs: 60000 });
  f.agregar(D, 'one'); f.agregar(D, 'two');
  f.tick(); avanzar(3000); f.tick();
  avanzar(10000); f.tick(); assert.deepEqual(est.enviados, ['one']);
  avanzar(60000); f.tick(); assert.deepEqual(est.enviados, ['one', 'two']);
});

test('never sends while the state is not Ready, nor to agents that need you, failed or stopped', () => {
  const { f, est, avanzar } = montar();
  f.agregar(D, 'one');
  for (const e of ['trabajando', 'necesita', 'error', 'detenida', 'pausada', null]) { est.estado = e; avanzar(10000); f.tick(); }
  assert.deepEqual(est.enviados, []);
  assert.equal(f.enviarYa(D), null);   // send-now refuses too
  est.estado = 'listo'; f.tick(); avanzar(3000); f.tick();
  assert.deepEqual(est.enviados, ['one']);
});

test('a busy target (cola.js queue, frozen console, active laps) blocks the send', () => {
  const { f, est, avanzar } = montar();
  f.agregar(D, 'one');
  est.ocupada = true; f.tick(); avanzar(10000); f.tick();
  assert.deepEqual(est.enviados, []);
  est.ocupada = false; f.tick(); assert.deepEqual(est.enviados, ['one']);
});

test('a paused queue does not send; resuming restarts the grace period', () => {
  const { f, est, avanzar } = montar();
  f.agregar(D, 'one'); f.pausar(D, true);
  f.tick(); avanzar(10000); f.tick();
  assert.deepEqual(est.enviados, []);
  f.pausar(D, false); f.tick(); assert.deepEqual(est.enviados, []);
  avanzar(2600); f.tick(); assert.deepEqual(est.enviados, ['one']);
});

test('send now skips the grace and delivers the head', () => {
  const { f, est } = montar();
  f.agregar(D, 'one'); f.agregar(D, 'two');
  assert.equal(f.enviarYa(D), 'enviada');
  assert.deepEqual(est.enviados, ['one']);
  assert.equal(f.cantidad(D), 1);
});

test('reorder and remove by item id; empty queues disappear', () => {
  const { f } = montar();
  const a = f.agregar(D, 'a'), b = f.agregar(D, 'b'), c = f.agregar(D, 'c');
  assert.equal(f.mover(c.id, -1), true);
  assert.deepEqual(f.de(D).items.map((i) => i.texto), ['a', 'c', 'b']);
  assert.equal(f.mover(a.id, -1), false);   // already first
  assert.equal(f.mover(b.id, 1), false);    // already last
  f.quitar(c.id); f.quitar(a.id); f.quitar(b.id);
  assert.equal(f.de(D), null); assert.deepEqual(f.serializar(), []);
});

test('a rejected send pauses the queue and keeps the item', () => {
  const { f, est, eventos, avanzar } = montar();
  est.respuesta = 'rechazada';
  f.agregar(D, 'one');
  f.tick(); avanzar(3000); f.tick();
  const q = f.de(D);
  assert.equal(q.pausada, true); assert.equal(q.items.length, 1); assert.equal(q.motivo, 'rechazada');
  assert.equal(eventos.at(-1).tipo, 'rechazada');
  avanzar(100000); f.tick(); assert.equal(est.enviados.length, 1);
});

test("'en cola' answers count as delivered", () => {
  const { f, est, avanzar } = montar();
  est.respuesta = 'en cola'; f.agregar(D, 'one');
  f.tick(); avanzar(3000); f.tick();
  assert.equal(f.cantidad(D), 0);
});

test('limits and validation', () => {
  const { f } = montar();
  assert.throws(() => f.agregar(D, '   '));
  assert.throws(() => f.agregar(D, 'x'.repeat(4001)));
  for (let i = 0; i < MAX_ITEMS; i++) f.agregar(D, 'p' + i);
  assert.throws(() => f.agregar(D, 'one more'));
});

test('serialize / restore: comes back paused with the same items; olvidar drops a target', () => {
  const { f, avanzar, est } = montar();
  const E = { tipo: 'externa', id: 'abc-1' };
  f.agregar(D, 'one'); f.agregar(E, 'two');
  const datos = JSON.parse(JSON.stringify(f.serializar()));
  const g = montar();
  g.f.restaurar(datos);
  assert.equal(g.f.lista().length, 2);
  assert.ok(g.f.lista().every((q) => q.pausada));
  g.f.tick(); g.avanzar(100000); g.f.tick();
  assert.deepEqual(g.est.enviados, []);
  const nuevo = g.f.agregar(D, 'three');
  assert.ok(nuevo.id > Math.max(...datos.flatMap((q) => q.items.map((i) => i.id))));
  g.f.olvidar(E);
  assert.deepEqual(g.f.lista().map((q) => q.destino.id), [1]);
  void f; void avanzar; void est;
});

test('fallo: a failed asynchronous delivery puts the prompt back first and pauses', () => {
  const { f } = montar();
  f.agregar(D, 'two');
  f.fallo(D, 'one');
  const q = f.de(D);
  assert.deepEqual(q.items.map((i) => i.texto), ['one', 'two']);
  assert.equal(q.pausada, true);
});
