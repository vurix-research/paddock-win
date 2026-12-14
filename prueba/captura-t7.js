// T7 checks for prueba/captura.js: welcome screen, dictation (fake microphone, a fake local transcriber command and a fake
// OpenAI-style server), `paddock dictate` through the real bin/paddock, and the final pictures of every screen (prueba/captura-final-*.png).
const fs = require('fs');
const http = require('http');
const path = require('path');
const { execFile } = require('child_process');

async function t7({ win, js, datos, RAIZ, guardar, hasta: hastaBase, espera, tmp }) {
  const hasta = (fn, ms) => { const donde = (new Error().stack.split('\n')[2] || '').replace(/.*captura-t7\.js:/, 'line '); return hastaBase(fn, ms).catch((e) => { throw new Error(`${e.message} (${donde})`); }); };
  const comprobar = (cond, msj) => { if (!cond) throw new Error(msj); console.log('  ok ·', msj); };
  const raton = (type, x, y, extra = {}) => win.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, ...extra });
  const centro = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  const clic = async (p) => { raton('mouseMove', p.x, p.y); await espera(40); raton('mouseDown', p.x, p.y); raton('mouseUp', p.x, p.y); await espera(250); };
  const rectSel = async (sel) => { const r = await js(`__paddock.rectSel(${JSON.stringify(sel)})`); if (!r) throw new Error('not on screen: ' + sel); return r; };
  const clicSel = async (sel) => clic(centro(await rectSel(sel)));
  const clicTexto = async (sel, txt) => {
    const r = await js(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.textContent.trim() === ${JSON.stringify(txt)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
    if (!r) throw new Error(`no "${txt}" in ${sel}`); await clic(centro(r));
  };
  const tecla = async (keyCode, modifiers = []) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await espera(200); };
  const escribirTexto = async (t) => { await win.webContents.insertText(t); await espera(120); };
  const reemplazar = async (sel, t) => { await clicSel(sel); await tecla('A', ['control']); await escribirTexto(t); await tecla('Enter'); };
  const fase = () => js('__paddock.voz.fase()');
  const barra = () => js('__paddock.barraTexto()');
  const ajustes = () => JSON.parse(fs.readFileSync(path.join(datos, 'ajustes.json'), 'utf8'));
  const aviso = () => js('__paddock.aviso()');
  const info = (id) => js(`__paddock.consolaInfo(${id})`);
  const texto = async (id) => (await js(`__paddock.textoId(${id})`)).replace(/\n/g, '');
  const paddock = (...argv) => new Promise((ok) => execFile('sh', [path.join(RAIZ, 'bin', 'paddock'), ...argv],
    { env: { ...process.env, PADDOCK_EXE: process.execPath, PADDOCK_DATOS: datos, PADDOCK_SOCKET: '' }, timeout: 60000 }, (e, so, se) => ok({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, out: so, err: se })));
  // Hold Space like a person would: down, wait, up.
  const mantenerEspacio = async (ms, durante) => {
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Space' }); await espera(ms);
    if (durante) await durante();
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Space' });
  };
  const mantenerMic = async (ms, durante) => {
    const p = centro(await rectSel('.orden-mic'));
    raton('mouseMove', p.x, p.y); await espera(60); raton('mouseDown', p.x, p.y); await espera(ms);
    if (durante) await durante();
    raton('mouseUp', p.x, p.y);
  };
  const dictar = async (mantener) => { await mantener; await hasta(async () => (await fase()) === 'quieta' && (await barra()).length > 0, 15000); };
  console.log('T7:');

  await js('__paddock.cerrarConsolas()'); await js('__paddock.cerrarTodo()'); await espera(400);

  // ================= welcome: 3 steps, skippable, shown once =================
  comprobar(ajustes().bienvenida === true, 'the test profile starts with the welcome already seen (so it does not cover the other checks)');
  await js('__paddock.bienvenida.abrir()'); await espera(500);
  // With software GL the fade-in stalls for a while: wait until the card is fully visible before the screenshot.
  const visible = () => hasta(() => js(`(() => { const c = document.querySelector('.dialogo.bienvenida'); return !!c && getComputedStyle(c).opacity === '1' && getComputedStyle(c.parentElement).opacity === '1'; })()`), 15000);
  const paso = () => js(`(() => { const c = document.querySelector('.dialogo.bienvenida'); return c ? { titulo: c.querySelector('h2').textContent, puntos: c.querySelectorAll('.bv-puntos i.on, .bv-puntos i.hecho').length } : null; })()`);
  let p = await paso();
  comprobar(p && /Pick your Obsidian vault/.test(p.titulo) && p.puntos === 1, 'welcome step 1: pick your Obsidian vault');
  await visible(); await guardar(win, 'captura-t7-bienvenida-1.png');
  await clicSel('#bv-sig'); await espera(200);
  p = await paso();
  const agentesTxt = await js(`document.querySelector('.bv-agentes').textContent`);
  comprobar(/Check your agents/.test(p.titulo) && /Claude Code/.test(agentesTxt) && /Shell/.test(agentesTxt) && p.puntos === 2, 'welcome step 2: the agents with their installed / not installed status');
  await visible(); await guardar(win, 'captura-t7-bienvenida-2.png');
  await clicSel('#bv-sig'); await espera(200);
  p = await paso();
  comprobar(/Make it yours/.test(p.titulo) && p.puntos === 3 && await js('document.querySelectorAll(".bv-pantalla").length === 3'), 'welcome step 3: make it yours (screen + starter widgets)');
  await clicSel('#bv-sig'); await espera(200);
  p = await paso();
  comprobar(/first console/.test(p.titulo) && p.puntos === 4 && /Done/.test(await js(`document.querySelector('#bv-sig').textContent`)), 'welcome step 3: create your first console');
  await visible(); await guardar(win, 'captura-t7-bienvenida-3.png');
  await clicSel('#bv-atras'); await espera(150);
  comprobar(/Make it yours/.test((await paso()).titulo), 'Back goes to the previous step');
  await tecla('Escape'); await espera(400);
  comprobar(!(await paso()) && (await js('window.paddock.ajustes.leer().then((e) => e.ajustes.bienvenida)')) === true, 'Esc skips the welcome and it is remembered');
  await js('__paddock.bienvenida.abrir()'); await espera(300); await clicSel('#bv-saltar'); await espera(400);
  comprobar(!(await paso()), 'the Skip button closes it too');
  await js('__paddock.bienvenida.abrir()'); await espera(300); await clicSel('#bv-sig'); await clicSel('#bv-sig'); await clicSel('#bv-sig'); await clicSel('#bv-consola'); await espera(500);
  comprobar(!(await paso()) && await js('!!document.querySelector(".flotante.selector:not(.saliendo)")'), '"New console…" in step 4 closes the welcome and opens the console picker');
  await tecla('Escape'); await espera(300);

  // ================= a board to talk to =================
  const ana = await js(`__paddock.nuevaNombre('shell', ${JSON.stringify(RAIZ)}, 'Kira')`); await espera(200);
  const bruno = await js(`__paddock.nuevaNombre('shell', ${JSON.stringify(RAIZ)}, 'Vex')`); await espera(200);
  await hasta(async () => (await info(ana)).pty != null && (await info(bruno)).pty != null, 15000);
  await js('__paddock.encuadrarTodo()'); await espera(1500);
  await js('__paddock.enfocar(null)'); await js('document.activeElement && document.activeElement.blur()');

  // ================= voice is off by default =================
  comprobar(ajustes().voz.modo === 'off', 'voice is off by default');
  await mantenerEspacio(500);
  await espera(300);
  comprobar((await fase()) === 'quieta' && (await barra()) === '', 'Space held with voice off does nothing');
  await mantenerMic(150);
  await espera(300);
  comprobar(/Voice is off/.test(await aviso()) && await js('!!document.querySelector(".aviso-accion")'), 'the microphone button with voice off says so, with an "Open Settings" shortcut');
  await guardar(win, 'captura-t7-voz-apagada.png');
  await clicSel('.aviso-accion'); await espera(500);
  comprobar(await js('document.querySelector(".panel").classList.contains("abierto")'), '"Open Settings" opens the settings panel');

  // ================= Settings › Voice: local command =================
  const stt = path.join(tmp, 'fake stt.sh'), ultimo = path.join(tmp, 'stt-last.txt');
  fs.writeFileSync(stt, `#!/bin/sh\necho "$(basename "$1") $(wc -c < "$1" | tr -d ' ')" > '${ultimo}'\necho "run the tests in the api folder"\n`, { mode: 0o755 });
  await js(`document.querySelector('.panel .panel-cuerpo').scrollTop = 0`);
  await clicTexto('.segmentado button', 'Local command'); await espera(400);
  comprobar(ajustes().voz.modo === 'command', 'Settings › Voice › Local command is saved');
  await reemplazar('.form-voz input.mono', `'${stt}'`); await espera(400);
  comprobar(ajustes().voz.comando === `'${stt}'`, `the transcription command is saved (a path with a space, quoted): ${JSON.stringify(ajustes().voz)} · field: ${await js("document.querySelector('.form-voz input.mono') && document.querySelector('.form-voz input.mono').value")}`);
  await js(`document.querySelector('.form-voz').scrollIntoView({ block: 'center' })`); await espera(300);
  await guardar(win, 'captura-t7-ajustes-voz-comando.png');
  await tecla('Escape'); await espera(400);

  // ================= dictate: hold Space → text in the bar, NOT sent =================
  await js('__paddock.enfocar(null)'); await js('document.activeElement && document.activeElement.blur()');
  let vistaOnda = false;
  await dictar(mantenerEspacio(1600, async () => {
    comprobar((await fase()) === 'grabando', 'holding Space starts recording (fake microphone)');
    vistaOnda = await js(`(() => { const o = document.querySelector('.orden-pildora.grabando .onda'); return !!o && getComputedStyle(o).display !== 'none' && /Listening/.test(document.querySelector('.orden-campo').placeholder); })()`);
    await espera(500);
    await guardar(win, 'captura-t7-grabando.png');
  }));
  comprobar(vistaOnda, 'a wave and "Listening…" show while recording');
  comprobar((await barra()) === 'run the tests in the api folder', `the transcript from the local command lands in the order bar: "${await barra()}"`);
  comprobar(await js('__paddock.barraEnfocada()'), 'the bar has the focus, so Enter is the user\'s');
  const llamada = fs.readFileSync(ultimo, 'utf8').trim();
  comprobar(/^dictation\.webm \d{3,}$/.test(llamada) || /^dictation\.\w+ \d{3,}$/.test(llamada), `the command got a real audio file: ${llamada}`);
  comprobar(!(await texto(ana)).includes('run the tests') && !(await texto(bruno)).includes('run the tests'), 'nothing was sent to any console');
  comprobar(/Dictation added/.test(await aviso()), 'a notice says it was added, not sent');
  await guardar(win, 'captura-t7-dictado.png');
  comprobar(fs.readdirSync(require('os').tmpdir()).filter((x) => x.startsWith('paddock-voice-')).length === 0, 'the temporary audio folder is gone');
  // dictating again appends to the existing text
  await js('__paddock.enfocar(null)'); await js('document.activeElement && document.activeElement.blur()');
  await dictar(mantenerEspacio(1200));
  comprobar((await barra()) === 'run the tests in the api folder run the tests in the api folder', 'a second dictation is appended after the text already in the bar');
  // Enter sends (to the focused console or mention)
  await js('__paddock.barraEscribir("@Kira echo dictated-to-ana")'); await tecla('Enter'); await espera(900);
  comprobar((await texto(ana)).includes('dictated-to-ana'), 'Enter (by the user) sends the order as always');

  // ================= guards: a tap, the bar itself, a terminal =================
  await js('__paddock.enfocar(null)'); await js('document.activeElement && document.activeElement.blur()');
  await js('__paddock.barraEscribir("")'); await js('document.activeElement.blur()');
  await mantenerEspacio(80); await espera(500);
  comprobar((await fase()) === 'quieta' && (await barra()) === '', 'a quick tap on Space does not record');
  await clicSel('.orden-campo');
  await mantenerEspacio(500, async () => { comprobar((await fase()) === 'quieta', 'Space inside the order bar types a space, no recording'); });
  await js('__paddock.barraEscribir("")'); await js('document.activeElement.blur()');
  await js(`__paddock.enfocarId(${ana})`); await espera(300);
  await mantenerEspacio(500, async () => { comprobar((await fase()) === 'quieta', 'Space inside a terminal goes to the terminal, no recording'); });
  await js('__paddock.enfocar(null)'); await js('document.activeElement && document.activeElement.blur()');

  // ================= the microphone button (hold) =================
  await dictar(mantenerMic(1300));
  comprobar((await barra()) === 'run the tests in the api folder', 'holding the microphone button dictates too');
  await js('__paddock.barraEscribir("")'); await js('document.activeElement.blur()');
  // too short
  await mantenerMic(120); await espera(600);
  comprobar(/Too short/.test(await aviso()) && (await barra()) === '', 'a very short press says "Too short" and puts nothing in the bar');

  // ================= a failing command shows its error =================
  await js(`window.paddock.ajustes.guardar({ voz: { modo: 'command', comando: "sh -c 'echo boom >&2; exit 3' x", url: '', modelo: '' } })`);
  // the page keeps its own copy of the settings: reload it through the panel path (same call the panel uses)
  await js('__paddock.recargarAjustes()'); await espera(300);
  await js('__paddock.enfocar(null)'); await js('document.activeElement && document.activeElement.blur()');
  await mantenerEspacio(1200); await hasta(async () => /failed \(exit 3\).*boom/.test(await aviso()), 12000);
  comprobar(true, 'a failing command shows "The transcription command failed (exit 3): boom"');
  await guardar(win, 'captura-t7-voz-error.png');

  // ================= Settings › Voice: the user's API =================
  const pedidos = [];
  const srv = http.createServer((req, res) => {
    const partes = []; req.on('data', (d) => partes.push(d));
    req.on('end', () => { pedidos.push({ url: req.url, auth: req.headers.authorization, cuerpo: Buffer.concat(partes).toString('latin1') }); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ text: 'summarise the last commit' })); });
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${srv.address().port}/v1`;
  try {
    await js('__paddock.abrirAjustes()'); await espera(400);
    await clicTexto('.segmentado button', 'My API'); await espera(400);
    comprobar(ajustes().voz.modo === 'api', 'Settings › Voice › My API is saved');
    const campos = () => js(`[...document.querySelectorAll('.form-voz input')].map((i) => i.getAttribute('aria-label'))`);
    comprobar(JSON.stringify(await campos()) === JSON.stringify(['Base URL', 'Model', 'API key']), 'the API form has Base URL, Model and API key');
    await reemplazar('.form-voz input[aria-label="Base URL"]', base); await espera(300);
    await reemplazar('.form-voz input[aria-label="Model"]', 'whisper-fake'); await espera(300);
    comprobar(ajustes().voz.url === base && ajustes().voz.modelo === 'whisper-fake', 'URL and model are saved');
    await clicSel('.form-voz input[type=password]'); await escribirTexto('sk-test-key-123'); await clicTexto('.form-voz .boton', 'Save key'); await espera(600);
    comprobar(await js(`/Key saved/.test(document.querySelector('.form-voz').textContent) && !document.querySelector('.form-voz input[type=password]')`), 'after saving, the form shows "Key saved" and no field with the key');
    const claveArchivo = path.join(datos, 'voice-key.bin');
    comprobar(fs.existsSync(claveArchivo) && !fs.readFileSync(claveArchivo).toString('latin1').includes('sk-test-key-123'), 'the key file exists and is not plain text');
    comprobar(!fs.readFileSync(path.join(datos, 'ajustes.json'), 'utf8').includes('sk-test-key-123'), 'the key is not in ajustes.json');
    comprobar(!(await js('JSON.stringify(window.paddock.ajustes.leer())')).includes('sk-test') && !(await js('window.paddock.voz.clave().then((c) => JSON.stringify(c))')).includes('sk-test'), 'the page can ask whether a key exists but never reads it');
    await js(`document.querySelector('.form-voz').scrollIntoView({ block: 'center' })`); await espera(300);
    await guardar(win, 'captura-t7-ajustes-voz-api.png');
    await tecla('Escape'); await espera(400);
    await js('__paddock.enfocar(null)'); await js('document.activeElement && document.activeElement.blur()');
    await dictar(mantenerEspacio(1300));
    comprobar((await barra()) === 'summarise the last commit', 'the fake OpenAI-style server answered: its text is in the bar');
    const q = pedidos[0];
    comprobar(q && q.url === '/v1/audio/transcriptions' && q.auth === 'Bearer sk-test-key-123' && /name="model"\r\n\r\nwhisper-fake/.test(q.cuerpo) && /filename="dictation\.\w+"/.test(q.cuerpo), 'the request: POST /v1/audio/transcriptions, Bearer key, model and audio file');
    // remove the key
    await js('__paddock.abrirAjustes()'); await espera(400);
    await clicTexto('.form-voz .boton', 'Remove'); await espera(500);
    comprobar(!fs.existsSync(claveArchivo) && await js(`!!document.querySelector('.form-voz input[type=password]')`), 'Remove deletes the stored key');
    await tecla('Escape'); await espera(300);
  } finally { srv.close(); }
  await js('__paddock.barraEscribir("")'); await js('document.activeElement.blur()');

  // ================= `paddock dictate` from outside any console (real bin/paddock, found through the data folder) =================
  let r = await paddock('dictate', 'open', 'the', 'billing', 'module');
  comprobar(r.code === 0 && /placed in the Paddock order bar/.test(r.out) && (await barra()) === 'open the billing module', `paddock dictate puts the text in the bar without a console id: "${await barra()}"`);
  await js('__paddock.barraEscribir("")'); await js('document.activeElement.blur()');
  r = await paddock('dictar', '--enviar', '@Vex', 'echo from-the-assistant');
  await hasta(async () => (await texto(bruno)).includes('from-the-assistant'), 8000);
  comprobar(r.code === 0 && /Sent to Vex/.test(r.out), 'paddock dictar --enviar @Vex "…" types it into that console and presses Enter');
  r = await paddock('dictate', '--send', '@Nobody', 'x');
  comprobar(r.code === 1 && /no console or team called @Nobody.*@Kira, @Vex/.test(r.err), 'an unknown target is reported with the names on the board');
  comprobar((await barra()) === '', 'a failed dictate leaves the bar alone');

  await finales({ win, js, datos, RAIZ, guardar, hasta, espera, tmp, comprobar, clic, clicSel, centro, tecla, escribirTexto, rectSel, raton });
}

// ---------------------------------------------------------------------------------------------------------------
// Final pictures: a busy board and every screen, for the README and a last check of alignment, empty states and contrast.
const vaultPath = (datos) => JSON.parse(fs.readFileSync(path.join(datos, 'ajustes.json'), 'utf8')).boveda;

async function finales({ win, js, datos, RAIZ, guardar, hasta, espera, tmp, comprobar, clic, clicSel, centro, tecla, escribirTexto, rectSel }) {
  const net = require('net');
  const H = require(path.join(RAIZ, 'main/hooks.js'));
  const { execFileSync } = require('child_process');
  const sock = H.rutaSocket(datos);
  const hook = (id, ev, extra = {}) => new Promise((ok, mal) => {
    const s = net.connect(sock, () => s.end(JSON.stringify({ c: id, p: { hook_event_name: ev, session_id: `sesion-${id}`, ...extra } }) + '\n', ok));
    s.on('error', mal);
  }).then(() => espera(250));
  const info = (id) => js(`__paddock.consolaInfo(${id})`);
  const quieta = async () => { await js('__paddock.cerrarTodo()'); await js('document.activeElement && document.activeElement.blur()'); await espera(500); };
  const foto = async (nombre, ms = 900) => { await espera(ms); await guardar(win, `captura-final-${nombre}.png`); };
  console.log('final pictures:');

  // a small git repo so the git chip has something to show
  const repo = path.join(tmp, 'web-app'); fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
  const git = (...a) => execFileSync('git', ['-c', 'user.name=Demo', '-c', 'user.email=demo@example.com', ...a], { cwd: repo, stdio: 'ignore' });
  git('init', '-q', '-b', 'main'); fs.writeFileSync(path.join(repo, 'src', 'app.js'), 'console.log(1)\n'); git('add', '-A'); git('commit', '-q', '-m', 'Initial commit');
  fs.writeFileSync(path.join(repo, 'src', 'app.js'), 'console.log(2)\n'); fs.writeFileSync(path.join(repo, 'src', 'login.js'), 'export {}\n');

  // a clean board: one fresh space (the older ones, with the notes of the earlier checks, are closed), default agents, no profiles
  await js('__paddock.cerrarConsolas()'); await js('__paddock.cerrarTodo()'); await espera(500);
  const nuevo = await js('__paddock.nuevoEspacio()'); await espera(400);
  for (const e of await js('__paddock.espacios()')) if (e.id !== nuevo) await js(`__paddock.cerrarEspacio(${e.id})`);
  await espera(500);
  await js('window.paddock.perfiles.guardar([])');
  const sims = await js('window.paddock.ajustes.leer().then((e) => e.agentes)');
  await js('window.paddock.ajustes.restaurarAgentes()'); await js('__paddock.recargarAjustes()');
  await js('window.paddock.ajustes.guardar({ boveda: ' + JSON.stringify(vaultPath(datos)) + ' })');
  await js('__paddock.encuadrarTodo()'); await espera(500);
  await js('__paddock.abrirSelector()'); await foto('selector', 1400); await quieta();

  // staged sessions: "Claude Code" runs a script that prints what a real session looks like (colors and layout)
  const demo = path.join(tmp, 'demo-claude.sh');
  fs.writeFileSync(demo, `#!/bin/bash
case "$(basename "$PWD")" in
  web-app) T="refactor the login form to use the shared validation helpers"; F="src/components/LoginForm.tsx"; R="Updated with 18 additions and 31 removals";;
  api-server) T="add rate limiting to the /v1/orders endpoint"; F="src/routes/orders.ts"; R="Updated with 24 additions and 3 removals";;
  *) T="write the migration guide for the new config format"; F="docs/migrating.md"; R="Created with 62 lines";;
esac
printf '\\033[38;5;173m✻\\033[0m \\033[1mWelcome to Claude Code\\033[0m\n\n\\033[2m  cwd: %s\\033[0m\n\n' "$PWD"
printf '> %s\n\n' "$T"
printf '\\033[38;5;173m●\\033[0m I will start by reading the current implementation.\n\n'
printf '  \\033[38;5;173m●\\033[0m Read(%s)\n    \\033[2m⎿  Read 142 lines\\033[0m\n\n' "$F"
printf '  \\033[38;5;173m●\\033[0m Update(%s)\n    \\033[2m⎿  %s\\033[0m\n\n' "$F" "$R"
printf '\\033[38;5;173m●\\033[0m The change is in place. Running the tests next.\n\n'
sleep 3600
`, { mode: 0o755 });
  const lista = await js('window.paddock.ajustes.leer().then((e) => e.agentes)');
  await js(`window.paddock.ajustes.guardarAgentes(${JSON.stringify(lista.map((a) => (a.id === 'claude' ? { ...a, comando: 'bash', args: [demo, '--'] } : a)))})`);
  await js('__paddock.recargarAjustes()');
  const api = path.join(tmp, 'api-server'), docs = path.join(tmp, 'docs-site');
  fs.mkdirSync(path.join(api, 'src'), { recursive: true }); fs.mkdirSync(docs, { recursive: true });
  const atlas = await js(`__paddock.nuevaOrq('claude', ${JSON.stringify(repo)}, 'Atlas')`);
  const ana = await js(`__paddock.nuevaNombre('claude', ${JSON.stringify(repo)}, 'Kira')`);
  const bruno = await js(`__paddock.nuevaNombre('shell', ${JSON.stringify(repo)}, 'Vex')`);
  const ciro = await js(`__paddock.nuevaNombre('claude', ${JSON.stringify(api)}, 'Nox')`);
  const dana = await js(`__paddock.nuevaNombre('claude', ${JSON.stringify(docs)}, 'Ivo')`);
  await hasta(async () => { for (const i of [atlas, ana, bruno, ciro, dana]) { const c = await info(i); if (!c || c.pty == null) return false; } return true; }, 20000);
  for (const [id, x, y] of [[atlas, -1700, -330], [ana, -1000, -520], [bruno, -1000, 30], [ciro, 400, -520], [dana, 400, 30]]) await js(`__paddock.mover(${id}, ${x}, ${y})`);
  await js(`__paddock.conectar(${atlas}, [${ana}, ${bruno}, ${ciro}, ${dana}])`);
  await js(`__paddock.escribirId(${bruno}, 'git log --oneline | head -3 && git status -s\\r')`);
  await hook(atlas, 'UserPromptSubmit', { prompt: 'x' });
  await hook(ana, 'UserPromptSubmit', { prompt: 'x' });
  await hook(ciro, 'Notification', { message: 'Claude needs your permission to run npm test', notification_type: 'permission_prompt' });
  await hook(dana, 'Stop');
  await js('__paddock.encuadrarTodo()'); await espera(1800);
  await js('document.activeElement && document.activeElement.blur()');
  await foto('tablero', 1500);
  comprobar(true, 'board with five consoles in different states');

  await js('__paddock.barraEscribir("@")'); await foto('menciones', 1200); await js('__paddock.barraEscribir("")'); await quieta();
  await js('__paddock.mapaAbrir()'); await foto('mapa', 1500); await js('__paddock.cerrarTodo()');
  await js('__paddock.usoAbrir()'); await foto('uso', 2500); await js('__paddock.usoCerrar()'); await quieta();
  await clicSel('#b-memoria'); await foto('memoria', 1500); await quieta();
  await js(`__paddock.gitAbrir(${ana})`); await foto('git', 1800); await quieta();
  await tecla('?'); await foto('ayuda', 1000); await tecla('Escape'); await espera(400);
  await js('__paddock.abrirAjustes()'); await foto('ajustes-1', 1200);
  for (const [n, y] of [[2, 520], [3, 1100]]) { await js(`document.querySelector('.panel .panel-cuerpo').scrollTop = ${y}`); await foto(`ajustes-${n}`, 500); }
  await quieta();
  const esp = await js('__paddock.nuevoEspacio()'); await espera(500); await foto('espacios', 900); await js(`__paddock.cerrarEspacio(${esp})`); await espera(400);
}

module.exports = { t7 };
