// Loop goals: a shell command run in the console's folder after each round. Exit code 0 = goal met.
const { spawn } = require('child_process');

const MAX_SALIDA = 4000;

// → Promise<{ codigo: number, salida: string }>. codigo -1 = could not run, -2 = stopped by the time limit.
function correrObjetivo({ cwd, comando, timeoutMs = 5 * 60 * 1000, env = process.env, plataforma = process.platform }) {
  return new Promise((ok) => {
    if (typeof comando !== 'string' || !comando.trim() || comando.length > 1000) return ok({ codigo: -1, salida: 'Invalid command.' });
    let salida = '', fin = false;
    const fuera = (codigo) => { if (fin) return; fin = true; clearTimeout(reloj); ok({ codigo, salida: salida.slice(-MAX_SALIDA) }); };
    const [archivo, args] = plataforma === 'win32' ? ['cmd.exe', ['/d', '/s', '/c', comando]] : ['/bin/sh', ['-c', comando]];
    let hijo;
    try { hijo = spawn(archivo, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], detached: plataforma !== 'win32' }); } catch (e) { return ok({ codigo: -1, salida: String(e.message || e) }); }
    const juntar = (d) => { salida += d; if (salida.length > MAX_SALIDA * 4) salida = salida.slice(-MAX_SALIDA); };
    hijo.stdout.on('data', juntar); hijo.stderr.on('data', juntar);
    hijo.on('error', (e) => { salida += String(e.message || e); fuera(-1); });
    hijo.on('close', (codigo, senal) => fuera(codigo === null ? (senal ? -2 : -1) : codigo));
    const reloj = setTimeout(() => {
      try { if (plataforma === 'win32') hijo.kill(); else process.kill(-hijo.pid, 'SIGKILL'); } catch {}
      fuera(-2);
    }, timeoutMs);
  });
}

module.exports = { correrObjetivo };
