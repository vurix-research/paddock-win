// Windows smoke test (run by .github/workflows/windows.yml on the unpacked build, with ELECTRON_RUN_AS_NODE=1):
// node-pty loads from the packaged app and runs a real ConPTY console; the paddock CLI launcher and the hook command exist.
// Usage: Paddock-Terminal-Dashboard.exe prueba/windows/smoke-win.js <win-unpacked folder>
const path = require('path');
const fs = require('fs');
const dir = process.argv[2];
const unpacked = path.join(dir, 'resources', 'app.asar.unpacked');
const fallos = [];
for (const f of ['bin/paddock.cmd', 'main/hook.js', 'main/paddock-cli.js', 'node_modules/node-pty/prebuilds/win32-x64/pty.node']) {
  if (!fs.existsSync(path.join(unpacked, f))) fallos.push('missing ' + f);
}
const pty = require(path.join(unpacked, 'node_modules', 'node-pty'));
const p = pty.spawn('cmd.exe', ['/d', '/c', 'echo paddock-pty-ok'], { cols: 80, rows: 24, cwd: process.env.USERPROFILE || dir, env: process.env });
let out = '';
p.onData((d) => { out += d; });
const reloj = setTimeout(() => { console.error('pty timeout; output so far:', JSON.stringify(out)); process.exit(1); }, 20000);
p.onExit(() => {
  clearTimeout(reloj);
  if (!out.includes('paddock-pty-ok')) fallos.push('pty output without the marker: ' + JSON.stringify(out.slice(0, 400)));
  if (fallos.length) { console.error(fallos.join('\n')); process.exit(1); }
  console.log('node-pty (ConPTY) OK, launcher files OK');
  process.exit(0);
});
