// T11 (page side): `paddock key` actions on the board (fake board), the paddock-api door, strings, help, README, CSS highlight.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearTeclas, desplazar, pasoMover } from '../renderer/js/teclas-hypr.js';
import { crearApi } from '../renderer/js/paddock-api.js';
import { vecinoItem, itemsTablero } from '../renderer/js/externas-core.js';
import { S } from '../renderer/js/strings.js';
import { ATAJOS } from '../renderer/js/ayuda.js';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
const { fuenteMain, estilosCss } = (await import('node:module')).createRequire(import.meta.url)('./fuente-main.js');

// A fake board: 2 consoles and 1 outside card on a row, with a log of what was done.
function tablero({ dialogo = false, foco = null } = {}) {
  const c1 = { id: 1, caja: { x: 0, y: 0, w: 400, h: 300 } }, c2 = { id: 2, caja: { x: 500, y: 0, w: 400, h: 300 } };
  const e1 = { n: 1, caja: { x: 1000, y: 0, w: 400, h: 300 }, ventana: { address: '0xa' } };
  const items = itemsTablero([c1, c2], [e1]);
  const t = { log: [], foco: foco === null ? null : items[foco] };
  Object.assign(t, {
    items: () => items, actual: () => t.foco, dialogoAbierto: () => dialogo,
    vecina: (d) => vecinoItem(t.foco, items, d), ir: (x) => { t.foco = x; t.log.push(['ir', x.tipo, x.c.id || x.c.n]); },
    mover: (x, d) => { const p = desplazar(x.c.caja, d); x.c.caja = { ...x.c.caja, ...p }; t.log.push(['mover', d, p]); return true; },
    cerrar: (x) => { t.log.push(['cerrar', x.tipo]); }, alternarFoco: () => t.log.push(['full']), nueva: () => t.log.push(['nueva']),
    saltar: async (x) => { t.log.push(['saltar']); return !!x.c.ventana; },
  });
  return { t, k: crearTeclas(t), items };
}

test('key focus: nearest card in that direction across consoles and outside cards; with nothing focused the first card; not handled at the edge or with no cards', async () => {
  const { t, k } = tablero({ foco: 1 });                                   // console 2 focused
  assert.strictEqual((await k.ejecutar({ accion: 'focus', dir: 'right' })).ok, true); assert.deepStrictEqual(t.log.at(-1), ['ir', 'externa', 1]);
  assert.strictEqual((await k.ejecutar({ accion: 'focus', dir: 'right' })).ok, false, 'edge: not handled');
  assert.strictEqual((await k.ejecutar({ accion: 'focus', dir: 'left' })).ok, true); assert.deepStrictEqual(t.log.at(-1), ['ir', 'consola', 2]);
  assert.strictEqual((await k.ejecutar({ accion: 'focus', dir: 'up' })).ok, false);
  assert.strictEqual((await k.ejecutar({ accion: 'focus', dir: 'sideways' })).ok, false);
  const n = tablero();                                                      // nothing focused: first card
  assert.strictEqual((await n.k.ejecutar({ accion: 'focus', dir: 'left' })).ok, true); assert.deepStrictEqual(n.t.log, [['ir', 'consola', 1]]);
  const vacio = crearTeclas({ ...tablero().t, items: () => [], actual: () => null });
  assert.strictEqual((await vacio.ejecutar({ accion: 'focus', dir: 'left' })).ok, false, 'no cards');
});

test('key move: one step (a quarter of the card width), persisted through the board; not handled with no focused card', async () => {
  assert.strictEqual(pasoMover({ w: 400 }), 100); assert.strictEqual(pasoMover({ w: 80 }), 40);
  assert.deepStrictEqual(desplazar({ x: 10, y: 20, w: 400 }, 'der'), { x: 110, y: 20 });
  assert.deepStrictEqual(desplazar({ x: 10, y: 20, w: 400 }, 'arriba'), { x: 10, y: -80 });
  const { t, k, items } = tablero({ foco: 0 });
  for (const [d, esperado] of [['right', { x: 100, y: 0 }], ['down', { x: 100, y: 100 }], ['left', { x: 0, y: 100 }], ['up', { x: 0, y: 0 }]]) {
    assert.strictEqual((await k.ejecutar({ accion: 'move', dir: d })).ok, true);
    assert.deepStrictEqual({ x: items[0].c.caja.x, y: items[0].c.caja.y }, esperado, d);
  }
  assert.strictEqual(t.log.filter((l) => l[0] === 'mover').length, 4);
  assert.strictEqual((await tablero().k.ejecutar({ accion: 'move', dir: 'left' })).ok, false, 'nothing focused');
  assert.strictEqual((await k.ejecutar({ accion: 'move', dir: 'diag' })).ok, false);
});

test('key close: closes the focused card (console or outside) through the board; never anything without a focused card', async () => {
  let b = tablero({ foco: 0 });
  assert.strictEqual((await b.k.ejecutar({ accion: 'close' })).ok, true); assert.deepStrictEqual(b.t.log, [['cerrar', 'consola']]);
  b = tablero({ foco: 2 });
  assert.strictEqual((await b.k.ejecutar({ accion: 'close' })).ok, true); assert.deepStrictEqual(b.t.log, [['cerrar', 'externa']]);
  b = tablero();
  assert.strictEqual((await b.k.ejecutar({ accion: 'close' })).ok, false); assert.deepStrictEqual(b.t.log, [], 'Paddock does not close itself');
});

test('key full / new / jump', async () => {
  let b = tablero({ foco: 0 });
  assert.strictEqual((await b.k.ejecutar({ accion: 'full' })).ok, true); assert.deepStrictEqual(b.t.log, [['full']]);
  assert.strictEqual((await tablero().k.ejecutar({ accion: 'full' })).ok, false, 'no focused card');
  b = tablero();
  assert.strictEqual((await b.k.ejecutar({ accion: 'new' })).ok, true, 'new works with nothing focused'); assert.deepStrictEqual(b.t.log, [['nueva']]);
  b = tablero({ foco: 2 });
  assert.strictEqual((await b.k.ejecutar({ accion: 'jump' })).ok, true); assert.deepStrictEqual(b.t.log, [['saltar']]);
  b = tablero({ foco: 0 });
  assert.strictEqual((await b.k.ejecutar({ accion: 'jump' })).ok, false, 'a console is not an outside card'); assert.deepStrictEqual(b.t.log, []);
  assert.strictEqual((await tablero().k.ejecutar({ accion: 'jump' })).ok, false);
  const sinVentana = tablero({ foco: 2 }); sinVentana.items[2].c.ventana = null;
  assert.strictEqual((await sinVentana.k.ejecutar({ accion: 'jump' })).ok, false);
});

test('key: nothing is done while a dialog is open, and unknown actions are refused', async () => {
  const b = tablero({ dialogo: true, foco: 0 });
  for (const a of ['close', 'full', 'new', 'jump']) assert.strictEqual((await b.k.ejecutar({ accion: a })).ok, false, a);
  assert.strictEqual((await b.k.ejecutar({ accion: 'focus', dir: 'right' })).ok, false);
  assert.deepStrictEqual(b.t.log, []);
  assert.strictEqual((await tablero({ foco: 0 }).k.ejecutar({ accion: 'explode' })).ok, false);
});

test('paddock-api: `tecla` needs no console id and returns the board answer; without a board it says so', async () => {
  const api = crearApi({ consolas: () => [], equipos: () => [], tecla: async (a) => (a.accion === 'close' ? { ok: false, error: 'No card is focused.' } : { ok: true, datos: {} }) });
  assert.deepStrictEqual(await api.manejar({ c: 0, cmd: 'tecla', args: { accion: 'full' } }), { ok: true, datos: {} });
  assert.deepStrictEqual(await api.manejar({ c: 0, cmd: 'tecla', args: { accion: 'close' } }), { ok: false, error: 'No card is focused.' });
  assert.strictEqual((await crearApi({ consolas: () => [], equipos: () => [] }).manejar({ c: 0, cmd: 'tecla', args: {} })).ok, false);
});

test('page wiring: start-up focus, visible highlight, confirm text of the real terminal, help sheet and README', () => {
  const app = leer('renderer/js/app.js');
  assert.ok(app.includes('crearTeclas(') && app.includes('asegurarFoco();') && app.includes('tecla: (a) => teclasHypr.ejecutar(a)'));
  assert.match(estilosCss(), /\.consola\.foco \{[^}]*0 0 0 2px/);
  assert.strictEqual(S.externas.cerrarTitulo('Kira'), 'Close the real terminal window of Kira?'); assert.strictEqual(S.externas.cerrarTexto, 'Enter = yes, Esc = no');
  const ay = ATAJOS.find(([t]) => t === 'Hyprland keys'); assert.ok(ay, 'help sheet has the section');
  const txt = JSON.stringify(ay);
  for (const t of ['Super ← ↑ ↓ →', 'Super Shift ← ↑ ↓ →', 'Super Q', 'Super D', 'Super Return', 'Super Shift Return', 'Hyprland snippet']) assert.ok(txt.includes(t), t);
  assert.ok(leer('renderer/js/ayuda.js').includes('Super'));
  for (const [f, titulo] of [['docs/guide.md', 'Hyprland keys']]) {
    const r = leer(f);
    for (const t of [titulo, 'Super', 'paddock key close', 'paddock key jump', 'snippet']) assert.ok(r.includes(t), `${f}: ${t}`);
  }
  const main = fuenteMain(), pre = leer('preload.js');
  assert.ok(main.includes("manejar('externas:cerrar'") && pre.includes("'externas:cerrar'"));
});
