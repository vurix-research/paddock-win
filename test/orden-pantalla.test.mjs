// Screen order: rail in three groups, music in the dock, Pause all only when it can act, the empty board guide, and the
// migration of the Customize values saved by the older layout.
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { migrarInterfaz, VERSION_INTERFAZ, BLOQUES, limpiarOcultos, limpiarPosiciones } from '../renderer/js/interfaz.js';
import { mejorLugar } from '../renderer/js/guia-vacia.js';
import { intervaloSonando, PASO_ESPERA_MS } from '../renderer/js/sonando.js';
import { resolver } from '../renderer/js/teclas-tablero.js';

const require = createRequire(import.meta.url);
const leer = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const { fuenteMain } = (await import('node:module')).createRequire(import.meta.url)('./fuente-main.js');

test('migration: an older screen (Music and Checklist on the rail, Note and Draw hidden) moves to the three groups', () => {
  const viejo = { oculto: ['borrar', 'imagen', 'lapiz', 'lista', 'nota', 'dock'], orden: ['terminal', 'nueva', 'grupo', 'musica', 'nota', 'lista', 'lapiz', 'imagen', 'presets', 'borrar', 'uso', 'sistema'],
    pantallas: [{ nombre: 'Study', oculto: ['musica', 'nota', 'zoom'], orden: ['w-reloj', 'presets', 'activas'], posiciones: { dock: { x: 0.5, y: 1 } } }] };
  const m = migrarInterfaz(viejo);
  assert.deepStrictEqual(m.oculto, ['dock'], 'removed ids go; Note and Draw come back (they are the middle group now)');
  assert.deepStrictEqual(m.orden, ['uso', 'sistema'], 'the rail order is forgotten, other rows keep theirs');
  assert.deepStrictEqual(m.pantallas, [{ nombre: 'Study', oculto: ['nota', 'zoom'], orden: ['activas'], posiciones: { dock: { x: 0.5, y: 1 } } }], 'profiles keep what they hid');
  assert.deepStrictEqual(migrarInterfaz({}), { oculto: [], orden: [], pantallas: [] });
  assert.deepStrictEqual(migrarInterfaz({ oculto: 'x', orden: null, pantallas: 3 }), { oculto: [], orden: [], pantallas: [] });
  assert.ok(VERSION_INTERFAZ >= 2);
  // whatever is left over is still dropped by the usual cleaning
  assert.deepStrictEqual(limpiarOcultos(['musica', 'lista', 'imagen', 'borrar', 'seleccionar', 'nota']), ['nota']);
  assert.deepStrictEqual(limpiarPosiciones({ atajos: { x: 0, y: 1 }, dock: { x: 0.2, y: 1 } }), { dock: { x: 0.2, y: 1 } }, 'Shortcuts is no longer a floating block');
});

test('rail blocks: three groups in Customize, the ? is the Shortcuts block, removed tools are not blocks', () => {
  const izq = BLOQUES.filter((b) => b.grupo === 'izq').map((b) => b.id);
  assert.deepStrictEqual(izq, ['terminal', 'nueva', 'grupo', 'nota', 'vista', 'lapiz', 'presets', 'atajos']);
  assert.strictEqual(BLOQUES.find((b) => b.id === 'atajos').sel, '#b-ayuda');
  for (const id of ['musica', 'lista', 'imagen', 'borrar', 'seleccionar']) assert.ok(!BLOQUES.some((b) => b.id === id), id);
});

test('settings: interfazVersion is a small integer, Shortcuts has no saved place', () => {
  const A = require('../main/ajustes.js');
  assert.strictEqual(A.limpiar({}).interfazVersion, 0);
  assert.strictEqual(A.limpiar({ interfazVersion: 2 }).interfazVersion, 2);
  for (const v of ['2', -1, 1.5, 1000]) assert.strictEqual(A.limpiar({ interfazVersion: v }).interfazVersion, 0, String(v));
  assert.deepStrictEqual(A.limpiar({ posiciones: { atajos: { x: 0, y: 1 } } }).posiciones, {});
  assert.ok(/'pantalla', 'interfazVersion',/.test(fuenteMain()), 'the page may save it');
});

test('music in the top bar: asks every second while something shows, slowly while it waits, never without a place to show it', () => {
  assert.strictEqual(intervaloSonando({ tarjeta: true }), 1000);
  assert.strictEqual(intervaloSonando({ mini: true, hay: true }), 1000);
  assert.strictEqual(intervaloSonando({ mini: true, hay: false }), PASO_ESPERA_MS);
  assert.strictEqual(intervaloSonando({ mini: true, falta: true }), 0, 'no playerctl: the top bar stops asking');
  assert.strictEqual(intervaloSonando({}), 0);
  const app = leer('renderer/js/app.js'), html = leer('renderer/index.html');
  assert.ok(app.includes("document.querySelector('.barra .der').prepend(nodos.sonando.montarMini(") && !app.includes('dock.ponerInicio(nodos.sonando'), 'the small player sits in the top bar, not in the dock');
  assert.ok(!html.includes('b-musica') && !/S\.riel\.musica/.test(app), 'no Music button on the rail nor in the right-click menu');
  assert.ok(leer('renderer/js/cajon.js').includes("['musica', 'musica', () => agregar('musica')]"), 'the big card stays in the Widgets drawer and can be pinned to the left toolbar');
  assert.ok(leer('main/ajustes.js').includes("WIDGETS_RIEL = Object.freeze(['musica',"), 'a pinned Now playing survives a restart');
  assert.ok(leer('renderer/js/interfaz.js').includes("{ id: 'reproductor', grupo: 'arriba', sel: '.barra-musica' }"), 'the top bar player is a Customize block');
});

test('empty board guide: the spot that covers least, middle first', () => {
  const zona = { l: 100, t: 100, w: 1000, h: 600 }, tam = { w: 400, h: 150 };
  assert.deepStrictEqual(mejorLugar(zona, tam, []), { l: 400, t: 325 });
  const nube = { l: 450, t: 250, w: 300, h: 300 };   // the cloud core in the middle → lower third
  const p = mejorLugar(zona, tam, [nube]);
  assert.ok(p.t >= 550 || p.t + 150 <= 250, JSON.stringify(p));
  const html = leer('renderer/js/app.js');
  assert.ok(html.includes("c.tipo !== 'app'"), 'app blocks do not count as work on the board');
  const S = leer('renderer/js/strings.js');
  assert.ok(/vista: 'Open a page', vistaTecla: 'Preview'/.test(S));
});

test('Pause all: hidden while no Paddock console runs or is paused; G opens the Group panel; Esc drops a board tool', () => {
  const app = leer('renderer/js/app.js'), html = leer('renderer/index.html');
  assert.ok(/id="b-pausa" hidden/.test(html), 'hidden until a console runs');
  assert.ok(app.includes('congelables(lista).length + congeladas(lista).length > 0') && app.includes("pausa: () => alternarPausa()"));
  const ctx = { dialogo: false, enTerminal: false, escribiendo: false, enBoton: false, item: null };
  assert.deepStrictEqual(resolver({ key: 'g' }, ctx), { accion: 'panelGrupo' });
  assert.strictEqual(resolver({ key: 'g', ctrlKey: true }, ctx), null);
  assert.ok(app.includes("if (r.accion === 'panelGrupo') { e.preventDefault(); abrirGrupo(); return true; }"));
  assert.ok(app.includes("nodos.herramienta !== 'seleccionar') { nodos.usar('seleccionar'); return; }"));
});
