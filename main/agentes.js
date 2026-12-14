// Agents: agentes.json in the data folder. Each one is { id, nombre, comando, args, icono?, color? }.
// The command ONLY comes from here: the page asks to open agent X by id, it never sends a command to run.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { leerJson, escribirJson, esTexto, esColor } = require('./ajustes');

const AGENTES_DEFECTO = Object.freeze([
  { id: 'claude', nombre: 'Claude Code', comando: 'claude', args: [], icono: 'chispa', color: '#D97757', estado: 'hooks-claude', resume: ['--resume', '{id}'], perfilEnv: 'CLAUDE_CONFIG_DIR' },
  { id: 'codex', nombre: 'Codex', comando: 'codex', args: [], icono: 'hexagono', color: '#CFC9C1', estado: 'salida', perfilEnv: 'CODEX_HOME' },
  { id: 'gemini', nombre: 'Gemini', comando: 'gemini', args: [], icono: 'estrella', color: '#7DA2F0', estado: 'salida' },
  { id: 'shell', nombre: 'Shell', comando: '$SHELL', args: process.platform === 'win32' ? ['-NoLogo'] : ['-l'], icono: 'prompt', color: '#A69C92', estado: 'salida' },
]);
// Known command-line coding agents people can add with one click (picker › Add agent…). Not in the list until added; the command
// comes from here, never from the page. instalar: the vendor's documented install line (paste it in a terminal); web: its official
// page; resume: only when the vendor documents a "continue the last session in this folder" flag (no session ids are known for these).
const CATALOGO = Object.freeze([
  { id: 'copilot', nombre: 'GitHub Copilot CLI', comando: 'copilot', args: [], icono: 'nodos', color: '#B66CF0', estado: 'salida', resume: ['--continue'],
    instalar: 'npm install -g @github/copilot', web: 'https://github.com/github/copilot-cli' },
  { id: 'aider', nombre: 'Aider', comando: 'aider', args: [], icono: 'hoja', color: '#4FB477', estado: 'salida', resume: ['--restore-chat-history'],
    instalar: 'curl -LsSf https://aider.chat/install.sh | sh', web: 'https://aider.chat' },
  { id: 'opencode', nombre: 'OpenCode', comando: 'opencode', args: [], icono: 'circulo', color: '#F0A13C', estado: 'salida',
    instalar: 'curl -fsSL https://opencode.ai/v2/install | bash', web: 'https://opencode.ai' },
  { id: 'amp', nombre: 'Amp', comando: 'amp', args: [], icono: 'triangulo', color: '#F2D14B', estado: 'salida',
    instalar: 'curl -fsSL https://ampcode.com/install.sh | bash', web: 'https://ampcode.com' },
  { id: 'droid', nombre: 'Factory Droid', comando: 'droid', args: [], icono: 'cubo', color: '#D4B483', estado: 'salida',
    instalar: 'curl -fsSL https://app.factory.ai/cli | sh', web: 'https://factory.com' },
  { id: 'cline', nombre: 'Cline', comando: 'cline', args: [], icono: 'llaves', color: '#4CC9D9', estado: 'salida',
    instalar: 'npm i -g cline', web: 'https://cline.bot' },
  { id: 'kilo', nombre: 'Kilo Code', comando: 'kilo', args: [], icono: 'cuadrado', color: '#5F8FB3', estado: 'salida', resume: ['--continue'],
    instalar: 'npm install -g @kilocode/cli', web: 'https://kilo.ai/cli' },
  { id: 'qwen', nombre: 'Qwen Code', comando: 'qwen', args: [], icono: 'ondas', color: '#3DD6B5', estado: 'salida', resume: ['--continue'],
    instalar: 'npm install -g @qwen-code/qwen-code@latest', web: 'https://qwenlm.github.io/qwen-code-docs/en/' },
  { id: 'kimi', nombre: 'Kimi Code', comando: 'kimi', args: [], icono: 'luna', color: '#5468FF', estado: 'salida',
    instalar: 'curl -fsSL https://code.kimi.com/kimi-code/install.sh | bash', web: 'https://moonshotai.github.io/kimi-code/en/' },
  { id: 'crush', nombre: 'Crush', comando: 'crush', args: [], icono: 'rombo', color: '#F06AC0', estado: 'salida',
    instalar: 'npm install -g @charmland/crush', web: 'https://crush.charm.land' },
  { id: 'auggie', nombre: 'Auggie', comando: 'auggie', args: [], icono: 'aspa', color: '#A6D65A', estado: 'salida',
    instalar: 'npm install -g @augmentcode/auggie', web: 'https://www.augmentcode.com' },
  { id: 'kiro', nombre: 'Kiro CLI', comando: 'kiro-cli', args: [], icono: 'escalera', color: '#E7C6FF', estado: 'salida', resume: ['chat', '--resume'],
    instalar: 'curl -fsSL https://cli.kiro.dev/install | bash', web: 'https://kiro.dev/cli/' },
  { id: 'vibe', nombre: 'Mistral Vibe', comando: 'vibe', args: [], icono: 'punta', color: '#FB8B24', estado: 'salida',
    instalar: 'curl -LsSf https://mistral.ai/vibe/install.sh | bash', web: 'https://docs.mistral.ai/vibe/code/overview' },
  { id: 'goose', nombre: 'Goose', comando: 'goose', args: [], icono: 'rayo', color: '#9C8CF2', estado: 'salida',
    instalar: 'curl -fsSL https://github.com/aaif-goose/goose/releases/download/stable/download_cli.sh | bash', web: 'https://goose-docs.ai' },
  { id: 'freebuff', nombre: 'Freebuff', comando: 'freebuff', args: [], icono: 'mira', color: '#F59AB8', estado: 'salida',
    instalar: 'npm install -g freebuff', web: 'https://freebuff.com' },
]);
// Adds a catalog agent to the list (once: an agent with the same command or id already there is left as is). Returns the list.
function agregarDelCatalogo(dir, id) {
  const c = CATALOGO.find((x) => x.id === id);
  const lista = leerAgentes(dir);
  if (!c || lista.some((a) => a.id === c.id || a.comando === c.comando)) return lista;
  const { instalar, web, ...ag } = c;
  return guardarAgentes(dir, [...lista, { ...ag, args: [] }]);
}
const ICONOS = ['chispa', 'hexagono', 'estrella', 'prompt', 'cubo', 'rayo', 'hoja', 'circulo',
  'rombo', 'triangulo', 'cuadrado', 'llaves', 'nodos', 'ondas', 'mira', 'flecha', 'aspa', 'escalera', 'luna', 'punta'];   // same list as ICONOS_AGENTE in renderer/js/iconos.js
const MAX_AGENTES = 40;

const rutaAgentes = (dir) => path.join(dir, 'agentes.json');

// A short, safe id made from the name ("Mi Agente 2" → "mi-agente-2").
function idDe(nombre, usados = new Set()) {
  const base = String(nombre || 'agente').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'agente';
  let id = base, n = 2;
  while (usados.has(id)) id = `${base}-${n++}`;
  return id;
}

// Validates an agent read from the file or from the Settings screen. Returns null if it is not usable.
function limpiarAgente(a, usados) {
  if (!a || typeof a !== 'object') return null;
  const nombre = esTexto(a.nombre, 40) ? a.nombre.trim() : '';
  const comando = esTexto(a.comando, 512) ? a.comando.trim() : '';
  if (!nombre || !comando) return null;
  let args = a.args;
  if (typeof args === 'string') args = partirArgs(args);
  args = Array.isArray(args) ? args.filter((x) => esTexto(x, 512)).slice(0, 32) : [];
  let id = typeof a.id === 'string' && /^[a-z0-9][a-z0-9-]{0,31}$/.test(a.id) ? a.id : idDe(nombre, usados);
  if (usados.has(id)) id = idDe(id, usados);
  usados.add(id);
  const r = { id, nombre, comando, args };
  // estado: how its state is known ("hooks-claude" or "salida"); resume: arguments to resume ("{id}" = session id).
  // Files from before this field existed take the factory value of the same id.
  const fab = AGENTES_DEFECTO.find((d) => d.id === id) || {};
  r.estado = a.estado === 'hooks-claude' || a.estado === 'salida' ? a.estado : (fab.estado || 'salida');
  const res = Array.isArray(a.resume) ? a.resume.filter((x) => esTexto(x, 200)).slice(0, 8) : (a.resume === undefined ? fab.resume : null);
  if (res && res.length) r.resume = [...res];
  // perfilEnv: environment variable that holds the config folder of a profile (CLAUDE_CONFIG_DIR, CODEX_HOME). Without it, no profiles.
  const env = a.perfilEnv === undefined ? fab.perfilEnv : a.perfilEnv;
  if (typeof env === 'string' && /^[A-Z][A-Z0-9_]{0,40}$/.test(env) && !/^(PATH|HOME|LD_|DYLD_|NODE_|ELECTRON_|PADDOCK_)/.test(env)) r.perfilEnv = env;
  if (ICONOS.includes(a.icono)) r.icono = a.icono;
  if (esColor(a.color)) r.color = a.color.toUpperCase();
  return r;
}
// Arguments are split on spaces (no quotes, as in the Settings field).
const partirArgs = (s) => String(s).split(/\s+/).filter(Boolean);

function limpiarLista(lista) {
  const usados = new Set();
  return (Array.isArray(lista) ? lista : []).map((a) => limpiarAgente(a, usados)).filter(Boolean).slice(0, MAX_AGENTES);
}

// If there is no file (first run), it is created with the usual four.
function leerAgentes(dir) {
  const datos = leerJson(rutaAgentes(dir));
  if (!Array.isArray(datos)) {
    const lista = AGENTES_DEFECTO.map((a) => ({ ...a, args: [...a.args], ...(a.resume ? { resume: [...a.resume] } : {}) }));
    try { escribirJson(rutaAgentes(dir), lista); } catch {}
    return lista;
  }
  return limpiarLista(datos);
}
function guardarAgentes(dir, lista) {
  const l = limpiarLista(lista);
  escribirJson(rutaAgentes(dir), l);
  return l;
}

// ---------- where each command lives ----------
// Folders where CLIs are usually installed, besides PATH (an app opened from the menu does not always inherit the shell's PATH).
function carpetasExtra(home = os.homedir(), plataforma = process.platform, env = process.env) {
  if (plataforma === 'win32') {
    const appdata = env.APPDATA || path.join(home, 'AppData', 'Roaming'), local = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    return [path.join(home, '.local', 'bin'), path.join(appdata, 'npm'), path.join(home, '.bun', 'bin'), path.join(home, '.cargo', 'bin'),
      path.join(home, 'scoop', 'shims'), path.join(local, 'Microsoft', 'WinGet', 'Links'), path.join(local, 'Volta', 'bin'), path.join(home, '.deno', 'bin')];
  }
  return [path.join(home, '.local/bin'), path.join(home, '.npm-global/bin'), path.join(home, '.bun/bin'), path.join(home, '.cargo/bin'),
    path.join(home, '.volta/bin'), path.join(home, '.deno/bin'), path.join(home, 'bin'), '/usr/local/bin', '/opt/homebrew/bin', '/usr/bin', '/bin'];
}
function armarPath(envPath = process.env.PATH || '', home = os.homedir()) {
  const vistas = new Set(), r = [];
  for (const c of [...envPath.split(path.delimiter), ...carpetasExtra(home)]) if (c && !vistas.has(c)) { vistas.add(c); r.push(c); }
  return r.join(path.delimiter);
}
// "$SHELL" and "$HOME/x" are expanded from the environment; "~/" with the home folder.
function expandir(cmd, env = process.env) {
  let c = String(cmd).replace(/^~(?=\/|$)/, os.homedir());
  c = c.replace(/\$\{?([A-Z_][A-Z0-9_]*)\}?/g, (_, v) => env[v] || (v === 'SHELL' ? (process.platform === 'win32' ? 'powershell.exe' : '/bin/bash') : ''));
  return c;
}
function esEjecutable(f) {
  try { const st = fs.statSync(f); if (!st.isFile()) return false; if (process.platform === 'win32') return true; fs.accessSync(f, fs.constants.X_OK); return true; } catch { return false; }
}
// Full path of the command, or null if it is not found.
function buscarComando(cmd, pathTexto, env = process.env) {
  const c = expandir(cmd, env);
  if (!c) return null;
  if (c.includes('/') || (process.platform === 'win32' && c.includes('\\'))) return esEjecutable(c) ? c : null;
  const exts = process.platform === 'win32' ? (env.PATHEXT || '.EXE;.CMD;.BAT').split(';') : [''];
  for (const d of pathTexto.split(path.delimiter)) for (const e of exts) { const f = path.join(d, c + e); if (esEjecutable(f)) return f; }
  return null;
}

module.exports = { AGENTES_DEFECTO, CATALOGO, agregarDelCatalogo, ICONOS, leerAgentes, guardarAgentes, limpiarLista, limpiarAgente, partirArgs, idDe, armarPath, expandir, buscarComando, rutaAgentes };
