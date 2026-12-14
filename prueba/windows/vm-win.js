// Checks on a real Windows machine, against the INSTALLED app (run by .github/workflows/windows.yml after the silent install):
//   node prueba/windows/vm-win.js <installation folder>    with ELECTRON_RUN_AS_NODE=1 and the installed exe as node.
// 1. Claude Code hook: the exact command Paddock writes runs in PowerShell (5.1 and 7), gets the JSON on stdin and reaches the pipe.
// 2. Shell agent: PowerShell in a ConPTY console answers.
// 3. An npm .cmd agent with an argument that has spaces and quotes starts through cmd.exe and gets its arguments intact.
// 4. The `paddock` command (bin\paddock.cmd) reaches the app's pipe from a console.
const path = require('path');
const fs = require('fs');
const os = require('os');
const net = require('net');
const { spawn, execFileSync } = require('child_process');

const dir = process.argv[2];
const app = path.join(dir, 'resources', 'app.asar.unpacked');
const H = require(path.join(app, 'main', 'hooks.js'));
const P = require(path.join(app, 'main', 'pty.js'));
const pty = require(path.join(app, 'node_modules', 'node-pty'));
const resultados = [];
const ok = (nombre, bien, detalle = '') => { resultados.push({ nombre, bien }); console.log(`${bien ? 'OK  ' : 'FAIL'} ${nombre}${detalle ? ' — ' + detalle : ''}`); };
const conTiempo = (p, ms, que) => Promise.race([p, new Promise((_, mal) => setTimeout(() => mal(new Error(que + ': timeout')), ms))]);

// A pipe server like the app's: collects every line it gets.
function servidor() {
  const ruta = `\\\\.\\pipe\\paddock-vm-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
  const lineas = [], todo = { texto: '' };
  const srv = net.createServer((c) => { let b = ''; c.setEncoding('utf8'); c.on('data', (d) => { todo.texto += d; b += d; let i; while ((i = b.indexOf('\n')) >= 0) { lineas.push(b.slice(0, i)); b = b.slice(i + 1); } }); c.on('end', () => { if (b) lineas.push(b); }); });
  return new Promise((r) => srv.listen(ruta, () => r({ ruta, lineas, todo, cerrar: () => srv.close() })));
}
const esperar = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await new Promise((r) => setTimeout(r, 100)); } return f(); };

async function hookEn(shellExe) {
  const s = await servidor();
  const cmd = H.comandoHook({ exe: process.execPath, script: path.join(app, 'main', 'hook.js'), plataforma: 'win32' });
  const env = { ...process.env, PADDOCK_SOCKET: s.ruta, PADDOCK_CONSOLA_ID: '7' };
  delete env.ELECTRON_RUN_AS_NODE;   // Claude's environment does not have it: the command must set it itself
  const p = spawn(shellExe, ['-NoProfile', '-NonInteractive', '-Command', cmd], { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let err = ''; p.stderr.on('data', (d) => { err += d; });
  p.stdin.end(JSON.stringify({ hook_event_name: 'Stop', session_id: 'vm-sesion-1', cwd: 'C:\\x' }));
  const codigo = await conTiempo(new Promise((r) => p.on('exit', r)), 20000, 'hook');
  await esperar(() => s.lineas.length > 0, 3000);
  s.cerrar();
  let j = null; try { j = JSON.parse(s.lineas[0]); } catch {}
  ok(`hook in ${path.basename(shellExe)}`, codigo === 0 && j && j.c === 7 && j.p && j.p.session_id === 'vm-sesion-1', `exit ${codigo}, got ${JSON.stringify(s.lineas[0] || null)}${err ? ', stderr ' + err.slice(0, 300) : ''}`);
}

function consola(archivo, args, escribir, marca, ms = 20000) {
  return new Promise((r) => {
    const t = pty.spawn(archivo, args, { cols: 120, rows: 30, cwd: os.homedir(), env: { ...process.env, ELECTRON_RUN_AS_NODE: '' } });
    let out = '';
    t.onData((d) => { out += d; if (out.includes(marca)) { clearTimeout(reloj); r({ bien: true, out }); } });   // no kill(): the program exits by itself (node-pty's kill agent needs a console of its own)
    const reloj = setTimeout(() => { try { t.kill(); } catch {} r({ bien: false, out }); }, ms);
    if (escribir) setTimeout(() => t.write(escribir), 1500);
  });
}

(async () => {
  // 1. hooks
  await hookEn('powershell.exe');
  let pwsh = null; try { pwsh = execFileSync('where.exe', ['pwsh'], { encoding: 'utf8' }).split(/\r?\n/)[0].trim(); } catch {}
  if (pwsh) await hookEn(pwsh); else console.log('(pwsh not installed: PowerShell 7 hook skipped)');

  // 2. Shell agent = PowerShell in ConPTY
  const ps = await consola('powershell.exe', ['-NoLogo'], 'Write-Output ("pad" + "dock-ps-ok"); exit\r', 'paddock-ps-ok');
  ok('Shell agent (PowerShell in ConPTY)', ps.bien, ps.bien ? '' : JSON.stringify(ps.out.slice(-300)));

  // 3. npm-style .cmd agent with tricky arguments
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'paddock vm '));
  const falso = path.join(d, 'agente falso.cmd');
  fs.writeFileSync(falso, '@echo off\r\necho ARGS[%1][%2][%3]\r\n');
  const l = P.lanzamientoWindows(falso, ['--settings', 'C:\\a b\\hooks.json', 'say "hi"']);
  const c = await consola(l.archivo, l.args, '', ']');
  const linea = (/ARGS\[[^\r\n]*/.exec(c.out) || [''])[0];
  ok('.cmd agent through cmd.exe keeps its arguments', linea === 'ARGS["--settings"]["C:\\a b\\hooks.json"]["say ""hi"""]', JSON.stringify(linea || c.out.slice(-300)));

  // 4. paddock.cmd reaches the pipe
  const s = await servidor();
  const env = { ...process.env, PADDOCK_EXE: process.execPath, PADDOCK_SOCKET: s.ruta, PADDOCK_CONSOLA_ID: '3' };
  delete env.ELECTRON_RUN_AS_NODE;
  const p = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/c', path.join(app, 'bin', 'paddock.cmd'), 'list'], { env, stdio: 'ignore', windowsHide: true });
  const llego = await esperar(() => s.todo.texto.length > 0, 15000);
  try { p.kill(); } catch {}
  s.cerrar();
  ok('paddock.cmd reaches the app pipe', llego, JSON.stringify(s.todo.texto.slice(0, 200)));

  // 4b. Plan meter: the statusLine command Paddock writes (a bare name) runs in Git Bash and in PowerShell, as Claude does.
  const sl = H.generarSettings({ exe: process.execPath, script: 'x', statusline: 'x', plataforma: 'win32' }).statusLine.command;
  const bash = ['C:\\Program Files\\Git\\bin\\bash.exe'].find((f) => fs.existsSync(f));
  for (const [nombre, exe, args] of [['PowerShell', 'powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', sl]], ...(bash ? [['Git Bash', bash, ['-c', sl]]] : [])]) {
    const s2 = await servidor();
    const env2 = { ...process.env, PADDOCK_EXE: process.execPath, PADDOCK_SOCKET: s2.ruta, PADDOCK_CONSOLA_ID: '5', Path: path.join(app, 'bin') + ';' + (process.env.Path || process.env.PATH) };
    delete env2.ELECTRON_RUN_AS_NODE; delete env2.PATH;
    const q = spawn(exe, args, { env: env2, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let sal = '', err2 = ''; q.stdout.on('data', (x) => { sal += x; }); q.stderr.on('data', (x) => { err2 += x; });
    q.stdin.end(JSON.stringify({ model: { display_name: 'Opus' }, context_window: { used_percentage: 34 }, rate_limits: { five_hour: { used_percentage: 12, resets_at: 1900000000 } } }));
    await conTiempo(new Promise((r) => q.on('exit', r)), 20000, 'statusline');
    await esperar(() => s2.lineas.length > 0, 3000);
    s2.cerrar();
    let j2 = null; try { j2 = JSON.parse(s2.lineas[0]); } catch {}
    ok(`plan meter (statusLine) in ${nombre}`, sal.trim() === 'Opus · ctx 34 %' && j2 && j2.c === 5 && j2.u && j2.u.cinco && j2.u.cinco.pct === 12, JSON.stringify({ sal, got: s2.lineas[0] || null, err: err2.slice(0, 300) }));
  }
  if (!bash) console.log('(Git Bash not installed: statusLine in Git Bash skipped)');

  // 5. System meters (os module) give CPU %, memory and disk.
  const S = require(path.join(app, 'main', 'sistema.js'));
  const medir = S.crearSistema(); medir(); await new Promise((r) => setTimeout(r, 1000));
  const m = medir();
  ok('system meters', Number.isInteger(m.cpu) && m.memoria && m.memoria.total > 0 && m.disco && m.disco.total > 0 && m.encendido > 0, JSON.stringify({ cpu: m.cpu, mem: m.memoria, disco: m.disco }));

  // 6. Ports: a server started under this process shows up in the PowerShell snapshot.
  const PU = require(path.join(app, 'main', 'puertos.js'));
  const hijo = spawn(process.execPath, ['-e', "require('net').createServer().listen(45123, '127.0.0.1'); setTimeout(() => {}, 60000)"], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: 'ignore', windowsHide: true });
  await new Promise((r) => setTimeout(r, 2500));
  const foto = await new Promise((r) => require('child_process').execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', PU.PS_FOTO], { maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (_e, so) => r(PU.parsearFotoWindows(so))));
  const vistos = PU.escanearFoto([{ id: 'x', pid: process.pid }], foto).x || [];
  try { hijo.kill(); } catch {}
  ok('ports of an agent\'s servers', vistos.some((v) => v.puerto === 45123 && v.pid === hijo.pid), JSON.stringify(vistos));

  // 7. Pause all: a counter under cmd.exe stops while suspended and runs again after resume.
  const C = require(path.join(app, 'main', 'congelar.js'));
  const cuenta = path.join(d, 'cuenta.txt');
  // The console's program (raiz) starts a child that counts: both must stop, the child is what we watch.
  const contador = path.join(d, 'contador.js'), padre = path.join(d, 'padre.js');
  fs.writeFileSync(contador, "let n = 0; setInterval(() => require('fs').writeFileSync(process.argv[2], String(++n)), 100);");
  fs.writeFileSync(padre, "require('child_process').spawn(process.execPath, [process.argv[2], process.argv[3]], { stdio: 'ignore' }); setInterval(() => {}, 1000);");
  const raiz = spawn(process.execPath, [padre, contador, cuenta], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: 'ignore', windowsHide: true });
  const valor = () => { try { return Number(fs.readFileSync(cuenta, 'utf8')) || 0; } catch { return 0; } };
  await esperar(() => valor() > 3, 10000);
  C.senalar(raiz.pid, 'SIGSTOP');
  await new Promise((r) => setTimeout(r, 6000));
  const a = valor(); await new Promise((r) => setTimeout(r, 1500)); const b = valor();
  const reanudo = C.senalar(raiz.pid, 'SIGCONT');
  await new Promise((r) => setTimeout(r, 1500)); const c2 = valor();
  try { execFileSync('taskkill', ['/T', '/F', '/PID', String(raiz.pid)], { stdio: 'ignore' }); } catch {}
  ok('Pause all suspends and resumes a console tree', a > 0 && a === b && reanudo === 1 && c2 > b, `before ${a}, while paused ${b}, after resume ${c2}`);

  // 8. Window control: Notepad shows up in the window list with its process name as class, and gets the focus.
  try {
    const E = require(path.join(app, 'main', 'escritorio.js'));
    const esc = E.crearEscritorio();
    const np = spawn('notepad.exe', [], { stdio: 'ignore' });
    let v = null;
    for (let i = 0; i < 40 && !v; i++) { await new Promise((r) => setTimeout(r, 500)); v = JSON.parse(await esc.run(['clients', '-j'])).find((c) => c.class === 'notepad'); }
    let activa = '';
    if (v) { await esc.run(['dispatch', `hl.dsp.focus({ window = "address:${v.address}" })`]); await new Promise((r) => setTimeout(r, 800)); activa = JSON.parse(await esc.run(['activewindow', '-j'])).address || ''; }
    try { execFileSync('taskkill', ['/F', '/IM', 'notepad.exe'], { stdio: 'ignore' }); } catch {}
    ok('window control (list + focus)', esc.nombre === 'windows' && !!v && activa === v.address, JSON.stringify({ nombre: esc.nombre, ventana: v && { address: v.address, class: v.class, title: v.title }, activa }));
  } catch (e) { ok('window control (list + focus)', false, String(e && e.message)); }

  process.on('uncaughtException', (e) => console.error('(ignored after the checks)', e && e.message));
  const fallos = resultados.filter((x) => !x.bien).length;
  console.log(`\n${resultados.length - fallos}/${resultados.length} checks passed`);
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error('FAIL', e && e.stack || e); process.exit(1); });
