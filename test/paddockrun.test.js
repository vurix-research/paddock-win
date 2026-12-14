// Agents started with paddock-run listen in $XDG_RUNTIME_DIR/paddock-run; socketsActivos() finds them there.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const LR = require('../main/paddockrun');

const escuchar = (ruta) => new Promise((ok) => { const s = net.createServer(() => {}); s.listen(ruta, () => ok(s)); });

test('socketsActivos without a folder: reads $XDG_RUNTIME_DIR/paddock-run', async () => {
  const run = fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-xdg-'));
  const antes = { XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR, PADDOCK_RUN_DIR: process.env.PADDOCK_RUN_DIR };
  process.env.XDG_RUNTIME_DIR = run; delete process.env.PADDOCK_RUN_DIR;
  const dir = path.join(run, 'paddock-run');
  fs.mkdirSync(dir, { mode: 0o700 });
  const s1 = await escuchar(path.join(dir, `${process.pid}.sock`));
  try {
    assert.strictEqual(LR.socketsActivos().get(process.pid), path.join(dir, `${process.pid}.sock`));
  } finally {
    s1.close();
    for (const [k, v] of Object.entries(antes)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});
