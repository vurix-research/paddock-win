// Windows only: one long-lived PowerShell that answers short orders over stdin/stdout, so each order costs milliseconds
// instead of starting PowerShell (and compiling the user32 bindings) every time. Started on first use, restarted if it dies.
// Orders (one line each; the answer ends with a line "__FIN__"):
//   L                 visible top-level windows: "hwnd(hex)\tpid\tminimized(0|1)\tmaximized(0|1)\ttitle" per line
//   A                 the foreground window (hex)
//   F <hex>           focus (restores it when minimized) → True | False
//   X <hex> <0|1>     maximize (1) or restore (0)   N <hex> minimize   C <hex> close (WM_CLOSE)
//   P                 processes: "pid\tppid\tname\tcreation ticks" per line
// Only validated hex handles and fixed letters go in: nothing from a page or a file is ever executed.
const { spawn } = require('child_process');

const SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System; using System.Text; using System.Runtime.InteropServices;
public static class PaddockVentanas {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  public static string Lista() {
    var sb = new StringBuilder();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero) return true;
      var t = new StringBuilder(512); GetWindowText(h, t, 512); if (t.Length == 0) return true;
      uint pid; GetWindowThreadProcessId(h, out pid);
      sb.Append(h.ToInt64().ToString("x")).Append('\t').Append(pid).Append('\t').Append(IsIconic(h) ? 1 : 0).Append('\t').Append(IsZoomed(h) ? 1 : 0)
        .Append('\t').Append(t.ToString().Replace('\t', ' ').Replace('\r', ' ').Replace('\n', ' ')).Append('\n');
      return true;
    }, IntPtr.Zero);
    return sb.ToString();
  }
  public static bool Foco(IntPtr h) {
    if (IsIconic(h)) ShowWindow(h, 9);
    keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);   // a tap of Alt lets a background app take the focus
    return SetForegroundWindow(h);
  }
}
"@
$ErrorActionPreference = 'Continue'
while ($true) {
  $l = [Console]::In.ReadLine(); if ($null -eq $l) { break }
  $p = $l.Split(' '); $o = ''
  try {
    $h = if ($p.Length -gt 1) { [IntPtr][Convert]::ToInt64($p[1], 16) } else { [IntPtr]::Zero }
    switch ($p[0]) {
      'L' { $o = [PaddockVentanas]::Lista() }
      'A' { $o = [PaddockVentanas]::GetForegroundWindow().ToInt64().ToString('x') }
      'F' { $o = [string][PaddockVentanas]::Foco($h) }
      'X' { $o = [string][PaddockVentanas]::ShowWindow($h, $(if ($p[2] -eq '1') { 3 } else { 9 })) }
      'N' { $o = [string][PaddockVentanas]::ShowWindow($h, 6) }
      'C' { $o = [string][PaddockVentanas]::PostMessage($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) }
      'P' { $t = [string][char]9; $o = (Get-CimInstance Win32_Process | ForEach-Object { [string]$_.ProcessId + $t + [string]$_.ParentProcessId + $t + $_.Name + $t + $(if ($_.CreationDate) { [string]$_.CreationDate.Ticks } else { '0' }) }) -join [string][char]10 }
      default { $o = 'ERR unknown' }
    }
  } catch { $o = 'ERR ' + $_.Exception.Message }
  [Console]::Out.WriteLine($o); [Console]::Out.WriteLine('__FIN__'); [Console]::Out.Flush()
}
`;

const ORDEN = /^(L|A|P|F [0-9a-f]{1,16}|N [0-9a-f]{1,16}|C [0-9a-f]{1,16}|X [0-9a-f]{1,16} [01])$/;

function crearAyudante({ lanzar = (args) => spawn('powershell.exe', args, { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true }), timeoutMs = 8000 } = {}) {
  let hijo = null, buffer = '', cola = [], actual = null;
  function arrancar() {
    const cod = Buffer.from(SCRIPT, 'utf16le').toString('base64');
    hijo = lanzar(['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', cod]);
    buffer = '';
    hijo.stdout.setEncoding('utf8');
    hijo.stdout.on('data', (d) => {
      buffer += d;
      let i;
      while (actual && (i = buffer.indexOf('__FIN__')) >= 0) {
        const texto = buffer.slice(0, i).replace(/\r/g, '').replace(/\n$/, '');
        buffer = buffer.slice(i + 7).replace(/^\r?\n/, '');
        const a = actual; actual = null; clearTimeout(a.reloj); a.ok(texto); siguiente();
      }
    });
    const morir = () => { hijo = null; if (actual) { const a = actual; actual = null; clearTimeout(a.reloj); a.mal(new Error('the Windows helper stopped')); } siguiente(); };
    hijo.on('exit', morir); hijo.on('error', morir);
    hijo.stdin.on('error', () => {});
  }
  function siguiente() {
    if (actual || !cola.length) return;
    actual = cola.shift();
    if (!hijo) { try { arrancar(); } catch (e) { const a = actual; actual = null; a.mal(e); return siguiente(); } }
    actual.reloj = setTimeout(() => { const a = actual; actual = null; a.mal(new Error('the Windows helper did not answer')); try { hijo && hijo.kill(); } catch {} hijo = null; siguiente(); }, actual.primera ? timeoutMs * 3 : timeoutMs);
    try { hijo.stdin.write(actual.orden + '\n'); } catch (e) { const a = actual; actual = null; clearTimeout(a.reloj); a.mal(e); siguiente(); }
  }
  let usado = false;
  function pedir(orden) {
    if (!ORDEN.test(orden)) return Promise.reject(new Error('bad order'));
    return new Promise((ok, mal) => { cola.push({ orden, ok, mal, primera: !usado }); usado = true; siguiente(); });
  }
  return { pedir, parar: () => { try { hijo && hijo.kill(); } catch {} hijo = null; } };
}

// "L" answer → [{ address, pid, minimizada, maximizada, title }]
function leerVentanas(texto) {
  const r = [];
  for (const l of String(texto || '').split('\n')) {
    const c = l.split('\t'); if (c.length < 5 || !/^[0-9a-f]+$/.test(c[0])) continue;
    r.push({ address: '0x' + c[0], pid: Number(c[1]) || 0, minimizada: c[2] === '1', maximizada: c[3] === '1', title: c.slice(4).join(' ') });
  }
  return r;
}
// "P" answer → Map pid → { ppid, nombre, inicio }
function leerProcesos(texto) {
  const m = new Map();
  for (const l of String(texto || '').split('\n')) {
    const c = l.split('\t'); const pid = Number(c[0]), ppid = Number(c[1]);
    if (c.length >= 4 && Number.isInteger(pid) && Number.isInteger(ppid)) m.set(pid, { ppid, nombre: String(c[2]).replace(/\.exe$/i, ''), inicio: c[3] });
  }
  return m;
}

let compartido = null;
const ayudante = () => (compartido || (compartido = crearAyudante()));

// Process snapshot for code written for /proc (externas.js): refreshed in the background, at most every `cadaMs`.
let foto = { t: 0, m: new Map() }, pidiendo = false;
function procesos({ cadaMs = 2000, ahora = Date.now } = {}) {
  if (!pidiendo && ahora() - foto.t > cadaMs) {
    pidiendo = true;
    ayudante().pedir('P').then((t) => { foto = { t: ahora(), m: leerProcesos(t) }; }, () => {}).finally(() => { pidiendo = false; });
  }
  return foto.m;
}

module.exports = { SCRIPT, crearAyudante, leerVentanas, leerProcesos, ayudante, procesos };
