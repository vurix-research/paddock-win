// IPC: servers (TCP ports in LISTEN) opened by each agent. See main/puertos.js. `ctx` carries what the handlers need (see registrarIpc in main/index.js).
const { crearPuertos } = require('../puertos');

function registrar(ctx) {
  const { manejar, enviar, gestor, externas } = ctx;
  // Agents that can own servers: the live consoles (pty pids, by card id) and the outside Claude sessions. Shell and app cards are not agents.
  const raices = () => {
    const vivos = new Set(gestor.pids());
    const l = ctx.puertos.consolasRegistradas().filter((r) => vivos.has(r.pid)).map((r) => ({ id: r.id, pid: r.pid }));
    for (const x of externas.lista()) if (x && Number.isInteger(x.pid) && x.tipo !== 'shell' && x.tipo !== 'app' && !String(x.id).startsWith('ap-')) l.push({ id: x.id, pid: x.pid });
    return l;
  };
  ctx.puertos = crearPuertos({ raices, enviar: (m) => enviar('puertos:mapa', m) });
  ctx.puertos.iniciar();
  manejar('puertos:leer', () => ctx.puertos.mapa());
  // Stop a server: main re-checks that the pid descends from that agent (never the agent itself) and listens on that port.
  manejar('puertos:parar', (id, pid, puerto) => ctx.puertos.detener(String(id), Number(pid), Number(puerto)));
}

module.exports = { registrar };
