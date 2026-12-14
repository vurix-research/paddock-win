// Claude Code hooks, without touching the user's config: the app generates a hooks JSON (in userData) and passes it with
// `claude --settings <file>`. These hooks are ADDED to the ones the user already has.
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { escribirJson } = require('./ajustes');

const EVENTOS = ['UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Notification', 'Stop', 'StopFailure', 'Interrupt', 'SessionStart', 'SessionEnd'];
const CON_MATCHER = new Set(['PreToolUse', 'PostToolUse']);
// Verbs of the `paddock` CLI (paddock-cli.js ALIAS, Spanish and English): the only commands that may leave Claude's Bash sandbox.
const VERBOS_CLI = ['list', 'lista', 'ls', 'send', 'enviar', 'read', 'leer', 'create', 'crear', 'wait', 'esperar', 'dictate', 'dictar',
  'jump', 'saltar', 'back', 'volver', 'outside', 'externas', 'key', 'tecla', 'preview', 'vista'];

const comillas = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
const comillasPs = (s) => `'${String(s).replace(/'/g, "''")}'`;

// The command runs the script with Electron's node (exe) and the absolute path of hook.js.
// Windows: the hook entry says shell "powershell" (always there; Git Bash is optional), so the command is PowerShell syntax.
function comandoHook({ exe, script, plataforma = process.platform }) {
  if (plataforma === 'win32') return `$env:ELECTRON_RUN_AS_NODE='1'; & ${comillasPs(exe)} ${comillasPs(script)}`;
  return `ELECTRON_RUN_AS_NODE=1 ${comillas(exe)} ${comillas(script)}`;
}

// statusline (optional): path of main/statusline.js. It adds a `statusLine` that feeds the plan meter; the user's own config is untouched.
function generarSettings({ exe, script, plataforma, statusline }) {
  const comando = comandoHook({ exe, script, plataforma });
  const hooks = {};
  const win = (plataforma || process.platform) === 'win32';
  for (const ev of EVENTOS) hooks[ev] = [{ ...(CON_MATCHER.has(ev) ? { matcher: '*' } : {}), hooks: [{ type: 'command', command: comando, ...(win ? { shell: 'powershell' } : {}), timeout: 5 }] }];
  // Claude's Bash sandbox blocks Unix sockets on Linux, so `paddock` (orchestrator CLI) could not reach the app.
  // Only the known `paddock` verbs leave the sandbox (never a bare `paddock` with another name or flags in front); they still go through
  // the normal permission flow. Doesn't turn the sandbox on.
  const sandbox = { excludedCommands: VERBOS_CLI.flatMap((v) => [`paddock ${v}`, `paddock ${v} *`, `paddock --json ${v}`, `paddock --json ${v} *`]) };
  // statusLine has no "shell" field: on Windows Claude runs it in Git Bash when installed, else PowerShell. A bare command name works in
  // both: bin/ is on every console's PATH, with `paddock-statusline` (sh, for Git Bash) and `paddock-statusline.cmd` (for PowerShell).
  if (statusline && win) return { hooks, statusLine: { type: 'command', command: 'paddock-statusline', padding: 0 }, sandbox };
  if (statusline) return { hooks, statusLine: { type: 'command', command: comandoHook({ exe, script: statusline, plataforma }), padding: 0 }, sandbox };
  return { hooks, sandbox };
}

function escribirSettings(dir, { exe, script, plataforma, statusline }) {
  const archivo = path.join(dir, 'hooks-claude.json');
  escribirJson(archivo, generarSettings({ exe, script, plataforma, statusline }));
  return archivo;
}

// Unix socket in userData; if the path is too long for the system (~104 on Mac), a short one: in $XDG_RUNTIME_DIR (private to the user) or, without it,
// in its own `paddock-<uid>` folder inside the temp folder (crearServidor creates it 0700 and checks owner and permissions).
function rutaSocket(dir, { plataforma = process.platform, tmp = os.tmpdir(), uid = process.getuid ? process.getuid() : 0, runtime = process.env.XDG_RUNTIME_DIR } = {}) {
  const sello = crypto.createHash('sha1').update(dir).digest('hex').slice(0, 8);
  if (plataforma === 'win32') return `\\\\.\\pipe\\paddock-${sello}`;
  const propia = path.join(dir, 'paddock.sock');
  if (Buffer.byteLength(propia) <= 90) return propia;
  if (runtime && path.isAbsolute(runtime)) return path.join(runtime, `paddock-${sello}.sock`);
  return path.join(tmp, `paddock-${uid}`, `${sello}.sock`);
}

module.exports = { EVENTOS, comandoHook, generarSettings, escribirSettings, rutaSocket };
