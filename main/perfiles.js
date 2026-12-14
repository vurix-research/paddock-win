// Profiles: extra accounts of an agent, each with its own config folder (<userData>/perfiles/<id>) handed to the agent through the
// environment variable named by the agent's "perfilEnv" (CLAUDE_CONFIG_DIR for Claude Code, CODEX_HOME for Codex).
// perfiles.json: [{ id, nombre, agente, color }]. The page only ever sends profile ids; the folder is always computed here.
const fs = require('fs');
const path = require('path');
const { leerJson, escribirJson, esTexto, esColor } = require('./ajustes');

const MAX_PERFILES = 20;
const COLORES = ['#3E63DD', '#30A46C', '#F76B15', '#8E4EC6', '#D6409F', '#FFC53D'];
const MARCA = '.paddock-used'; // written after the first launch of a profile

const rutaPerfiles = (dir) => path.join(dir, 'perfiles.json');
const carpetaPerfil = (dir, id) => path.join(dir, 'perfiles', id);

function idDe(nombre, usados) {
  const base = String(nombre || 'profile').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'profile';
  let id = base, n = 2;
  while (usados.has(id)) id = `${base}-${n++}`;
  return id;
}

// agentes = the agents list: a profile only makes sense for an agent that has "perfilEnv".
function limpiarPerfiles(lista, agentes) {
  const usados = new Set(), out = [];
  for (const p of Array.isArray(lista) ? lista : []) {
    if (!p || typeof p !== 'object' || out.length >= MAX_PERFILES) continue;
    const nombre = esTexto(p.nombre, 40) && typeof p.nombre === 'string' ? p.nombre.trim().replace(/\s+/g, ' ') : '';
    const ag = agentes.find((a) => a.id === p.agente && a.perfilEnv);
    if (!nombre || !ag) continue;
    let id = typeof p.id === 'string' && /^[a-z0-9][a-z0-9-]{0,31}$/.test(p.id) ? p.id : idDe(nombre, usados);
    if (usados.has(id)) id = idDe(id, usados);
    usados.add(id);
    out.push({ id, nombre, agente: ag.id, color: esColor(p.color) ? p.color.toUpperCase() : COLORES[out.length % COLORES.length] });
  }
  return out;
}
const leerPerfiles = (dir, agentes) => limpiarPerfiles(leerJson(rutaPerfiles(dir)), agentes);
function guardarPerfiles(dir, lista, agentes) {
  const l = limpiarPerfiles(lista, agentes);
  escribirJson(rutaPerfiles(dir), l);
  return l;
}

// Variable to add to the console's environment: { CLAUDE_CONFIG_DIR: '<userData>/perfiles/work' }. Creates the folder.
function entornoPerfil(dir, perfil, agente) {
  if (!perfil || !agente || !agente.perfilEnv || perfil.agente !== agente.id) return {};
  const carpeta = carpetaPerfil(dir, perfil.id);
  fs.mkdirSync(carpeta, { recursive: true, mode: 0o700 });
  return { [agente.perfilEnv]: carpeta };
}
// First launch of a profile: the user still has to sign in on that console. Marks it as used.
function primerUso(dir, perfil) {
  const marca = path.join(carpetaPerfil(dir, perfil.id), MARCA);
  if (fs.existsSync(marca)) return false;
  try { fs.mkdirSync(path.dirname(marca), { recursive: true, mode: 0o700 }); fs.writeFileSync(marca, ''); } catch {}
  return true;
}
// Folders where each profile's transcripts live (Claude Code writes <config dir>/projects).
const raicesPerfiles = (dir, perfiles, agentes) => perfiles.filter((p) => (agentes.find((a) => a.id === p.agente) || {}).perfilEnv === 'CLAUDE_CONFIG_DIR')
  .map((p) => ({ ruta: path.join(carpetaPerfil(dir, p.id), 'projects'), perfil: p.id }));

module.exports = { COLORES, MAX_PERFILES, limpiarPerfiles, leerPerfiles, guardarPerfiles, entornoPerfil, primerUso, carpetaPerfil, raicesPerfiles };
