// Automatic groups: sessions on the same project group by themselves; manual teams and the user's "ungroup" are respected.
import test from 'node:test';
import assert from 'node:assert';
import { planAutoGrupos, nombreProyecto, cadena } from '../renderer/js/autogrupos-core.js';

const m = (key, proyecto, equipo = null) => ({ key, proyecto, equipo });

test('two sessions on one project make a new automatic team; one alone does not', () => {
  const r = planAutoGrupos({ miembros: [m('x:a', '/p/acme'), m('x:b', '/p/acme'), m('c:1', '/p/otro')] });
  assert.deepStrictEqual(r.crear, [{ proyecto: '/p/acme', keys: ['x:a', 'x:b'] }]);
  assert.deepStrictEqual(r.asignar, []); assert.deepStrictEqual(r.soltar, []);
});

test('a third session joins the existing automatic team', () => {
  const equipos = [{ id: 7, auto: true, proyecto: '/p/acme' }];
  const r = planAutoGrupos({ miembros: [m('x:a', '/p/acme', 7), m('x:b', '/p/acme', 7), m('c:3', '/p/acme')], equipos });
  assert.deepStrictEqual(r.crear, []);
  assert.deepStrictEqual(r.asignar, [{ equipo: 7, keys: ['c:3'] }]);
});

test('manual teams, vetoed projects and members taken out are left alone', () => {
  const equipos = [{ id: 2, nombre: 'Mine' }];
  assert.deepStrictEqual(planAutoGrupos({ miembros: [m('x:a', '/p', 2), m('x:b', '/p', 2)], equipos }).crear, []);
  assert.deepStrictEqual(planAutoGrupos({ miembros: [m('x:a', '/p', 2), m('x:b', '/p')], equipos }).crear, []);   // only one free
  assert.deepStrictEqual(planAutoGrupos({ miembros: [m('x:a', '/p'), m('x:b', '/p')], vetados: ['/p'] }).crear, []);
  assert.deepStrictEqual(planAutoGrupos({ miembros: [m('x:a', '/p'), m('x:b', '/p')], sueltos: ['x:b'] }).crear, []);
});

test('an automatic team with one member left comes apart; a member on another project leaves it', () => {
  const equipos = [{ id: 7, auto: true, proyecto: '/p' }];
  assert.deepStrictEqual(planAutoGrupos({ miembros: [m('x:a', '/p', 7)], equipos }).soltar, [{ equipo: 7, keys: ['x:a'], disolver: true }]);
  const r = planAutoGrupos({ miembros: [m('x:a', '/p', 7), m('x:b', '/p', 7), m('x:c', '/q', 7)], equipos });
  assert.deepStrictEqual(r.soltar, [{ equipo: 7, keys: ['x:c'], disolver: false }]);
});

test('project names and the chain of lines', () => {
  assert.strictEqual(nombreProyecto('/srv/code/acme/'), 'acme');
  const caja = (x) => ({ x, y: 0, w: 100, h: 100 });
  assert.deepStrictEqual(cadena([{ key: 'b', caja: caja(500) }, { key: 'a', caja: caja(0) }, { key: 'c', caja: caja(900) }]), [['a', 'b'], ['b', 'c']]);
  assert.deepStrictEqual(cadena([{ key: 'a', caja: caja(0) }]), []);
});

import { juntar, archivosEnComun, urlsEnVista } from '../renderer/js/autogrupos-core.js';
import { lugarLibre } from '../renderer/js/geometria.js';
import { urlsLocales } from '../renderer/js/vista-core.js';
import { solapan } from '../renderer/js/geometria.js';

test('gathering: a far member moves next to the team without overlapping; a near one stays', () => {
  const f = { x: 1000, y: 0, w: 500, h: 300 };
  const lejos = { key: 'x:b', caja: { x: -2000, y: 900, w: 500, h: 300 } }, cerca = { key: 'x:c', caja: { x: 1550, y: 0, w: 500, h: 300 } };
  const r = juntar({ fijos: [f], moviles: [lejos, cerca], ocupadas: [], libre: (o, t, c) => lugarLibre(o, t, c, { reservada: null }) });
  assert.strictEqual(r.length, 1); assert.strictEqual(r[0].key, 'x:b');
  const nueva = { x: r[0].x, y: r[0].y, w: 500, h: 300 };
  assert.ok(!solapan(nueva, f) && !solapan(nueva, cerca.caja));
  assert.ok(Math.hypot(nueva.x - f.x, nueva.y - f.y) < 900);
  assert.deepStrictEqual(juntar({ fijos: [], moviles: [lejos], libre: lugarLibre }), []);
});

test('same file: only files both sessions edited recently', () => {
  const now = 100 * 60 * 1000;
  const a = [['/r/src/app.js', now - 1000], ['/r/old.js', now - 60 * 60 * 1000], ['/r/x.css', now]];
  const b = [['/r/src/app.js', now - 5000], ['/r/old.js', now], ['/r/y.css', now]];
  assert.deepStrictEqual(archivosEnComun(a, b, now), ['app.js']);
  assert.deepStrictEqual(archivosEnComun(undefined, b, now), []);
});

test('local pages in a session view: assistant text only, no repeats', () => {
  const v = { entradas: [{ k: 'u', t: 'open http://localhost:1/' }, { k: 'a', t: 'Running at http://localhost:5173/' }, { k: 'h', t: 'Bash(npm run dev)' }, { k: 'a', t: 'again http://localhost:5173/' }] };
  assert.deepStrictEqual(urlsEnVista(v, urlsLocales), ['http://localhost:5173/']);
  assert.deepStrictEqual(urlsEnVista(null, urlsLocales), []);
});

// ---------- talk / topic teams inside a project ----------
import { vinculos, clavesAuto, acomodar, SEP } from '../renderer/js/autogrupos-core.js';
const T0 = 1e12;
const s = (key, extra = {}) => ({ key, proyecto: '/p/acme', equipo: null, nombres: [], contactos: [], editados: [], ...extra });

test('sessions that message each other are linked; same project files link too; outside files do not', () => {
  const a = s('x:a', { nombres: ['Agrupación automática de terminales'], contactos: [] });
  const b = s('x:b', { nombres: ['Organización de subagentes'], contactos: [['Agrupación automática de terminales', T0]] });
  const c = s('x:c', { editados: [['/p/acme/src/teams.js', T0], ['/srv/notes/diario.md', T0]] });
  const d = s('x:d', { editados: [['/p/acme/src/teams.js', T0 - 1000]] });
  const e = s('x:e', { editados: [['/srv/notes/diario.md', T0]] });
  const l = vinculos([a, b, c, d, e], T0);
  assert.deepStrictEqual(l, [{ a: 'x:a', b: 'x:b', tipo: 'msg', archivos: [] }, { a: 'x:c', b: 'x:d', tipo: 'tema', archivos: ['teams.js'] }]);
});

test('clavesAuto: linked sessions get their own key, the rest the project; existing talk teams are kept', () => {
  const ms = [s('x:a', { nombres: ['Alpha session name'] }), s('x:b', { contactos: [['Alpha session name', T0]] }), s('x:c'), s('x:d')];
  const r = clavesAuto({ miembros: ms, ahora: T0 });
  assert.strictEqual(r.clave.get('x:a'), '/p/acme' + SEP + 'x:a');
  assert.strictEqual(r.clave.get('x:b'), '/p/acme' + SEP + 'x:a');
  assert.strictEqual(r.clave.get('x:c'), '/p/acme');
  assert.strictEqual(r.nombre.get('/p/acme' + SEP + 'x:a'), 'acme · talking');
  // later the link is gone, but both stay in the team they already have
  const equipos = [{ id: 9, auto: true, proyecto: '/p/acme' + SEP + 'x:a', nombre: 'acme · talking' }];
  const r2 = clavesAuto({ miembros: [s('x:a', { equipo: 9 }), s('x:b', { equipo: 9 }), s('x:c')], equipos, ahora: T0 });
  assert.strictEqual(r2.clave.get('x:b'), '/p/acme' + SEP + 'x:a');
  assert.strictEqual(r2.clave.get('x:c'), '/p/acme');
});

test('acomodar: equal cells, no overlap, block placed by the free-spot search', () => {
  const libre = (o, tam, c) => ({ x: 100, y: 200, ...tam });
  const pos = acomodar({ cajas: [{ key: 1, w: 600, h: 372 }, { key: 2, w: 500, h: 300 }, { key: 3, w: 600, h: 372 }], libre });
  assert.deepStrictEqual(pos, [{ key: 1, x: 100, y: 200 }, { key: 2, x: 748, y: 200 }, { key: 3, x: 100, y: 620 }]);
  assert.deepStrictEqual(acomodar({ cajas: [], libre }), []);
});

test('transcript: messages sent to and received from other sessions are remembered by name', async () => {
  const { createRequire } = await import('node:module');
  const tr = createRequire(import.meta.url)('../main/transcripto.js');
  const t = tr.nuevoTail(), ts = '2026-12-10T05:00:00.000Z';
  tr.aplicar(t, { type: 'assistant', timestamp: ts, message: { content: [{ type: 'tool_use', id: 'a1', name: 'SendMessage', input: { to: 'Pantalla completa [39250e]', message: 'hola' } }] } });
  tr.aplicar(t, { type: 'attachment', timestamp: ts, attachment: { type: 'queued_command', prompt: '<cross-session-message from="uds:/x.sock" from-name="Terminal de Claude">' } });
  tr.aplicar(t, { type: 'user', timestamp: ts, message: { content: 'Another Claude session sent a message:\n<cross-session-message from="uds:/y" from-name="Kira tasks">' } });
  tr.aplicar(t, { type: 'assistant', timestamp: ts, message: { content: [{ type: 'tool_use', id: 'a2', name: 'SendMessage', input: { to: 'uds:/run/x.sock', message: 'x' } }] } });
  assert.deepStrictEqual(tr.vista(t).contactos.map(([n]) => n), ['Pantalla completa', 'Terminal de Claude', 'Kira tasks']);
});

import { esCarpetaGeneral } from '../renderer/js/autogrupos-core.js';
test('sessions merely started in the home folder never group or link; an old home team comes apart', () => {
  for (const p of ['/home/ana', '/home/ana/', '/root', '/']) assert.ok(esCarpetaGeneral(p), p);
  for (const p of ['/home/ana/proyectos/x', '/home', '/srv/code']) assert.ok(!esCarpetaGeneral(p), p);
  assert.deepStrictEqual(planAutoGrupos({ miembros: [m('x:a', '/home/ana'), m('x:b', '/home/ana')] }).crear, []);
  const equipos = [{ id: 7, auto: true, proyecto: '/home/ana' }];
  assert.deepStrictEqual(planAutoGrupos({ miembros: [m('x:a', '/home/ana', 7), m('x:b', '/home/ana', 7)], equipos }).soltar, [{ equipo: 7, keys: ['x:a', 'x:b'], disolver: true }]);
  const a = { key: 'x:a', proyecto: '/home/ana', nombres: ['A'], contactos: [['B', 1]], editados: [] }, b = { key: 'x:b', proyecto: '/home/ana', nombres: ['B'], contactos: [], editados: [] };
  assert.deepStrictEqual(vinculos([a, b]), []);
  const { clave } = clavesAuto({ miembros: [a, b] });
  assert.strictEqual(clave.get('x:a'), ''); assert.strictEqual(clave.get('x:b'), '');
});
