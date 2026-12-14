const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const P = require('../main/puertos');

const CAB = '  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode\n';
const L = (n, local, st, inode) => `   ${n}: ${local} 00000000:0000 ${st} 00000000:00000000 00:00000000 00000000  1000        0 ${inode} 1 0000000000000000 100 0 0 10 0\n`;
const TCP = CAB + L(0, '0100007F:1435', '0A', 111) + L(1, '00000000:0050', '0A', 222) + L(2, '0100A8C0:1F90', '0A', 333)   // 127.0.0.1:5173, 0.0.0.0:80, 192.168.0.1:8080 (LAN)
  + L(3, '0100007F:C350', '01', 444) + 'garbage line\n' + L(4, '0100007F:0BB8', '0A', 0);
const TCP6 = CAB + L(0, '00000000000000000000000001000000:1F90', '0A', 555) + L(1, '00000000000000000000000000000000:0BB8', '0A', 666)   // [::1]:8080, [::]:3000
  + L(2, '0000000000000000FFFF00000100007F:2382', '0A', 777) + L(3, '000080FE00000000FF7AF1A55C1F0CE1:1F90', '0A', 888);   // ::ffff:127.0.0.1:9090, link-local

test('parsearTcp: only LISTEN on loopback / any address, with port and inode', () => {
  assert.deepStrictEqual(P.parsearTcp(TCP).map((x) => [x.puerto, x.inode, x.ip]), [[5173, 111, '127.0.0.1'], [80, 222, '0.0.0.0']]);
  assert.deepStrictEqual(P.parsearTcp(TCP6).map((x) => [x.puerto, x.inode, x.ip]), [[8080, 555, '::1'], [3000, 666, '::'], [9090, 777, '127.0.0.1']]);
  assert.deepStrictEqual(P.parsearTcp(''), []);
  assert.deepStrictEqual(P.parsearTcp(undefined), []);
});

test('descendientes: the whole subtree, never the root, loops are safe', () => {
  const hijos = new Map([[10, [{ pid: 11 }, { pid: 12 }]], [11, [{ pid: 13 }]], [13, [{ pid: 10 }]], [99, [{ pid: 100 }]]]);
  assert.deepStrictEqual([...P.descendientes(10, hijos)].sort(), [11, 12, 13]);
  assert.deepStrictEqual([...P.descendientes(12, hijos)], []);
  assert.deepStrictEqual([...P.descendientes(5, new Map())], []);
});

test('unir: only sockets held by the descendants, one entry per port, sorted', () => {
  const listen = [...P.parsearTcp(TCP), ...P.parsearTcp(TCP6)];
  const duenos = new Map([[111, 11], [666, 13], [555, 12], [222, 11]]);
  const r = P.unir(listen, duenos, (p) => `cmd${p}`);
  assert.deepStrictEqual(r, [{ puerto: 80, pid: 11, comando: 'cmd11' }, { puerto: 3000, pid: 13, comando: 'cmd13' }, { puerto: 5173, pid: 11, comando: 'cmd11' }, { puerto: 8080, pid: 12, comando: 'cmd12' }]);
  assert.deepStrictEqual(P.unir(listen, new Map()), []);
  // the same port on v4 and v6 by the same server counts once
  assert.strictEqual(P.unir([{ puerto: 3000, inode: 1 }, { puerto: 3000, inode: 2 }], new Map([[1, 7], [2, 7]])).length, 1);
});

test('comandoCorto: the script behind an interpreter, else the program', () => {
  assert.strictEqual(P.comandoCorto('node\0/srv/app/node_modules/.bin/vite\0--port\05173\0'), 'vite');
  assert.strictEqual(P.comandoCorto('python3\0-m\0http.server\0'), 'http.server');
  assert.strictEqual(P.comandoCorto('/usr/bin/caddy\0run\0'), 'caddy');
  assert.strictEqual(P.comandoCorto('', 'redis-server'), 'redis-server');
  assert.strictEqual(P.comandoCorto('a'.repeat(80)).length, 24);
});

// A fake /proc: pid → { ppid, sockets: [inode], cmdline }
function falsoProc(procs, tcp, tcp6) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'puertos-'));
  fs.mkdirSync(path.join(raiz, 'net'));
  fs.writeFileSync(path.join(raiz, 'net/tcp'), tcp); fs.writeFileSync(path.join(raiz, 'net/tcp6'), tcp6);
  for (const [pid, p] of Object.entries(procs)) {
    fs.mkdirSync(path.join(raiz, pid, 'fd'), { recursive: true });
    fs.writeFileSync(path.join(raiz, pid, 'stat'), `${pid} (x y) S ${p.ppid} 1 1 0 -1 0 0 0 0 0 0 0 0 0 20 0 1 0 ${1000 + Number(pid)} 0 0`);
    fs.writeFileSync(path.join(raiz, pid, 'cmdline'), p.cmdline || 'sleep\0');
    (p.sockets || []).forEach((ino, i) => fs.symlinkSync(`socket:[${ino}]`, path.join(raiz, pid, 'fd', String(3 + i))));
    fs.symlinkSync('/dev/null', path.join(raiz, pid, 'fd', '0'));
  }
  return raiz;
}
const PROCS = {
  '100': { ppid: 1, sockets: [] },                                                          // agent A (root)
  '101': { ppid: 100, sockets: [], cmdline: 'npm\0run\0dev\0' },
  '102': { ppid: 101, sockets: [111], cmdline: 'node\0/x/node_modules/.bin/vite\0' },      // :5173
  '200': { ppid: 1, sockets: [222] },                                                       // agent B listens by itself: not listed
  '201': { ppid: 200, sockets: [555] },                                                     // :8080 of B
  '300': { ppid: 1, sockets: [666] },                                                       // stranger on :3000
};

test('escanear: ports per agent through a fake /proc; the agent itself and strangers are left out', () => {
  const proc = falsoProc(PROCS, TCP, TCP6);
  try {
    const r = P.escanear([{ id: 'a', pid: 100 }, { id: 7, pid: 200 }, { id: 'z', pid: 300 + 5 }], proc);
    assert.deepStrictEqual(r, { a: [{ puerto: 5173, pid: 102, comando: 'vite' }], 7: [{ puerto: 8080, pid: 201, comando: 'sleep' }] });
    assert.deepStrictEqual(P.escanear([], proc), {});
  } finally { fs.rmSync(proc, { recursive: true, force: true }); }
});

test('puedeParar: only a strict descendant that listens on that port', () => {
  const proc = falsoProc(PROCS, TCP, TCP6);
  try {
    assert.strictEqual(P.puedeParar(100, 102, 5173, { proc }), true);
    assert.strictEqual(P.puedeParar(100, 100, 5173, { proc }), false);   // the agent itself
    assert.strictEqual(P.puedeParar(100, 201, 8080, { proc }), false);   // another agent's server
    assert.strictEqual(P.puedeParar(100, 300, 3000, { proc }), false);   // a stranger
    assert.strictEqual(P.puedeParar(100, 102, 8080, { proc }), false);   // not its port
    assert.strictEqual(P.puedeParar(100, 101, 5173, { proc }), false);   // descendant, but holds no such socket
    assert.strictEqual(P.puedeParar(1, 100, 5173, { proc }), false);     // root pid 1
    assert.strictEqual(P.puedeParar(100, 102, 5173, { proc, propio: 102 }), false);   // never Paddock itself
    assert.strictEqual(P.puedeParar('100', 102, 5173, { proc }), false);
  } finally { fs.rmSync(proc, { recursive: true, force: true }); }
});

test('crearPuertos: no agents or a slow window → no scan; changes are sent once; detener validates and kills', () => {
  const proc = falsoProc(PROCS, TCP, TCP6);
  try {
    let raices = [], lenta = false; const enviados = [], muertos = [];
    const p = P.crearPuertos({ raices: () => raices, enviar: (m) => enviados.push(m), lenta: () => lenta, proc, matar: (pid) => muertos.push(pid), setIntervalo: () => null });
    p.refrescar(); assert.strictEqual(enviados.length, 0);
    raices = [{ id: 'a', pid: 100 }]; lenta = true; p.refrescar(); assert.strictEqual(enviados.length, 0);
    lenta = false; p.refrescar(); p.refrescar(); assert.strictEqual(enviados.length, 1);
    assert.deepStrictEqual(p.mapa(), { a: [{ puerto: 5173, pid: 102, comando: 'vite' }] });
    raices = []; p.refrescar(); assert.deepStrictEqual(enviados[1], {});
    raices = [{ id: 'a', pid: 100 }];
    assert.strictEqual(p.detener('a', 200, 8080).ok, false); assert.strictEqual(p.detener('a', 100, 5173).ok, false); assert.strictEqual(p.detener('nope', 102, 5173).ok, false);
    assert.deepStrictEqual(muertos, []);
    assert.strictEqual(p.detener('a', 102, 5173).ok, true); assert.deepStrictEqual(muertos, [102]);
    p.consola(5, 321); p.consola('x', 'y'); assert.deepStrictEqual(p.consolasRegistradas(), [{ id: '5', pid: 321 }]);
  } finally { fs.rmSync(proc, { recursive: true, force: true }); }
});

test('Windows: one PowerShell snapshot gives the listening ports of the processes under an agent (loopback / any address only)', () => {
  const P = require('../main/puertos');
  const f = P.parsearFotoWindows('P\t100\t4\tpaddock.exe\r\nP\t200\t100\tnode.exe\r\nP\t300\t200\tpython.exe\r\nP\t400\t4\totro.exe\r\nL\t127.0.0.1\t5173\t200\r\nL\t::\t8000\t300\r\nL\t10.0.0.5\t9000\t300\r\nL\t0.0.0.0\t7000\t400\r\n');
  assert.deepStrictEqual(P.escanearFoto([{ id: 1, pid: 100 }], f), { 1: [{ puerto: 5173, pid: 200, comando: 'node' }, { puerto: 8000, pid: 300, comando: 'python' }] });
  assert.deepStrictEqual(P.escanearFoto([{ id: 2, pid: 400 }], f), {}, 'the agent itself is never its own server');
  assert.deepStrictEqual(P.escanearFoto([{ id: 1, pid: 100 }], null), {});
});
