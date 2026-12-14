// Pause all / Resume all, main-process side: SIGSTOP / SIGCONT to every process group of a console's session, with real processes.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { soportado, gruposDeSesion, senalar } = require('../main/congelar');
const { crearGestor } = require('../main/pty');

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const linux = process.platform === 'linux';
// State letter of a process (R, S, T…) or null when it is gone.
const estado = (pid) => { try { const t = fs.readFileSync(`/proc/${pid}/stat`, 'utf8'); return t.slice(t.lastIndexOf(')') + 2, t.lastIndexOf(')') + 3); } catch { return null; } };
const hijos = (pid) => fs.readdirSync('/proc').filter((n) => /^\d+$/.test(n)).filter((n) => { try { const t = fs.readFileSync(`/proc/${n}/stat`, 'utf8'); return Number(t.slice(t.lastIndexOf(')') + 1).trim().split(/\s+/)[1]) === pid; } catch { return false; } }).map(Number);
async function hasta(fn, ms = 3000) { for (let t = 0; t < ms; t += 20) { if (fn()) return true; await esperar(20); } return fn(); }

test('supported on Linux, macOS and Windows', () => {
  assert.strictEqual(soportado('linux'), true);
  assert.strictEqual(soportado('darwin'), true);
  assert.strictEqual(soportado('win32'), true);
  assert.strictEqual(soportado('freebsd'), false);
});

test('Windows: one PowerShell call suspends the console tree (in the background) and resumes it (waiting), children first on resume', () => {
  const { scriptWindows } = require('../main/congelar');
  const llamadas = [];
  assert.strictEqual(senalar(1234, 'SIGSTOP', { plataforma: 'win32', ejecutar: (a, cb) => { llamadas.push(a); cb(); } }), 1);
  assert.strictEqual(senalar(1234, 'SIGCONT', { plataforma: 'win32', ejecutar: (a) => { llamadas.push(a); return 'n=3'; } }), 1);
  assert.strictEqual(senalar(1234, 'SIGCONT', { plataforma: 'win32', ejecutar: () => 'n=0' }), 0);
  assert.match(llamadas[0][3], /NtSuspendProcess\(\$p\.Handle\)/); assert.match(llamadas[0][3], /\$ids\.Add\(1234\)/); assert.doesNotMatch(llamadas[0][3], /Reverse/);
  assert.match(llamadas[1][3], /\$ids\.Reverse\(\); .*NtResumeProcess\(\$p\.Handle\)/);
  assert.strictEqual(senalar(1, 'SIGSTOP', { plataforma: 'win32', ejecutar: () => { throw new Error('no'); } }), 0);
  assert.ok(scriptWindows(7, 'SIGSTOP').includes('Win32_Process'));
});

test('bad pids and other signals are refused without signalling anything', () => {
  const llamadas = [];
  const matar = (p, s) => llamadas.push([p, s]);
  assert.strictEqual(senalar(1, 'SIGSTOP', { plataforma: 'linux', matar }), 0);
  assert.strictEqual(senalar(0, 'SIGSTOP', { plataforma: 'linux', matar }), 0);
  assert.strictEqual(senalar('12', 'SIGSTOP', { plataforma: 'linux', matar }), 0);
  assert.throws(() => senalar(1234, 'SIGKILL', { plataforma: 'darwin', matar }));
  assert.deepStrictEqual(llamadas, []);
});

test('the session groups come from /proc: leader first on stop, last on resume', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pausa-'));
  const stat = (pid, pgrp, sid, com = 'sh') => { fs.mkdirSync(path.join(dir, String(pid))); fs.writeFileSync(path.join(dir, String(pid), 'stat'), `${pid} (${com}) S 1 ${pgrp} ${sid} 0 -1 0`); };
  stat(500, 500, 500); stat(501, 501, 500, 'sleep (x) y'); stat(502, 501, 500); stat(503, 503, 500); stat(600, 600, 600); stat(601, 500, 999);
  fs.mkdirSync(path.join(dir, 'self'));
  try {
    assert.deepStrictEqual(gruposDeSesion(500, dir), [501, 503], 'other sessions and the leader group are left out');
    const llamadas = [];
    const matar = (p, s) => llamadas.push([p, s]);
    assert.strictEqual(senalar(500, 'SIGSTOP', { plataforma: 'linux', proc: dir, matar }), 3);
    assert.deepStrictEqual(llamadas, [[-500, 'SIGSTOP'], [-501, 'SIGSTOP'], [-503, 'SIGSTOP']]);
    llamadas.length = 0;
    senalar(500, 'SIGCONT', { plataforma: 'linux', proc: dir, matar });
    assert.deepStrictEqual(llamadas, [[-501, 'SIGCONT'], [-503, 'SIGCONT'], [-500, 'SIGCONT']]);
    llamadas.length = 0;
    senalar(500, 'SIGSTOP', { plataforma: 'darwin', proc: dir, matar });
    assert.deepStrictEqual(llamadas, [[-500, 'SIGSTOP']], 'macOS: only the console group');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a real sleep in its own session is stopped and continued, with its child job', { skip: !linux }, async () => {
  // detached = setsid, like node-pty. `set -m` puts the background sleep in a process group of its own.
  // bash, not /bin/sh: on some systems /bin/sh is dash, whose `set -m` does not make job groups without a terminal.
  const p = spawn('/bin/bash', ['-c', 'set -m; sleep 30 & wait'], { detached: true, stdio: 'ignore' });
  try {
    assert.ok(await hasta(() => hijos(p.pid).length === 1), 'the job started');
    const [job] = hijos(p.pid);
    assert.ok(await hasta(() => gruposDeSesion(p.pid).includes(job)), 'the job has its own group in the session');   // setpgid can land a moment after the fork
    assert.ok(senalar(p.pid, 'SIGSTOP') >= 2);
    assert.ok(await hasta(() => estado(p.pid) === 'T' && estado(job) === 'T'), 'both stopped');
    senalar(p.pid, 'SIGCONT');
    assert.ok(await hasta(() => estado(p.pid) !== 'T' && estado(job) !== 'T'), 'both running again');
  } finally { try { process.kill(-p.pid, 'SIGCONT'); } catch {} try { process.kill(-p.pid, 'SIGKILL'); } catch {} for (const j of hijos(p.pid)) try { process.kill(-j, 'SIGKILL'); } catch {} }
});

test('gestor: pause / resume a real console; closing a paused one resumes it first so it can exit', { skip: !linux, timeout: 10000 }, async () => {
  const salidas = [];
  const g = crearGestor({ enviar: (canal, id, d) => { if (canal === 'pty:salida') salidas.push(id); }, nombreApp: 'test' });
  // No job control here (the first test covers jobs in groups of their own): with `set -m` a non-interactive bash moves on when its
  // foreground job is stopped, and the script could end while paused.
  const { id, pid } = g.crear({ archivo: '/bin/bash', args: ['-c', 'sleep 31 & sleep 32 & wait'], cwd: '/', cols: 80, rows: 24, env: process.env });
  assert.ok(await hasta(() => hijos(pid).length === 2), 'two jobs');
  const jobs = hijos(pid);
  assert.strictEqual(g.congelar(id), true);
  assert.strictEqual(g.congelar(id), false, 'already paused');
  assert.deepStrictEqual(g.congeladas(), [id]);
  assert.ok(await hasta(() => [pid, ...jobs].every((x) => estado(x) === 'T')), 'console and both jobs stopped');
  assert.strictEqual(g.descongelar(id), true);
  assert.strictEqual(g.descongelar(id), false, 'not paused any more');
  assert.ok(await hasta(() => [pid, ...jobs].every((x) => estado(x) !== 'T')), 'all running again');
  g.congelar(id);
  assert.ok(await hasta(() => estado(pid) === 'T'));
  g.cerrar(id);
  assert.ok(await hasta(() => salidas.includes(id), 5000), 'the paused console still closes');
  assert.deepStrictEqual(g.congeladas(), []);
  assert.ok(await hasta(() => jobs.every((x) => estado(x) !== 'T'), 3000), 'no job stays frozen as an orphan');
  for (const j of jobs) { try { process.kill(-j, 'SIGKILL'); } catch {} try { process.kill(j, 'SIGKILL'); } catch {} }
});

test('gestor: unknown ids are ignored; descongelarTodas resumes every paused console', { skip: !linux, timeout: 10000 }, async () => {
  const g = crearGestor({ enviar: () => {}, nombreApp: 'test' });
  assert.strictEqual(g.congelar(999), false);
  assert.strictEqual(g.descongelar(999), false);
  const a = g.crear({ archivo: '/bin/sh', args: ['-c', 'sleep 30'], cwd: '/', cols: 80, rows: 24, env: process.env });
  const b = g.crear({ archivo: '/bin/sh', args: ['-c', 'sleep 30'], cwd: '/', cols: 80, rows: 24, env: process.env });
  g.congelar(a.id); g.congelar(b.id);
  assert.ok(await hasta(() => estado(a.pid) === 'T' && estado(b.pid) === 'T'));
  g.descongelarTodas();
  assert.deepStrictEqual(g.congeladas(), []);
  assert.ok(await hasta(() => estado(a.pid) !== 'T' && estado(b.pid) !== 'T'));
  g.cerrarTodas(); await esperar(150);
});
