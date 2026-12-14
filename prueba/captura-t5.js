// T5 checks for prueba/captura.js: plan meter (real statusline.js through the app socket), usage-limit error, usage panel with sample
// transcripts, profiles (Settings, selector, environment), git chip and its panel on a real temp repo, with real mouse and keyboard events.
// Writes prueba/captura-t5-*.png.
const fs = require('fs');
const net = require('net');
const path = require('path');
const { execFile, execFileSync } = require('child_process');

async function t5({ win, js, tecla, datos, RAIZ, guardar, hasta: hastaBase, espera, tmp }) {
  const hasta = (fn, ms) => { const donde = (new Error().stack.split('\n')[2] || '').replace(/.*captura-t5\.js:/, 'line '); return hastaBase(fn, ms).catch((e) => { throw new Error(`${e.message} (${donde})`); }); };
  const H = require(path.join(RAIZ, 'main/hooks.js'));
  const sock = H.rutaSocket(datos);
  const comprobar = (cond, msj) => { if (!cond) throw new Error(msj); console.log('  ok ·', msj); };
  const hook = (id, ev, extra = {}) => new Promise((ok, mal) => {
    const s = net.connect(sock, () => s.end(JSON.stringify({ c: id, p: { hook_event_name: ev, session_id: `sesion-${id}`, ...extra } }) + '\n', ok));
    s.on('error', mal);
  }).then(() => espera(250));
  // The real statusline script, run the way Claude Code runs it: Electron's node, JSON on stdin, the console id in the environment.
  const statusline = (consola, entrada) => new Promise((ok) => {
    const p = execFile(process.execPath, [path.join(RAIZ, 'main/statusline.js')], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', PADDOCK_SOCKET: sock, PADDOCK_CONSOLA_ID: String(consola) }, timeout: 10000 }, (e, so) => ok(so));
    p.stdin.end(JSON.stringify(entrada));
  }).then(async (so) => { await espera(300); return so; });
  const raton = (type, x, y, extra = {}) => win.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, ...extra });
  const centro = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  const clic = async (p) => { raton('mouseMove', p.x, p.y); raton('mouseDown', p.x, p.y); raton('mouseUp', p.x, p.y); await espera(250); };
  const rectSel = async (sel) => { const r = await js(`__paddock.rectSel(${JSON.stringify(sel)})`); if (!r) throw new Error('not on screen: ' + sel); return r; };
  const clicSel = async (sel) => clic(centro(await rectSel(sel)));
  const rectTexto = (sel, txt) => js(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.textContent.trim() === ${JSON.stringify(txt)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
  const clicTexto = async (sel, txt) => { const r = await rectTexto(sel, txt); if (!r) throw new Error(`no "${txt}" in ${sel}`); await clic(centro(r)); };
  const escribirTexto = async (t) => { await win.webContents.insertText(t); await espera(150); };
  const texto = async (id) => (await js(`__paddock.textoId(${id})`)).replace(/\n/g, '');
  const info = (id) => js(`__paddock.consolaInfo(${id})`);
  const vivas = (ids) => hasta(async () => { for (const i of ids) { const c = await info(i); if (!c || c.pty == null) return false; } return true; }, 15000);
  const aviso = () => js('__paddock.aviso()');
  const sh = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=Paddock Test', '-c', 'user.email=paddock@example.com', ...a], { cwd, stdio: 'pipe', encoding: 'utf8' });
  console.log('T5:');

  await js('__paddock.cerrarConsolas()'); await js('__paddock.cerrarTodo()'); await espera(500);

  // ================= profiles: Settings → Profiles with the real mouse and keyboard =================
  await js('__paddock.abrirAjustes()'); await espera(500);
  comprobar(await js(`!!document.querySelector('.panel section .titulo-sec') && [...document.querySelectorAll('.panel .titulo-sec')].some((e) => e.textContent === 'Profiles')`), 'Settings has a "Profiles" section');
  await clicTexto('.panel .boton', 'Add profile');
  comprobar(await js(`document.activeElement && document.activeElement.getAttribute('aria-label') === 'Name'`), 'the form opens with the name field focused');
  await escribirTexto('Work');
  await js(`(() => { const s = document.querySelector('.form-perfil select'); s.value = 'claude-sim'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`); // the fake Claude (it has perfilEnv too)
  await clicTexto('.panel .boton', 'Create profile'); await espera(500);
  await clicTexto('.panel .boton', 'Add profile');
  await escribirTexto('Home');
  await js(`(() => { const s = document.querySelector('.form-perfil select'); s.value = 'codex'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await clicTexto('.panel .boton', 'Create profile'); await espera(500);
  const perfiles = await js('__paddock.perfiles()');
  comprobar(perfiles.length === 2 && perfiles[0].id === 'work' && perfiles[0].agente === 'claude-sim' && perfiles[1].id === 'home' && perfiles[1].agente === 'codex', 'two profiles created: Work (Claude, simulated) and Home (Codex)');
  comprobar(perfiles[0].ruta === path.join(datos, 'perfiles', 'work'), 'each profile has its own config folder under the data folder');
  comprobar(JSON.parse(fs.readFileSync(path.join(datos, 'perfiles.json'), 'utf8')).length === 2, 'perfiles.json was written');
  await js(`(() => { const t = [...document.querySelectorAll('.panel .titulo-sec')].find((e) => e.textContent === 'Profiles'); t.scrollIntoView({ block: 'start' }); })()`); await espera(300);
  await guardar(win, 'captura-t5-perfiles.png');
  await js('__paddock.cerrarTodo()'); await espera(300);

  // ================= consoles: default profile, "Work" profile through the picker, and a git repo =================
  const repo = path.join(tmp, 'repo'); fs.mkdirSync(repo, { recursive: true });
  sh(repo, 'init', '-q', '-b', 'main'); sh(repo, 'config', 'user.name', 'Paddock Test'); sh(repo, 'config', 'user.email', 'paddock@example.com'); // the app runs plain `git`: the identity comes from the repo
  fs.writeFileSync(path.join(repo, 'README.md'), '# demo\n'); fs.writeFileSync(path.join(repo, 'app.js'), 'console.log(1)\nconsole.log(2)\n'); sh(repo, 'add', '-A'); sh(repo, 'commit', '-q', '-m', 'Initial commit');
  fs.writeFileSync(path.join(repo, 'util.js'), 'exports.a = 1\n'); sh(repo, 'add', '-A'); sh(repo, 'commit', '-q', '-m', 'Add util helpers');
  fs.writeFileSync(path.join(repo, 'app.js'), 'console.log(1)\nconsole.log("two")\nconsole.log(3)\nconsole.log(4)\n'); sh(repo, 'add', '-A'); sh(repo, 'commit', '-q', '-m', 'Log more things in app');
  const atlas = await js(`__paddock.nuevaNombre('claude-sim', ${JSON.stringify(RAIZ)}, 'Atlas')`); await espera(200);
  // through the real picker: the "Work" row under Claude (sim)
  await js('__paddock.abrirSelector()'); await espera(400);
  const filasPerfil = await js(`[...document.querySelectorAll('.flotante.selector .fila.con-perfil')].map((e) => e.textContent)`);
  comprobar(filasPerfil.length === 2 && filasPerfil.some((t) => /Claude \(sim\).*Profile: Work/.test(t)) && filasPerfil.some((t) => /Codex.*Profile: Home/.test(t)), `the picker lists a row per profile of each agent (${JSON.stringify(filasPerfil)})`);
  await guardar(win, 'captura-t5-selector.png');
  await clicTexto('.flotante.selector .fila.con-perfil', 'Claude (sim)Profile: Work'); await espera(600);
  const iB = await js('__paddock.ultima()'); await js(`__paddock.renombrar(${iB}, 'Vex')`);
  const bruno = (await js('__paddock.estados()'))[iB].id;
  await vivas([atlas, bruno]);
  comprobar(await js(`__paddock.perfilBadge(${bruno}).perfil`) === 'work' && (await js(`__paddock.perfilBadge(${bruno})`)).visible && (await js(`__paddock.perfilBadge(${bruno})`)).texto === 'Work', 'the console opened from the "Work" row shows the Work badge in its header');
  comprobar(!(await js(`__paddock.perfilBadge(${atlas})`)).visible, 'the default console has no badge');
  const tb = await hasta(async () => { const t = await texto(bruno); return /CFG=/.test(t) ? t : ''; }, 8000), ta = await texto(atlas);
  comprobar(tb.includes(`CFG=${path.join(datos, 'perfiles', 'work')}`), 'the Work console runs with CLAUDE_CONFIG_DIR=<data>/perfiles/work (got: ' + tb.slice(-160) + ')');
  comprobar(/CFG=none/.test(ta), 'the default console runs without CLAUDE_CONFIG_DIR');
  comprobar(/First time with profile "Work": sign in to Claude \(sim\) in this console\./.test(await hasta(async () => { const a = await aviso(); return a && a.includes('First time') ? a : ''; }, 4000)), 'first use of a profile: a notice says to sign in in that console');
  comprobar(fs.existsSync(path.join(datos, 'perfiles', 'work', '.paddock-used')), 'the profile is marked as used (the notice shows only once)');
  const dana = await js(`__paddock.nuevaNombre('claude-sim', ${JSON.stringify(repo)}, 'Ivo')`); await espera(200);
  const ciro = await js(`__paddock.nuevaNombre('orq-sim', ${JSON.stringify(RAIZ)}, 'Nox')`); await espera(200);
  await vivas([dana, ciro]);
  for (const [id, x, y] of [[atlas, -1450, -420], [bruno, -1450, 20], [dana, -700, -420], [ciro, -700, 20]]) await js(`__paddock.mover(${id}, ${x}, ${y})`);
  await js('__paddock.encuadrarTodo()'); await espera(1500);

  // ================= plan meter =================
  comprobar((await js('__paddock.planPildoras()')).length === 0 && await js(`document.querySelector('#plan').hidden`), 'no data yet → the plan pill is hidden (nothing is made up)');
  const resetea = Math.floor(Date.now() / 1000) + 100 * 60, semana = Math.floor(Date.now() / 1000) + 3 * 86400;
  const salida = await statusline(atlas, { session_id: 'sesion-' + atlas, model: { display_name: 'Opus 4.5' }, context_window: { used_percentage: 34 }, rate_limits: { five_hour: { used_percentage: 78, resets_at: resetea }, seven_day: { used_percentage: 12, resets_at: semana } } });
  comprobar(salida.trim() === 'Opus 4.5 · ctx 34 %', `statusline.js printed "${salida.trim()}"`);
  let pil = await js('__paddock.planPildoras()');
  comprobar(pil.length === 1 && /^Plan 5 h · 78 % · renews \d\d:\d\d$/.test(pil[0].texto) && /\bambar\b/.test(pil[0].clase), `the pill reads "${pil[0] && pil[0].texto}" and is amber (≥ 75 %)`);
  const ctx = await js(`__paddock.contexto(${atlas})`);
  comprobar(ctx.visible && ctx.ancho === '34%' && ctx.nivel === '', 'the console header has a thin context bar at 34 %');
  comprobar(!(await js(`__paddock.contexto(${bruno})`)).visible, 'consoles without data have no bar');
  const pr = await rectSel('#plan .pildora.plan'); raton('mouseMove', pr.x + 20, pr.y + pr.h / 2); await espera(400);
  const pop = await js(`(() => { const e = document.querySelector('.plan-pop'); return e ? e.textContent : ''; })()`);
  comprobar(/Week/.test(pop) && /12 %/.test(pop) && /5 h/.test(pop) && /78 %/.test(pop), `hover shows the week too ("${pop}")`);
  await guardar(win, 'captura-t5-plan.png');
  raton('mouseMove', 800, 600); await espera(200);
  // second profile: one pill per profile
  await statusline(bruno, { model: { display_name: 'Sonnet 4.5' }, context_window: { used_percentage: 81 }, rate_limits: { five_hour: { used_percentage: 41, resets_at: resetea + 3600 }, seven_day: { used_percentage: 5, resets_at: semana } } });
  pil = await js('__paddock.planPildoras()');
  comprobar(pil.length === 2 && /^Default · 5 h · 78 %/.test(pil[0].texto) && /^Work · 5 h · 41 %/.test(pil[1].texto), `the meter splits by profile (${pil.map((p) => p.texto).join(' | ')})`);
  comprobar((await js(`__paddock.contexto(${bruno})`)).nivel === 'ambar', 'context bar turns amber at 81 %');
  // 90 %: red + a notice (shown once)
  await statusline(atlas, { context_window: { used_percentage: 92 }, rate_limits: { five_hour: { used_percentage: 93, resets_at: resetea } } });
  pil = await js('__paddock.planPildoras()');
  comprobar(/\brojo\b/.test(pil[0].clase) && /93 %/.test(pil[0].texto), 'the pill turns red at 93 % (≥ 90 %)');
  comprobar((await js(`__paddock.contexto(${atlas})`)).nivel === 'rojo', 'context bar turns red at 92 %');
  comprobar(/Default: plan at 93 % of the 5-hour window/.test(await aviso()), `a notice warns when the plan passes 90 % ("${await aviso()}")`);
  await js('__paddock.cerrarTodo()');
  await guardar(win, 'captura-t5-plan-rojo.png');
  await statusline(atlas, { rate_limits: { five_hour: { used_percentage: 78, resets_at: resetea }, seven_day: { used_percentage: 12, resets_at: semana } } });

  // ================= usage limit → Error "back HH:MM" =================
  await hook(atlas, 'UserPromptSubmit');
  comprobar((await info(atlas)).estado === 'trabajando', 'Atlas is Working');
  await hook(atlas, 'Notification', { notification_type: 'permission_prompt', message: 'Claude usage limit reached. Your limit will reset at 3pm (UTC).' });
  comprobar((await info(atlas)).estado === 'error' && /^Error · back \d\d:\d\d$/.test(await js(`__paddock.chipEstado(${atlas})`)), `a hook message about the limit → Error "${await js(`__paddock.chipEstado(${atlas})`)}"`);
  await hook(atlas, 'Stop');
  comprobar((await info(atlas)).estado === 'error', 'a late Stop does not clear the limit state');
  await hook(atlas, 'UserPromptSubmit');
  comprobar((await info(atlas)).estado === 'trabajando', 'the next prompt (Working) clears it');
  await js(`__paddock.escribirId(${ciro}, '5-hour limit reached ∙ resets 6:40 PM\\r')`);
  await hasta(async () => (await info(ciro)).estado === 'error', 6000);
  comprobar(await js(`__paddock.chipEstado(${ciro})`) === 'Error · back 18:40', 'the terminal output "5-hour limit reached ∙ resets 6:40 PM" → Error · back 18:40');
  await espera(2600);
  comprobar((await info(ciro)).estado === 'error', 'the console stays in Error (the silence after the message does not make it Ready)');
  await js('__paddock.encuadrarTodo()'); await espera(900);
  await guardar(win, 'captura-t5-limite.png');
  await js(`__paddock.cerrarId(${ciro})`); await espera(500);
  await hook(atlas, 'Stop');

  // ================= git chip and panel =================
  fs.writeFileSync(path.join(repo, 'app.js'), 'console.log(1)\nconsole.log("two")\nconsole.log(3)\nconsole.log(4)\nconsole.log(5)\n'); fs.writeFileSync(path.join(repo, 'notes.txt'), 'todo\n'); fs.writeFileSync(path.join(repo, 'README.md'), '# demo\n\nMore text.\n');
  await js(`__paddock.gitActualizar(${dana})`);
  let chip = await js(`__paddock.gitChip(${dana})`);
  comprobar(chip.visible && /^main\+\d+−\d+$/.test(chip.texto), `Ivo (a console inside a repo) has the chip "${chip.texto}"`);
  comprobar(/3 changed files/.test(chip.titulo), 'its tooltip says "3 changed files"');
  // (a console in a folder that is not a repo: RAIZ itself may be one when the project is in a git checkout)
  const sinRepo = path.join(tmp, 'sin-repo'); fs.mkdirSync(sinRepo, { recursive: true });
  const solo = await js(`__paddock.nuevaNombre('shell', ${JSON.stringify(sinRepo)}, 'Solo')`); await espera(600);
  await js(`__paddock.gitActualizar(${solo})`); await espera(600);
  comprobar(!(await js(`__paddock.gitChip(${solo})`)).visible, 'a console outside a repo has no chip');
  await js(`__paddock.cerrarId(${solo})`); await espera(300);
  // updates every 30 s (1.5 s in the test page) while the console works, and right when it becomes Ready
  await hook(dana, 'UserPromptSubmit');
  fs.writeFileSync(path.join(repo, 'extra.txt'), 'x\n'); fs.appendFileSync(path.join(repo, 'README.md'), 'Line\n');
  await hasta(async () => /4 changed files/.test((await js(`__paddock.gitChip(${dana})`)).titulo), 6000);
  comprobar(true, 'while Ivo is Working the chip refreshed on its own (4 changed files)');
  fs.writeFileSync(path.join(repo, 'last.txt'), 'y\n');
  await hook(dana, 'Stop');
  await hasta(async () => /5 changed files/.test((await js(`__paddock.gitChip(${dana})`)).titulo), 3000);
  comprobar(true, 'when Ivo became Ready it refreshed right away (5 changed files)');
  await js('__paddock.encuadrarTodo()'); await espera(900);
  await clicSel(`.consola[data-id="${dana}"] .git-chip`); await espera(700);
  comprobar(await js(`!!document.querySelector('.git-panel')`), 'clicking the chip opens the git panel');
  const gp = await js(`document.querySelector('.git-panel').textContent`);
  comprobar(/main/.test(gp) && /5 changed files/.test(gp) && /app\.js/.test(gp) && /notes\.txt/.test(gp) && /Log more things in app/.test(gp) && /Add util helpers/.test(gp) && /Initial commit/.test(gp), 'the panel lists the changed files and the latest commits');
  comprobar((await js(`document.querySelectorAll('.git-panel .git-commit-fila').length`)) === 3 && (await js(`document.querySelectorAll('.git-panel .git-archivo').length`)) === 5, '3 commits and 5 files shown');
  comprobar(await js(`[...document.querySelectorAll('.git-panel .git-acciones .boton')].map((b) => b.textContent).join()`) === 'Pull,Commit…,Push', 'buttons Pull, Commit…, Push');
  await guardar(win, 'captura-t5-git.png');
  // Commit… → message → confirm dialog → Cancel changes nothing
  const commits = () => sh(repo, 'rev-list', '--count', 'HEAD').trim();
  await clicTexto('.git-panel .boton', 'Commit…');
  await clicSel('.git-panel .git-msj'); await escribirTexto('Add notes and extras');
  await clicTexto('.git-panel .git-commit .boton', 'Commit'); await espera(400);
  comprobar(await js(`!!document.querySelector('.velo-dialogo') && document.querySelector('.velo-dialogo').textContent.includes('Add notes and extras')`), 'Commit asks for confirmation and shows the message');
  await guardar(win, 'captura-t5-git-confirmar.png');
  await clicTexto('.velo-dialogo .boton', 'Cancel'); await espera(500);
  comprobar(commits() === '3', 'Cancel: nothing was committed');
  await clicTexto('.git-panel .git-commit .boton', 'Commit'); await espera(400);
  await clicTexto('.velo-dialogo .boton', 'Commit'); await espera(1200);
  comprobar(commits() === '4' && /Add notes and extras/.test(sh(repo, 'log', '-1', '--pretty=%s')), 'Confirm: git committed all the changes with the message');
  const salida1 = await js(`(document.querySelector('.git-panel .git-salida') || {}).textContent || ''`);
  comprobar(/Add notes and extras/.test(salida1) && /\d+ files? changed/.test(salida1), 'the panel shows git\'s output');
  comprobar(/Working tree clean/.test(await js(`document.querySelector('.git-panel').textContent`)) && !/\+\d/.test((await js(`__paddock.gitChip(${dana})`)).texto), 'the panel and the chip show a clean tree');
  // Push without a remote: confirmation, then git's error is shown
  await clicTexto('.git-panel .boton', 'Push'); await espera(400);
  comprobar(await js(`!!document.querySelector('.velo-dialogo')`), 'Push asks for confirmation');
  await clicTexto('.velo-dialogo .boton', 'Push'); await espera(1500);
  const salida2 = await js(`(document.querySelector('.git-panel .git-salida') || {}).textContent || ''`);
  comprobar(/remote|origin|upstream|No configured push destination/i.test(salida2) && await js(`!!document.querySelector('.git-panel .git-salida.mal')`), `Push shows git's own message as an error ("${salida2.split('\n')[0].slice(0, 70)}")`);
  await guardar(win, 'captura-t5-git-salida.png');
  await tecla('Escape');
  comprobar(await js(`!document.querySelector('.git-panel')`), 'Esc closes the panel');

  // ================= usage panel =================
  await hook(bruno, 'SessionStart'); await hook(atlas, 'SessionStart'); // so both consoles have a session id
  // sample transcripts: 30 days, 6 folders, 3 models; Atlas and Vex's session ids so the bars split by console
  const claude = process.env.PADDOCK_CLAUDE_DIR, hoy = new Date(), carpetas = ['paddock', 'website', 'api-server', 'docs', 'infra', 'scratch'], modelos = ['claude-opus-4-5', 'claude-sonnet-4-5', 'claude-haiku-4-5'];
  let semilla = 7; const azar = () => { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647; };
  const sesiones = [[`sesion-${atlas}`, 0], [`sesion-${bruno}`, 1], ['sesion-vieja-1', 2], ['sesion-vieja-2', 3], ['sesion-vieja-3', 4], ['sesion-vieja-4', 5]];
  for (const [sid, k] of sesiones) {
    const dir = path.join(claude, 'projects', '-home-ana-' + carpetas[k]); fs.mkdirSync(dir, { recursive: true });
    const lineas = [];
    for (let d = 0; d < 30; d++) {
      if (azar() < (k < 2 ? 0.15 : 0.45)) continue;
      const t = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - d, 12, 0, 0);
      const peso = (k < 2 ? 3 : 1) * (0.4 + azar()) * (d % 9 === 3 ? 2.5 : 1);
      for (let m = 0; m < 3; m++) lineas.push(JSON.stringify({ type: 'assistant', cwd: '/home/ana/' + carpetas[k], requestId: `r${d}-${m}`, timestamp: t.toISOString(), message: { id: `m${sid}-${d}-${m}`, model: modelos[(k + m) % 3], usage: { input_tokens: Math.round(9000 * peso), output_tokens: Math.round(21000 * peso), cache_read_input_tokens: Math.round(260000 * peso), cache_creation_input_tokens: Math.round(40000 * peso) } } }));
    }
    fs.writeFileSync(path.join(dir, sid + '.jsonl'), lineas.join('\n') + '\n');
  }
  await clicSel('#b-uso'); await espera(300);
  const datosUso = await hasta(async () => js('__paddock.usoDatos()'), 15000);
  comprobar(datosUso.archivos === 6 && datosUso.carpetas === 5, `the usage panel read ${datosUso.archivos} transcripts in a worker and shows the top ${datosUso.carpetas} folders`);
  comprobar(datosUso.consolas.includes('Atlas') && datosUso.consolas.includes('Vex'), `bars can be split by console (${datosUso.consolas.join(', ')})`);
  comprobar(datosUso.modelos.length === 3 && datosUso.mes.total.reduce((a, b) => a + b, 0) > 0, 'by model: 3 models; this month has a total');
  comprobar(fs.existsSync(path.join(datos, 'uso-cache.json')), 'the per-file cache (size + mtime) was written to the data folder');
  await espera(500);
  comprobar(await js(`document.querySelectorAll('.uso-svg .uso-barra').length`) === 30 && await js(`document.querySelectorAll('.uso-svg .uso-seg').length`) > 20, 'the SVG chart draws 30 days of stacked bars');
  // hover a bar with the real mouse → tooltip with numbers
  const barra = await js(`(() => { const g = [...document.querySelectorAll('.uso-svg .uso-barra')].filter((x) => x.querySelector('.uso-seg')).pop(); const r = g.querySelector('.uso-seg').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
  raton('mouseMove', barra.x + barra.w / 2, barra.y + barra.h / 2); await espera(400);
  const tip = await js(`(document.querySelector('.uso-tip') || {}).textContent || ''`);
  comprobar(/\d{4}-\d\d-\d\d/.test(tip) && /input/.test(tip) && /cache read/.test(tip), `the tooltip shows the day and the numbers ("${tip.slice(0, 60)}…")`);
  await guardar(win, 'captura-t5-uso.png');
  raton('mouseMove', 700, 700); await espera(200);
  await clicTexto('.uso .segmentado button', 'By model'); await espera(300);
  comprobar((await js(`document.querySelectorAll('.uso-leyenda span').length`)) === 3, 'switching to "By model" shows 3 series');
  await clicTexto('.uso .segmentado button', 'Output'); await espera(300);
  await guardar(win, 'captura-t5-uso-modelos.png');
  await tecla('Escape');
  comprobar(!(await js('__paddock.usoAbierto()')), 'Esc closes the usage panel');

  // ================= profiles survive a restart of the page =================
  await hasta(async () => { try { const t = JSON.parse(fs.readFileSync(path.join(datos, 'tablero.json'), 'utf8')); return t.consolas.some((c) => c.perfil === 'work'); } catch { return false; } }, 5000);
  comprobar(true, 'tablero.json keeps the console\'s profile');
  await js('__paddock.adoptar(); __paddock.cerrarTodo(); __paddock.enfocar(99)');
}

module.exports = { t5 };
