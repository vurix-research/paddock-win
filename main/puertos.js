// "Servers per agent": which TCP ports in LISTEN were opened by the processes that descend from an agent (a console of Paddock or an
// outside Claude session). Linux: no external tools, /proc/net/tcp{,6} (state 0A, inode) + /proc/<pid>/fd ("socket:[inode]").
// The pure parts (parsearTcp, descendientes, unir, comandoCorto) are tested with fixtures; the rest reads /proc (the folder can be faked).
const fs = require('fs');
const path = require('path');
const { hijosPorPid, ventanaLenta } = require('./terminales');

const INTERVALO_MS = 5000;
const MAX_DESCENDIENTES = 2000;   // safety net against a runaway process tree
const MAX_PUERTOS = 24;           // per agent
const INTERPRETES = /^(node|nodejs|bun|deno|python[\d.]*|ruby|php|perl|java|npm|npx|pnpm|yarn|tsx|ts-node|uvicorn|gunicorn|flask|sh|bash|zsh|fish|env)$/;

// Hex address of /proc/net/tcp (4 bytes, little-endian words) or tcp6 (16 bytes, four little-endian words) → text, or null.
function direccion(hex) {
  if (/^[0-9A-Fa-f]{8}$/.test(hex)) return [3, 2, 1, 0].map((i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16)).join('.');
  if (/^[0-9A-Fa-f]{32}$/.test(hex)) {
    const b = [];
    for (let w = 0; w < 4; w++) for (let i = 3; i >= 0; i--) b.push(hex.slice(w * 8 + i * 2, w * 8 + i * 2 + 2).toLowerCase());
    if (b.slice(0, 15).every((x) => x === '00')) return b[15] === '00' ? '::' : b[15] === '01' ? '::1' : null;
    if (b.slice(0, 10).every((x) => x === '00') && b[10] === 'ff' && b[11] === 'ff') return b.slice(12).map((x) => parseInt(x, 16)).join('.');   // ::ffff:a.b.c.d
    return null;
  }
  return null;
}
const LOCAL = new Set(['127.0.0.1', '0.0.0.0', '::1', '::']);

// Text of /proc/net/tcp or tcp6 → [{ puerto, inode, ip }] of the sockets in LISTEN (state 0A) bound to loopback or to every address.
// Anything else (a specific LAN address, malformed lines, inode 0) is skipped.
function parsearTcp(texto) {
  const salida = [];
  for (const linea of String(texto || '').split('\n').slice(1)) {
    const c = linea.trim().split(/\s+/);
    if (c.length < 10 || c[3] !== '0A') continue;
    const m = /^([0-9A-Fa-f]+):([0-9A-Fa-f]{4})$/.exec(c[1]);
    if (!m) continue;
    const ip = direccion(m[1]), puerto = parseInt(m[2], 16), inode = Number(c[9]);
    if (!ip || !LOCAL.has(ip) || !(puerto > 0 && puerto < 65536) || !Number.isInteger(inode) || inode <= 0) continue;
    salida.push({ puerto, inode, ip });
  }
  return salida;
}

// Pids that descend from `raiz` (the root itself is NOT included: an agent is never its own server). hijos = Map ppid → [{ pid }].
function descendientes(raiz, hijos) {
  const vistos = new Set([raiz]), resultado = new Set();
  const cola = [raiz];
  while (cola.length && resultado.size < MAX_DESCENDIENTES) {
    const p = cola.shift();
    for (const h of (hijos && hijos.get(p)) || []) {
      if (!h || !Number.isInteger(h.pid) || vistos.has(h.pid)) continue;
      vistos.add(h.pid); resultado.add(h.pid); cola.push(h.pid);
    }
  }
  return resultado;
}

// listen = parsearTcp results (both files), duenos = Map inode → pid (only of the descendants), cmd(pid) → short name.
// → [{ puerto, pid, comando }] sorted by port, one entry per port.
function unir(listen, duenos, cmd = () => '') {
  const porPuerto = new Map();
  for (const l of listen || []) {
    const pid = duenos.get(l.inode);
    if (!pid || porPuerto.has(l.puerto)) continue;
    porPuerto.set(l.puerto, { puerto: l.puerto, pid, comando: cmd(pid) || '' });
  }
  return [...porPuerto.values()].sort((a, b) => a.puerto - b.puerto).slice(0, MAX_PUERTOS);
}

// /proc/<pid>/cmdline (NUL separated) → a short readable name: "vite" for `node /x/node_modules/.bin/vite --port 5173`.
function comandoCorto(cmdline, comm = '') {
  const a = String(cmdline || '').split('\0').filter(Boolean);
  let nombre = a.length ? path.basename(a[0]) : String(comm || '').trim();
  if (a.length > 1 && INTERPRETES.test(nombre)) {
    const arg = a.slice(1).find((x) => !x.startsWith('-'));
    if (arg) nombre = path.basename(arg);
  }
  return nombre.replace(/[^\x20-\x7e]/g, '').slice(0, 24);
}

// inode → pid of the sockets held by `pids`, from /proc/<pid>/fd. Unreadable processes (other users, gone) are skipped.
function inodesDe(pids, proc = '/proc') {
  const m = new Map();
  for (const pid of pids) {
    let fds; try { fds = fs.readdirSync(`${proc}/${pid}/fd`); } catch { continue; }
    for (const fd of fds) {
      let l; try { l = fs.readlinkSync(`${proc}/${pid}/fd/${fd}`); } catch { continue; }
      const r = /^socket:\[(\d+)\]$/.exec(l);
      if (r && !m.has(Number(r[1]))) m.set(Number(r[1]), pid);
    }
  }
  return m;
}
const leer = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const nombreDe = (pid, proc) => comandoCorto(leer(`${proc}/${pid}/cmdline`), leer(`${proc}/${pid}/comm`));

// ---------- Windows: no /proc. One PowerShell call (processes + listening TCP sockets) taken in the background, kept as a snapshot. ----------
const PS_FOTO = "$ErrorActionPreference='SilentlyContinue'; Get-CimInstance Win32_Process | ForEach-Object { \"P`t$($_.ProcessId)`t$($_.ParentProcessId)`t$($_.Name)\" }; Get-NetTCPConnection -State Listen | ForEach-Object { \"L`t$($_.LocalAddress)`t$($_.LocalPort)`t$($_.OwningProcess)\" }";
// Text of PS_FOTO → { listen: [{ puerto, inode: pid, ip }], hijos: Map ppid → [{ pid }], nombres: Map pid → name }. On Windows the
// "inode" of a socket is its owning pid, so unir() works unchanged with duenos = Map pid → pid.
function parsearFotoWindows(texto) {
  const listen = [], hijos = new Map(), nombres = new Map();
  for (const l of String(texto || '').split(/\r?\n/)) {
    const c = l.split('\t');
    if (c[0] === 'P' && c.length >= 4) {
      const pid = Number(c[1]), ppid = Number(c[2]); if (!Number.isInteger(pid) || !Number.isInteger(ppid)) continue;
      if (!hijos.has(ppid)) hijos.set(ppid, []); hijos.get(ppid).push({ pid });
      nombres.set(pid, String(c[3]).replace(/\.exe$/i, '').slice(0, 40));
    } else if (c[0] === 'L' && c.length >= 4) {
      const ip = c[1], puerto = Number(c[2]), pid = Number(c[3]);
      if (LOCAL.has(ip) && Number.isInteger(puerto) && puerto > 0 && Number.isInteger(pid) && pid > 4) listen.push({ puerto, inode: pid, ip });
    }
  }
  return { listen, hijos, nombres };
}
let fotoWindows = null, pidiendoFoto = false;
function pedirFotoWindows(ejecutar = require('child_process').execFile) {
  if (pidiendoFoto) return; pidiendoFoto = true;
  ejecutar('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', PS_FOTO], { timeout: 15000, maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (err, so) => {
    pidiendoFoto = false; if (!err || so) fotoWindows = parsearFotoWindows(so);
  });
}
function escanearFoto(raices, foto) {
  const salida = {};
  if (!foto || !Array.isArray(raices)) return salida;
  for (const r of raices) {
    if (!r || !Number.isInteger(r.pid) || r.pid < 2) continue;
    const desc = descendientes(r.pid, foto.hijos), duenos = new Map([...desc].map((p) => [p, p]));
    const l = unir(foto.listen, duenos, (p) => foto.nombres.get(p) || '');
    if (l.length) salida[String(r.id)] = l;
  }
  return salida;
}

// raices = [{ id, pid }] → { [id]: [{ puerto, pid, comando }] } (only agents with at least one server). One pass over /proc for every agent.
function escanear(raices, proc = '/proc') {
  if (process.platform === 'win32' && proc === '/proc') { pedirFotoWindows(); return escanearFoto(raices, fotoWindows); }
  const salida = {};
  if (!Array.isArray(raices) || !raices.length) return salida;
  const listen = [...parsearTcp(leer(`${proc}/net/tcp`)), ...parsearTcp(leer(`${proc}/net/tcp6`))];
  if (!listen.length) return salida;
  const hijos = hijosPorPid(proc);
  for (const r of raices) {
    if (!r || !Number.isInteger(r.pid) || r.pid < 2) continue;
    const l = unir(listen, inodesDe(descendientes(r.pid, hijos), proc), (p) => nombreDe(p, proc));
    if (l.length) salida[String(r.id)] = l;
  }
  return salida;
}

// May `pid` be stopped for the agent `raiz`? It must be a strict descendant (never the agent itself, never pid 1 or Paddock) and
// must listen on `puerto` right now. Re-reads /proc: the page's view may be a few seconds old.
function puedeParar(raiz, pid, puerto, { proc = '/proc', propio = process.pid } = {}) {
  if (![raiz, pid, puerto].every(Number.isInteger) || raiz < 2 || pid < 2 || pid === raiz || pid === propio) return false;
  if (process.platform === 'win32' && proc === '/proc') {
    const f = fotoWindows; if (!f) return false;
    return descendientes(raiz, f.hijos).has(pid) && f.listen.some((l) => l.puerto === puerto && l.inode === pid);
  }
  const desc = descendientes(raiz, hijosPorPid(proc));
  if (!desc.has(pid)) return false;
  const listen = [...parsearTcp(leer(`${proc}/net/tcp`)), ...parsearTcp(leer(`${proc}/net/tcp6`))].filter((l) => l.puerto === puerto);
  const duenos = inodesDe([pid], proc);
  return listen.some((l) => duenos.get(l.inode) === pid);
}

// The refresher. raices() → [{ id, pid }] (read fresh each time); enviar(mapa) is called when something changed. Every 5 s, but only
// when there are agents and the window is in sight (ventanaLenta() false). `matar` and `lenta` can be faked in tests.
function crearPuertos({ raices, enviar = () => {}, lenta = () => ventanaLenta(), proc = '/proc', intervalo = process.platform === 'win32' ? 10000 : INTERVALO_MS, matar = (pid) => process.kill(pid, 'SIGTERM'), setIntervalo = setInterval } = {}) {
  let mapa = {}, firma = '{}', reloj = null;
  const consolas = new Map();   // card id of a console → pid of its pty (registered by ipc/pty.js)
  function refrescar({ forzar = false } = {}) {
    const lista = raices();
    if (!lista.length) { if (firma !== '{}') { mapa = {}; firma = '{}'; enviar(mapa); } return mapa; }
    if (!forzar && lenta()) return mapa;
    const nuevo = escanear(lista, proc), f = JSON.stringify(nuevo);
    if (f !== firma) { mapa = nuevo; firma = f; enviar(mapa); }
    return mapa;
  }
  return {
    consola: (id, pid) => { if (Number.isInteger(id) && Number.isInteger(pid)) consolas.set(String(id), pid); },
    olvidar: (id) => consolas.delete(String(id)),
    consolasRegistradas: () => [...consolas].map(([id, pid]) => ({ id, pid })),
    mapa: () => mapa,
    refrescar,
    iniciar() { if (!reloj) { reloj = setIntervalo(() => { try { refrescar(); } catch {} }, intervalo); if (reloj && reloj.unref) reloj.unref(); } },
    parar() { if (reloj) clearInterval(reloj); reloj = null; },
    // Stop one server: SIGTERM, only after puedeParar() says it descends from that agent. → { ok } or { ok: false, error }
    detener(id, pid, puerto) {
      const r = raices().find((x) => String(x.id) === String(id));
      if (!r || !puedeParar(r.pid, pid, puerto, { proc })) return { ok: false, error: 'That server does not belong to this agent anymore.' };
      try { matar(pid); } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
      setTimeout(() => { try { refrescar({ forzar: true }); } catch {} }, 600).unref?.();
      return { ok: true };
    },
  };
}

module.exports = { parsearFotoWindows, escanearFoto, PS_FOTO, direccion, parsearTcp, descendientes, unir, comandoCorto, inodesDe, escanear, puedeParar, crearPuertos, INTERVALO_MS };
