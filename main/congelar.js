// Pause all / Resume all: freeze a console with SIGSTOP and thaw it with SIGCONT (Linux and macOS); on Windows the console's
// process tree is suspended / resumed with NtSuspendProcess / NtResumeProcess through one PowerShell call.
// A console started by node-pty is a session leader (setsid), so its pid is also its process group and session id.
// A shell with job control puts each job in a process group of its own, so on Linux every process group of the
// console's session is signalled (read from /proc); elsewhere only the console's own group. Only the sessions of
// consoles Paddock started are ever signalled: the caller passes the pid that node-pty returned.
const fs = require('fs');

const soportado = (plataforma = process.platform) => plataforma === 'linux' || plataforma === 'darwin' || plataforma === 'win32';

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
function senalar(pid, senal, { plataforma = process.platform, proc = '/proc', matar = process.kill.bind(process), ejecutar = null } = {}) {
  if (!soportado(plataforma) || !Number.isInteger(pid) || pid <= 1) return 0;
  if (senal !== 'SIGSTOP' && senal !== 'SIGCONT') throw new Error('only SIGSTOP and SIGCONT');
  if (plataforma === 'win32') return senalarWindows(pid, senal, ejecutar);
  const otros = plataforma === 'linux' ? gruposDeSesion(pid, proc) : [];
  const orden = senal === 'SIGSTOP' ? [pid, ...otros] : [...otros, pid];
  let n = 0;
  for (const g of orden) { try { matar(-g, senal); n++; } catch {} }
  return n;
}

// Windows: the PowerShell that suspends (or resumes) `pid` and every process under it. pid is a validated integer.
// Suspend: the console's program first, then its children. Resume: the children first, the program last.
function scriptWindows(pid, senal) {
  const fn = senal === 'SIGSTOP' ? 'NtSuspendProcess' : 'NtResumeProcess';
  return "$ErrorActionPreference='SilentlyContinue'; "
    + "Add-Type -Namespace PaddockNt -Name Nt -MemberDefinition '[DllImport(\"ntdll.dll\")] public static extern int NtSuspendProcess(IntPtr h); [DllImport(\"ntdll.dll\")] public static extern int NtResumeProcess(IntPtr h);'; "
    + "$all = @(Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId); "
    + `$ids = [System.Collections.Generic.List[int]]::new(); $ids.Add(${pid}); `
    + "for ($k = 0; $k -lt $ids.Count -and $ids.Count -lt 2000; $k++) { foreach ($c in $all) { if ($c.ParentProcessId -eq $ids[$k] -and -not $ids.Contains([int]$c.ProcessId)) { $ids.Add([int]$c.ProcessId) } } }; "
    + (senal === 'SIGCONT' ? '$ids.Reverse(); ' : '')
    + `$n = 0; foreach ($i in $ids) { $p = Get-Process -Id $i; if ($p) { if ([PaddockNt.Nt]::${fn}($p.Handle) -eq 0) { $n++ } } }; "n=$n"`;
}
// Stop runs in the background (the board must not wait ~1 s per console); resume waits, so nothing is left suspended on quit.
// → 1 when the order went out (stop) or at least one process was resumed, else 0.
function senalarWindows(pid, senal, ejecutar) {
  const cp = require('child_process');
  const args = ['-NoProfile', '-NonInteractive', '-Command', scriptWindows(pid, senal)];
  if (senal === 'SIGSTOP') {
    const run = ejecutar || ((a, cb) => cp.execFile('powershell.exe', a, { timeout: 20000, windowsHide: true }, cb));
    try { run(args, () => {}); return 1; } catch { return 0; }
  }
  try {
    const out = ejecutar ? ejecutar(args) : cp.execFileSync('powershell.exe', args, { timeout: 20000, windowsHide: true, encoding: 'utf8' });
    const m = /n=(\d+)/.exec(String(out || '')); return m && Number(m[1]) > 0 ? 1 : 0;
  } catch { return 0; }
}

module.exports = { scriptWindows, soportado, gruposDeSesion, senalar };
