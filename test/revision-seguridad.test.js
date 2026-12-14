// Regression tests of the security/robustness review: `paddock dictate --send` from inside a console keeps the Connect rules,
// `paddock wait` on a console that was closed meanwhile does not wait for the timeout, and a stalled transcription body times out.
const test = require('node:test');
const assert = require('node:assert');
const { transcribirApi } = require('../main/voz');

const agente = { id: 'claude', nombre: 'Claude' };
const consola = (id, nombre, extra = {}) => ({ id, nombre, estado: 'listo', cwd: '/p', agente, rol: '', conectadas: new Set(), ...extra });

test('paddock dictate --send run from inside a console obeys the Connect rules; without a console id the old reach stays', async () => {
  const { crearApi } = await import('../renderer/js/paddock-api.js');
  const log = [];
  const cons = [consola(1, 'Kira'), consola(2, 'Orq', { orq: true, conectadas: new Set([3]) }), consola(3, 'Vex')];
  const tab = { consolas: () => cons, equipos: () => [], enviar: (c, t) => { log.push([c.nombre, t]); return 'enviada'; }, ahora: () => 1,
    dormir: async () => {}, dictar: (t) => log.push(['barra', t]), leer: () => [] };
  const api = crearApi(tab);
  // Kira is not connected to Vex: a console cannot type into it through `dictate --send`
  let r = await api.manejar({ c: 1, cmd: 'dictar', args: { texto: 'hola', destino: '@Vex' } });
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /Permission denied: Kira is not connected to Vex/);
  assert.deepStrictEqual(log, [], 'nothing was delivered');
  // the orchestrator is connected to Vex: delivered, answered like `paddock send`
  r = await api.manejar({ c: 2, cmd: 'dictar', args: { texto: 'go', destino: '@Vex' } });
  assert.deepStrictEqual(r, { ok: true, datos: { modo: 'enviado', resultados: [{ nombre: 'Vex', resultado: 'enviada' }] } });
  // without a console id (a voice assistant outside the board) the target is reached as before
  r = await api.manejar({ cmd: 'dictar', args: { texto: 'voz', destino: '@Vex' } });
  assert.deepStrictEqual(r.datos.resultados, [{ nombre: 'Vex', resultado: 'enviada' }]);
  // from a console, without --send, the text only goes to the order bar
  r = await api.manejar({ c: 1, cmd: 'dictar', args: { texto: 'solo barra' } });
  assert.deepStrictEqual(r, { ok: true, datos: { modo: 'barra' } });
  assert.deepStrictEqual(log.slice(-1), [['barra', 'solo barra']]);
});

test('paddock wait: a console closed while we wait answers Stopped, it does not sit until the timeout', async () => {
  const { crearApi } = await import('../renderer/js/paddock-api.js');
  const origen = consola(1, 'Orq', { orq: true, conectadas: new Set([5]) });
  const hijo = consola(5, 'Kira', { estado: 'trabajando' });
  let cons = [origen, hijo], reloj = 0;
  const tab = { consolas: () => cons, equipos: () => [], enviar: () => 'enviada', ahora: () => reloj, dictar: () => {}, leer: () => [],
    dormir: async (ms) => { reloj += ms; if (reloj > 100) cons = [origen]; } };   // after 200 ms the board no longer has Kira
  const r = await crearApi(tab).manejar({ c: 1, cmd: 'esperar', args: { destino: '@Kira', timeout: 600 } });
  assert.deepStrictEqual(r, { ok: true, datos: { nombre: 'Kira', estado: 'detenida' } });
  assert.ok(reloj < 600000, 'it stopped right away, not at the timeout');
});

test('voice: a transcription service that sends its headers and then stalls times out instead of hanging', async () => {
  const fetchFn = async () => ({ ok: true, status: 200, text: () => new Promise(() => {}) });   // the body never arrives
  await assert.rejects(transcribirApi({ url: 'https://voz.test/v1', clave: '', modelo: 'whisper-1', audio: Buffer.from('audio'), fetchFn, timeoutMs: 50 }),
    /took too long/);
});

test('paddock dictate --send without @name reaches only the focused card; with @name it still works and obeys Connect', async () => {
  const { crearApi } = await import('../renderer/js/paddock-api.js');
  const { parsear } = require('../main/paddock-cli');
  // the CLI: `--send "text"` is text for the focused card; `--send @X "text"` and `--send=@X` keep their target
  assert.deepStrictEqual(parsear(['dictate', '--send', 'fix', 'it']).opc, { enviar: true });
  assert.deepStrictEqual(parsear(['dictate', '--send', 'fix', 'it']).pos, ['fix', 'it']);
  assert.deepStrictEqual(parsear(['dictate', 'fix', 'it', '--send']).opc, { enviar: true });
  assert.strictEqual(parsear(['dictate', '--send', '@Vex', 'go']).opc.enviar, '@Vex');
  assert.strictEqual(parsear(['dictate', '--send=@Vex', 'go']).opc.enviar, '@Vex');

  const log = [], ext = [];
  const cons = [consola(1, 'Kira'), consola(2, 'Orq', { orq: true, conectadas: new Set([3]) }), consola(3, 'Vex')];
  let foco = { tipo: 'consola', c: cons[2] };
  const tab = { consolas: () => cons, equipos: () => [], enviar: (c, t) => { log.push([c.nombre, t]); return 'enviada'; }, ahora: () => 1,
    dormir: async () => {}, dictar: () => {}, leer: () => [], enfocada: () => foco,
    externas: () => [], enviarExterna: async (x, t) => { ext.push([x.nombre, t]); return 'enviada'; } };
  const api = crearApi(tab);
  // voice (no console id): only the focused console gets it, nobody else
  let r = await api.manejar({ cmd: 'dictar', args: { texto: 'voz', enfocada: true } });
  assert.deepStrictEqual(r, { ok: true, datos: { modo: 'enviado', resultados: [{ nombre: 'Vex', resultado: 'enviada' }] } });
  assert.deepStrictEqual(log, [['Vex', 'voz']]);
  // nothing focused: refused, nothing delivered
  foco = null;
  r = await api.manejar({ cmd: 'dictar', args: { texto: 'x', enfocada: true } });
  assert.strictEqual(r.ok, false); assert.match(r.error, /No card is focused/);
  // from inside a console: the focused console must be connected to it
  foco = { tipo: 'consola', c: cons[2] };
  r = await api.manejar({ c: 1, cmd: 'dictar', args: { texto: 'x', enfocada: true } });
  assert.strictEqual(r.ok, false); assert.match(r.error, /Permission denied: Kira is not connected to Vex/);
  r = await api.manejar({ c: 2, cmd: 'dictar', args: { texto: 'ok', enfocada: true } });
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(log, [['Vex', 'voz'], ['Vex', 'ok']]);
  // a focused outside card: voice reaches it, a plain console cannot
  foco = { tipo: 'externa', c: { id: 'x1', nombre: 'Zed' } };
  r = await api.manejar({ c: 1, cmd: 'dictar', args: { texto: 'no', enfocada: true } });
  assert.strictEqual(r.ok, false); assert.match(r.error, /only an orchestrator/);
  r = await api.manejar({ cmd: 'dictar', args: { texto: 'si', enfocada: true } });
  assert.strictEqual(r.ok, true); assert.deepStrictEqual(ext, [['Zed', 'si']]);
  // an explicit @name still works and keeps the Connect rule
  r = await api.manejar({ c: 1, cmd: 'dictar', args: { texto: 'h', destino: '@Vex' } });
  assert.strictEqual(r.ok, false);
  r = await api.manejar({ cmd: 'dictar', args: { texto: 'h', destino: '@Kira' } });
  assert.deepStrictEqual(r.datos.resultados, [{ nombre: 'Kira', resultado: 'enviada' }]);
});
