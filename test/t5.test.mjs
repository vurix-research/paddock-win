// T5 · plan meter rules, usage-limit detection, token chart helpers and git chip text (pure logic; the UI is covered by prueba/captura.js).
process.env.TZ = 'UTC';
import test from 'node:test';
import assert from 'node:assert';
import { horaCorta, nivelPlan, guardarUso, vigente, cruzo90, detectarLimite, sinAnsi } from '../renderer/js/plan-core.js';
import { pesoSegmento, formatoTokens, techo, armarBarras } from '../renderer/js/uso-core.js';
import { datosChip, archivosPanel } from '../renderer/js/git-core.js';
import { S } from '../renderer/js/strings.js';

test('plan: amber from 75 %, red from 90 %', () => {
  assert.deepStrictEqual([0, 74.9, 75, 89.9, 90, 100].map(nivelPlan), ['', '', 'ambar', 'ambar', 'rojo', 'rojo']);
  assert.strictEqual(horaCorta(Date.UTC(2026, 11, 5, 18, 40)), '18:40');
  assert.strictEqual(horaCorta(Date.UTC(2026, 11, 5, 7, 5)), '07:05');
  assert.strictEqual(horaCorta(NaN), '');
});
test('plan: usage is kept per profile, partial messages keep what was known, stale windows disappear', () => {
  const t = new Map(), ahora = 1000;
  guardarUso(t, '', { cinco: { pct: 62, reinicia: 5000 }, semana: { pct: 10, reinicia: 90000 } }, ahora);
  guardarUso(t, '', { contexto: 30 }, ahora + 1);           // no rate_limits in this message
  guardarUso(t, 'work', { cinco: { pct: 20, reinicia: 6000 } }, ahora);
  assert.strictEqual(t.get('').cinco.pct, 62); assert.strictEqual(t.get('').semana.pct, 10);
  assert.strictEqual(t.get('work').cinco.pct, 20); assert.strictEqual(t.get('work').semana, undefined);
  assert.deepStrictEqual(Object.keys(vigente(t.get(''), 4000)), ['cinco', 'semana']);
  assert.deepStrictEqual(Object.keys(vigente(t.get(''), 5000)), ['semana'], 'the 5-hour window renewed: that figure no longer applies');
  assert.deepStrictEqual(vigente(undefined), {});
});
test('plan: the 90 % warning fires once per window, per profile', () => {
  const av = new Map();
  assert.strictEqual(cruzo90(av, '', { pct: 89, reinicia: 10 }), false);
  assert.strictEqual(cruzo90(av, '', { pct: 91, reinicia: 10 }), true);
  assert.strictEqual(cruzo90(av, '', { pct: 95, reinicia: 10 }), false);
  assert.strictEqual(cruzo90(av, 'work', { pct: 95, reinicia: 10 }), true);
  assert.strictEqual(cruzo90(av, '', { pct: 92, reinicia: 99 }), true, 'a new window warns again');
  assert.strictEqual(cruzo90(av, '', undefined), false);
});

test('limit: Claude and Codex messages → "back HH:MM"', () => {
  const ahora = Date.UTC(2026, 11, 5, 10, 0);
  assert.deepStrictEqual(detectarLimite('Claude usage limit reached. Your limit will reset at 3pm (UTC)', ahora), { ms: Date.UTC(2026, 11, 5, 15, 0), hora: '15:00' });
  assert.strictEqual(detectarLimite('5-hour limit reached ∙ resets 6:40 PM', ahora).hora, '18:40');
  assert.strictEqual(detectarLimite('You\'ve hit your usage limit. Try again at 18:40.', ahora).hora, '18:40');
  assert.strictEqual(detectarLimite('Usage limit reached — resets at 9am', ahora).hora, '09:00', 'a past hour means tomorrow');
  assert.strictEqual(detectarLimite('Weekly limit reached · resets in 2h 15m', ahora).hora, '12:15');
  assert.strictEqual(detectarLimite('rate limit exceeded, try again in 30 minutes', ahora).hora, '10:30');
  assert.deepStrictEqual(detectarLimite('usage limit reached', ahora), { ms: 0, hora: '' }, 'no hour in the message');
});
test('limit: ANSI colors are ignored and normal output is not a limit', () => {
  assert.strictEqual(sinAnsi('\x1b[31mhi\x1b[0m \x1b]0;title\x07there'), 'hi there');
  assert.strictEqual(detectarLimite('\x1b[1m5-hour limit reached\x1b[0m \x1b[2m∙ resets 6pm\x1b[0m', 0).hora.length, 5);
  for (const t of ['Compiling... done', 'the rate of change is high', 'limit', 'set the limit to 5', 'We reached the limit of the array']) assert.strictEqual(detectarLimite(t), null, t);
});
test('limit: chip texts', () => {
  assert.strictEqual(S.plan.limiteChip('18:40'), 'Error · back 18:40');
  assert.strictEqual(S.plan.limiteChip(''), 'Error · limit');
  assert.strictEqual(S.plan.pildora(62, '18:40'), 'Plan 5 h · 62 % · renews 18:40');
  assert.strictEqual(S.plan.pildora(62.4, ''), 'Plan 5 h · 62 %');
});

test('tokens: metrics, number format and axis ceiling', () => {
  const v = [100, 50, 1000, 200];
  assert.deepStrictEqual([pesoSegmento(v), pesoSegmento(v, 'io'), pesoSegmento(v, 'salida'), pesoSegmento(null)], [1350, 150, 50, 0]);
  assert.deepStrictEqual([0, 999, 1234, 15200, 3400000, 12000000, 2.5e9].map(formatoTokens), ['0', '999', '1.2k', '15k', '3.4M', '12M', '2.5B']);
  assert.deepStrictEqual([0, 3, 130, 3400000, 5000, 7000].map(techo), [1, 4, 200, 4000000, 5000, 10000]);
});
test('tokens: stacked bars by console / model, the smallest series fall into "other"', () => {
  const dias = [
    { dia: '2026-12-03', porConsola: { A: [10, 5, 0, 0], B: [1, 1, 0, 0] }, porModelo: { m1: [11, 6, 0, 0] } },
    { dia: '2026-12-04', porConsola: {}, porModelo: {} },
    { dia: '2026-12-05', porConsola: { A: [0, 0, 100, 0], C: [3, 0, 0, 0] }, porModelo: { m1: [3, 0, 100, 0] } },
  ];
  let g = armarBarras(dias, 'consolas', ['A', 'B', 'C']);
  assert.deepStrictEqual(g.barras.map((b) => b.total), [17, 0, 103]);
  assert.deepStrictEqual(g.barras[0].partes, [{ clave: 'A', valor: 15 }, { clave: 'B', valor: 2 }]);
  assert.strictEqual(g.max, 103); assert.strictEqual(g.hayOtras, false);
  g = armarBarras(dias, 'consolas', ['A', 'B', 'C'], 'io', 2);
  assert.deepStrictEqual(g.barras[2].partes.filter((p) => p.valor > 0), [{ clave: null, valor: 3 }], 'C is beyond the 2 series → "other"');
  assert.strictEqual(g.hayOtras, true);
  g = armarBarras(dias, 'modelos', ['m1'], 'salida');
  assert.deepStrictEqual(g.barras.map((b) => b.total), [6, 0, 0]);
});

test('git chip: branch, +N −M, files; no repo = no chip', () => {
  assert.strictEqual(datosChip(null), null);
  assert.deepStrictEqual(datosChip({ rama: 'main', mas: 12, menos: 3, cambiados: 4 }), { rama: 'main', corta: 'main', mas: 12, menos: 3, lineas: true, archivos: 4, sinLineas: false, worktree: false, base: '' });
  assert.strictEqual(datosChip({ rama: 'feature/a-very-long-branch-name', mas: 0, menos: 0, cambiados: 1 }).corta, 'feature/a-very-…');
  assert.strictEqual(datosChip({ rama: 'x', mas: 0, menos: 0, cambiados: 2 }).sinLineas, true, 'only untracked files: show the count instead of +0 −0');
  assert.strictEqual(datosChip({ rama: 'x', mas: 0, menos: 0, cambiados: 0 }).lineas, false);
  const l = Array.from({ length: 11 }, (_, i) => ({ ruta: `f${i}` }));
  assert.deepStrictEqual([archivosPanel({ archivos: l }).vistos.length, archivosPanel({ archivos: l }).resto], [8, 3]);
  assert.deepStrictEqual(archivosPanel(null), { vistos: [], resto: 0 });
});
