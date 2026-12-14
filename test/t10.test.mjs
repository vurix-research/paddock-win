// T10 (pure parts of the page): short names, header text, orders to outside cards (order bar rules + `paddock send`), strings, help, README.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { elegirAlias, rotuloTarjeta, puedeRecibir } from '../renderer/js/externas-core.js';
import { NOMBRES, nombreLibre } from '../renderer/js/geometria.js';
import { crearApi } from '../renderer/js/paddock-api.js';
import { parsearOrden } from '../renderer/js/menciones.js';
import { S } from '../renderer/js/strings.js';
import { ATAJOS } from '../renderer/js/ayuda.js';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');

test('names: a pool of short invented names (3-4 letters, unique, varied endings, no human first names left anywhere)', () => {
  assert.ok(NOMBRES.length >= 20);
  for (const n of NOMBRES) assert.match(n, /^[A-Z][a-z]{2,3}$/, n);
  assert.strictEqual(new Set(NOMBRES.map((n) => n.toLowerCase())).size, NOMBRES.length);
  assert.ok(NOMBRES.filter((n) => n.endsWith('u')).length <= NOMBRES.length / 4, 'not all ending in u');
  assert.ok(new Set(NOMBRES.map((n) => n.slice(-1))).size >= 6, 'varied endings');
  const codigo = leer('renderer/js/geometria.js').replace(/\/\/.*$/gm, '');
  for (const viejo of ['Ana', 'Bruno', 'Ciro', 'Dana', 'Eloy', 'Fina', 'Gael', 'Huma', 'Jazz', 'Luca', 'Mora', 'Nilo', 'Olmo', 'Tomás']) {
    assert.ok(!NOMBRES.includes(viejo)); assert.ok(!new RegExp(`\\b${viejo}\\b`).test(codigo), viejo);
  }
  assert.strictEqual(nombreLibre(['Kira', 'Vex']), 'Nox');
});

test('alias of an outside card: the remembered one if free, else the next free name; the header reads "Kira · fixing Acme checkout"', () => {
  assert.strictEqual(elegirAlias('Vex', ['Kira']), 'Vex', 'stable per session id');
  assert.strictEqual(elegirAlias('Vex', ['Kira', 'vex']), 'Nox', 'a console already has it: pick another');
  assert.strictEqual(elegirAlias('', []), 'Kira'); assert.strictEqual(elegirAlias(undefined, ['Kira', 'Vex']), 'Nox');
  assert.strictEqual(rotuloTarjeta('Kira', 'fixing Acme checkout'), 'Kira · fixing Acme checkout');
  assert.strictEqual(rotuloTarjeta('Kira', ''), 'Kira');
  assert.strictEqual(puedeRecibir({ puedeOrdenes: true }), true); assert.strictEqual(puedeRecibir({ puedeOrdenes: true, fin: 5 }), false); assert.strictEqual(puedeRecibir({ puedeOrdenes: false }), false);
});

test('order bar parsing reaches outside names too', () => {
  const N = ['Kira', 'Vex', 'Rhea'];
  assert.deepStrictEqual(parsearOrden('@Rhea run the tests', N), { destinos: ['Rhea'], texto: 'run the tests', desconocidas: [] });
  assert.deepStrictEqual(parsearOrden('@Ñandú hola', ['Ñandú']).destinos, ['Ñandú'], 'accents still work in names');
});

// A fake board with one console, one orchestrator and two outside cards (one with paddock-run, one read-only).
function tablero() {
  const log = [];
  const cons = [{ id: 1, nombre: 'Kira', estado: 'listo', cwd: '/a', agente: { id: 'claude', nombre: 'Claude' }, rol: '', conectadas: new Set() },
    { id: 2, nombre: 'Orq', estado: 'listo', cwd: '/b', agente: { id: 'claude', nombre: 'Claude' }, rol: '', orq: true, conectadas: new Set([1]) }];
  const ext = [{ id: 'sid-a', nombre: 'Taz', puedeOrdenes: true }, { id: 'sid-b', nombre: 'Eko', puedeOrdenes: false }];
  const tab = { consolas: () => cons, equipos: () => [], enviar: () => 'enviada', ahora: () => 1, dormir: async () => {}, dictar: () => {}, leer: () => [],
    externas: () => ext, enviarExterna: async (x, t) => { log.push([x.id, t]); return x.puedeOrdenes ? 'enviada' : 'sin paddock-run'; } };
  return { api: crearApi(tab), log };
}
test('paddock send to an outside card: orchestrators only; goes through paddock-run; read-only cards say so; paddock dictate with a target works for anyone', async () => {
  const { api, log } = tablero();
  let r = await api.manejar({ c: 2, cmd: 'enviar', args: { destino: '@Taz', texto: ' run the tests ' } });
  assert.deepStrictEqual(r, { ok: true, datos: { resultados: [{ nombre: 'Taz', resultado: 'enviada' }] } }); assert.deepStrictEqual(log, [['sid-a', 'run the tests']]);
  r = await api.manejar({ c: 2, cmd: 'enviar', args: { destino: 'eko', texto: 'hi' } });
  assert.strictEqual(r.datos.resultados[0].resultado, 'sin paddock-run', 'read-only card: not delivered, and says why');
  r = await api.manejar({ c: 1, cmd: 'enviar', args: { destino: '@Taz', texto: 'hi' } });
  assert.strictEqual(r.ok, false); assert.match(r.error, /only an orchestrator/);
  r = await api.manejar({ c: 2, cmd: 'leer', args: { destino: '@Taz' } }); assert.match(r.error, /runs outside Paddock/);
  r = await api.manejar({ cmd: 'dictar', args: { texto: 'go', destino: '@Taz' } });
  assert.deepStrictEqual(r.datos.resultados, [{ nombre: 'Taz', resultado: 'enviada' }]);
  r = await api.manejar({ c: 2, cmd: 'enviar', args: { destino: '@Nadie', texto: 'x' } }); assert.match(r.error, /no console or team/);
});

test('strings, settings panel, picker, help and README talk about T10', () => {
  assert.match(S.orden.sinPaddockRun('Eko'), /Eko: this agent was not started with paddock-run/);
  assert.match(S.externas.recibeOrdenes, /paddock-run/); assert.match(S.externas.soloLectura, /read-only/);
  assert.match(S.ajustes.abrirAgentes, /Open new agents/); assert.match(S.ajustes.espacioAgentes, /Agents workspace/); assert.match(S.selector.dentro, /Inside Paddock/);
  const ayuda = JSON.stringify(ATAJOS);
  assert.match(ayuda, /REAL terminal/); assert.match(ayuda, /Inside Paddock/); assert.match(ayuda, /paddock-run/);
  const rd = leer('docs/guide.md');
  for (const t of ['paddock-run', 'Agents workspace', 'Inside Paddock', 'read-only']) assert.ok(rd.includes(t), `README mentions ${t}`);
  assert.ok(leer('README.md').includes('paddock-run'));
  const pan = leer('renderer/js/panel.js'), sel = leer('renderer/js/selector.js');
  assert.match(pan, /abrirAgentes/); assert.match(pan, /espacioAgentes/); assert.match(pan, /terminal/); assert.match(sel, /filaDentro/);
  assert.match(leer('renderer/js/app.js'), /abrirFuera\(ag\.id, cwd, memoria\)/);
});
