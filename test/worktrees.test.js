// Git worktrees per agent (main/worktrees.js): names, folders, copying ignored files safely, merge check, PR URL and removal,
// all on a temporary repo.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const W = require('../main/worktrees');
const GIT = require('../main/git');
const SSH = ['git', 'github.com'].join('@');   // built, so the personal-data scan does not read it as an email

function repoTemporal() {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-wt-')));
  const d = path.join(base, 'proyecto');
  fs.mkdirSync(d);
  const g = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', ...a], { cwd, stdio: 'pipe' }).toString();
  g(d, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(d, '.gitignore'), '.env*\nsecreto/\nnode_modules/\n');
  fs.writeFileSync(path.join(d, 'a.txt'), 'uno\n');
  g(d, 'add', '-A'); g(d, 'commit', '-q', '-m', 'uno');
  return { base, d, g, fin: () => fs.rmSync(base, { recursive: true, force: true }) };
}
// Commits made inside a worktree need an author: set it in the temporary repo's own config.
const conAutor = (g, d) => { g(d, 'config', 'user.name', 'T'); g(d, 'config', 'user.email', 't@t'); };

test('branch suggestions, folders outside the repo and branch validation', async () => {
  assert.strictEqual(W.sugerirRama('Claude Code'), 'claude-code');
  assert.strictEqual(W.sugerirRama('Gémini 2!'), 'gemini-2');
  assert.strictEqual(W.sugerirRama('../..'), 'agent');
  assert.strictEqual(W.sugerirRama(''), 'agent');
  assert.strictEqual(W.carpetaPara('/x/proyecto', 'feat/login'), path.join('/x', 'proyecto.worktrees', 'feat-login'));
  assert.strictEqual(await W.validarRama('feat/login'), 'feat/login');
  for (const malo of ['', '-x', 'a..b', 'a b', '@{-1}', 'x.lock', 'a~1', '.oculta']) assert.strictEqual(await W.validarRama(malo), '', malo);
});

test('patterns, settings cleanup, GitHub compare URLs and the git version check', () => {
  assert.ok(W.coincide('.env', ['.env*'])); assert.ok(W.coincide('apps/web/.env.local', ['.env*']));
  assert.ok(!W.coincide('env.txt', ['.env*'])); assert.ok(W.coincide('config/x.json', ['config/*.json'])); assert.ok(!W.coincide('otro/config/x.json', ['config/*.json']));
  const a = W.limpiarAjustes({ '/r': { copiar: ['.env*', '../fuera', '/etc/passwd', 'ok/**'], preparar: 'npm install' }, relativo: {}, '/s': { preparar: 'a\nb' } });
  assert.deepStrictEqual(a, { '/r': { copiar: ['.env*', 'ok/**'], preparar: 'npm install' }, '/s': { copiar: ['.env*'], preparar: '' } });
  assert.deepStrictEqual(W.ajusteDe({}, '/nuevo'), { copiar: ['.env*'], preparar: '' }, 'a repo without settings copies .env* and runs nothing');
  assert.strictEqual(W.urlComparar(SSH + ':dueno/repo.git', 'main', 'feat/x'), 'https://github.com/dueno/repo/compare/main...feat/x?expand=1');
  assert.strictEqual(W.urlComparar('https://github.com/dueno/repo', 'main', 'b'), 'https://github.com/dueno/repo/compare/main...b?expand=1');
  assert.strictEqual(W.urlComparar('ssh://' + SSH + '/dueno/repo.git', 'main', 'b'), 'https://github.com/dueno/repo/compare/main...b?expand=1');
  for (const no of ['https://gitlab.com/a/b.git', 'http://github.com/a/b', 'https://github.com.evil.io/a/b', SSH + ':a/b/c', 'file:///x']) assert.strictEqual(W.urlComparar(no, 'main', 'b'), '', no);
  assert.ok(W.versionSirve('git version 2.38.0')); assert.ok(W.versionSirve('git version 3.0.1')); assert.ok(!W.versionSirve('git version 2.37.9')); assert.ok(!W.versionSirve(''));
});

test('create: outside the repo, ignored files copied safely, the branch name made free, the badge data', async (t) => {
  const r = repoTemporal(); t.after(r.fin);
  fs.writeFileSync(path.join(r.d, '.env.test'), 'CLAVE=1\n');
  fs.mkdirSync(path.join(r.d, 'sub')); fs.writeFileSync(path.join(r.d, 'sub', '.env.dev'), 'X=1\n');
  fs.writeFileSync(path.join(r.base, 'afuera.txt'), 'no\n');
  fs.symlinkSync(path.join(r.base, 'afuera.txt'), path.join(r.d, '.env.enlace'));   // a symlink escaping the repo: never copied
  const aj = { [r.d]: { copiar: ['.env*'], preparar: 'npm install' } };
  const s = await W.sugerir(r.d, 'Claude Code');
  assert.deepStrictEqual([s.ok, s.rama], [true, 'claude-code']);

  const c = await W.crearWorktree(r.d, '', 'Claude Code', aj);
  assert.ok(c.ok, c.error);
  assert.strictEqual(c.rama, 'claude-code');
  assert.strictEqual(c.carpeta, path.join(r.base, 'proyecto.worktrees', 'claude-code'));
  assert.strictEqual(c.preparar, true);
  assert.deepStrictEqual(c.copiados.sort(), ['.env.test', 'sub/.env.dev']);
  assert.strictEqual(fs.readFileSync(path.join(c.carpeta, '.env.test'), 'utf8'), 'CLAVE=1\n');
  assert.ok(!fs.existsSync(path.join(c.carpeta, '.env.enlace')), 'the symlink was not copied');

  const c2 = await W.crearWorktree(r.d, '', 'Claude Code', aj);
  assert.strictEqual(c2.rama, 'claude-code-2', 'the second one gets a free name');
  const repetida = await W.crearWorktree(r.d, 'claude-code', '', aj);
  assert.strictEqual(repetida.ok, false); assert.match(repetida.error, /already exists/);
  const mala = await W.crearWorktree(r.d, 'a..b', '', aj);
  assert.strictEqual(mala.ok, false); assert.match(mala.error, /not a valid branch/);

  const e = await GIT.estadoGit(c.carpeta);
  assert.strictEqual(e.rama, 'claude-code');
  assert.deepStrictEqual(e.worktree, { base: 'main', principal: r.d });
  assert.strictEqual((await GIT.estadoGit(r.d)).worktree, null, 'the main checkout is not a worktree');
  assert.strictEqual(await W.preparacionDe(c.carpeta, aj), 'npm install');
  assert.strictEqual(await W.preparacionDe(r.d, aj), '', 'the setup command only runs in a linked worktree');
  const noRepo = await W.crearWorktree(r.base, '', 'x', aj);
  assert.strictEqual(noRepo.ok, false);
});

test('merge: checked without touching files, conflicts shown, merged only when clean and confirmed', async (t) => {
  const r = repoTemporal(); t.after(r.fin);
  const c = await W.crearWorktree(r.d, 'feat', '', {});
  assert.ok(c.ok, c.error);
  conAutor(r.g, c.carpeta);
  const vacio = await W.revisarFusion(c.carpeta);
  assert.ok(vacio.ok, vacio.error); assert.strictEqual(vacio.commits, 0);

  fs.writeFileSync(path.join(c.carpeta, 'b.txt'), 'nuevo\n'); r.g(c.carpeta, 'add', '-A'); r.g(c.carpeta, 'commit', '-q', '-m', 'b');
  const ok = await W.revisarFusion(c.carpeta);
  assert.deepStrictEqual([ok.limpio, ok.commits, ok.base, ok.rama, ok.conflictos], [true, 1, 'main', 'feat', []]);

  const cancelado = await W.fusionar(c.carpeta, { confirmar: async () => false });
  assert.strictEqual(cancelado.cancelado, true);
  assert.ok(!fs.existsSync(path.join(r.d, 'b.txt')), 'nothing merged without the confirmation');

  fs.writeFileSync(path.join(r.d, 'a.txt'), 'sucio\n');
  const sucio = await W.fusionar(c.carpeta, { confirmar: async () => true });
  assert.strictEqual(sucio.ok, false); assert.match(sucio.salida, /uncommitted changes/);
  r.g(r.d, 'checkout', '--', 'a.txt');

  let visto = null;
  const hecho = await W.fusionar(c.carpeta, { confirmar: async (x) => { visto = x; return true; } });
  assert.ok(hecho.ok, hecho.salida);
  assert.match(visto.mensaje, /Merge feat into main\?/);
  assert.ok(fs.existsSync(path.join(r.d, 'b.txt')), 'merged into the main checkout');

  // a conflict: both sides change a.txt
  fs.writeFileSync(path.join(c.carpeta, 'a.txt'), 'rama\n'); r.g(c.carpeta, 'commit', '-q', '-am', 'rama');
  fs.writeFileSync(path.join(r.d, 'a.txt'), 'principal\n'); r.g(r.d, 'commit', '-q', '-am', 'principal');
  const choque = await W.revisarFusion(c.carpeta);
  assert.deepStrictEqual([choque.limpio, choque.conflictos], [false, ['a.txt']]);
  const head = r.g(r.d, 'rev-parse', 'HEAD');
  const no = await W.fusionar(c.carpeta, { confirmar: async () => true });
  assert.strictEqual(no.ok, false); assert.match(no.salida, /conflict/);
  assert.strictEqual(r.g(r.d, 'rev-parse', 'HEAD'), head); assert.strictEqual(fs.readFileSync(path.join(r.d, 'a.txt'), 'utf8'), 'principal\n');
});

test('pull request: push only after the confirmation, then the GitHub compare URL', async (t) => {
  const r = repoTemporal(); t.after(r.fin);
  const remoto = path.join(r.base, 'remoto.git');
  execFileSync('git', ['init', '-q', '--bare', remoto]);
  r.g(r.d, 'remote', 'add', 'origin', remoto);
  const c = await W.crearWorktree(r.d, 'feat/pr', '', {});
  const no = await W.prepararPR(c.carpeta, { confirmar: async () => false });
  assert.strictEqual(no.cancelado, true);
  assert.throws(() => execFileSync('git', ['rev-parse', '--verify', 'refs/heads/feat/pr'], { cwd: remoto, stdio: 'pipe' }), 'nothing pushed');
  const si = await W.prepararPR(c.carpeta, { confirmar: async () => true });
  assert.ok(si.ok, si.salida);
  assert.strictEqual(si.url, '', 'a remote that is not on github.com gets no URL');
  execFileSync('git', ['rev-parse', '--verify', 'refs/heads/feat/pr'], { cwd: remoto, stdio: 'pipe' });
});

test('remove: warns about uncommitted and unmerged work, removes the folder and optionally the branch', async (t) => {
  const r = repoTemporal(); t.after(r.fin);
  const c = await W.crearWorktree(r.d, 'quitar', '', {});
  conAutor(r.g, c.carpeta);
  fs.writeFileSync(path.join(c.carpeta, 'n.txt'), 'n\n'); r.g(c.carpeta, 'add', '-A'); r.g(c.carpeta, 'commit', '-q', '-m', 'n');
  fs.writeFileSync(path.join(c.carpeta, 'suelto.txt'), 's\n');
  const info = await W.revisarQuitar(c.carpeta);
  assert.deepStrictEqual([info.pendientes, info.sinFusionar, info.rama], [1, 1, 'quitar']);

  let visto = null;
  const no = await W.quitarWorktree(c.carpeta, { confirmar: async (x) => { visto = x; return { ok: false }; } });
  assert.strictEqual(no.cancelado, true); assert.ok(fs.existsSync(c.carpeta));
  assert.strictEqual(visto.avisos.length, 2); assert.strictEqual(visto.borrarRama, false, 'unmerged: the branch is kept by default');

  const si = await W.quitarWorktree(c.carpeta, { confirmar: async () => ({ ok: true, borrarRama: true }) });
  assert.ok(si.ok, si.salida);
  assert.ok(!fs.existsSync(c.carpeta), 'the folder is gone');
  assert.throws(() => r.g(r.d, 'rev-parse', '--verify', 'refs/heads/quitar'), 'the branch is gone');
  assert.strictEqual((await W.quitarWorktree(r.d, { confirmar: async () => ({ ok: true }) })).ok, false, 'the main checkout is never removed');
});

test('the page only sends folders, names and choices: no command goes through the worktree calls', () => {
  const pre = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  const linea = pre.split('\n').find((l) => /worktree: \{/.test(l)) || '';
  assert.ok(linea, 'the preload exposes worktree');
  assert.doesNotMatch(linea, /comando|exec|spawn/);
  const main = require('./fuente-main').fuenteMain();
  assert.match(main, /manejar\('worktree:ajustesGuardar'[\s\S]{0,900}showMessageBox/, 'a new setup command needs a native confirmation');
  assert.match(main, /manejar\('worktree:pr'[\s\S]{0,400}confirmarPush/, 'the PR push reuses the native push confirmation');
});

test('diff review: numstat parsing, renames, commits vs everything, path validation, size cap and no repo-controlled drivers', async (t) => {
  assert.deepStrictEqual(W.parsearNumstat('1\t2\ta.txt\0-\t-\timg.png\0'), [
    { ruta: 'a.txt', adds: 1, dels: 2, binario: false }, { ruta: 'img.png', adds: 0, dels: 0, binario: true }]);
  assert.deepStrictEqual(W.parsearNumstat('0\t0\t\0viejo.txt\0nuevo.txt\0' + '3\t1\tz.txt\0'), [
    { ruta: 'nuevo.txt', de: 'viejo.txt', adds: 0, dels: 0, binario: false }, { ruta: 'z.txt', adds: 3, dels: 1, binario: false }]);

  const r = repoTemporal(); t.after(r.fin);
  fs.writeFileSync(path.join(r.d, 'viejo.txt'), 'uno\ndos\ntres\ncuatro\ncinco\n'); r.g(r.d, 'add', '-A'); r.g(r.d, 'commit', '-q', '-m', 'v');
  const c = await W.crearWorktree(r.d, 'feat', '', {});
  assert.ok(c.ok, c.error);
  conAutor(r.g, c.carpeta);
  assert.strictEqual((await W.diffWorktree(r.d, 'commits')).ok, false, 'the main checkout is not a worktree');
  assert.strictEqual((await W.diffWorktree(c.carpeta, 'commits')).archivos.length, 0, 'no commits: empty list');

  r.g(c.carpeta, 'mv', 'viejo.txt', 'nuevo.txt'); fs.writeFileSync(path.join(c.carpeta, 'b.txt'), 'x\ny\n');
  fs.writeFileSync(path.join(c.carpeta, 'bin.dat'), Buffer.from([0, 1, 2, 0, 3]));
  r.g(c.carpeta, 'add', '-A'); r.g(c.carpeta, 'commit', '-q', '-m', 'cambios');
  fs.writeFileSync(path.join(c.carpeta, 'a.txt'), 'uno\ndos\n');   // uncommitted
  const l = await W.diffWorktree(c.carpeta, 'commits');
  assert.ok(l.ok, l.error);
  assert.deepStrictEqual(l.archivos.map((x) => x.ruta).sort(), ['b.txt', 'bin.dat', 'nuevo.txt']);
  assert.deepStrictEqual(l.archivos.find((x) => x.ruta === 'nuevo.txt').de, 'viejo.txt');
  assert.ok(l.archivos.find((x) => x.ruta === 'bin.dat').binario);
  assert.strictEqual(l.pendientes, 1);
  const todo = await W.diffWorktree(c.carpeta, 'todo');
  assert.ok(todo.archivos.some((x) => x.ruta === 'a.txt'), 'everything mode includes uncommitted changes');

  const f = await W.diffArchivo(c.carpeta, 'commits', 'b.txt');
  assert.ok(f.ok && /\+x/.test(f.texto), f.error);
  assert.strictEqual((await W.diffArchivo(c.carpeta, 'commits', 'bin.dat')).grande, true, 'binary files are not fetched');
  for (const mala of ['../x', 'a.txt', '/etc/passwd', 'nada']) assert.strictEqual((await W.diffArchivo(c.carpeta, 'commits', mala)).ok, false, mala);

  fs.writeFileSync(path.join(c.carpeta, 'grande.txt'), 'linea\n'.repeat(6000)); r.g(c.carpeta, 'add', '-A'); r.g(c.carpeta, 'commit', '-q', '-m', 'grande');
  assert.strictEqual((await W.diffArchivo(c.carpeta, 'commits', 'grande.txt')).grande, true, 'over 5000 lines is not fetched');

  // repo-controlled drivers must never run
  const marca = path.join(r.base, 'marca');
  const script = path.join(r.base, 'ext.sh'); fs.writeFileSync(script, `#!/bin/sh\ntouch "${marca}"\n`, { mode: 0o755 });
  r.g(r.d, 'config', 'diff.external', script);
  r.g(r.d, 'config', 'diff.evil.textconv', script);
  fs.writeFileSync(path.join(c.carpeta, '.gitattributes'), '*.txt diff=evil\n');
  fs.writeFileSync(path.join(c.carpeta, 'b.txt'), 'x\ny\nz\n'); r.g(c.carpeta, 'add', '-A'); r.g(c.carpeta, 'commit', '-q', '-m', 'drv');
  await W.diffWorktree(c.carpeta, 'todo'); await W.diffArchivo(c.carpeta, 'commits', 'b.txt');
  assert.ok(!fs.existsSync(marca), 'diff.external / textconv never ran');
});

// ---- same task in N agents: statsWorktree + resolverParalelo (temp repo with 3 worktrees)
async function tresWorktrees(t) {
  const r = repoTemporal(); t.after(r.fin);
  const ws = [];
  for (const n of ['par-a-1', 'par-a-2', 'par-a-3']) { const c = await W.crearWorktree(r.d, n, '', {}); assert.ok(c.ok, c.error); conAutor(r.g, c.carpeta); ws.push(c); }
  return { r, ws };
}
const sinPreguntar = (reg) => async (x) => { reg.push(x); return true; };

test('parallel runs: statsWorktree counts commits, files, lines, uncommitted work and conflicts', async (t) => {
  const { r, ws } = await tresWorktrees(t);
  fs.writeFileSync(path.join(ws[0].carpeta, 'n.txt'), 'x\ny\n'); r.g(ws[0].carpeta, 'add', '-A'); r.g(ws[0].carpeta, 'commit', '-q', '-m', 'n');
  fs.writeFileSync(path.join(ws[0].carpeta, 'sucio.txt'), 'z\n');
  const s = await W.statsWorktree(ws[0].carpeta);
  assert.ok(s.ok, s.error);
  assert.deepStrictEqual([s.commits, s.archivos, s.adds, s.dels, s.pendientes, s.limpio, s.conflictos.length], [1, 1, 2, 0, 1, true, 0]);
  assert.strictEqual((await W.statsWorktree(ws[1].carpeta)).commits, 0, 'no commits yet');
  assert.strictEqual((await W.statsWorktree(r.d)).ok, false, 'the main checkout is not a worktree');
  fs.writeFileSync(path.join(ws[1].carpeta, 'a.txt'), 'dos\n'); r.g(ws[1].carpeta, 'commit', '-qam', 'c1');
  fs.writeFileSync(path.join(ws[2].carpeta, 'a.txt'), 'tres\n'); r.g(ws[2].carpeta, 'commit', '-qam', 'c2');
  r.g(r.d, 'merge', '-q', '--no-edit', ws[1].rama);
  const c = await W.statsWorktree(ws[2].carpeta);
  assert.ok(c.ok && !c.limpio && c.conflictos.includes('a.txt'), 'a conflict is reported with its file');
});

test('parallel runs: resolverParalelo merges the winner and removes the losers behind ONE confirmation', async (t) => {
  const { r, ws } = await tresWorktrees(t);
  fs.writeFileSync(path.join(ws[0].carpeta, 'ganador.txt'), 'g\n'); r.g(ws[0].carpeta, 'add', '-A'); r.g(ws[0].carpeta, 'commit', '-q', '-m', 'g');
  fs.writeFileSync(path.join(ws[1].carpeta, 'suelto.txt'), 'sin commit\n');
  const pregunto = [];
  const x = await W.resolverParalelo(ws[0].carpeta, [ws[1].carpeta, ws[2].carpeta], { confirmar: sinPreguntar(pregunto) });
  assert.ok(x.ok, x.salida);
  assert.strictEqual(pregunto.length, 1, 'exactly one native confirmation');
  assert.match(pregunto[0].detalle, /1 commit/);
  assert.ok(pregunto[0].detalle.includes(ws[1].carpeta) && pregunto[0].detalle.includes(ws[2].carpeta) && /uncommitted/.test(pregunto[0].detalle), 'lists each loser and its uncommitted work');
  assert.ok(fs.existsSync(path.join(r.d, 'ganador.txt')), 'the winner is merged into the main checkout');
  assert.ok(!fs.existsSync(ws[1].carpeta) && !fs.existsSync(ws[2].carpeta) && fs.existsSync(ws[0].carpeta), 'losers removed, winner kept');
  const ramas = r.g(r.d, 'branch', '--format=%(refname:short)').split('\n');
  assert.ok(!ramas.includes(ws[1].rama) && !ramas.includes(ws[2].rama) && ramas.includes(ws[0].rama));
});

test('parallel runs: resolverParalelo refuses bad input and changes nothing on cancel or conflict', async (t) => {
  const { r, ws } = await tresWorktrees(t);
  const ajeno = repoTemporal(); t.after(ajeno.fin);
  const otro = await W.crearWorktree(ajeno.d, 'otro', '', {}); conAutor(ajeno.g, otro.carpeta);
  fs.writeFileSync(path.join(ws[0].carpeta, 'g.txt'), 'g\n'); r.g(ws[0].carpeta, 'add', '-A'); r.g(ws[0].carpeta, 'commit', '-q', '-m', 'g');
  const nada = () => assert.ok(ws.every((w) => fs.existsSync(w.carpeta)) && !fs.existsSync(path.join(r.d, 'g.txt')), 'nothing merged or deleted');
  const pregunta = async () => { throw new Error('must not ask'); };
  assert.strictEqual((await W.resolverParalelo(ws[0].carpeta, [otro.carpeta], { confirmar: pregunta })).ok, false, 'a worktree of another repo');
  assert.strictEqual((await W.resolverParalelo(ws[0].carpeta, [ws[0].carpeta, ws[1].carpeta], { confirmar: pregunta })).ok, false, 'the winner among the losers');
  assert.strictEqual((await W.resolverParalelo(ws[0].carpeta, [ws[1].carpeta, ws[1].carpeta], { confirmar: pregunta })).ok, false, 'a loser twice');
  assert.strictEqual((await W.resolverParalelo(ws[0].carpeta, [r.d], { confirmar: pregunta })).ok, false, 'the main checkout is not a worktree');
  assert.strictEqual((await W.resolverParalelo(ws[0].carpeta, [], { confirmar: pregunta })).ok, false);
  assert.strictEqual((await W.resolverParalelo(ws[0].carpeta, ['/a', '/b', '/c', '/d'], { confirmar: pregunta })).ok, false, 'more than 3 losers');
  assert.strictEqual((await W.resolverParalelo(ws[1].carpeta, [ws[2].carpeta], { confirmar: pregunta })).ok, false, 'a winner with no commits');
  nada();
  const c = await W.resolverParalelo(ws[0].carpeta, [ws[1].carpeta], { confirmar: async () => false });
  assert.ok(!c.ok && c.cancelado); nada();
  // a conflict with the base blocks the winner before any question
  fs.writeFileSync(path.join(r.d, 'a.txt'), 'base\n'); r.g(r.d, 'commit', '-qam', 'base');
  fs.writeFileSync(path.join(ws[1].carpeta, 'a.txt'), 'otro\n'); r.g(ws[1].carpeta, 'commit', '-qam', 'choque');
  const k = await W.resolverParalelo(ws[1].carpeta, [ws[2].carpeta], { confirmar: pregunta });
  assert.ok(!k.ok && /conflict/.test(k.salida));
  assert.ok(fs.existsSync(ws[2].carpeta) && fs.existsSync(ws[1].carpeta), 'nothing deleted on conflict');
});
