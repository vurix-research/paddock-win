// /proc readers of the Performance panel, against a fake /proc tree.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const R = require('../main/rendimiento');

const falso = () => fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-proc-'));
// stat: pid (name) S ppid ... utime(14) stime(15) ... rss(24); the name may hold spaces and parentheses
function proceso(proc, pid, ppid, ticks, rssKb, nombre = 'node') {
  const d = path.join(proc, String(pid)); fs.mkdirSync(d, { recursive: true });
  const campos = Array(50).fill('0'); campos[0] = 'S'; campos[1] = String(ppid); campos[11] = String(ticks); campos[12] = '0'; campos[21] = String(Math.floor(rssKb / 4));
  fs.writeFileSync(path.join(d, 'stat'), `${pid} (${nombre}) ${campos.join(' ')}\n`);
  fs.writeFileSync(path.join(d, 'status'), `Name:\t${nombre}\nVmRSS:\t${rssKb} kB\n`);
}

test('medir: sums the root and all its descendants; other trees are left out', () => {
  const p = falso(); R.reiniciar();
  proceso(p, 100, 1, 10, 1000, 'claude (x y)'); proceso(p, 101, 100, 5, 2000); proceso(p, 102, 101, 1, 500); proceso(p, 200, 1, 99, 9000);
  const r = R.medir([100], { proc: p, ahora: 1000 });
  assert.strictEqual(r[100].rss, 3500 * 1024);
  assert.strictEqual(r[100].procesos, 3);
  assert.strictEqual(r[100].cpu, null);
  assert.strictEqual(r[200], undefined);
});

test('medir: CPU % of one core from two samples (first sample is null)', () => {
  const p = falso(); R.reiniciar();
  proceso(p, 100, 1, 100, 1000); proceso(p, 101, 100, 0, 1000);
  assert.strictEqual(R.medir([100], { proc: p, ahora: 0 })[100].cpu, null);
  proceso(p, 100, 1, 150, 1000); proceso(p, 101, 100, 50, 1000);   // +100 ticks = 1 s of CPU in 2 s → 50 %
  assert.strictEqual(R.medir([100], { proc: p, ahora: 2000 })[100].cpu, 50);
});

test('medir: a pid that vanishes is skipped; a child vanishing mid-read does not throw', () => {
  const p = falso(); R.reiniciar();
  proceso(p, 100, 1, 10, 1000); proceso(p, 101, 100, 5, 2000);
  assert.deepStrictEqual(Object.keys(R.medir([100, 999, 'x', -1], { proc: p, ahora: 0 })), ['100']);
  fs.rmSync(path.join(p, '101', 'status'));   // status gone: falls back to the stat rss field
  assert.strictEqual(R.medir([100], { proc: p, ahora: 1000 })[100].rss, 1000 * 1024 + 2000 * 1024);
  fs.rmSync(path.join(p, '100'), { recursive: true });
  assert.deepStrictEqual(R.medir([100], { proc: p, ahora: 2000 }), {});
  assert.deepStrictEqual(R.medir([100], { proc: path.join(p, 'no-existe'), ahora: 3000 }), {});
});

test('sistema: memory used (total − available) and 1-minute load', () => {
  const p = falso();
  fs.writeFileSync(path.join(p, 'meminfo'), 'MemTotal:       16000000 kB\nMemFree:         1000000 kB\nMemAvailable:    6000000 kB\n');
  fs.writeFileSync(path.join(p, 'loadavg'), '1.25 0.90 0.50 2/300 12345\n');
  assert.deepStrictEqual(R.sistema({ proc: p }), { memTotal: 16000000 * 1024, memUsada: 10000000 * 1024, carga1: 1.25 });
  assert.deepStrictEqual(R.sistema({ proc: path.join(p, 'nada') }), { memTotal: 0, memUsada: 0, carga1: 0 });
});
