// Whole-computer numbers for the board System widget: CPU % and temperature, memory, disk, battery, uptime, the heaviest program (and network speed for old Network widgets).
// Read from /proc and /sys (no commands, no dependencies). The folders are parameters so the tests use fixtures.
// CPU % and network speed need two samples: the previous one is kept inside the reader; the first call gives null for them.
const fs = require('fs');

const leer = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };

// First line of /proc/stat → { ocupado, total } in ticks.
function cpuTicks(texto) {
  const l = String(texto).split('\n').find((x) => x.startsWith('cpu ')); if (!l) return null;
  const v = l.trim().split(/\s+/).slice(1).map(Number);
  if (v.length < 4 || v.some((x) => !Number.isFinite(x))) return null;
  const libre = v[3] + (v[4] || 0), total = v.reduce((a, b) => a + b, 0);
  return { ocupado: total - libre, total };
}
// /proc/meminfo → { usada, total } in bytes (used = total − available, like most system monitors).
function memoria(texto) {
  const k = (n) => { const m = new RegExp(`^${n}:\\s+(\\d+)\\s*kB`, 'm').exec(String(texto)); return m ? Number(m[1]) * 1024 : null; };
  const total = k('MemTotal'), disp = k('MemAvailable');
  return total ? { usada: Math.max(0, total - (disp ?? 0)), total } : null;
}
// /proc/net/dev → bytes received and sent, summed over every interface except loopback and virtual bridges of containers.
function redBytes(texto) {
  let rx = 0, tx = 0, hay = false;
  for (const l of String(texto).split('\n').slice(2)) {
    const i = l.indexOf(':'); if (i < 0) continue;
    const nombre = l.slice(0, i).trim(); if (!nombre || nombre === 'lo' || /^(docker|veth|br-|virbr)/.test(nombre)) continue;
    const v = l.slice(i + 1).trim().split(/\s+/).map(Number);
    if (Number.isFinite(v[0]) && Number.isFinite(v[8])) { rx += v[0]; tx += v[8]; hay = true; }
  }
  return hay ? { rx, tx } : null;
}
// First battery in /sys/class/power_supply → { pct, cargando } | null (desktops have none).
function bateria(dir) {
  let nombres = []; try { nombres = fs.readdirSync(dir).filter((n) => /^BAT/i.test(n)).sort(); } catch { return null; }
  for (const n of nombres) {
    const pct = Number(leer(`${dir}/${n}/capacity`).trim());
    if (!Number.isFinite(pct) || leer(`${dir}/${n}/capacity`).trim() === '') continue;
    const st = leer(`${dir}/${n}/status`).trim();
    return { pct: Math.max(0, Math.min(100, pct)), cargando: st === 'Charging' || st === 'Full' };
  }
  return null;
}

// CPU temperature in °C from /sys/class/hwmon (coretemp / k10temp / zenpower / cpu_thermal first, else the first sensor that reads) | null.
const SENSORES = ['coretemp', 'k10temp', 'zenpower', 'cpu_thermal', 'acpitz'];
function temperatura(dir) {
  let ds = []; try { ds = fs.readdirSync(dir).sort(); } catch { return null; }
  const leidos = ds.map((d) => ({ nombre: leer(`${dir}/${d}/name`).trim(), v: Number(leer(`${dir}/${d}/temp1_input`).trim()) })).filter((x) => Number.isFinite(x.v) && x.v > 0);
  leidos.sort((a, b) => (SENSORES.indexOf(a.nombre) + 1 || 99) - (SENSORES.indexOf(b.nombre) + 1 || 99));
  return leidos.length ? Math.round(leidos[0].v / 1000) : null;
}
// /proc/<pid>/stat → { nombre, ticks } (user + system time). The name sits in parentheses and may hold spaces.
function ticksProceso(texto) {
  const t = String(texto), a = t.indexOf('('), b = t.lastIndexOf(')'); if (a < 0 || b < a) return null;
  const r = t.slice(b + 1).trim().split(/\s+/), ticks = Number(r[11]) + Number(r[12]);
  return Number.isFinite(ticks) ? { nombre: t.slice(a + 1, b).slice(0, 40), ticks } : null;
}
// Every process → Map pid → { nombre, ticks }.
function procesos(proc) {
  const m = new Map(); let ds = []; try { ds = fs.readdirSync(proc).filter((d) => /^\d+$/.test(d)); } catch { return m; }
  for (const d of ds.slice(0, 5000)) { const x = ticksProceso(leer(`${proc}/${d}/stat`)); if (x) m.set(d, x); }
  return m;
}

// CPU ticks summed over every core from os.cpus() (Windows and macOS, where there is no /proc).
function cpuTicksOs(cpus) {
  if (!Array.isArray(cpus) || !cpus.length) return null;
  let ocupado = 0, total = 0;
  for (const c of cpus) { const t = c.times || {}; const suma = (t.user || 0) + (t.nice || 0) + (t.sys || 0) + (t.irq || 0) + (t.idle || 0); total += suma; ocupado += suma - (t.idle || 0); }
  return total > 0 ? { ocupado, total } : null;
}
// Windows / macOS: CPU %, memory, system disk and uptime from Node's os module. Network, battery, temperature and the
// heaviest program stay null there (the widget hides what it does not get).
function crearSistemaOs({ os = require('os'), raiz = process.platform === 'win32' ? (process.env.SystemDrive || 'C:') + '\\' : '/', statfs = fs.statfsSync } = {}) {
  let ant = null;
  return function medir() {
    const cpu = cpuTicksOs(os.cpus());
    let cpuPct = null;
    if (ant && cpu && cpu.total > ant.total) cpuPct = Math.round(Math.max(0, Math.min(100, (100 * (cpu.ocupado - ant.ocupado)) / (cpu.total - ant.total))));
    ant = cpu;
    const total = os.totalmem(), libre = os.freemem();
    let disco = null;
    try { const s = statfs(raiz); const t = s.blocks * s.bsize; disco = t > 0 ? { usado: t - s.bavail * s.bsize, total: t } : null; } catch {}
    return { cpu: cpuPct, memoria: total ? { usada: Math.max(0, total - libre), total } : null, disco, bajada: null, subida: null, bateria: null, encendido: Math.round(os.uptime()), temperatura: null, pesado: null };
  };
}

function crearSistema({ proc = '/proc', sys = '/sys', raiz = '/', ahora = Date.now, plataforma = process.platform } = {}) {
  if (plataforma !== 'linux') return crearSistemaOs();
  let ant = null;   // { t, cpu, red, procs }
  return function medir() {
    const t = ahora();
    const cpu = cpuTicks(leer(`${proc}/stat`)), red = redBytes(leer(`${proc}/net/dev`));
    let cpuPct = null, bajada = null, subida = null;
    if (ant && cpu && ant.cpu && cpu.total > ant.cpu.total) cpuPct = Math.round(Math.max(0, Math.min(100, (100 * (cpu.ocupado - ant.cpu.ocupado)) / (cpu.total - ant.cpu.total))));
    if (ant && red && ant.red && t > ant.t) { const s = (t - ant.t) / 1000; bajada = Math.max(0, (red.rx - ant.red.rx) / s); subida = Math.max(0, (red.tx - ant.red.tx) / s); }
    // The heaviest program right now: the process that used the most CPU since the last sample (% of the whole machine).
    const procs = procesos(proc);
    let pesado = null;
    if (ant && ant.procs && cpu && ant.cpu && cpu.total > ant.cpu.total) {
      const dt = cpu.total - ant.cpu.total; let mejor = 0;
      for (const [pid, x] of procs) { const p = ant.procs.get(pid); if (p && p.nombre === x.nombre && x.ticks - p.ticks > mejor) { mejor = x.ticks - p.ticks; pesado = x.nombre; } }
      pesado = pesado ? { nombre: pesado, cpu: Math.min(100, Math.round((100 * mejor) / dt)) } : null;
    }
    ant = { t, cpu, red, procs };
    let disco = null;
    try { const s = fs.statfsSync(raiz); const total = s.blocks * s.bsize; disco = total > 0 ? { usado: total - s.bavail * s.bsize, total } : null; } catch {}
    const up = Number(leer(`${proc}/uptime`).split(' ')[0]);
    return { cpu: cpuPct, memoria: memoria(leer(`${proc}/meminfo`)), disco, bajada, subida, bateria: bateria(`${sys}/class/power_supply`), encendido: Number.isFinite(up) ? Math.round(up) : null, temperatura: temperatura(`${sys}/class/hwmon`), pesado };
  };
}

module.exports = { cpuTicksOs, crearSistemaOs, temperatura, ticksProceso, cpuTicks, memoria, redBytes, bateria, crearSistema };
