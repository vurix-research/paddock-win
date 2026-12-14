// T7 · voice (local command with a fake script, OpenAI-style API with a fake local server, safeStorage faked),
// `paddock dictate` end to end (CLI → socket server → bridge → page API), welcome flag, personal-data scan, packaging config.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const V = require('../main/voz');
const A = require('../main/ajustes');
const { ejecutar, parsear, carpetaDatos } = require('../main/paddock-cli');
const { crearPuente } = require('../main/puente');
const { crearServidor } = require('../main/servidor-hooks');
const { rutaSocket } = require('../main/hooks');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-t7-'));
const AUDIO = Buffer.from('RIFF....fake-audio-bytes');

// safeStorage that "encrypts" by reversing + prefixing, so plain text never matches the file.
const almacenFalso = (disponible = true) => ({
  isAsyncEncryptionAvailable: async () => disponible,
  encryptStringAsync: async (s) => Buffer.from('ENC:' + Buffer.from(s).reverse().toString('latin1'), 'latin1'),
  decryptStringAsync: async (b) => { const t = b.toString('latin1'); if (!t.startsWith('ENC:')) throw new Error('bad'); return { result: Buffer.from(t.slice(4), 'latin1').reverse().toString(), shouldReEncrypt: false }; },
});

// ---------------------------------------------------------------- settings
test('voice settings: only known values survive; default is off; the key is not part of ajustes.json', () => {
  assert.strictEqual(A.limpiar({}).voz.modo, 'off');
  const v = A.limpiar({ voz: { modo: 'rm -rf', comando: 5, url: 'javascript:alert(1)', modelo: 'x', extra: 1 } }).voz;
  assert.deepStrictEqual([v.modo, v.comando, v.url, v.modelo, 'extra' in v], ['off', '', 'https://api.openai.com/v1', 'x', false]);
  assert.strictEqual(V.limpiarVoz({ modo: 'api', url: 'http://127.0.0.1:9/v1///' }).url, 'http://127.0.0.1:9/v1');
  const dir = tmp();
  A.guardarAjustes(dir, { voz: { modo: 'api', url: 'http://x/v1', modelo: 'm', clave: 'sk-secret', apiKey: 'sk-secret' } });
  assert.ok(!fs.readFileSync(path.join(dir, 'ajustes.json'), 'utf8').includes('sk-secret'));
});

// ---------------------------------------------------------------- local command
test('voice · local command: the audio path reaches a fake script and its stdout becomes the text', async () => {
  const dir = tmp(), script = path.join(dir, 'fake whisper.sh');   // a space in the name: the path must be quoted
  fs.writeFileSync(script, '#!/bin/sh\n[ -f "$1" ] || { echo "no file" >&2; exit 4; }\necho "  hello from $(basename "$1" | sed s/\\\\..*//) $(wc -c < "$1" | tr -d " ") bytes  "\n', { mode: 0o755 });
  const voz = V.crearVoz({ dir, safeStorage: almacenFalso(), tmp: dir, leerVoz: () => ({ modo: 'command', comando: `'${script}'` }) });
  const r = await voz.transcribir(AUDIO, 'audio/webm;codecs=opus');
  assert.deepStrictEqual(r, { ok: true, texto: `hello from dictation ${AUDIO.length} bytes` });
  assert.deepStrictEqual(fs.readdirSync(dir).filter((x) => x.startsWith('paddock-voice-')), [], 'the temporary audio folder is removed');
});

test('voice · local command: {file} placeholder, failing command, silence and timeout give readable errors', async () => {
  assert.strictEqual(V.armarComando('whisper -f {file} -nt', '/a b/c.webm', 'linux'), "whisper -f '/a b/c.webm' -nt");
  assert.strictEqual(V.armarComando('whisper', "/a/it's.webm", 'linux'), "whisper '/a/it'\\''s.webm'");
  assert.strictEqual(V.armarComando('whisper', 'C:\\a b\\c.webm', 'win32'), 'whisper "C:\\a b\\c.webm"');
  const dir = tmp();
  const con = (comando) => V.crearVoz({ dir, safeStorage: almacenFalso(), tmp: dir, leerVoz: () => ({ modo: 'command', comando }) });
  assert.strictEqual((await con('echo hi {file} | cut -c1-2').transcribir(AUDIO, 'audio/webm')).texto, 'hi');
  const mal = await con('sh -c "echo boom >&2; exit 3" x').transcribir(AUDIO, 'audio/webm');
  assert.ok(!mal.ok && /exit 3.*boom/.test(mal.error), mal.error);
  const nada = await con('true').transcribir(AUDIO, 'audio/webm');
  assert.ok(!nada.ok && /Nothing was recognised/.test(nada.error));
  const sin = await con('').transcribir(AUDIO, 'audio/webm');
  assert.ok(!sin.ok && /No transcription command/.test(sin.error));
  await assert.rejects(V.transcribirComando('sleep 5 #', '/x', { timeoutMs: 150 }), /took too long/);
  const apagada = await V.crearVoz({ dir, safeStorage: almacenFalso(), leerVoz: () => ({ modo: 'off' }) }).transcribir(AUDIO, 'audio/webm');
  assert.ok(!apagada.ok && /Voice is off/.test(apagada.error));
  assert.ok(!(await con('true').transcribir(new Uint8Array(0), 'audio/webm')).ok);
});

// ---------------------------------------------------------------- API
async function servidorApi(responder) {
  const pedidos = [];
  const srv = http.createServer((req, res) => {
    const partes = []; req.on('data', (d) => partes.push(d));
    req.on('end', () => { const cuerpo = Buffer.concat(partes); pedidos.push({ metodo: req.method, url: req.url, auth: req.headers.authorization, tipo: req.headers['content-type'], cuerpo }); const [codigo, json] = responder(pedidos.at(-1)); res.writeHead(codigo, { 'content-type': 'application/json' }); res.end(typeof json === 'string' ? json : JSON.stringify(json)); });
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  return { base: `http://127.0.0.1:${srv.address().port}/v1`, pedidos, cerrar: () => srv.close() };
}

test('voice · API: multipart POST to <base>/audio/transcriptions with the stored key (decrypted only in main), model and file', async () => {
  const api = await servidorApi(() => [200, { text: ' hello api ' }]);
  const dir = tmp(), alm = almacenFalso();
  const voz = V.crearVoz({ dir, safeStorage: alm, leerVoz: () => ({ modo: 'api', url: api.base, modelo: 'whisper-test' }) });
  await voz.clave.guardar('sk-test-123');
  const raw = fs.readFileSync(path.join(dir, 'voice-key.bin'));
  assert.ok(!raw.toString('latin1').includes('sk-test-123'), 'the key file is encrypted');
  assert.notStrictEqual(raw.toString('latin1').slice(0, 4), 'sk-t');
  const r = await voz.transcribir(AUDIO, 'audio/webm;codecs=opus');
  assert.deepStrictEqual(r, { ok: true, texto: 'hello api' });
  const p = api.pedidos[0];
  assert.strictEqual(p.metodo, 'POST'); assert.strictEqual(p.url, '/v1/audio/transcriptions');
  assert.strictEqual(p.auth, 'Bearer sk-test-123');
  assert.match(p.tipo, /^multipart\/form-data; boundary=/);
  const c = p.cuerpo.toString('latin1');
  assert.ok(c.includes('name="model"') && c.includes('whisper-test') && /filename="dictation\.webm"/.test(c) && c.includes('fake-audio-bytes'));
  api.cerrar();
});

test('voice · API: errors from the service, bad JSON, unreachable server, full URL and no-key cases', async () => {
  const dir = tmp();
  const con = (base, alm = almacenFalso()) => V.crearVoz({ dir, safeStorage: alm, leerVoz: () => ({ modo: 'api', url: base, modelo: 'm' }) });
  let api = await servidorApi(() => [401, { error: { message: 'Incorrect API key' } }]);
  let r = await con(api.base).transcribir(AUDIO, 'audio/webm');
  assert.ok(!r.ok && /401.*Incorrect API key/.test(r.error), r.error); assert.strictEqual(api.pedidos[0].auth, undefined, 'no key stored → no Authorization header'); api.cerrar();
  api = await servidorApi(() => [200, 'not json']);
  r = await con(api.base).transcribir(AUDIO, 'audio/webm'); assert.ok(!r.ok && /without text/.test(r.error)); api.cerrar();
  api = await servidorApi(() => [200, { text: 'full url' }]);
  r = await con(api.base + '/audio/transcriptions').transcribir(AUDIO, 'audio/webm'); assert.strictEqual(r.texto, 'full url'); assert.strictEqual(api.pedidos[0].url, '/v1/audio/transcriptions'); api.cerrar();
  r = await con('http://127.0.0.1:1/v1').transcribir(AUDIO, 'audio/webm'); assert.ok(!r.ok && /Cannot reach/.test(r.error), r.error);
  assert.deepStrictEqual(V.urlTranscripcion('https://api.groq.com/openai/v1/'), 'https://api.groq.com/openai/v1/audio/transcriptions');
  // injected fetch (no network at all)
  const visto = [];
  const fetchFalso = async (url, o) => { visto.push([url, o.headers.Authorization]); return { ok: true, status: 200, text: async () => '{"text":"fake fetch"}' }; };
  assert.strictEqual(await V.transcribirApi({ url: 'https://x.test/v1', clave: 'k', modelo: 'm', audio: AUDIO, fetchFn: fetchFalso }), 'fake fetch');
  assert.deepStrictEqual(visto, [['https://x.test/v1/audio/transcriptions', 'Bearer k']]);
});

test('voice · safeStorage: never plain text, refuses when the system cannot encrypt, remove works, junk keys are rejected', async () => {
  const dir = tmp();
  const sin = V.crearAlmacenClave({ dir, safeStorage: almacenFalso(false) });
  await assert.rejects(sin.guardar('sk-abc'), /no secure storage/);
  assert.ok(!sin.existe() && fs.readdirSync(dir).length === 0, 'nothing written without encryption');
  const ok = V.crearAlmacenClave({ dir, safeStorage: almacenFalso() });
  for (const mala of ['', '  ', 'a\nb', 'x'.repeat(501), 5, null]) await assert.rejects(ok.guardar(mala), /not valid/);
  await ok.guardar('  sk-abc  '); assert.ok(ok.existe()); assert.strictEqual(await ok.leer(), 'sk-abc');
  assert.ok(!fs.readFileSync(path.join(dir, 'voice-key.bin')).toString('latin1').includes('sk-abc'));
  assert.strictEqual(await V.crearAlmacenClave({ dir, safeStorage: almacenFalso(false) }).leer(), '', 'cannot decrypt → empty');
  ok.borrar(); assert.ok(!ok.existe()); assert.strictEqual(await ok.leer(), '');
  assert.strictEqual(await V.crearAlmacenClave({ dir, safeStorage: null }).seguro(), false);
});

test('voice · wiring: the key is never sent to the page, the microphone is the only permission, the command needs confirmation', () => {
  const pre = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  assert.ok(/guardarClave/.test(pre) && !/leerClave|voz:clave-leer/.test(pre), 'write-only from the page');
  const main = require('./fuente-main').fuenteMain();
  assert.match(main, /soloMicrofono[\s\S]*?permiso === 'media'[\s\S]*?every\(\(t\) => t === 'audio'\)/);
  assert.match(main, /voz:clave'[\s\S]*?hay: voz\.clave\.existe\(\), seguro: await/);
  assert.match(main, /permitidos\.voz\.modo === 'command'[\s\S]*?showMessageBox/);
  assert.doesNotMatch(main, /plaintext|writeFileSync\([^)]*clave/);
});

// ---------------------------------------------------------------- paddock dictate
test('paddock dictate: parser, usage errors, works without PADDOCK_CONSOLA_ID, finds the app socket by itself', async () => {
  assert.strictEqual(parsear(['dictate', 'hi']).cmd, 'dictar'); assert.strictEqual(parsear(['dictar', 'hi']).cmd, 'dictar');
  const p = parsear(['dictar', '--enviar', '@Kira', 'hola', 'mundo']);
  assert.deepStrictEqual([p.cmd, p.opc.enviar, p.pos], ['dictar', '@Kira', ['hola', 'mundo']]);
  assert.strictEqual(parsear(['dictate', '--send=@Kira', 'x']).opc.enviar, '@Kira');
  const err = []; const sal = [];
  assert.strictEqual(await ejecutar(['dictate'], { env: { PADDOCK_SOCKET: '/x' }, error: (t) => err.push(t), salida: (t) => sal.push(t) }), 1);
  assert.match(err[0], /usage: paddock dictate/);
  const dir = tmp();
  assert.strictEqual(await ejecutar(['dictate', 'hi'], { env: { PADDOCK_DATOS: dir }, error: (t) => err.push(t) }), 1);
  assert.match(err[1], /Paddock is not running/);
  assert.strictEqual(carpetaDatos({ HOME: '/h', XDG_CONFIG_HOME: '' }, 'linux'), path.join('/h', '.config', 'paddock-terminal-dashboard'));
  assert.strictEqual(carpetaDatos({ HOME: '/h' }, 'darwin'), path.join('/h', 'Library', 'Application Support', 'paddock-terminal-dashboard'));
  assert.strictEqual(carpetaDatos({ HOME: '/h', PADDOCK_DATOS: '/d' }, 'linux'), '/d');
});

// A page that answers like paddock-api does: remembers dictated text and sends.
test('paddock dictate: CLI → real socket server → bridge → page; text to the bar, or sent with --send; nothing needs a console id', async () => {
  const { crearApi } = await import('../renderer/js/paddock-api.js');
  const bar = [], enviadas = [];
  const consolas = [{ id: 1, nombre: 'Kira', estado: 'listo', cwd: '/p', agente: { id: 'sh', nombre: 'Shell' }, conectadas: new Set() }, { id: 2, nombre: 'Vex', estado: 'necesita', cwd: '/p', agente: { id: 'sh', nombre: 'Shell' }, conectadas: new Set() }];
  const api = crearApi({ consolas: () => consolas, equipos: () => [{ nombre: 'Duo', miembros: consolas }], dictar: (t) => bar.push(t), enviar: (c, t) => { enviadas.push([c.nombre, t]); return c.estado === 'necesita' ? 'en cola' : 'enviada'; }, ahora: Date.now, dormir: (ms) => new Promise((ok) => setTimeout(ok, ms)) });
  const puente = crearPuente({ enviarAPagina: (canal, id, req) => { setImmediate(() => api.manejar(req).then((r) => puente.responder(id, r))); return true; } });
  const dir = tmp(), ruta = rutaSocket(dir);
  const srv = await crearServidor({ ruta, alEvento() {}, alPeticion: (m) => puente.pedir(m) });
  const correr = async (argv) => { const sal = [], err = []; const codigo = await ejecutar(argv, { env: { PADDOCK_DATOS: dir }, salida: (t) => sal.push(t), error: (t) => err.push(t) }); return { codigo, sal: sal.join('\n'), err: err.join('\n') }; };
  try {
    let r = await correr(['dictate', 'refactor', 'the', 'login']);
    assert.deepStrictEqual([r.codigo, r.sal, bar], [0, 'Text placed in the Paddock order bar (not sent).', ['refactor the login']]);
    assert.deepStrictEqual(enviadas, [], 'without --send nothing is delivered');
    r = await correrExterno(['dictar', '--enviar', '@kira', 'run the tests']);
    assert.deepStrictEqual([r.codigo, r.sal, enviadas], [0, 'Sent to Kira', [['Kira', 'run the tests']]]);
    r = await correr(['dictate', '--send', '@Vex', 'later']);
    assert.match(r.sal, /Queued .* Vex/); assert.strictEqual(r.codigo, 0);
    r = await correr(['dictate', '--send', '@Duo', 'both']);
    assert.deepStrictEqual(enviadas.slice(-2), [['Kira', 'both'], ['Vex', 'both']]);
    r = await correr(['dictate', '--send', '@Nobody', 'x']);
    assert.ok(r.codigo === 1 && /no console or team called @Nobody.*@Kira, @Vex/.test(r.err), r.err);
    r = await correr(['dictate', '   ']);
    assert.strictEqual(r.codigo, 1);
    // the other commands still need a console id
    const err = []; assert.strictEqual(await ejecutar(['list'], { env: { PADDOCK_DATOS: dir }, error: (t) => err.push(t) }), 1); assert.match(err[0], /not a Paddock console/);
    // the bridge itself refuses a console command without id, and accepts dictar without one
    assert.match((await puente.pedir({ cmd: 'lista' })).error, /Missing console id/);
    assert.strictEqual((await puente.pedir({ cmd: 'dictar', args: { texto: 'raw' } })).ok, true);
  } finally { srv.cerrar(); }
  async function correrExterno(argv) { return correr(argv); }
});

// ---------------------------------------------------------------- welcome flag, repo hygiene, packaging
test('welcome: the flag is stored in ajustes.json and only accepts booleans', () => {
  assert.strictEqual(A.limpiar({}).bienvenida, false);
  assert.strictEqual(A.limpiar({ bienvenida: 'yes' }).bienvenida, false);
  const dir = tmp(); A.guardarAjustes(dir, { bienvenida: true }); assert.strictEqual(A.leerAjustes(dir).bienvenida, true);
});

const RAIZ = path.join(__dirname, '..');
// Files git would publish (tracked or new, not ignored), as absolute paths; binaries and the lockfile are skipped.
function archivosDelRepo() {
  const { execFileSync } = require('child_process');
  const lista = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: RAIZ, encoding: 'utf8' }).split('\0').filter(Boolean);
  return lista.filter((r) => !/\.(png|jpe?g|woff2?|ico|icns|jsonl)$/i.test(r) && r !== 'package-lock.json' && fs.existsSync(path.join(RAIZ, r)))
    .map((r) => path.join(RAIZ, r));
}
test('no personal data in the published files: no /home paths, no emails, no tokens, no names of the author\'s own tools', () => {
  const malos = [];
  const permitidos = new Set(['/home/ana', '/home/a', '/home/x', '/home/user']);     // fake users inside test fixtures only
  for (const f of archivosDelRepo()) {
    const rel = path.relative(RAIZ, f), txt = fs.readFileSync(f, 'utf8');
    for (const m of txt.matchAll(/\/(?:home|Users)\/[A-Za-z0-9._-]+/g)) {
      if ((rel.startsWith('test' + path.sep) || rel.startsWith('prueba' + path.sep)) && permitidos.has(m[0])) continue;
      if (/\/(home|Users)\/(me|you|name|user|\*)$/.test(m[0]) && rel.startsWith('test')) continue;
      malos.push(`${rel}: ${m[0]}`);
    }
    // THIRD-PARTY-LICENSES.txt reproduces other authors' copyright lines unchanged: their emails stay
    if (rel !== 'THIRD-PARTY-LICENSES.txt') for (const m of txt.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/g)) if (!/@([a-z0-9-]+\.)*(example|test)(\.[a-z]+)?$/i.test(m[0]) && !/@users\.noreply$/.test(m[0]) && m[0] !== 'contact@vurix.site' && !/@\d|@2x/.test(m[0])) malos.push(`${rel}: ${m[0]}`);
    if (rel !== path.join('test', 't7-main.test.js')) for (const m of txt.matchAll(/\b(mart[ií]n|lexa|lexat|grok|noctalia|obrero)\b/gi)) malos.push(`${rel}: ${m[0]}`);
    for (const m of txt.matchAll(/\b(sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|xox[bp]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,})/g)) malos.push(`${rel}: token-like ${m[0].slice(0, 8)}…`);
  }
  assert.deepStrictEqual(malos, []);
});

test('.gitignore, LICENSE and package.json are ready for packaging', () => {
  const gi = fs.readFileSync(path.join(RAIZ, '.gitignore'), 'utf8').split('\n').map((x) => x.trim());
  for (const x of ['prueba/*.png', 'dist/', 'node_modules/']) assert.ok(gi.includes(x), `.gitignore has ${x}`);
  assert.match(fs.readFileSync(path.join(RAIZ, 'LICENSE'), 'utf8'), /MIT License[\s\S]*Copyright \(c\) 2026 Vurix Research/);
  const pkg = JSON.parse(fs.readFileSync(path.join(RAIZ, 'package.json'), 'utf8'));
  assert.strictEqual(pkg.license, 'MIT');
  assert.deepStrictEqual(pkg.build.linux.target.map((t) => (typeof t === 'string' ? t : t.target)).sort(), ['AppImage', 'deb', 'rpm', 'tar.gz']);
  assert.ok(!pkg.build.mac, 'no macOS target');
  // paddock-win: Windows installer (NSIS) and a portable zip, x64. win.files replaces the shared list too: it must repeat every rule.
  assert.deepStrictEqual(pkg.build.win.target.map((t) => t.target).sort(), ['nsis', 'zip']);
  for (const x of pkg.build.files) assert.ok(pkg.build.win.files.includes(x), `win.files repeats ${x}`);
  // `npm run dist` goes through prueba/dist.js, a thin wrapper around electron-builder.
  assert.ok(pkg.scripts.dist, 'there is a dist script');
  const distScript = /prueba\/dist\.js/.test(pkg.scripts.dist) ? fs.readFileSync(path.join(RAIZ, 'prueba/dist.js'), 'utf8') : pkg.scripts.dist;
  assert.match(distScript, /electron-builder/);
  const desktop = pkg.build.linux.desktop;
  assert.ok(desktop && (desktop.entry ? desktop.entry.Name === 'Paddock-Terminal-Dashboard' : desktop.Name === 'Paddock-Terminal-Dashboard'), '.desktop entry has the official name');
  assert.match(JSON.stringify(pkg.build.linux), /Development/);
  assert.ok(pkg.build.asarUnpack.some((x) => /node-pty/.test(x)), 'node-pty is unpacked from the asar');
  // electron-builder replaces (does not extend) the shared list with linux.files: the Linux list must repeat every rule.
  for (const x of pkg.build.files) assert.ok(pkg.build.linux.files.includes(x), `linux.files repeats ${x}`);
  for (const x of ['!graphify-out/**', '!.*/**', '!legado/**', '!ref/**', '!test/**', '!prueba/**']) assert.ok(pkg.build.files.includes(x), `not bundled: ${x}`);
  for (const f of ['README.md', 'docs/guide.md', 'build/icon.svg']) assert.ok(fs.existsSync(path.join(RAIZ, f)), f);
});
