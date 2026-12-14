// "While you were away" (registry + summary) and Resume helpers.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearRegistro, crearAusencia, tiempoFuera, AUSENTE_MS } from '../renderer/js/ausencia-core.js';
import { puedeRetomar, esUuid, recordarRetomada, heredar } from '../renderer/js/retomar-core.js';
import { S } from '../renderer/js/strings.js';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
const it = (id, estado, extra = {}) => ({ id, nombre: 'A' + id, estado, ...extra });

test('away: under 3 minutes shows nothing; the first leave time is kept', () => {
  const a = crearAusencia();
  a.salir(1000); a.salir(5000);
  assert.strictEqual(a.volver(1000 + AUSENTE_MS - 1), null);
  a.salir(0);
  assert.deepStrictEqual(a.volver(AUSENTE_MS), { desde: 0, ms: AUSENTE_MS });
  assert.strictEqual(a.volver(AUSENTE_MS + 10), null);   // coming back without having left
  assert.strictEqual(tiempoFuera(5 * 60000), '5 min'); assert.strictEqual(tiempoFuera(80 * 60000), '1 h 20 min');
});

test('registry: finished after working, waits with its question, failed, stuck, sub-agents', () => {
  const r = crearRegistro();
  r.observar([it(1, 'trabajando'), it(2, 'trabajando'), it(3, 'trabajando'), it(4, 'trabajando'), it(5, 'trabajando', { subs: [{ id: 's1', fin: false }, { id: 's2', fin: false }] }), it(6, 'listo')], 0);
  r.observar([it(1, 'listo'), it(2, 'necesita', { pregunta: 'Delete it?' }), it(3, 'error'), it(4, 'trabajando', { atascado: true }),
    it(5, 'trabajando', { subs: [{ id: 's1', fin: true }, { id: 's2', fin: true }] }), it(6, 'listo')], 100);
  const l = r.resumir(50);
  assert.deepStrictEqual(l.map((x) => [x.id, x.tipo]), [['3', 'error'], ['2', 'necesita'], ['4', 'atasco'], ['1', 'termino'], ['5', 'subs']]);
  assert.strictEqual(l.find((x) => x.id === '2').pregunta, 'Delete it?');
  assert.strictEqual(l.find((x) => x.id === '5').subs, 2);
  assert.strictEqual(r.resumir(200).length, 0);   // nothing after that moment
});

test('registry: nothing happened = no lines; ready without having worked is not "finished"; things that passed are dropped', () => {
  const r = crearRegistro();
  r.observar([it(1, 'listo'), it(2, 'trabajando'), it(3, 'trabajando', { atascado: true })], 0);
  r.observar([it(1, 'listo'), it(2, 'trabajando'), it(3, 'trabajando', { atascado: true })], 10);
  assert.deepStrictEqual(r.resumir(0), []);
  r.observar([it(1, 'necesita'), it(2, 'necesita'), it(3, 'trabajando')], 20);
  r.observar([it(1, 'necesita'), it(2, 'trabajando'), it(3, 'trabajando', { atascado: true })], 30);   // 2 was answered, 3 is stuck again
  const actual = new Map([['1', { estado: 'necesita' }], ['2', { estado: 'trabajando' }], ['3', { estado: 'trabajando', atascado: true }]]);
  assert.deepStrictEqual(r.resumir(0, actual).map((x) => [x.id, x.tipo]), [['1', 'necesita'], ['3', 'atasco']]);
});

test('registry: finishing with sub-agents mentions them; a sub that appears already done counts once; gone agents are forgotten', () => {
  const r = crearRegistro();
  r.observar([it(1, 'trabajando', { subs: [{ id: 'a', fin: false }] })], 0);
  r.observar([it(1, 'listo', { subs: [{ id: 'a', fin: true }, { id: 'b', fin: true }] })], 5);
  r.observar([it(1, 'listo', { subs: [{ id: 'a', fin: true }, { id: 'b', fin: true }] })], 6);
  assert.deepStrictEqual(r.resumir(0).map((x) => [x.tipo, x.subs]), [['termino', 2]]);
  r.observar([], 7);
  assert.strictEqual(r.tamano(), 0);
});

test('registry: the question that arrives after the state is kept; olvidarHasta clears old events', () => {
  const r = crearRegistro();
  r.observar([it(1, 'trabajando')], 0);
  r.observar([it(1, 'necesita')], 10);
  r.observar([it(1, 'necesita', { pregunta: 'Which one?' })], 20);
  assert.strictEqual(r.resumir(0)[0].pregunta, 'Which one?');
  r.olvidarHasta(20);
  assert.deepStrictEqual(r.resumir(0), []);
});

test('resume: only an ended Claude session card with a UUID and a folder', () => {
  const id = '123e4567-e89b-12d3-a456-426614174000';
  assert.ok(esUuid(id)); assert.ok(!esUuid('abc-1')); assert.ok(!esUuid('x; rm -rf /'));
  assert.ok(puedeRetomar({ id, fin: 1, carpeta: '/home/x/p' }));
  assert.ok(!puedeRetomar({ id, fin: null, carpeta: '/home/x/p' }));
  assert.ok(!puedeRetomar({ id, fin: 1, carpeta: '/home/x/p', tipo: 'shell' }));
  assert.ok(!puedeRetomar({ id: 'abc', fin: 1, carpeta: '/home/x/p' }));
  assert.ok(!puedeRetomar({ id, fin: 1, carpeta: '' }));
});

test('resume: the new session of that folder inherits place and name, once and only soon after', () => {
  const vieja = { carpeta: '/home/x/p/', caja: { x: 5, y: 6, w: 600, h: 372 }, espacio: 2, nombre: 'Kira', equipo: 't1' };
  let lista = recordarRetomada([], vieja, 1000);
  assert.strictEqual(heredar(lista, { carpeta: '/otra' }, 1500).guardada, null);
  assert.strictEqual(heredar(lista, { carpeta: '/home/x/p', tipo: 'shell' }, 1500).guardada, null);
  assert.strictEqual(heredar(lista, { carpeta: '/home/x/p' }, 1000 + 200000).guardada, null);
  const r = heredar(lista, { carpeta: '/home/x/p', tipo: 'pendiente' }, 1500);
  assert.deepStrictEqual(r.guardada, { caja: { x: 5, y: 6, w: 600, h: 372 }, espacio: 2, nombre: 'Kira', fija: false, equipo: 't1' });
  assert.strictEqual(r.lista.length, 0);
});

test('wiring: Resume goes through a validated IPC handler and the strings exist', () => {
  const main = leer('main/ipc/externas.js'), pre = leer('preload.js'), ext = leer('renderer/js/externas.js'), app = leer('renderer/js/app.js');
  assert.match(main, /externas:retomar/); assert.match(main, /UUID_SESION\.test\(sessionId\)/); assert.match(main, /'--resume', sessionId/); assert.match(main, /carpetaValida\(cwd\)/);
  assert.match(pre, /retomar: \(id, cwd\)/);
  assert.match(ext, /puedeRetomar/); assert.match(ext, /externas\.retomar/);
  assert.match(app, /crearAusenciaUi/);
  assert.match(leer('renderer/index.html'), /26-ausencia\.css/);
  assert.strictEqual(S.retomar.boton, 'Resume');
  assert.strictEqual(S.ausencia.subs(1), '1 sub-agent finished');
});
