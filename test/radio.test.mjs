// Radio: the list of what the agents ask (consoles of Paddock + outside sessions) and what each answer sends.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pedidos, respuesta, teclaRadio, crearEnviados, firma, ESPERA_ENVIADO_MS } from '../renderer/js/radio-core.js';

const claude = { id: 'claude', nombre: 'Claude Code' };
const consolas = [
  { id: 1, nombre: 'Kira', color: '#5B9DFF', proyecto: 'web', agente: claude, estado: 'necesita', mensaje: 'Claude needs your permission to use Bash', desde: 2000, vivo: true, lineas: ['rm -rf dist', '❯ 1. Yes'] },
  { id: 2, nombre: 'Vex', agente: claude, estado: 'trabajando', mensaje: '', desde: 100, vivo: true },
  { id: 3, nombre: 'Nox', agente: { id: 'codex', nombre: 'Codex' }, estado: 'necesita', mensaje: 'Which branch should I use?', desde: 500, vivo: true },
  { id: 4, nombre: 'Ivo', agente: claude, estado: 'necesita', mensaje: 'x', desde: 1, vivo: false },
];
const externas = [
  { id: 'aa', nombre: 'Luna', proyecto: 'api', estado: 'necesita', desde: 1000, puedeOrdenes: true, pedido: { tipo: 'permiso', texto: 'Bash', detalle: 'git push --force', espera: '' } },
  { id: 'bb', nombre: 'Sol', estado: 'necesita', desde: 3000, puedeOrdenes: false, pedido: { tipo: 'pregunta', preguntas: [{ pregunta: 'Which db?', opciones: [{ label: 'Postgres', descripcion: 'default' }, { label: 'SQLite' }] }] } },
  { id: 'cc', nombre: 'Fin', estado: 'necesita', desde: 5, fin: true, puedeOrdenes: true, pedido: null },
  { id: 'dd', nombre: 'bash', estado: 'necesita', desde: 5, tipo: 'shell', puedeOrdenes: true },
  { id: 'ee', nombre: 'Mar', estado: 'listo', desde: 5, puedeOrdenes: true },
];

test('pedidos: only who needs you and is alive, the one waiting longest first', () => {
  const l = pedidos({ consolas, externas });
  assert.deepEqual(l.map((i) => i.nombre), ['Nox', 'Luna', 'Kira', 'Sol']);
  assert.deepEqual(l.map((i) => i.clave), ['c3', 'xaa', 'c1', 'xbb']);
  assert.deepEqual(pedidos(), []);
});

test('pedidos: kind, text, detail and options of each request', () => {
  const [nox, luna, kira, sol] = pedidos({ consolas, externas });
  assert.equal(kira.tipo, 'permiso'); assert.equal(kira.texto, 'Claude needs your permission to use Bash'); assert.deepEqual(kira.lineas, ['rm -rf dist', '❯ 1. Yes']);
  assert.equal(nox.tipo, 'pregunta'); assert.equal(nox.conEsc, false);
  assert.equal(luna.tipo, 'permiso'); assert.equal(luna.detalle, 'git push --force'); assert.equal(luna.puede, true);
  assert.equal(sol.tipo, 'pregunta'); assert.equal(sol.texto, 'Which db?'); assert.equal(sol.puede, false);
  assert.deepEqual(sol.opciones, [{ tecla: '1', texto: 'Postgres', nota: 'default' }, { tecla: '2', texto: 'SQLite', nota: '' }]);
});

test('respuesta: S = key 1, N = Esc, an option = its number, text = Esc then the text for a known agent', () => {
  const [nox, luna, kira, sol] = pedidos({ consolas, externas });
  assert.deepEqual(respuesta(kira, 'si'), [{ tipo: 'tecla', dato: '1' }]);
  assert.deepEqual(respuesta(luna, 'no'), [{ tipo: 'tecla', dato: '\x1b' }]);
  assert.deepEqual(respuesta(kira, 'texto', '  use npm run build \x07 '), [{ tipo: 'tecla', dato: '\x1b' }, { tipo: 'texto', dato: 'use npm run build' }]);
  assert.deepEqual(respuesta(nox, 'texto', 'main'), [{ tipo: 'texto', dato: 'main' }]);
  // never Yes / No to a question, never an empty text, never an option that is not there
  assert.equal(respuesta(nox, 'si'), null); assert.equal(respuesta(nox, 'no'), null);
  assert.equal(respuesta(kira, 'texto', '   '), null); assert.equal(respuesta(kira, 'opcion', '3'), null);
  // a session that cannot take orders is answered in its terminal
  assert.equal(respuesta(sol, 'opcion', '1'), null); assert.equal(respuesta(sol, 'texto', 'hi'), null);
  const sol2 = { ...sol, puede: true };
  assert.deepEqual(respuesta(sol2, 'opcion', '2'), [{ tipo: 'tecla', dato: '2' }]);
  assert.equal(respuesta(null, 'si'), null);
});

test('teclaRadio: J K move, S N R only where they apply, Enter opens, Esc closes', () => {
  const [nox, , kira, sol] = pedidos({ consolas, externas });
  assert.deepEqual(teclaRadio(kira, 'j'), { accion: 'bajar' }); assert.deepEqual(teclaRadio(kira, 'ArrowUp'), { accion: 'subir' });
  assert.deepEqual(teclaRadio(kira, 'S'), { accion: 'si' }); assert.deepEqual(teclaRadio(kira, 'n'), { accion: 'no' }); assert.deepEqual(teclaRadio(kira, 'r'), { accion: 'escribir' });
  assert.equal(teclaRadio(nox, 's'), null); assert.equal(teclaRadio(nox, 'n'), null); assert.deepEqual(teclaRadio(nox, 'r'), { accion: 'escribir' });
  assert.equal(teclaRadio(sol, 'r'), null); assert.equal(teclaRadio(sol, '1'), null);
  assert.deepEqual(teclaRadio({ ...sol, puede: true }, '2'), { accion: 'opcion', valor: '2' }); assert.equal(teclaRadio({ ...sol, puede: true }, '3'), null);
  assert.deepEqual(teclaRadio(sol, 'Enter'), { accion: 'abrir' }); assert.deepEqual(teclaRadio(null, 'Escape'), { accion: 'cerrar' });
  assert.equal(teclaRadio(null, 's'), null); assert.equal(teclaRadio(kira, 'x'), null);
});

test('one answer per request: it stays "sent" until the request changes or the wait runs out', () => {
  let t = 1000; const e = crearEnviados(() => t);
  const [, , kira] = pedidos({ consolas, externas });
  assert.equal(e.enviado(kira), false);
  e.marcar(kira); assert.equal(e.enviado(kira), true);
  const otra = { ...kira, desde: kira.desde + 5 };   // the agent asked again: a new request
  assert.notEqual(firma(otra), firma(kira)); assert.equal(e.enviado(otra), false);
  e.marcar(kira); t += ESPERA_ENVIADO_MS + 1; assert.equal(e.enviado(kira), false);
  e.marcar(kira); e.limpiar(new Set()); assert.equal(e.enviado(kira), false);
});
