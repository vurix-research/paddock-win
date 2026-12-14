// Fuel: context used by a session, what fills it and how many laps are left, from its transcript.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const CB = require('../main/combustible');

const uso = (i, cr = 0, cw = 0, o = 50) => ({ input_tokens: i, cache_read_input_tokens: cr, cache_creation_input_tokens: cw, output_tokens: o });
const prompt = (t) => ({ type: 'user', message: { role: 'user', content: t } });
const resultado = (t) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'x', content: t }] } });
const respuesta = (t, u, extra = []) => ({ type: 'assistant', message: { role: 'assistant', model: 'claude-sonnet-4-5', content: [{ type: 'text', text: t }, ...extra], usage: u } });

test('context used = input + cache read + cache written of the last answer (output is not in the window yet)', () => {
  assert.equal(CB.tokensDe(uso(10, 50000, 2000, 999)), 52010);
  assert.equal(CB.tokensDe(null), 0); assert.equal(CB.tokensDe({ input_tokens: -5, cache_read_input_tokens: 'x' }), 0);
  assert.equal(CB.ventanaDe(150000), 200000); assert.equal(CB.ventanaDe(200001), 1000000);
  assert.equal(CB.porcentaje(100000, 200000), 50); assert.equal(CB.porcentaje(160000, 200000), 80); assert.equal(CB.porcentaje(999999, 200000), 100); assert.equal(CB.porcentaje(5, 0), 0);
  assert.equal(CB.AVISO, 80);
});

test('breakdown: conversation and tool output are estimated (chars / 4), the rest is system and tools; the parts add up to the total', () => {
  const ac = CB.crearAcumulador();
  ac.linea(prompt('a'.repeat(4000)));                                         // 1,000 tokens of conversation
  ac.linea(respuesta('b'.repeat(8000), uso(100, 20000, 0), [{ type: 'tool_use', name: 'Read', input: {} }]));
  ac.linea(resultado('c'.repeat(40000)));                                     // 10,000 tokens a tool brought in
  ac.linea(respuesta('d'.repeat(4000), uso(100, 39900, 0)));
  const r = ac.resultado();
  assert.equal(r.ctx, 40000); assert.equal(r.ventana, 200000); assert.equal(r.pct, 20); assert.equal(r.modelo, 'claude-sonnet-4-5');
  assert.equal(r.partes.archivos, 10000);
  assert.ok(r.partes.conversacion >= 4000 && r.partes.conversacion <= 4010, String(r.partes.conversacion));
  assert.equal(r.partes.conversacion + r.partes.archivos + r.partes.sistema, r.ctx);
  assert.equal(r.vueltas, 1);
});

test('breakdown: an estimate larger than the real count is scaled down, never above the total; an empty transcript is all zeros', () => {
  const r = CB.desglose({ ctx: 1000, conv: 8000, herr: 8000 });
  assert.equal(r.partes.conversacion + r.partes.archivos + r.partes.sistema, 1000); assert.equal(r.partes.sistema, 0); assert.equal(r.partes.conversacion, 500);
  const v = CB.crearAcumulador().resultado();
  assert.deepEqual(v, { ctx: 0, ventana: 200000, pct: 0, partes: { conversacion: 0, archivos: 0, sistema: 0 }, vueltas: 0, porVuelta: 0, restantes: null, modelo: '' });
});

test('a compaction starts the count again; subagent lines and broken lines do not count', () => {
  const ac = CB.crearAcumulador();
  ac.linea(prompt('a'.repeat(400000))); ac.linea(resultado('b'.repeat(400000))); ac.linea(respuesta('x', uso(0, 190000)));
  ac.linea({ type: 'system', subtype: 'compact_boundary' });
  ac.linea({ type: 'user', isCompactSummary: true, message: { role: 'user', content: 's'.repeat(8000) } });
  ac.linea({ type: 'assistant', isSidechain: true, message: { content: [{ type: 'text', text: 'z'.repeat(99999) }], usage: uso(0, 999999) } });
  ac.linea(null); ac.linea('nope');
  ac.linea(respuesta('ok', uso(0, 30000)));
  const r = ac.resultado();
  assert.equal(r.ctx, 30000); assert.equal(r.pct, 15); assert.equal(r.partes.archivos, 0);
  assert.ok(r.partes.conversacion >= 2000 && r.partes.conversacion < 2100);
});

test('laps left: average growth of the last laps; unknown with fewer than two, or when it is not growing', () => {
  assert.deepEqual(CB.vueltasRestantes([10000, 20000, 30000], 30000, 200000), { porVuelta: 10000, restantes: 17 });
  assert.deepEqual(CB.vueltasRestantes([150000, 160000], 160000, 200000), { porVuelta: 10000, restantes: 4 });
  assert.deepEqual(CB.vueltasRestantes([50000], 50000, 200000), { porVuelta: 0, restantes: null });
  assert.deepEqual(CB.vueltasRestantes([90000, 30000], 30000, 200000), { porVuelta: 0, restantes: null });       // a drop = a compaction
  assert.deepEqual(CB.vueltasRestantes([190000, 199000, 200000], 200000, 200000).restantes, 0);
  // only the last 5 jumps count: an old huge lap does not skew it
  assert.equal(CB.vueltasRestantes([0, 100000, 101000, 102000, 103000, 104000, 105000], 105000, 200000).porVuelta, 1000);
  // a lap = one prompt of yours: the tool calls inside it are the same lap
  const ac = CB.crearAcumulador();
  ac.linea(prompt('one')); ac.linea(respuesta('a', uso(0, 10000))); ac.linea(resultado('r')); ac.linea(respuesta('b', uso(0, 20000)));
  ac.linea(prompt('two')); ac.linea(respuesta('c', uso(0, 30000)));
  const r = ac.resultado();
  assert.equal(r.vueltas, 2); assert.equal(r.porVuelta, 10000); assert.equal(r.restantes, 17);
});

test('reading a transcript file, and not reading it again while it has not changed', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-comb-')), ruta = path.join(dir, 's.jsonl');
  fs.writeFileSync(ruta, [prompt('hello'), respuesta('hi', uso(20, 163980, 0)), '{broken'].map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('\n') + '\n');
  const r = await CB.leerDesglose(ruta);
  assert.equal(r.ctx, 164000); assert.equal(r.pct, 82); assert.ok(r.pct >= CB.AVISO);
  let lecturas = 0;
  const leer = CB.crearLector({ leer: async (x) => { lecturas++; return CB.leerDesglose(x); } });
  await leer(ruta); await leer(ruta);
  assert.equal(lecturas, 1);
  fs.appendFileSync(ruta, JSON.stringify(respuesta('more', uso(0, 170000))) + '\n');
  assert.equal((await leer(ruta)).ctx, 170000); assert.equal(lecturas, 2);
  fs.rmSync(dir, { recursive: true, force: true });
});
