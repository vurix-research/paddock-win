// States from output and hooks, delivery queue, @mentions, jump with N, pasted lines.
import test from 'node:test';
import assert from 'node:assert';
import { estadoPorSalida, estadoAlSalir, estadoPorHook, proximaQueNecesita, ESTADOS } from '../renderer/js/estados.js';
import { crearCola, decidirEntrega, textoCola, lineasDe } from '../renderer/js/cola.js';
import { parsearOrden, mencionActiva, filtrarNombres, insertarMencion } from '../renderer/js/menciones.js';

test('hay cinco estados con nombre', () => {
  assert.deepStrictEqual(Object.values(ESTADOS), ['Working', 'Needs you', 'Ready', 'Error', 'Stopped', 'Paused']);
});

test('agentes sin hooks: salida en los últimos 2 s = Trabajando; silencio = Listo; proceso cerrado = Detenida', () => {
  assert.strictEqual(estadoPorSalida({ ultimaSalida: 9000, ahora: 10000, vivo: true }), 'trabajando');
  assert.strictEqual(estadoPorSalida({ ultimaSalida: 7000, ahora: 10000, vivo: true }), 'listo');
  assert.strictEqual(estadoPorSalida({ ultimaSalida: null, ahora: 10000, vivo: true }), 'listo');
  assert.strictEqual(estadoPorSalida({ ultimaSalida: 9999, ahora: 10000, vivo: false }), 'detenida');
  assert.strictEqual(estadoAlSalir({ codigo: 0, senal: 0 }), 'detenida');
  assert.strictEqual(estadoAlSalir({ codigo: 1, senal: 0 }), 'error');
  assert.strictEqual(estadoAlSalir({ codigo: 0, senal: 1 }), 'detenida'); // closed with SIGHUP
});

test('hooks: un evento cambia el estado, pero no revive un proceso cerrado', () => {
  assert.strictEqual(estadoPorHook('listo', { estado: 'trabajando' }), 'trabajando');
  assert.strictEqual(estadoPorHook('trabajando', { estado: 'necesita' }), 'necesita');
  assert.strictEqual(estadoPorHook('necesita', { estado: 'trabajando' }), 'trabajando');
  assert.strictEqual(estadoPorHook('listo', { estado: null }), 'listo');
  assert.strictEqual(estadoPorHook('detenida', { estado: 'listo' }), 'detenida');
  assert.strictEqual(estadoPorHook('error', { estado: 'trabajando' }), 'error');
});

test('N: salta de a una, en orden, y da la vuelta', () => {
  const cs = [{ id: 1, estado: 'listo' }, { id: 2, estado: 'necesita' }, { id: 3, estado: 'trabajando' }, { id: 5, estado: 'necesita' }, { id: 6, estado: 'necesita' }];
  let u = 0; const orden = [];
  for (let i = 0; i < 4; i++) { const c = proximaQueNecesita(cs, u); orden.push(c.id); u = c.id; }
  assert.deepStrictEqual(orden, [2, 5, 6, 2]);
  assert.strictEqual(proximaQueNecesita([{ id: 1, estado: 'listo' }], 0), null);
});

test('cola de entrega: Te necesita encola; Listo/Trabajando entrega; detenida rechaza', () => {
  assert.strictEqual(decidirEntrega({ vivo: true, estado: 'listo' }), 'enviar');
  assert.strictEqual(decidirEntrega({ vivo: true, estado: 'trabajando' }), 'enviar');
  assert.strictEqual(decidirEntrega({ vivo: true, estado: 'necesita' }), 'responder');   // it is the answer, not a queued order
  assert.strictEqual(decidirEntrega({ vivo: false, estado: 'detenida' }), 'rechazar');
  assert.strictEqual(decidirEntrega({ vivo: false, estado: 'listo' }), 'rechazar');
  const c = crearCola();
  assert.strictEqual(c.cantidad, 0);
  c.encolar('uno'); c.encolar('dos');
  assert.strictEqual(textoCola(1), '1 order waiting'); assert.strictEqual(textoCola(2), '2 orders waiting');
  assert.ok(!c.puedeSalir('necesita') && c.puedeSalir('listo') && c.puedeSalir('trabajando') && !c.puedeSalir('detenida'));
  assert.deepStrictEqual(c.vaciar(), ['uno', 'dos']);
  assert.strictEqual(c.cantidad, 0);
});

test('pegar: cuenta líneas sin los saltos del final', () => {
  assert.strictEqual(lineasDe('una'), 1);
  assert.strictEqual(lineasDe('una\n'), 1);
  assert.strictEqual(lineasDe('a\nb\r\nc'), 3);
  assert.strictEqual(lineasDe(Array.from({ length: 14 }, (_, i) => 'l' + i).join('\n')), 14);
  assert.strictEqual(lineasDe(''), 0);
});

const N = ['Kira', 'Vex', 'Kira 2', 'Oru'];
test('@menciones: una, varias, con espacios en el nombre, sin importar mayúsculas', () => {
  assert.deepStrictEqual(parsearOrden('@Kira corré los tests', N), { destinos: ['Kira'], texto: 'corré los tests', desconocidas: [] });
  assert.deepStrictEqual(parsearOrden('@Kira @Vex revisen el PR', N).destinos, ['Kira', 'Vex']);
  assert.deepStrictEqual(parsearOrden('@kira 2 hola', N), { destinos: ['Kira 2'], texto: 'hola', desconocidas: [] });
  assert.deepStrictEqual(parsearOrden('@Kira 2', N).destinos, ['Kira 2']);
  assert.deepStrictEqual(parsearOrden('hacé esto @Oru', N), { destinos: ['Oru'], texto: 'hacé esto', desconocidas: [] });
  assert.deepStrictEqual(parsearOrden('@Kira @Kira hola', N).destinos, ['Kira']);
});

test('@menciones: sin mención, desconocidas y arrobas que no son menciones (mail)', () => {
  assert.deepStrictEqual(parsearOrden('corré los tests', N), { destinos: [], texto: 'corré los tests', desconocidas: [] });
  assert.deepStrictEqual(parsearOrden('@Zoe hola', N), { destinos: [], texto: 'hola', desconocidas: ['Zoe'] });
  assert.deepStrictEqual(parsearOrden('write to ana@example.com', N), { destinos: [], texto: 'write to ana@example.com', desconocidas: [] });
  assert.deepStrictEqual(parsearOrden('@Anabel hola', N).desconocidas, ['Anabel']); // "Kira" is not a valid prefix of "Anabel"
  assert.deepStrictEqual(parsearOrden('@Kira, hola', N), { destinos: ['Kira'], texto: ', hola'.replace(', ', ', ').trim(), desconocidas: [] });
});

test('@ en curso: lista filtrada e inserción del nombre elegido', () => {
  assert.deepStrictEqual(mencionActiva('hola @', 6), { desde: 5, consulta: '' });
  assert.deepStrictEqual(mencionActiva('hola @Ki', 8), { desde: 5, consulta: 'Ki' });
  assert.strictEqual(mencionActiva('hola', 4), null);
  assert.strictEqual(mencionActiva('mail@x', 6), null);
  assert.strictEqual(mencionActiva('@Kira hola', 9, N), null);
  assert.deepStrictEqual(filtrarNombres(N, 'ki'), ['Kira', 'Kira 2']);
  assert.deepStrictEqual(filtrarNombres(N, ''), N);
  assert.deepStrictEqual(insertarMencion('hola @Ki y más', 8, 'Kira'), { texto: 'hola @Kira  y más', cursor: 11 });
  assert.deepStrictEqual(insertarMencion('@', 1, 'Vex'), { texto: '@Vex ', cursor: 5 });
});
