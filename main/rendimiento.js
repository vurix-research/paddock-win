// Per-process CPU / RAM from /proc (no ps, no deps). medir(pids) sums each root pid with all its descendants.
// CPU % is of one core (like top) and needs two samples: the previous one is kept per root pid; the first call returns cpu: null.
const fs = require('fs');

const HZ = 100;   // USER_HZ on Linux
const PAGINA = 4096;
const previo = new Map();   // pid → { t (ms), ticks }

// /proc/<pid>/stat → { ppid, ticks, rss (pages) } or null. The name sits in parentheses and may hold spaces: cut after the last ")".
function leerStat(pid, proc) {
  try {
    const t = fs.readFileSync(`${proc}/${pid}/stat`, 'utf8');
    const r = t.slice(t.lastIndexOf(')') + 1).trim().split(/\s+/);   // r[0] = state, r[1] = ppid, r[11] = utime, r[12] = stime, r[21] = rss
    const ppid = Number(r[1]), ticks = Number(r[11]) + Number(r[12]);
    if (!Number.isFinite(ppid) || !Number.isFinite(ticks)) return null;
    return { ppid, ticks, rssPaginas: Number(r[21]) || 0 };
  } catch { return null; }
}

// VmRSS in bytes from /proc/<pid>/status; falls back to the stat rss field.
function leerRss(pid, proc, st) {
  try {
    const m = /^VmRSS:\s+(\d+)\s*kB/m.exec(fs.readFileSync(`${proc}/${pid}/status`, 'utf8'));
    if (m) return Number(m[1]) * 1024;
  } catch { /* vanished or unreadable */ }
  return st.rssPaginas * PAGINA;
}

function escanear(proc) {
  const hijos = new Map(), info = new Map();
  let nombres = [];
  try { nombres = fs.readdirSync(proc).filter((n) => /^\d+$/.test(n)); } catch { return { hijos, info }; }
  for (const n of nombres) {
    const st = leerStat(n, proc);
    if (!st) continue;
    const pid = Number(n);
    info.set(pid, st);
    if (!hijos.has(st.ppid)) hijos.set(st.ppid, []);
    hijos.get(st.ppid).push(pid);
  }
  return { hijos, info };
}

// pids: [number] → { [pid]: { cpu: % | null, rss: bytes } }. A pid that no longer exists is left out.
function medir(pids, { proc = '/proc', ahora = Date.now() } = {}) {
  const { hijos, info } = escanear(proc);
  const salida = {};
  const vistos = new Set();
  for (const raiz of pids || []) {
    if (!Number.isInteger(raiz) || raiz < 2 || !info.has(raiz)) continue;
    const arbol = [], visto = new Set([raiz]);
    for (let cola = [raiz]; cola.length && arbol.length < 2000;) {
      const p = cola.pop();
      arbol.push(p);
      for (const h of hijos.get(p) || []) if (!visto.has(h)) { visto.add(h); cola.push(h); }
    }
    let ticks = 0, rss = 0;
    for (const p of arbol) { const st = info.get(p); ticks += st.ticks; rss += leerRss(p, proc, st); }
    const ant = previo.get(raiz);
    let cpu = null;
    if (ant && ahora > ant.t) cpu = Math.max(0, Math.round((1000 * (ticks - ant.ticks) / HZ / ((ahora - ant.t) / 1000))) / 10);
    // a tree that lost children has fewer ticks than before: the delta is meaningless, show null this round
    if (ant && ticks < ant.ticks) cpu = null;
    previo.set(raiz, { t: ahora, ticks });
    vistos.add(raiz);
    salida[raiz] = { cpu, rss, procesos: arbol.length };
  }
  for (const p of [...previo.keys()]) if (!vistos.has(p)) previo.delete(p);
  return salida;
}

// Whole system: { memTotal, memUsada (bytes), carga1 }
function sistema({ proc = '/proc' } = {}) {
  let memTotal = 0, memUsada = 0, carga1 = 0;
  try {
    const t = fs.readFileSync(`${proc}/meminfo`, 'utf8');
    const kb = (k) => { const m = new RegExp(`^${k}:\\s+(\\d+)`, 'm').exec(t); return m ? Number(m[1]) * 1024 : null; };
    memTotal = kb('MemTotal') || 0;
    const disp = kb('MemAvailable');
    memUsada = Math.max(0, memTotal - (disp === null ? (kb('MemFree') || 0) : disp));
  } catch { /* leave zeros */ }
  try { carga1 = Number(fs.readFileSync(`${proc}/loadavg`, 'utf8').split(/\s+/)[0]) || 0; } catch { /* zero */ }
  return { memTotal, memUsada, carga1 };
}

const reiniciar = () => previo.clear();
module.exports = { medir, sistema, reiniciar };
