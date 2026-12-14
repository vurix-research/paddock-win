// Pause all / Resume all: freeze a console with SIGSTOP and thaw it with SIGCONT (Linux and macOS only).
// A console started by node-pty is a session leader (setsid), so its pid is also its process group and session id.
// A shell with job control puts each job in a process group of its own, so on Linux every process group of the
// console's session is signalled (read from /proc); elsewhere only the console's own group. Only the sessions of
// consoles Paddock started are ever signalled: the caller passes the pid that node-pty returned.
const fs = require('fs');

const soportado = (plataforma = process.platform) => plataforma === 'linux' || plataforma === 'darwin';

// Process groups that belong to session `sid`, read from /proc/<pid>/stat (fields after the command: state ppid pgrp session).
// The session leader's own group is not in the list (it is always signalled on its own, first on stop and last on resume).
function gruposDeSesion(sid, proc = '/proc') {
  const grupos = new Set();
  let nombres; try { nombres = fs.readdirSync(proc); } catch { return []; }
  for (const n of nombres) {
    if (!/^\d+$/.test(n)) continue;
    let t; try { t = fs.readFileSync(`${proc}/${n}/stat`, 'utf8'); } catch { continue; }
    const r = t.slice(t.lastIndexOf(')') + 1).trim().split(/\s+/);
    const pgrp = Number(r[2]), sesion = Number(r[3]);
    if (sesion === sid && Number.isInteger(pgrp) && pgrp > 1 && pgrp !== sid) grupos.add(pgrp);
  }
  return [...grupos].sort((a, b) => a - b);
}

// Sends `senal` ('SIGSTOP' | 'SIGCONT') to every process group of the console whose leader is `pid`.
// Stop: the leader first (a shell cannot react to its jobs stopping), then the rest. Resume: the jobs first, the leader last.
// → number of groups signalled (0 = nothing was alive).
function senalar(pid, senal, { plataforma = process.platform, proc = '/proc', matar = process.kill.bind(process) } = {}) {
  if (!soportado(plataforma) || !Number.isInteger(pid) || pid <= 1) return 0;
  if (senal !== 'SIGSTOP' && senal !== 'SIGCONT') throw new Error('only SIGSTOP and SIGCONT');
  const otros = plataforma === 'linux' ? gruposDeSesion(pid, proc) : [];
  const orden = senal === 'SIGSTOP' ? [pid, ...otros] : [...otros, pid];
  let n = 0;
  for (const g of orden) { try { matar(-g, senal); n++; } catch {} }
  return n;
}

module.exports = { soportado, gruposDeSesion, senalar };
