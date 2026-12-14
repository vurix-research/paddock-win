// T4 · pure logic: loops engine, handoff, paddock command rules (permissions), cables and order text.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { createRequire } from 'node:module';
import { crearMotor, validarLoop, estimarPorHora, textoDisparador, limpiarAnsi, TOPE_DEFECTO, TOPE_MAX } from '../renderer/js/loops-core.js';
import { ejecutarTraspaso, decidirTraspaso, instruccionTraspaso, ordenDeTraspaso } from '../renderer/js/traspaso-core.js';
import { crearApi, ultimasLineas } from '../renderer/js/paddock-api.js';
import { cableEntre } from '../renderer/js/geometria.js';
import { prepararOrden } from '../renderer/js/cola.js';
import { S } from '../renderer/js/strings.js';
const require = createRequire(import.meta.url);

// ======================= loops =======================
// A fake board: consoles with a state; `enviar` records the orders. The clock is ours.
function banco({ estados = { 1: 'listo' }, objetivo = async () => 1, opts = {} } = {}) {
  const b = { t: 1_000_000, estados: { ...estados }, enviadas: [], eventos: [], cambios: 0, objetivos: [] };
  b.motor = crearMotor({
    io: {
      estado: (id) => (id in b.estados ? b.estados[id] : null),
      enviar: (id, txt) => { if (b.estados[id] === 'detenida') return 'rechazada'; b.enviadas.push([id, txt]); return 'enviada'; },
      objetivo: async (id, cmd) => { b.objetivos.push(cmd); return objetivo(id, cmd); },
    },
    ahora: () => b.t, alCambiar: () => b.cambios++, alEvento: (e) => b.eventos.push(e.tipo + (e.motivo ? ':' + e.motivo : '')), ...opts,
  });
  b.avanzar = (ms) => { b.t += ms; b.motor.tick(); };
  b.estado = (id, e) => { b.estados[id] = e; b.motor.alEstado(id, e); };
  // a full agent round: starts working, then goes back to Ready
  b.ronda = (id = 1, ms = 3000) => { b.estado(id, 'trabajando'); b.t += ms; b.estado(id, 'listo'); };
  return b;
}
const datos = (x = {}) => ({ consola: 1, instruccion: 'run the tests', disparador: { tipo: 'cada', minutos: 10 }, ...x });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

test('loops: validation (cap required: default 5, max 50; trigger rules; regex)', () => {
  assert.strictEqual(TOPE_DEFECTO, 5); assert.strictEqual(TOPE_MAX, 50);
  const ok = validarLoop(datos());
  assert.ok(ok.ok); assert.strictEqual(ok.loop.tope, 5); assert.strictEqual(ok.loop.maxHora, 20);
  assert.ok(validarLoop(datos({ tope: 50 })).ok);
  assert.ok(validarLoop(datos({ tope: 51 })).errores.tope);
  assert.ok(validarLoop(datos({ tope: 0 })).errores.tope);
  assert.ok(validarLoop(datos({ tope: 2.5 })).errores.tope);
  assert.ok(validarLoop(datos({ tope: 'abc' })).errores.tope);
  assert.ok(validarLoop(datos({ instruccion: '  ' })).errores.instruccion);
  assert.ok(validarLoop(datos({ disparador: { tipo: 'cada', minutos: 0 } })).errores.minutos);
  assert.ok(validarLoop(datos({ disparador: { tipo: 'cada', minutos: 1441 } })).errores.minutos);
  assert.ok(validarLoop(datos({ disparador: { tipo: 'salida', patron: 'x' } })).errores.patron);
  assert.ok(validarLoop(datos({ disparador: { tipo: 'salida', patron: '(', regex: true } })).errores.patron);
  assert.ok(validarLoop(datos({ disparador: { tipo: 'salida', patron: 'fail(ed)?', regex: true } })).ok);
  assert.ok(validarLoop(datos({ disparador: { tipo: 'idle' } })).ok);
  assert.strictEqual(estimarPorHora({ disparador: { tipo: 'cada', minutos: 5 } }), 12);
  assert.strictEqual(estimarPorHora({ disparador: { tipo: 'idle' } }), null);
  assert.strictEqual(textoDisparador({ disparador: { tipo: 'cada', minutos: 120 } }), 'Every 2 h');
  assert.strictEqual(textoDisparador({ disparador: { tipo: 'salida', patron: 'FAIL', regex: false } }), 'When output contains "FAIL"');
  const b = banco();
  assert.throws(() => b.motor.crear(datos({ tope: 99 })), /round cap is required/);
});

test('loops · every N minutes: fires on schedule, counts rounds and stops at the cap', () => {
  const b = banco();
  const l = b.motor.crear(datos({ tope: 3 }));
  b.avanzar(9 * 60000); assert.strictEqual(b.enviadas.length, 0);
  b.avanzar(61000); assert.strictEqual(b.enviadas.length, 1); assert.strictEqual(l.vueltas, 1);
  assert.deepStrictEqual(b.enviadas[0], [1, 'run the tests']);
  b.avanzar(11 * 60000); assert.strictEqual(b.enviadas.length, 1, 'does not pile up while the round is not finished');
  b.ronda(); assert.strictEqual(l.fase, 'espera');
  b.avanzar(11 * 60000); assert.strictEqual(l.vueltas, 2);
  b.ronda();
  b.avanzar(11 * 60000); assert.strictEqual(l.vueltas, 3);
  b.ronda();
  assert.strictEqual(l.estado, 'terminado'); assert.strictEqual(l.motivo, 'tope');
  assert.deepStrictEqual(b.eventos, ['tope']);
  b.avanzar(60 * 60000); assert.strictEqual(b.enviadas.length, 3, 'a finished loop never sends again');
});

test('loops · every N minutes: waits while the console is busy or needs you, then sends', () => {
  const b = banco({ estados: { 1: 'trabajando' } });
  const l = b.motor.crear(datos({ disparador: { tipo: 'cada', minutos: 1 } }));
  b.avanzar(61000); assert.strictEqual(b.enviadas.length, 0); assert.ok(l.pendiente);
  b.estados[1] = 'necesita'; b.avanzar(30000); assert.strictEqual(b.enviadas.length, 0);
  b.estado(1, 'listo'); assert.strictEqual(b.enviadas.length, 1);
});

test('loops · on idle: fires each time the console becomes Ready, never on repeated Ready, and honours the cap', () => {
  const b = banco({ estados: { 1: 'trabajando' } });
  const l = b.motor.crear(datos({ disparador: { tipo: 'idle' }, tope: 2 }));
  b.estado(1, 'listo'); assert.strictEqual(l.vueltas, 1);
  b.ronda(); assert.strictEqual(l.vueltas, 2, 'the Ready that ends a round starts the next one');
  b.ronda(); assert.strictEqual(l.estado, 'terminado'); assert.strictEqual(l.motivo, 'tope'); assert.strictEqual(b.enviadas.length, 2);
  // no trigger at creation when the console is already Ready
  const c = banco();
  const l2 = c.motor.crear(datos({ disparador: { tipo: 'idle' } }));
  c.avanzar(120000); assert.strictEqual(c.enviadas.length, 0);
  const l3 = banco(); const x = l3.motor.crear(datos({ disparador: { tipo: 'idle' }, arrancarYa: true })); assert.strictEqual(x.vueltas, 1, '"run the first round now"');
});

test('loops · output trigger: text (case only with capitals) and regex, across chunks, ignoring ANSI and its own echo', () => {
  const b = banco();
  const l = b.motor.crear(datos({ disparador: { tipo: 'salida', patron: 'build failed' }, instruccion: 'fix the build FAILED please' }));
  b.motor.alDatos(1, 'compiling…\n'); assert.strictEqual(b.enviadas.length, 0);
  b.motor.alDatos(1, '\x1b[31mBuild fa'); b.motor.alDatos(1, 'iled\x1b[0m\n');
  assert.strictEqual(b.enviadas.length, 1, 'lower-case pattern ignores case and ANSI, and matches across chunks');
  b.motor.alDatos(1, 'fix the build FAILED please'); assert.strictEqual(b.enviadas.length, 1, 'the echo of its own order does not count');
  b.ronda(); b.t += 2000;
  b.motor.alDatos(1, 'nothing here'); assert.strictEqual(b.enviadas.length, 1);
  const c = banco(); c.motor.crear(datos({ disparador: { tipo: 'salida', patron: 'FAIL' } }));
  c.motor.alDatos(1, 'fail'); assert.strictEqual(c.enviadas.length, 0, 'a capital in the pattern makes it case-sensitive');
  c.motor.alDatos(1, 'FAIL'); assert.strictEqual(c.enviadas.length, 1);
  const r = banco(); r.motor.crear(datos({ disparador: { tipo: 'salida', patron: 'tests? (failed|broke)', regex: true } }));
  r.motor.alDatos(1, '3 tests broke'); assert.strictEqual(r.enviadas.length, 1);
  // busy console: it stays pending and goes out when Ready
  const w = banco({ estados: { 1: 'trabajando' } }); const lw = w.motor.crear(datos({ disparador: { tipo: 'salida', patron: 'ERROR' } }));
  w.motor.alDatos(1, 'ERROR: x'); assert.strictEqual(w.enviadas.length, 0); assert.ok(lw.pendiente);
  w.estado(1, 'listo'); assert.strictEqual(w.enviadas.length, 1);
});

test('loops · goal: a command that exits 0 ends the loop ("Goal met"); otherwise it keeps going until the cap', async () => {
  let codigos = [1, 1, 0];
  const b = banco({ objetivo: async () => codigos.shift() });
  const l = b.motor.crear(datos({ disparador: { tipo: 'idle' }, tope: 10, objetivo: 'npm test', arrancarYa: true }));
  for (let i = 0; i < 3; i++) { b.ronda(); await sleep(5); b.t += 3000; b.motor.tick(); }
  assert.deepStrictEqual(b.objetivos, ['npm test', 'npm test', 'npm test']);
  assert.strictEqual(l.estado, 'terminado'); assert.strictEqual(l.motivo, 'objetivo'); assert.strictEqual(l.vueltas, 3);
  assert.deepStrictEqual(b.eventos, ['objetivo']);
  assert.strictEqual(b.enviadas.length, 3);
  // goal never met: the cap stops it
  const c = banco({ objetivo: async () => 2 });
  const lc = c.motor.crear(datos({ disparador: { tipo: 'idle' }, tope: 2, objetivo: 'false', arrancarYa: true }));
  c.ronda(); await sleep(5); c.t += 3000; c.motor.tick(); c.ronda(); await sleep(5);
  assert.strictEqual(lc.motivo, 'tope'); assert.strictEqual(lc.ultimoObjetivo, 2);
  // the goal check failing to run (rejection) counts as "not met"
  const d = banco({ objetivo: async () => { throw new Error('x'); } });
  const ld = d.motor.crear(datos({ disparador: { tipo: 'idle' }, tope: 1, objetivo: 'x', arrancarYa: true })); d.ronda(); await sleep(5);
  assert.strictEqual(ld.motivo, 'tope');
});

test('loops · pause, resume, stop, replace, console closed / stopped', () => {
  const b = banco();
  const l = b.motor.crear(datos({ disparador: { tipo: 'cada', minutos: 1 } }));
  assert.ok(b.motor.pausar(l.id)); b.avanzar(5 * 60000); assert.strictEqual(b.enviadas.length, 0, 'paused: nothing runs');
  assert.ok(b.motor.reanudar(l.id)); b.avanzar(30000); assert.strictEqual(b.enviadas.length, 0, 'the clock restarts on resume');
  b.avanzar(40000); assert.strictEqual(b.enviadas.length, 1);
  assert.ok(b.motor.detener(l.id)); assert.strictEqual(l.motivo, 'detenido'); assert.strictEqual(b.motor.activos().length, 0);
  // one loop per console: a new one replaces the old one
  const a = b.motor.crear(datos()), n = b.motor.crear(datos({ instruccion: 'other' }));
  assert.strictEqual(a.estado, 'terminado'); assert.strictEqual(n.estado, 'activo'); assert.strictEqual(b.motor.delConsola(1).length, 1);
  // console closed
  b.motor.consolaCerrada(1); assert.strictEqual(n.motivo, 'consola');
  // a stopped console pauses the loop instead of failing silently
  const c = banco(); const lc = c.motor.crear(datos({ disparador: { tipo: 'cada', minutos: 1 } }));
  c.estados[1] = 'detenida'; c.avanzar(61000);
  assert.strictEqual(lc.estado, 'pausado'); assert.ok(c.eventos.some((e) => e.startsWith('pausado:')));
  // a console that disappears too
  const d = banco(); const ld = d.motor.crear(datos({ disparador: { tipo: 'cada', minutos: 1 } })); delete d.estados[1]; d.avanzar(61000);
  assert.strictEqual(ld.estado, 'pausado');
});

test('loops · alert when it sends more orders per hour than allowed (once per crossing), the loop keeps running', () => {
  const b = banco({ opts: { brechaMs: 0, graceMs: 0 } });
  const l = b.motor.crear(datos({ disparador: { tipo: 'idle' }, tope: 20, maxHora: 3, arrancarYa: true }));
  for (let i = 0; i < 5; i++) { b.ronda(1, 1000); }
  assert.ok(l.vueltas >= 5);
  assert.strictEqual(b.eventos.filter((e) => e === 'alerta').length, 1);
  assert.ok(l.alerta); assert.strictEqual(l.estado, 'activo');
  // an hour later the count drops and a new crossing alerts again
  b.t += 3_700_000; b.estado(1, 'trabajando'); b.estado(1, 'listo');
  assert.strictEqual(l.alerta, false);
});

test('loops · saved loops come back paused with their rounds done', () => {
  const b = banco();
  const a = b.motor.crear(datos({ tope: 5, objetivo: 'npm test' })); a.vueltas = 2;
  const t = b.motor.crear(datos({ consola: 2, instruccion: 'done', tope: 1 })); b.motor.detener(t.id);
  const guardado = JSON.parse(JSON.stringify(b.motor.serializar()));
  assert.strictEqual(guardado.length, 1); assert.strictEqual(guardado[0].vueltas, 2); assert.strictEqual(guardado[0].objetivo, 'npm test');
  const c = banco(); c.motor.restaurar(guardado);
  const r = c.motor.lista()[0];
  assert.strictEqual(r.estado, 'pausado'); assert.strictEqual(r.vueltas, 2);
  c.avanzar(120 * 60000); assert.strictEqual(c.enviadas.length, 0, 'nothing runs until the user resumes');
  assert.ok(c.motor.reanudar(r.id)); assert.strictEqual(r.estado, 'activo');
  assert.strictEqual(c.motor.crear(datos({ consola: 1, instruccion: 'new' })).id > r.id, true, 'ids keep growing after a restore');
});

test('loops · limpiarAnsi', () => { assert.strictEqual(limpiarAnsi('\x1b[1mA\x1b[0m\r\nB'), 'A\nB'); });

// ======================= handoff =======================
// A fake console: when it gets the instruction it "works", writes the summary file and goes back to Ready.
function consolaFalsa({ escribe = true, tardaMs = 30, nombre = 'Kira' } = {}) {
  const c = { nombre, estado: 'listo', recibidas: [] };
  c.enviar = (txt) => {
    c.recibidas.push(txt);
    if (c === origenRef.c && escribe) {
      const ruta = /file (\S+)/.exec(txt)[1];
      c.estado = 'trabajando';
      setTimeout(() => { fs.writeFileSync(ruta, '# Objetivo\nMigrar la API\n# Qué falta\nTests'); c.estado = 'listo'; }, tardaMs);
    }
    return 'enviada';
  };
  return c;
}
const origenRef = { c: null };
function ioTraspaso(destinos, extra = {}) {
  return {
    enviar: (c, t) => c.enviar(t), estado: (c) => c.estado, existe: async (r) => fs.existsSync(r) && fs.statSync(r).size > 0,
    leer: async (r) => fs.readFileSync(r, 'utf8'), borrar: (r) => fs.rmSync(path.dirname(r), { recursive: true, force: true }),
    crearDestino: async () => destinos, destinoListo: () => true, ahora: Date.now, dormir: sleep, cancelado: () => false, ...extra,
  };
}
const nuevaRuta = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-h-')), 'handoff.md');

test('handoff: the origin writes the file, the summary reaches the target as its first order, the temp file is removed', async () => {
  const origen = consolaFalsa(), destino = { nombre: 'Vex', estado: 'listo', recibidas: [], enviar(t) { this.recibidas.push(t); return 'enviada'; } };
  origenRef.c = origen;
  const ruta = nuevaRuta();
  const r = await ejecutarTraspaso({ io: ioTraspaso(destino), origen, ruta, sondeoMs: 10, graceMs: 50, timeoutMs: 5000 });
  assert.strictEqual(r.ok, true); assert.strictEqual(r.destino, destino);
  assert.ok(origen.recibidas[0].includes(ruta) && /Goal.*What was done.*Files touched.*What is left.*Next steps/.test(origen.recibidas[0]) && !/[áéíóúñ]/i.test(origen.recibidas[0]), 'fixed instruction in English with every section');
  assert.strictEqual(destino.recibidas.length, 1);
  assert.ok(destino.recibidas[0].includes('Migrar la API') && destino.recibidas[0].includes('Kira'), 'target gets the summary as its first order');
  assert.ok(!fs.existsSync(ruta), 'temp file removed');
});

test('handoff: waits for Ready AND the file; a file written while still working is not enough', () => {
  const base = { existe: true, transcurrido: 20000, timeoutMs: 180000 };
  assert.strictEqual(decidirTraspaso({ ...base, estado: 'trabajando', huboTrabajo: true }), 'esperar');
  assert.strictEqual(decidirTraspaso({ ...base, estado: 'listo', huboTrabajo: true, existe: false }), 'esperar');
  assert.strictEqual(decidirTraspaso({ ...base, estado: 'listo', huboTrabajo: true }), 'listo');
  assert.strictEqual(decidirTraspaso({ ...base, estado: 'listo', huboTrabajo: false, transcurrido: 1000 }), 'esperar', 'a stale Ready right after sending does not count');
  assert.strictEqual(decidirTraspaso({ ...base, estado: 'listo', huboTrabajo: false }), 'listo', 'agents without hooks: silence + file after the grace time');
  assert.strictEqual(decidirTraspaso({ ...base, estado: 'necesita', huboTrabajo: true, transcurrido: 999999 }), 'timeout');
  assert.strictEqual(decidirTraspaso({ ...base, estado: 'detenida', huboTrabajo: true }), 'detenida');
});

test('handoff: timeout, stopped origin, empty file, stopped target and cancel all report clearly and send nothing', async () => {
  const destino = () => ({ nombre: 'Vex', estado: 'listo', recibidas: [], enviar(t) { this.recibidas.push(t); return 'enviada'; } });
  let o = consolaFalsa({ escribe: false }); origenRef.c = o; let d = destino();
  let r = await ejecutarTraspaso({ io: ioTraspaso(d), origen: o, ruta: nuevaRuta(), sondeoMs: 10, graceMs: 20, timeoutMs: 150 });
  assert.deepStrictEqual([r.ok, r.motivo], [false, 'timeout']); assert.match(r.mensaje, /did not write the summary in time. Nothing was sent/); assert.strictEqual(d.recibidas.length, 0);
  o = consolaFalsa(); o.estado = 'detenida'; o.enviar = () => 'rechazada'; origenRef.c = o;
  r = await ejecutarTraspaso({ io: ioTraspaso(destino()), origen: o, ruta: nuevaRuta(), sondeoMs: 10 }); assert.strictEqual(r.motivo, 'rechazada');
  o = consolaFalsa({ escribe: false }); origenRef.c = o; setTimeout(() => { o.estado = 'detenida'; }, 40);
  r = await ejecutarTraspaso({ io: ioTraspaso(destino()), origen: o, ruta: nuevaRuta(), sondeoMs: 10, timeoutMs: 3000 }); assert.strictEqual(r.motivo, 'detenida');
  o = consolaFalsa({ escribe: false }); origenRef.c = o; let n = 0;
  r = await ejecutarTraspaso({ io: ioTraspaso(destino(), { cancelado: () => ++n > 3 }), origen: o, ruta: nuevaRuta(), sondeoMs: 10, timeoutMs: 3000 }); assert.strictEqual(r.motivo, 'cancelado');
  o = consolaFalsa(); origenRef.c = o; d = destino(); d.enviar = () => 'rechazada';
  r = await ejecutarTraspaso({ io: ioTraspaso(d), origen: o, ruta: nuevaRuta(), sondeoMs: 10, graceMs: 20 }); assert.strictEqual(r.motivo, 'rechazada'); assert.match(r.mensaje, /Vex is stopped/);
  // target that needs you: the summary waits in its queue (reported as such)
  o = consolaFalsa(); origenRef.c = o; d = destino(); d.enviar = (t) => { d.recibidas.push(t); return 'en cola'; };
  r = await ejecutarTraspaso({ io: ioTraspaso(d), origen: o, ruta: nuevaRuta(), sondeoMs: 10, graceMs: 20 }); assert.strictEqual(r.ok, true); assert.strictEqual(r.resultado, 'en cola');
});

test('handoff: a freshly created target is not written to until it is ready', async () => {
  const origen = consolaFalsa(); origenRef.c = origen;
  const destino = { nombre: 'Nuevo', estado: 'listo', recibidas: [], enviar(t) { this.recibidas.push(t); return 'enviada'; } };
  let listoEn = Date.now() + 120, intentos = 0;
  const r = await ejecutarTraspaso({ io: ioTraspaso(destino, { destinoListo: () => { intentos++; return Date.now() >= listoEn; } }), origen, ruta: nuevaRuta(), sondeoMs: 10, graceMs: 20 });
  assert.strictEqual(r.ok, true); assert.ok(intentos > 2); assert.strictEqual(destino.recibidas.length, 1);
  assert.match(instruccionTraspaso('/tmp/x.md'), /\/tmp\/x\.md/);
  assert.match(ordenDeTraspaso('  resumen  ', 'Kira'), /handoff from Kira[\s\S]*resumen$/);
});

// ======================= paddock commands: rules =======================
function tablero() {
  const mk = (id, nombre, extra = {}) => ({ id, nombre, estado: 'listo', cwd: `/p/${nombre}`, agente: { id: 'shell', nombre: 'Shell' }, rol: '', equipo: 0, orq: false, conectadas: new Set(), mensaje: '', ...extra });
  const cs = [mk(1, 'Atlas', { orq: true }), mk(2, 'Kira'), mk(3, 'Vex'), mk(4, 'Nox'), mk(5, 'Ivo', { equipo: 9 }), mk(6, 'Rax', { equipo: 9 })];
  cs[0].conectadas = new Set([2, 3, 5]);
  const log = { enviadas: [], creadas: [], t: 0 };
  const tab = {
    consolas: () => cs, equipos: () => [{ id: 9, nombre: 'Front', miembros: [cs[4], cs[5]] }], equipoDe: (c) => (c.equipo === 9 ? 'Front' : ''),
    enviar: (c, t) => { log.enviadas.push([c.nombre, t]); return c.estado === 'necesita' ? 'en cola' : c.estado === 'detenida' ? 'rechazada' : 'enviada'; },
    leer: (c, n) => Array.from({ length: n }, (_, i) => `${c.nombre} line ${i}`),
    crear: async ({ agente, carpeta, nombre }) => { if (agente === 'nope') throw new Error('There is no agent "nope".'); const c = mk(10 + log.creadas.length, nombre || 'Nueva', { cwd: carpeta }); cs.push(c); log.creadas.push(c); return c; },
    ahora: () => log.t, dormir: async (ms) => { log.t += ms; },
  };
  return { cs, log, tab, api: crearApi(tab) };
}

test('paddock rules: list shows only connected consoles; send/read check the permission', async () => {
  const { api, log } = tablero();
  const ls = await api.manejar({ c: 1, cmd: 'lista' });
  assert.deepStrictEqual(ls.datos.consolas.map((c) => c.nombre), ['Kira', 'Vex', 'Ivo']);
  assert.deepStrictEqual(ls.datos.consolas[2], { nombre: 'Ivo', estado: 'listo', agente: 'Shell', carpeta: '/p/Ivo', equipo: 'Front', rol: '' });
  const ok = await api.manejar({ c: 1, cmd: 'enviar', args: { destino: '@kira', texto: ' hi ' } });
  assert.deepStrictEqual(ok, { ok: true, datos: { resultados: [{ nombre: 'Kira', resultado: 'enviada' }] } });
  assert.deepStrictEqual(log.enviadas, [['Kira', 'hi']]);
  const no = await api.manejar({ c: 1, cmd: 'enviar', args: { destino: '@Nox', texto: 'x' } });
  assert.strictEqual(no.ok, false); assert.match(no.error, /Permission denied: Atlas is not connected to Nox\. Press Connect/);
  assert.strictEqual(log.enviadas.length, 1, 'nothing was written to the unconnected console');
  assert.match((await api.manejar({ c: 1, cmd: 'leer', args: { destino: '@Nox' } })).error, /Permission denied/);
  assert.match((await api.manejar({ c: 1, cmd: 'esperar', args: { destino: '@Nox' } })).error, /Permission denied/);
  assert.match((await api.manejar({ c: 1, cmd: 'enviar', args: { destino: '@Atlas', texto: 'x' } })).error, /cannot manage itself/);
  const raro = await api.manejar({ c: 1, cmd: 'enviar', args: { destino: '@Nadie', texto: 'x' } });
  assert.match(raro.error, /no console or team called @Nadie.*Connected to you: @Kira, @Vex, @Ivo/);
  assert.match((await api.manejar({ c: 1, cmd: 'enviar', args: { destino: '@Kira', texto: '  ' } })).error, /text is empty/);
  assert.match((await api.manejar({ c: 1, cmd: 'rm' })).error, /Unknown command/);
  assert.match((await api.manejar({ c: 99, cmd: 'lista' })).error, /not on the board/);
});

test('paddock rules: a console nobody connected to anything cannot touch other consoles', async () => {
  const { api } = tablero();
  const l = await api.manejar({ c: 2, cmd: 'lista' });
  assert.deepStrictEqual(l.datos.consolas, []); assert.match(l.datos.nota, /No consoles are connected to Kira/);
  assert.match((await api.manejar({ c: 2, cmd: 'enviar', args: { destino: '@Vex', texto: 'x' } })).error, /Permission denied: Kira is not connected to Vex/);
  assert.match((await api.manejar({ c: 2, cmd: 'crear', args: { agente: 'shell' } })).error, /not an orchestrator/);
});

test('paddock rules: sending to a team reaches only its connected members (the rest are reported as skipped)', async () => {
  const { api, log, cs } = tablero();
  const r = await api.manejar({ c: 1, cmd: 'enviar', args: { destino: '@Front', texto: 'go' } });
  assert.deepStrictEqual(r.datos.resultados, [{ nombre: 'Ivo', resultado: 'enviada' }, { nombre: 'Rax', resultado: 'sin permiso' }]);
  assert.deepStrictEqual(log.enviadas, [['Ivo', 'go']]);
  cs[0].conectadas = new Set([2]);
  assert.match((await api.manejar({ c: 1, cmd: 'enviar', args: { destino: '@Front', texto: 'go' } })).error, /none of the consoles of team Front is connected/);
});

test('paddock rules: read returns the last N lines (default 60, max 500); create connects the new console', async () => {
  const { api, cs } = tablero();
  assert.strictEqual((await api.manejar({ c: 1, cmd: 'leer', args: { destino: '@Kira' } })).datos.lineas.length, 60);
  assert.strictEqual((await api.manejar({ c: 1, cmd: 'leer', args: { destino: '@Kira', lineas: 5 } })).datos.lineas.length, 5);
  assert.strictEqual((await api.manejar({ c: 1, cmd: 'leer', args: { destino: '@Kira', lineas: 100000 } })).datos.lineas.length, 500);
  assert.match((await api.manejar({ c: 1, cmd: 'leer', args: { destino: '@Front' } })).error, /one console, not a team/);
  const c = await api.manejar({ c: 1, cmd: 'crear', args: { agente: 'shell', carpeta: '/w', nombre: 'Tester' } });
  assert.deepStrictEqual(c.datos, { nombre: 'Tester', agente: 'Shell', carpeta: '/w', estado: 'listo' });
  assert.ok(cs[0].conectadas.has(10), 'the created console is connected to its creator');
  assert.strictEqual((await api.manejar({ c: 1, cmd: 'enviar', args: { destino: '@Tester', texto: 'hi' } })).ok, true);
  assert.match((await api.manejar({ c: 1, cmd: 'crear', args: { agente: 'nope' } })).error, /There is no agent "nope"/);
});

test('paddock wait: returns on Ready / Needs you / Stopped / timeout, and ignores a stale Ready right after a send', async () => {
  const { api, cs, log } = tablero();
  assert.strictEqual((await api.manejar({ c: 1, cmd: 'esperar', args: { destino: '@Kira', timeout: 5 } })).datos.estado, 'listo');
  cs[2].estado = 'necesita'; cs[2].mensaje = 'Allow Bash?';
  assert.deepStrictEqual((await api.manejar({ c: 1, cmd: 'esperar', args: { destino: '@Vex' } })).datos, { nombre: 'Vex', estado: 'necesita', mensaje: 'Allow Bash?' });
  cs[1].estado = 'detenida'; assert.strictEqual((await api.manejar({ c: 1, cmd: 'esperar', args: { destino: '@Kira' } })).datos.estado, 'detenida');
  cs[1].estado = 'trabajando';
  const t = await api.manejar({ c: 1, cmd: 'esperar', args: { destino: '@Kira', timeout: 2 } });
  assert.deepStrictEqual(t.datos, { nombre: 'Kira', estado: 'timeout', actual: 'trabajando' });
  // send then wait: the console is still "Ready" for a moment (the hook has not arrived) → keep waiting until it works and finishes
  cs[1].estado = 'listo'; log.t = 100000;
  await api.manejar({ c: 1, cmd: 'enviar', args: { destino: '@Kira', texto: 'do it' } });
  const original = log.t;
  const espera = api.manejar({ c: 1, cmd: 'esperar', args: { destino: '@Kira', timeout: 60 } });
  await sleep(5); assert.strictEqual(log.t >= original, true);
  const r = await espera;                                  // no state change seen: only the grace time (6 s) lets Ready through
  assert.strictEqual(r.datos.estado, 'listo'); assert.ok(log.t - original >= 6000, 'waited out the grace time');
  // with a real working period in between
  await api.manejar({ c: 1, cmd: 'enviar', args: { destino: '@Vex', texto: 'again' } });
  cs[2].estado = 'trabajando'; api.observarEstado(3, 'trabajando'); cs[2].estado = 'listo';
  const t0 = log.t; assert.strictEqual((await api.manejar({ c: 1, cmd: 'esperar', args: { destino: '@Vex' } })).datos.estado, 'listo'); assert.ok(log.t - t0 < 1000);
});

test('ultimasLineas: trims the empty tail of the screen and takes the last N lines', () => {
  const l = ['a', 'b', 'c', 'd', '', '  ', ''];
  const buf = { length: l.length, getLine: (i) => ({ translateToString: () => l[i] }) };
  assert.deepStrictEqual(ultimasLineas(buf, 2), ['c', 'd']);
  assert.deepStrictEqual(ultimasLineas(buf, 50), ['a', 'b', 'c', 'd']);
  assert.deepStrictEqual(ultimasLineas({ length: 1, getLine: () => ({ translateToString: () => '' }) }, 5), []);
});

// ======================= end to end: CLI → socket → bridge → page rules =======================
test('end to end: the real CLI, the real socket server and bridge, the paddock rules on a fake board', async () => {
  const { crearServidor } = require('../main/servidor-hooks');
  const { crearPuente } = require('../main/puente');
  const { ejecutar } = require('../main/paddock-cli');
  const { api, log } = tablero();
  const puente = crearPuente({ enviarAPagina: (canal, id, req) => { api.manejar(req).then((r) => puente.responder(id, r)); return true; } });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-e2e-')), ruta = path.join(dir, 's.sock');
  const srv = await crearServidor({ ruta, alEvento: () => {}, alPeticion: (m) => puente.pedir(m) });
  const paddock = async (id, ...argv) => { const o = [], e = []; const code = await ejecutar(argv, { env: { PADDOCK_SOCKET: ruta, PADDOCK_CONSOLA_ID: String(id) }, salida: (t) => o.push(t), error: (t) => e.push(t) }); return { code, out: o.join('\n'), err: e.join('\n') }; };
  try {
    let r = await paddock(1, 'list'); assert.strictEqual(r.code, 0); assert.match(r.out, /Kira\s+Ready/); assert.doesNotMatch(r.out, /Nox/);
    r = await paddock(1, 'send', '@Kira', 'hola', 'mundo'); assert.strictEqual(r.code, 0); assert.match(r.out, /Sent to Kira/); assert.deepStrictEqual(log.enviadas[0], ['Kira', 'hola mundo']);
    r = await paddock(1, 'send', '@Nox', 'x'); assert.strictEqual(r.code, 1); assert.match(r.err, /Permission denied/);
    r = await paddock(1, 'read', '@Vex', '--lines', '3'); assert.strictEqual(r.out, 'Vex line 0\nVex line 1\nVex line 2');
    r = await paddock(1, 'create', 'shell', '--name', 'Nuevo'); assert.strictEqual(r.code, 0); assert.match(r.out, /Created Nuevo/);
    r = await paddock(1, 'wait', '@Kira', '--timeout', '20'); assert.strictEqual(r.code, 0);
    r = await paddock(4, 'list'); assert.match(r.out, /No consoles are connected to Nox/);
  } finally { srv.cerrar(); fs.rmSync(dir, { recursive: true, force: true }); }
});

// ======================= cables and order text =======================
test('cableEntre: side by side leaves from the facing sides; stacked goes bottom → top', () => {
  const a = { x: 0, y: 0, w: 600, h: 372 };
  const der = cableEntre(a, { x: 700, y: 50, w: 600, h: 372 });
  assert.deepStrictEqual([der.a.x, der.b.x], [600, 700]); assert.match(der.d, /^M600\.0 186\.0 C/);
  const izq = cableEntre(a, { x: -700, y: 0, w: 600, h: 372 });
  assert.deepStrictEqual([izq.a.x, izq.b.x], [0, -100]);
  const abajo = cableEntre(a, { x: 100, y: 500, w: 600, h: 372 });
  assert.deepStrictEqual([abajo.a.y, abajo.b.y], [372, 500]); assert.strictEqual(abajo.a.x, 300);
  const arriba = cableEntre(a, { x: 100, y: -500, w: 600, h: 372 });
  assert.deepStrictEqual([arriba.a.y, arriba.b.y], [0, -128]);
  for (const c of [der, izq, abajo, arriba]) assert.ok(Number.isFinite(c.b.x) && /^M[-\d.]+ [-\d.]+ C/.test(c.d));
});

test('order text: multi-line goes as one bracketed paste when the program asked for it, flattened otherwise; control chars dropped', () => {
  assert.strictEqual(prepararOrden('one line', true), 'one line');
  assert.strictEqual(prepararOrden('a\nb\n', true), '\x1b[200~a\nb\x1b[201~');
  assert.strictEqual(prepararOrden('a\r\n  b\n\nc', false), 'a b c');
  assert.strictEqual(prepararOrden('x\x1b[201~y\x03z', false), 'x[201~yz', 'an escape sequence in the text cannot close the paste early');
  assert.ok(!prepararOrden('a\n\x1b[201~rm -rf', true).slice(5, -6).includes('\x1b'));
});

test('strings: every new visible text is English (no Spanish accents or words left in the T4 UI strings)', () => {
  const blob = JSON.stringify([S.orq, S.menuCab, S.traspaso, S.reenvio, S.loops, (S.orq.barra('A', 2)), S.loops.avisoTope('A', 5)]);
  assert.doesNotMatch(blob, /[áéíóúñ¿¡]/i);
  assert.doesNotMatch(blob, /\b(Conectar|Traspasar|Reenviar|Orquestador|Cada|Listo|Trabajando|vueltas|objetivo cumplido)\b/);
  assert.strictEqual(S.loops.badge(2, 5), 'Lap 2/5');
});
