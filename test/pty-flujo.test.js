// Backpressure: a console that floods the page is paused until the page has drawn most of it, and never stays frozen.
const test = require('node:test');
const assert = require('node:assert');
const { crearGestor } = require('../main/pty');

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

test('a flooding console is paused above ALTO and resumed under BAJO once the page draws', async () => {
  let recibido = 0;
  const g = crearGestor({ enviar: (canal, id, d) => { if (canal === 'pty:datos') recibido += d.length; }, nombreApp: 'test' });
  const { id } = g.crear({ archivo: '/bin/sh', args: ['-c', 'yes 0123456789abcdef0123456789abcdef | head -c 20000000'], cwd: '/', cols: 80, rows: 24, env: process.env });
  for (let i = 0; i < 100 && !g.flujo(id).pausada; i++) await esperar(20);
  const f = g.flujo(id);
  assert.ok(f.pausada, 'paused while nobody draws');
  assert.ok(f.sinDibujar > g.ALTO && f.sinDibujar < g.ALTO + 2 * 1024 * 1024, 'stops not long after the limit: ' + f.sinDibujar);
  await esperar(300);
  const quieto = recibido; await esperar(300);
  assert.ok(recibido - quieto < 300 * 1024, 'hardly anything more arrives while paused');
  g.dibujado(id, f.sinDibujar);                 // the page catches up
  assert.strictEqual(g.flujo(id).pausada, false, 'resumed after the page drew');
  await esperar(200);
  assert.ok(recibido > quieto, 'data flows again');
  g.cerrar(id); await esperar(100);
});

test('a page that never answers does not freeze the console forever', { timeout: 15000 }, async () => {
  const g = crearGestor({ enviar: () => {}, nombreApp: 'test' });
  const { id } = g.crear({ archivo: '/bin/sh', args: ['-c', 'yes 0123456789abcdef | head -c 3000000'], cwd: '/', cols: 80, rows: 24, env: process.env });
  for (let i = 0; i < 100 && !g.flujo(id).pausada; i++) await esperar(20);
  assert.ok(g.flujo(id).pausada);
  await esperar(5600);
  const f = g.flujo(id);
  assert.ok(!f || f.pausas >= 2, 'resumed by the watchdog (then paused again by the next flood)');
  g.cerrar(id); await esperar(100);
});

test('acks for unknown consoles or bad sizes are ignored', () => {
  const g = crearGestor({ enviar: () => {}, nombreApp: 'test' });
  assert.doesNotThrow(() => { g.dibujado(999, 10); g.dibujado(999, -1); });
  assert.strictEqual(g.flujo(999), null);
});
