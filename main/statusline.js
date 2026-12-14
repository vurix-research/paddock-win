// Claude Code statusline script (run with Electron's node: ELECTRON_RUN_AS_NODE=1). Reads Claude's JSON from stdin, sends the plan
// usage and the context percentage to the app over its socket (PADDOCK_SOCKET, console id in PADDOCK_CONSOLA_ID) and prints one short line.
// It must never block or break Claude: whatever happens, it exits 0.
const net = require('net');
const { extraerUso, lineaStatusline } = require('./uso-plan');

const salir = () => process.exit(0);
setTimeout(salir, 2000).unref();

let texto = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { if (texto.length < 1e6) texto += d; });
process.stdin.on('error', salir);
process.stdin.on('end', () => {
  let uso = null;
  try { uso = extraerUso(JSON.parse(texto)); } catch { return salir(); }
  process.stdout.write(lineaStatusline(uso) + '\n');
  const ruta = process.env.PADDOCK_SOCKET, consola = process.env.PADDOCK_CONSOLA_ID;
  if (!ruta || !consola) return salir();
  const s = net.connect(ruta);
  s.on('error', salir);
  s.on('connect', () => s.end(JSON.stringify({ c: Number(consola), u: uso }) + '\n', salir));
});
