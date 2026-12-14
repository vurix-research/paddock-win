// Pause all / Resume all, page side: which consoles freeze, and the laps bookkeeping (never resume a lap the user paused).
import test from 'node:test';
import assert from 'node:assert';
import { crearFreno, congelables, congeladas, accionFreno, MOTIVO_FRENO } from '../renderer/js/pausa-core.js';
import { crearMotor } from '../renderer/js/loops-core.js';

function motorDePrueba() {
  let t = 1_000_000;
  const estados = new Map([[1, 'listo'], [2, 'trabajando'], [3, 'listo']]);
  const motor = crearMotor({ io: { estado: (id) => estados.get(id) ?? null, enviar: () => 'en cola', objetivo: async () => 1 }, ahora: () => t, alCambiar: () => {}, alEvento: () => {} });
  const crear = (consola) => motor.crear({ consola, instruccion: 'go on', disparador: { tipo: 'cada', minutos: 5 }, tope: 5 });
  return { motor, crear, avanzar: (ms) => { t += ms; } };
}

test('only live consoles that are not stopped, in error or already paused can be frozen', () => {
  const cs = [
    { id: 1, pty: 4, estado: 'trabajando' }, { id: 2, pty: null, estado: 'detenida' }, { id: 3, pty: 5, estado: 'error' },
    { id: 4, pty: 6, estado: 'necesita' }, { id: 5, pty: 7, estado: 'pausada', congelada: { estado: 'listo' } }, { id: 6, estado: 'listo' },
  ];
  assert.deepStrictEqual(congelables(cs).map((c) => c.id), [1, 4]);
  assert.deepStrictEqual(congeladas(cs).map((c) => c.id), [5]);
});

test('Pause all pauses running laps; Resume all resumes exactly those', () => {
  const { motor, crear } = motorDePrueba();
  const a = crear(1), b = crear(2), c = crear(3);
  assert.ok(a && b && c, 'laps created');
  motor.pausar(c.id);   // paused by the user before the brake
  const f = crearFreno(motor);
  assert.strictEqual(f.pausarLaps(), 2);
  assert.strictEqual(a.estado, 'pausado'); assert.strictEqual(a.motivoPausa, MOTIVO_FRENO);
  assert.strictEqual(c.motivoPausa, 'Paused', 'the user pause is not taken over');
  assert.strictEqual(f.lapsRetenidos(), 2);
  assert.strictEqual(f.reanudarLaps(), 2);
  assert.strictEqual(a.estado, 'activo'); assert.strictEqual(b.estado, 'activo');
  assert.strictEqual(c.estado, 'pausado', 'the lap the user had paused stays paused');
  assert.strictEqual(f.lapsRetenidos(), 0);
  assert.strictEqual(f.reanudarLaps(), 0, 'nothing left to resume');
});

test('a lap resumed or stopped by hand during the pause is left alone; one paused again by hand stays paused', () => {
  const { motor, crear } = motorDePrueba();
  const a = crear(1), b = crear(2), c = crear(3);
  const f = crearFreno(motor);
  f.pausarLaps();
  motor.reanudar(a.id);                 // resumed by hand
  motor.detener(b.id);                  // stopped by hand
  motor.reanudar(c.id); motor.pausar(c.id);   // resumed, then paused again by the user
  assert.strictEqual(f.lapsRetenidos(), 0);
  assert.strictEqual(f.reanudarLaps(), 0);
  assert.strictEqual(a.estado, 'activo');
  assert.strictEqual(b.estado, 'terminado');
  assert.strictEqual(c.estado, 'pausado');
});

test('the top-bar control offers Resume all while anything is held', () => {
  assert.strictEqual(accionFreno({}), 'pausar');
  assert.strictEqual(accionFreno({ consolasPausadas: 1 }), 'reanudar');
  assert.strictEqual(accionFreno({ lapsRetenidos: 2 }), 'reanudar');
  assert.strictEqual(accionFreno({ consolasPausadas: 0, lapsRetenidos: 0 }), 'pausar');
});
