// Voice "On this computer": Whisper small (int8, ~240 MB) runs inside Paddock, so the voice never leaves the machine.
// Nothing is downloaded until the person presses Download in Settings › Voice. The files come from one pinned revision on
// Hugging Face and each one is checked against its size and SHA-256 before it is used: a wrong or cut file is deleted.
// The model runs in an Electron utility process (voz-local-proceso.js) that is started on the first dictation and stopped
// after a few idle minutes, so the ~1.4 GB it needs is only taken while dictating.
// Pure of Electron: fetch and fork are injected so the tests can fake them.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MODELO = Object.freeze({
  repo: 'onnx-community/whisper-small',
  rev: '36050c46d777d46dc4b5f43f6d90574fc38f8732',
  carpeta: 'whisper-small-36050c4',
  archivos: Object.freeze([
    ['config.json', 2227, '457854d452f17661e197d74aee12b8e74fb75ba30ebfaa7426d0d61ea1e08a18'],
    ['generation_config.json', 3893, 'f538b28220c6a6d6f1af1458d4141cacb4ef4963df3de98a19490440c412ddf0'],
    ['preprocessor_config.json', 339, 'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d'],
    ['tokenizer.json', 2480466, '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566'],
    ['tokenizer_config.json', 282683, '2a4c4281cf9f51ac6ccc406fdc711a087afe6530f671fa7b80953edc498275ce'],
    ['onnx/encoder_model_quantized.onnx', 92326160, 'a43a83f3c5361cd591cfa7c36f14b43cf7cb22f47a415cc14a8d557be800fa92'],
    ['onnx/decoder_model_merged_quantized.onnx', 156750845, 'ec07c3cbb64172c39791e26ee870a65ac22b458c36722bfe2776b3dbf741e0c9'],
  ].map(([ruta, bytes, sha256]) => Object.freeze({ ruta, bytes, sha256 }))),
});
const TOTAL = MODELO.archivos.reduce((s, a) => s + a.bytes, 0);
const urlArchivo = (a, m = MODELO) => `https://huggingface.co/${m.repo}/resolve/${m.rev}/${a.ruta}`;

// The languages offered in Settings (Whisper knows ~100). '' = the system's language. Without a fixed language Whisper
// small tends to TRANSLATE Spanish into English, so a language is always passed.
const IDIOMAS = Object.freeze({ en: 'english', es: 'spanish', pt: 'portuguese', fr: 'french', de: 'german', it: 'italian', nl: 'dutch', pl: 'polish', tr: 'turkish', ru: 'russian', uk: 'ukrainian', ja: 'japanese', zh: 'chinese', ko: 'korean', hi: 'hindi', ar: 'arabic' });
// 'es' / 'es-419' / 'es_AR.UTF-8' → 'spanish'; anything unknown → 'english'.
function idiomaWhisper(elegido, localeSistema) {
  for (const c of [elegido, localeSistema]) { const k = String(c || '').toLowerCase().slice(0, 2); if (IDIOMAS[k]) return IDIOMAS[k]; }
  return 'english';
}

const SAMPLE_RATE = 16000;
const MAX_SEGUNDOS = 10 * 60;
const MIME_PCM = 'audio/x-pcm-f32;rate=16000';

// alVerificado(estado): called when a background check (see verificar) ends, so Settings can refresh.
function crearModeloLocal({ dir, fetchFn = globalThis.fetch, modelo = MODELO, alVerificado = () => {}, verificarAlCrear = true }) {
  const total = modelo.archivos.reduce((s, a) => s + a.bytes, 0);
  const base = path.join(dir, 'voice-model');
  const carpeta = path.join(base, modelo.carpeta);
  let bajando = null; // { ctl, hechos, total, promesa }
  let error = '';

  // A file counts only with the right size AND a `.ok` marker holding its sha256 (written after the hash was verified once) that is
  // not older than the file: a file swapped or edited later has no valid marker, so it is hashed again (descargar) before it is used.
  const marca = (final) => final + '.ok';
  function confiable(a) {
    const final = path.join(carpeta, a.ruta);
    try {
      const st = fs.statSync(final);
      if (st.size !== a.bytes) return false;
      const m = marca(final);
      return fs.readFileSync(m, 'utf8').trim() === a.sha256 && fs.statSync(m).mtimeMs >= st.mtimeMs;
    } catch { return false; }
  }
  const instalado = () => modelo.archivos.every(confiable);
  async function hashDe(archivo) {
    const h = crypto.createHash('sha256');
    for await (const t of fs.createReadStream(archivo)) h.update(t);
    return h.digest('hex');
  }
  // An install from before the markers (right sizes, no valid `.ok`): hash those files once in the background and write the markers.
  // Only a file whose hash does not match stays "not installed" (Download then replaces it). Resolves to instalado().
  let verificando = null;
  const fallidos = new Map();   // ruta → mtimeMs of a file whose hash did not match (not hashed again until it changes)
  function verificar() {
    if (verificando) return verificando;
    if (bajando) return Promise.resolve(false);
    const st = (a) => { try { return fs.statSync(path.join(carpeta, a.ruta)); } catch { return null; } };
    const faltan = modelo.archivos.filter((a) => !confiable(a));
    if (!faltan.length || !faltan.every((a) => { const s = st(a); return s && s.size === a.bytes; })) return Promise.resolve(instalado());
    const revisar = faltan.filter((a) => fallidos.get(a.ruta) !== st(a).mtimeMs);
    if (!revisar.length) return Promise.resolve(false);
    verificando = (async () => {
      for (const a of revisar) {
        const final = path.join(carpeta, a.ruta);
        try {
          const m = fs.statSync(final).mtimeMs;
          if (await hashDe(final) === a.sha256) { fs.writeFileSync(marca(final), a.sha256 + '\n', { mode: 0o600 }); fallidos.delete(a.ruta); } else fallidos.set(a.ruta, m);
        } catch {}
      }
    })().then(() => { verificando = null; const s = estado(); try { alVerificado(s); } catch {} return s.instalado; });
    return verificando;
  }
  const estado = () => {
    if (!bajando && !verificando) verificar().catch(() => {});
    return { instalado: !bajando && instalado(), bajando: !!bajando, verificando: !!verificando, hechos: bajando ? bajando.hechos : 0, total, error };
  };
  if (verificarAlCrear) { const t = setTimeout(() => verificar().catch(() => {}), 3000); if (t.unref) t.unref(); }

  async function bajarUno(a, ctl, sumar) {
    const final = path.join(carpeta, a.ruta), parte = final + '.part';
    if (confiable(a)) { sumar(a.bytes); return; }
    try {   // right size but no valid marker (an older install, or a file that changed): verify it once instead of downloading it again
      if (fs.statSync(final).size === a.bytes) {
        if (await hashDe(final) === a.sha256) { fs.writeFileSync(marca(final), a.sha256 + '\n', { mode: 0o600 }); sumar(a.bytes); return; }
        fs.unlinkSync(final);
      }
    } catch {}
    fs.mkdirSync(path.dirname(final), { recursive: true });
    const r = await fetchFn(urlArchivo(a, modelo), { signal: ctl.signal, redirect: 'follow' });
    if (!r.ok || !r.body) throw new Error(`The download failed (${r.status}).`);
    const hash = crypto.createHash('sha256'), out = fs.createWriteStream(parte, { mode: 0o600 });
    let n = 0;
    try {
      for await (const trozo of r.body) {
        n += trozo.length; if (n > a.bytes) throw new Error('The downloaded file is larger than expected.');
        hash.update(trozo); sumar(trozo.length);
        if (!out.write(trozo)) await new Promise((ok) => out.once('drain', ok));
      }
      await new Promise((ok, mal) => out.end((e) => (e ? mal(e) : ok())));
    } catch (e) { out.destroy(); try { fs.unlinkSync(parte); } catch {} throw e; }
    if (n !== a.bytes || hash.digest('hex') !== a.sha256) { try { fs.unlinkSync(parte); } catch {} throw new Error('The downloaded file did not match. Try again.'); }
    fs.renameSync(parte, final);
    fs.writeFileSync(marca(final), a.sha256 + '\n', { mode: 0o600 });
  }

  // alProgreso(estado) is called while it downloads (throttled to ~4 per second) and once at the end.
  function descargar(alProgreso = () => {}) {
    if (bajando) return bajando.promesa;
    const ctl = new AbortController();
    bajando = { ctl, hechos: 0, total };
    error = '';
    let ultimo = 0;
    const sumar = (n) => { bajando.hechos += n; const t = Date.now(); if (t - ultimo > 250) { ultimo = t; alProgreso(estado()); } };
    bajando.promesa = (async () => {
      try {
        for (const a of modelo.archivos) await bajarUno(a, ctl, sumar);
        // Older model folders (a previous pinned revision) are removed once the new one is complete.
        try { for (const n of fs.readdirSync(base)) if (n !== modelo.carpeta) fs.rmSync(path.join(base, n), { recursive: true, force: true }); } catch {}
      } catch (e) {
        error = ctl.signal.aborted ? '' : String(e && e.cause && e.cause.code ? `Cannot reach the download server (${e.cause.code}).` : e && e.message || e);
      } finally { bajando = null; }
      const s = estado(); alProgreso(s); return s;
    })();
    return bajando.promesa;
  }
  function cancelar() { if (bajando) bajando.ctl.abort(); }
  async function borrar() {
    if (bajando) { bajando.ctl.abort(); try { await bajando.promesa; } catch {} }
    fs.rmSync(base, { recursive: true, force: true }); error = '';
    return estado();
  }
  return { carpeta, estado, instalado, verificar, descargar, cancelar, borrar };
}

// The engine: one utility process, started when needed, stopped after `ociosoMs` without dictation.
// fork(modulo) → an object like Electron's UtilityProcess (postMessage, on('message'|'exit'), kill).
function crearMotor({ fork, modulo, carpetaModelo, ociosoMs = 3 * 60 * 1000, timeoutMs = 120000 }) {
  let hijo = null, reloj = 0, sec = 0;
  const pendientes = new Map();
  const fallarTodo = (msg) => { for (const [, p] of pendientes) { clearTimeout(p.t); p.mal(new Error(msg)); } pendientes.clear(); };
  function parar() { clearTimeout(reloj); if (hijo) { const h = hijo; hijo = null; try { h.kill(); } catch {} } fallarTodo('The local voice engine stopped.'); }
  function arrancar() {
    if (hijo) return hijo;
    const h = fork(modulo);
    h.on('message', (m) => {
      const p = m && pendientes.get(m.id); if (!p) return;
      pendientes.delete(m.id); clearTimeout(p.t);
      if (typeof m.texto === 'string') p.ok(m.texto.trim()); else p.mal(new Error(String(m.error || 'The local voice engine failed.').slice(0, 300)));
    });
    h.on('exit', () => { if (hijo === h) { hijo = null; fallarTodo('The local voice engine stopped unexpectedly (not enough memory?).'); } });
    hijo = h; return h;
  }
  function transcribir(pcm, idioma) {
    clearTimeout(reloj);
    const h = arrancar(), id = ++sec;
    return new Promise((ok, mal) => {
      const t = setTimeout(() => { pendientes.delete(id); mal(new Error('The local voice engine took too long.')); parar(); }, timeoutMs);
      pendientes.set(id, { ok, mal, t });
      h.postMessage({ id, carpeta: carpetaModelo, idioma, pcm });
    }).finally(() => { if (!pendientes.size && hijo) { clearTimeout(reloj); reloj = setTimeout(parar, ociosoMs); if (reloj.unref) reloj.unref(); } });
  }
  return { transcribir, parar, vivo: () => !!hijo };
}

// The page sends 16 kHz mono float32 samples (it decodes the recording itself); check them before they reach the engine.
function leerPcm(bytes) {
  const b = Buffer.from(bytes.buffer ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) : bytes);
  if (!b.length || b.length % 4) throw new Error('The recording could not be read.');
  if (b.length / 4 > MAX_SEGUNDOS * SAMPLE_RATE) throw new Error('The recording is too long.');
  const pcm = new Float32Array(b.buffer, b.byteOffset, b.length / 4).slice();
  if (pcm.length < SAMPLE_RATE / 4) throw new Error('Too short: hold the key while you speak');
  return pcm;
}

module.exports = { MODELO, TOTAL, IDIOMAS, SAMPLE_RATE, MIME_PCM, urlArchivo, idiomaWhisper, crearModeloLocal, crearMotor, leerPcm };
