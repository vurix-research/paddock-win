// Hook script. Claude Code runs it (with Electron's node: ELECTRON_RUN_AS_NODE=1) on every event.
// Reads the JSON from stdin and sends it to the app over the socket (PADDOCK_SOCKET), with the console id (PADDOCK_CONSOLA_ID).
// It must never block or break Claude: whatever happens, it exits 0 and writes nothing.
const net = require('net');

const salir = () => process.exit(0);
setTimeout(salir, 2500).unref();

const ruta = process.env.PADDOCK_SOCKET, consola = process.env.PADDOCK_CONSOLA_ID;
if (!ruta || !consola) salir();

let texto = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { if (texto.length < 1e6) texto += d; });
process.stdin.on('error', salir);
process.stdin.on('end', () => {
  let p = null;
  try { p = JSON.parse(texto); } catch { return salir(); }
  const s = net.connect(ruta);
  s.on('error', salir);
  s.on('connect', () => s.end(JSON.stringify({ c: Number(consola), p }) + '\n', salir));
});
