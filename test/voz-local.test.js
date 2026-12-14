// Voice "On this computer": settings, language choice, verified download (fake fetch), the engine process (fake fork),
// the "local" mode in crearVoz, and the packaging that keeps the native engine outside the asar.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const V = require('../main/voz');
const VL = require('../main/voz-local');
const A = require('../main/ajustes');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-vl-'));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const DATOS = { 'config.json': Buffer.from('{"a":1}'), 'onnx/modelo.onnx': crypto.randomBytes(300000) };
const modeloFalso = (cambios = {}) => ({ repo: 'x/y', rev: 'abc', carpeta: 'falso-abc', archivos: Object.entries(DATOS).map(([ruta, b]) => ({ ruta, bytes: b.length, sha256: sha(b), ...(cambios[ruta] || {}) })) });
// fetch that serves DATOS in 64 KB pieces; `cuerpo` overrides what a path returns.
const fetchFalso = (cuerpo = {}, pedidos = []) => async (url, { signal } = {}) => {
  pedidos.push(url);
  const ruta = url.split('/resolve/abc/')[1];
  const b = cuerpo[ruta] || DATOS[ruta];
  if (!b) return { ok: false, status: 404, body: null };
  return { ok: true, status: 200, body: (async function* () { for (let i = 0; i < b.length; i += 65536) { if (signal && signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' }); await new Promise((r) => setImmediate(r)); yield b.subarray(i, i + 65536); } })() };
};

test('settings: "local" mode and a known language survive; anything else falls back', () => {
  assert.strictEqual(A.limpiar({}).voz.idioma, 'en', 'dictation is English by default (paddock-win)');
  const v = A.limpiar({ voz: { modo: 'local', idioma: 'es' } }).voz;
  assert.strictEqual(v.modo, 'local'); assert.strictEqual(v.idioma, 'es');
  assert.strictEqual(V.limpiarVoz({ modo: 'local', idioma: 'xx' }).idioma, 'en');
  assert.strictEqual(V.limpiarVoz({ idioma: '__proto__' }).idioma, 'en');
});

test('language: the chosen one wins, then the system locale, then English (never auto-detect, which translates)', () => {
  assert.strictEqual(VL.idiomaWhisper('es', 'en-US'), 'spanish');
  assert.strictEqual(VL.idiomaWhisper('', 'es-419'), 'spanish');
  assert.strictEqual(VL.idiomaWhisper('', 'pt_BR.UTF-8'), 'portuguese');
  assert.strictEqual(VL.idiomaWhisper('', 'xx'), 'english');
  assert.strictEqual(VL.idiomaWhisper(undefined, undefined), 'english');
});

test('the real manifest is pinned to a revision, has sizes and SHA-256, and points only at huggingface.co', () => {
  assert.match(VL.MODELO.rev, /^[0-9a-f]{40}$/);
  for (const a of VL.MODELO.archivos) {
    assert.match(a.sha256, /^[0-9a-f]{64}$/); assert.ok(a.bytes > 0);
    assert.ok(VL.urlArchivo(a).startsWith(`https://huggingface.co/onnx-community/whisper-small/resolve/${VL.MODELO.rev}/`));
  }
  assert.ok(VL.TOTAL > 240e6 && VL.TOTAL < 260e6, 'about 250 MB, as the button says');
});

test('download: nothing exists before asking; after it, every file is there with progress reported', async () => {
  const dir = tmp(), pedidos = [], vistos = [];
  const m = VL.crearModeloLocal({ dir, fetchFn: fetchFalso({}, pedidos), modelo: modeloFalso() });
  assert.strictEqual(m.estado().instalado, false);
  assert.strictEqual(pedidos.length, 0);
  const fin = await m.descargar((e) => vistos.push(e));
  assert.strictEqual(fin.instalado, true); assert.strictEqual(fin.error, '');
  assert.deepStrictEqual(fs.readFileSync(path.join(m.carpeta, 'onnx/modelo.onnx')), DATOS['onnx/modelo.onnx']);
  assert.ok(vistos.at(-1).instalado);
  assert.ok(!fs.readdirSync(path.join(m.carpeta, 'onnx')).some((f) => f.endsWith('.part')));
  // a second download reuses what is there
  pedidos.length = 0; await m.descargar(); assert.strictEqual(pedidos.length, 0);
});

test('download: a file counts only with a valid .ok marker; one without it is hashed once, a tampered one is dropped', async () => {
  const dir = tmp(), pedidos = [];
  const m = VL.crearModeloLocal({ dir, fetchFn: fetchFalso({}, pedidos), modelo: modeloFalso() });
  await m.descargar();
  const f = path.join(m.carpeta, 'onnx/modelo.onnx');
  assert.ok(fs.existsSync(f + '.ok')); assert.strictEqual(m.instalado(), true);
  fs.unlinkSync(f + '.ok'); assert.strictEqual(m.instalado(), false);               // right size, no marker: not trusted
  pedidos.length = 0; await m.descargar();                                           // hashed once, marker restored, no download
  assert.strictEqual(pedidos.length, 0); assert.strictEqual(m.instalado(), true);
  const malo = Buffer.alloc(fs.statSync(f).size, 9); fs.writeFileSync(f, malo); fs.utimesSync(f, new Date(Date.now() + 5000), new Date(Date.now() + 5000));       // same size, different content
  assert.strictEqual(m.instalado(), false);
  await m.descargar(); assert.ok(pedidos.length > 0); assert.deepStrictEqual(fs.readFileSync(f), DATOS['onnx/modelo.onnx']);
});

test('older install without .ok markers: verified in the background (no download); a tampered file stays not installed', async () => {
  const dir = tmp(), pedidos = [], avisos = [];
  await VL.crearModeloLocal({ dir, fetchFn: fetchFalso({}, pedidos), modelo: modeloFalso(), verificarAlCrear: false }).descargar();
  const m = VL.crearModeloLocal({ dir, fetchFn: fetchFalso({}, pedidos), modelo: modeloFalso(), verificarAlCrear: false, alVerificado: (e) => avisos.push(e) });
  for (const a of modeloFalso().archivos) fs.unlinkSync(path.join(m.carpeta, a.ruta) + '.ok');
  assert.strictEqual(m.instalado(), false);
  pedidos.length = 0;
  assert.strictEqual(await m.verificar(), true);
  assert.strictEqual(pedidos.length, 0); assert.strictEqual(m.instalado(), true); assert.strictEqual(avisos.at(-1).instalado, true);
  const f = path.join(m.carpeta, 'onnx/modelo.onnx');
  fs.unlinkSync(f + '.ok'); fs.writeFileSync(f, Buffer.alloc(fs.statSync(f).size, 9));
  assert.strictEqual(await m.verificar(), false); assert.strictEqual(m.instalado(), false);
  assert.strictEqual(await m.verificar(), false);   // not hashed again in a loop
});

test('download: a file that does not match its SHA-256 or size is thrown away and reported', async () => {
  const dir = tmp();
  const malo = Buffer.alloc(DATOS['onnx/modelo.onnx'].length, 7);
  const m = VL.crearModeloLocal({ dir, fetchFn: fetchFalso({ 'onnx/modelo.onnx': malo }), modelo: modeloFalso() });
  const fin = await m.descargar();
  assert.strictEqual(fin.instalado, false); assert.match(fin.error, /did not match/);
  assert.ok(!fs.existsSync(path.join(m.carpeta, 'onnx/modelo.onnx')));
  assert.ok(!fs.existsSync(path.join(m.carpeta, 'onnx/modelo.onnx.part')));
  const largo = VL.crearModeloLocal({ dir: tmp(), fetchFn: fetchFalso({ 'config.json': Buffer.from('{"a":1}xxxxxxxx') }), modelo: modeloFalso() });
  assert.match((await largo.descargar()).error, /larger than expected/);
});

test('download: cancel stops it without an error; remove deletes the folder; old revisions are cleaned', async () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, 'voice-model', 'whisper-viejo'), { recursive: true });
  const m = VL.crearModeloLocal({ dir, fetchFn: fetchFalso(), modelo: modeloFalso() });
  const p = m.descargar(); assert.strictEqual(m.estado().bajando, true);
  m.cancelar();
  const e = await p; assert.strictEqual(e.instalado, false); assert.strictEqual(e.error, '');
  await m.descargar();
  assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'voice-model')), ['falso-abc']);
  assert.strictEqual((await m.borrar()).instalado, false);
  assert.ok(!fs.existsSync(path.join(dir, 'voice-model')));
});

test('download: the server cannot be reached → a readable error', async () => {
  const m = VL.crearModeloLocal({ dir: tmp(), fetchFn: async () => { throw Object.assign(new Error('fetch failed'), { cause: { code: 'ENOTFOUND' } }); }, modelo: modeloFalso() });
  assert.match((await m.descargar()).error, /Cannot reach the download server \(ENOTFOUND\)/);
});

// Fake utility process: answers each request with the language it got.
function forkFalso(log, { responder = true } = {}) {
  return (modulo) => {
    const h = new EventEmitter(); h.vivo = true; log.push(['fork', modulo]);
    h.postMessage = (m) => { log.push(['msg', m.idioma, m.pcm.length, m.carpeta]); if (responder) setImmediate(() => h.emit('message', { id: m.id, texto: ` hola (${m.idioma}) ` })); };
    h.kill = () => { if (h.vivo) { h.vivo = false; log.push(['kill']); setImmediate(() => h.emit('exit', 0)); } };
    return h;
  };
}

test('engine: started on first use, reused, stopped when idle; a crash fails the pending request', async () => {
  const log = [];
  const motor = VL.crearMotor({ fork: forkFalso(log), modulo: '/x/proceso.js', carpetaModelo: '/m/w', ociosoMs: 30 });
  assert.strictEqual(motor.vivo(), false);
  assert.strictEqual(await motor.transcribir(new Float32Array(16000), 'spanish'), 'hola (spanish)');
  assert.strictEqual(await motor.transcribir(new Float32Array(8000), 'english'), 'hola (english)');
  assert.strictEqual(log.filter((l) => l[0] === 'fork').length, 1);
  await new Promise((r) => setTimeout(r, 60));
  assert.strictEqual(motor.vivo(), false); assert.ok(log.some((l) => l[0] === 'kill'));

  const log2 = [];
  const motor2 = VL.crearMotor({ fork: forkFalso(log2, { responder: false }), modulo: 'p', carpetaModelo: 'c', timeoutMs: 40 });
  await assert.rejects(motor2.transcribir(new Float32Array(10), 'english'), /took too long/);
  assert.strictEqual(motor2.vivo(), false);
});

test('pcm: checked before reaching the engine', () => {
  assert.throws(() => VL.leerPcm(new Uint8Array(3)), /could not be read/);
  assert.throws(() => VL.leerPcm(new Uint8Array(400)), /Too short/);
  assert.throws(() => VL.leerPcm(new Uint8Array(4 * 16000 * 601)), /too long/);
  const pcm = VL.leerPcm(new Uint8Array(new Float32Array(16000).fill(0.5).buffer));
  assert.strictEqual(pcm.length, 16000); assert.strictEqual(pcm[3], 0.5);
});

test('crearVoz "local": needs the model, needs decoded audio, passes the language', async () => {
  const dir = tmp(), log = [];
  const modelo = VL.crearModeloLocal({ dir, fetchFn: fetchFalso(), modelo: modeloFalso() });
  const motor = VL.crearMotor({ fork: forkFalso(log), modulo: 'p', carpetaModelo: modelo.carpeta, ociosoMs: 10 });
  let ajustes = { modo: 'local', idioma: '' };
  const voz = V.crearVoz({ dir, safeStorage: null, leerVoz: () => ajustes, local: { modelo, motor, locale: () => 'es-AR' } });
  const pcm = new Uint8Array(new Float32Array(16000).buffer);
  assert.match((await voz.transcribir(pcm, V.MIME_PCM || 'audio/x-pcm-f32;rate=16000')).error, /not downloaded yet/);
  await modelo.descargar();
  assert.match((await voz.transcribir(pcm, 'audio/webm')).error, /could not be read/);
  assert.deepStrictEqual(await voz.transcribir(pcm, VL.MIME_PCM), { ok: true, texto: 'hola (spanish)' });
  ajustes = { modo: 'local', idioma: 'fr' };
  assert.deepStrictEqual(await voz.transcribir(pcm, VL.MIME_PCM), { ok: true, texto: 'hola (french)' });
  assert.ok(log.every((l) => l[0] !== 'msg' || l[3] === modelo.carpeta));
  // without the local engine wired in, the mode says so instead of failing oddly
  const sin = V.crearVoz({ dir, safeStorage: null, leerVoz: () => ({ modo: 'local' }) });
  assert.match((await sin.transcribir(pcm, VL.MIME_PCM)).error, /not downloaded yet/);
});

test('the engine process never goes to the network and is wired through IPC with a progress channel', () => {
  const proc = fs.readFileSync(path.join(__dirname, '../main/voz-local-proceso.js'), 'utf8');
  assert.match(proc, /allowRemoteModels = false/);
  const idx = require('./fuente-main').fuenteMain();
  for (const c of ['voz:local-estado', 'voz:local-bajar', 'voz:local-cancelar', 'voz:local-borrar']) assert.ok(idx.includes(`'${c}'`), c);
  assert.match(idx, /utilityProcess\.fork/);
  assert.match(idx, /motorLocal\.parar\(\)/, 'the engine is stopped on quit');
  const pre = fs.readFileSync(path.join(__dirname, '../preload.js'), 'utf8');
  assert.match(pre, /local: \{ estado:/);
});

test('packaging: the native engine is unpacked, the web runtime and other platforms are left out', () => {
  const b = require('../package.json').build;
  for (const u of ['node_modules/onnxruntime-node/**', 'node_modules/sharp/**', 'node_modules/@img/**']) assert.ok(b.asarUnpack.includes(u), u);
  for (const l of [b.files, b.linux.files]) assert.ok(l.includes('!node_modules/onnxruntime-web/**'));
  assert.ok(b.linux.files.includes('!node_modules/onnxruntime-node/bin/napi-v6/{darwin,win32}/**'));
  assert.strictEqual(require('../package.json').dependencies['@huggingface/transformers'], '4.3.2');
});

test('Settings › Voice explains what is downloaded, who made it, and that Paddock is not affiliated (behind a ?)', () => {
  const s = fs.readFileSync(path.join(__dirname, '../renderer/js/strings.js'), 'utf8');
  assert.match(s, /titulo: 'What gets downloaded\?'/);
  assert.match(s, /made by OpenAI/); assert.match(s, /not affiliated with OpenAI or Hugging Face/);
  assert.match(s, /'https:\/\/huggingface\.co\/onnx-community\/whisper-small'/);
  assert.match(s, /not affiliated with Groq and gets nothing for suggesting it/); assert.match(s, /not affiliated with Notion/);
  assert.match(s, /Paddock is independent\./);
  const p = fs.readFileSync(path.join(__dirname, '../renderer/js/panel.js'), 'utf8');
  assert.match(p, /function ayudaTercero\(/);
  for (const id of ['local', 'groq', 'notion']) assert.match(p, new RegExp(`ayudaTercero\\('${id}'`), id);
});
