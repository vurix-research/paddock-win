// presets.json in userData: window layouts saved by the user ("Save current layout as preset").
// A preset = { id, nombre, huecos: [{ x, y, w, h, rol? }], equipo? } (boxes in board coordinates).
// The built-in presets live in the page (renderer/js/presets-core.js); only user presets are stored here.
const path = require('path');
const { leerJson, escribirJson, esTexto } = require('./ajustes');

const MAX_PRESETS = 24;
const MAX_HUECOS = 12;
const num = (v, min, max, def) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def; };
const texto = (v, max) => (esTexto(v, max * 4) && typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

function limpiarPresets(lista) {
  const r = [], usados = new Set();
  for (const p of Array.isArray(lista) ? lista : []) {
    if (!p || typeof p !== 'object' || r.length >= MAX_PRESETS) continue;
    const nombre = texto(p.nombre, 40);
    const huecos = (Array.isArray(p.huecos) ? p.huecos : []).slice(0, MAX_HUECOS).filter((b) => b && typeof b === 'object').map((b) => ({
      x: num(b.x, -1e6, 1e6, 0), y: num(b.y, -1e6, 1e6, 0), w: num(b.w, 340, 4000, 600), h: num(b.h, 200, 3000, 372),
      ...(texto(b.rol, 16) ? { rol: texto(b.rol, 16) } : {}),
    }));
    if (!nombre || !huecos.length) continue;
    let id = typeof p.id === 'string' && /^[a-z0-9-]{1,40}$/.test(p.id) ? p.id : '';
    if (!id || usados.has(id)) { let k = 1; do { id = `p${Date.now().toString(36)}${k++}`; } while (usados.has(id)); }
    usados.add(id);
    const equipo = texto(p.equipo, 20);
    r.push({ id, nombre, huecos, ...(equipo ? { equipo } : {}) });
  }
  return r;
}

const rutaPresets = (dir) => path.join(dir, 'presets.json');
const leerPresets = (dir) => limpiarPresets(leerJson(rutaPresets(dir)));
function guardarPresets(dir, lista) { const l = limpiarPresets(lista); escribirJson(rutaPresets(dir), l); return l; }

module.exports = { limpiarPresets, leerPresets, guardarPresets, rutaPresets, MAX_PRESETS, MAX_HUECOS };
