// Voice dictation, main-process side. Paddock ships no speech engine and talks to no server of its own: the user picks one of
//   - "command": a local command (e.g. whisper.cpp) that receives the audio file path and prints the text on stdout, or
//   - "api": an OpenAI-compatible /audio/transcriptions endpoint with the user's own base URL, key and model, or
//   - "local": Whisper small running inside Paddock (voz-local.js), downloaded only when the person asks for it, or
//   - "off".
// The API key is encrypted with Electron's safeStorage and never leaves the main process (the page can only say "a key is set").
// Pure of Electron: safeStorage and fetch are injected so the tests can fake them.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const MODOS = ['off', 'command', 'api', 'local'];
const MAX_AUDIO = 25 * 1024 * 1024; // OpenAI's own limit for one file
const VOZ_DEFECTO = Object.freeze({ modo: 'off', comando: '', url: 'https://api.openai.com/v1', modelo: 'whisper-1', idioma: 'en' });

const texto = (v, max) => (typeof v === 'string' && v.length <= max && !v.includes('\0') ? v.trim() : null);

// Only https://, or plain http:// to this machine (localhost / 127.0.0.1 / [::1]).
const urlSegura = (u) => /^https:\/\/[^\s/?#@]+/i.test(u) || /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?([/?#]\S*)?$/i.test(u);

function limpiarVoz(o) {
  const v = { ...VOZ_DEFECTO };
  if (!o || typeof o !== 'object') return v;
  if (MODOS.includes(o.modo)) v.modo = o.modo;
  const c = texto(o.comando, 1000); if (c !== null) v.comando = c;
  const u = texto(o.url, 300); if (u !== null && (u === '' || (/^https?:\/\/\S+$/.test(u) && urlSegura(u)))) v.url = u.replace(/\/+$/, '');
  const m = texto(o.modelo, 100); if (m !== null) v.modelo = m;
  if (o.idioma === '' || Object.prototype.hasOwnProperty.call(require('./voz-local').IDIOMAS, o.idioma)) v.idioma = o.idioma;
  return v;
}

const comillas = (s, plataforma = process.platform) => plataforma === 'win32' ? `"${String(s).replace(/"/g, '""')}"` : `'${String(s).replace(/'/g, `'\\''`)}'`;
// "whisper-cli -m model.bin -f {file}" → {file} replaced by the quoted path; without {file} the path goes at the end.
function armarComando(comando, archivo, plataforma = process.platform) {
  const q = comillas(archivo, plataforma);
  return comando.includes('{file}') ? comando.split('{file}').join(q) : `${comando} ${q}`;
}

// → Promise<string> (the text) or rejects with a readable Error.
function transcribirComando(comando, archivo, { env = process.env, cwd = os.tmpdir(), timeoutMs = 120000 } = {}) {
  return new Promise((ok, mal) => {
    if (!comando || !comando.trim()) return mal(new Error('No transcription command is set (Settings › Voice).'));
    let out = '', err = '', fin = false;
    const p = spawn(armarComando(comando, archivo), { shell: true, cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, detached: process.platform !== 'win32' });
    const cerrar = (f, v) => { if (fin) return; fin = true; clearTimeout(r); f(v); };
    const r = setTimeout(() => { try { if (process.platform === 'win32') p.kill(); else process.kill(-p.pid, 'SIGKILL'); } catch {} cerrar(mal, new Error('The transcription command took too long.')); }, timeoutMs);
    p.stdout.on('data', (d) => { if (out.length < 1e6) out += d; });
    p.stderr.on('data', (d) => { if (err.length < 1e5) err += d; });
    p.on('error', (e) => cerrar(mal, new Error(`Could not run the transcription command: ${e.message}`)));
    p.on('close', (code) => {
      if (code !== 0) return cerrar(mal, new Error(`The transcription command failed (exit ${code})${err.trim() ? `: ${err.trim().split('\n').pop().slice(0, 200)}` : '.'}`));
      cerrar(ok, out.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').trim());
    });
  });
}

const urlTranscripcion = (base) => /\/audio\/transcriptions$/.test(base) ? base : `${String(base).replace(/\/+$/, '')}/audio/transcriptions`;

async function transcribirApi({ url, clave, modelo, audio, mime = 'audio/webm', fetchFn = globalThis.fetch, timeoutMs = 120000 }) {
  if (!url) throw new Error('No API URL is set (Settings › Voice).');
  if (!modelo) throw new Error('No model name is set (Settings › Voice).');
  const ext = /ogg/.test(mime) ? 'ogg' : /mp4|m4a/.test(mime) ? 'm4a' : /wav/.test(mime) ? 'wav' : 'webm';
  const form = new FormData();
  form.append('file', new Blob([audio], { type: mime }), `dictation.${ext}`);
  form.append('model', modelo);
  form.append('response_format', 'json');
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
  const tarde = () => Object.assign(new Error('The transcription service took too long.'), { tiempo: true });
  let r, cuerpo;
  try {
    r = await fetchFn(urlTranscripcion(url), { method: 'POST', headers: clave ? { Authorization: `Bearer ${clave}` } : {}, body: form, signal: ctl.signal });
    // The limit covers the body too: a service that sends its headers and then stalls must not hang the dictation forever.
    const expira = new Promise((_, mal) => ctl.signal.addEventListener('abort', () => mal(tarde()), { once: true }));
    cuerpo = await Promise.race([r.text(), expira]);
  } catch (e) {
    if (e && (e.tiempo || e.name === 'AbortError')) throw tarde();
    throw new Error(`Cannot reach the transcription service: ${e && e.cause && e.cause.code || e && e.message || e}`);
  } finally { clearTimeout(t); }
  let j = null; try { j = JSON.parse(cuerpo); } catch {}
  if (!r.ok) {
    const m = j && j.error && (j.error.message || j.error) || cuerpo.slice(0, 160);
    throw new Error(`The transcription service answered ${r.status}${m ? `: ${String(m).slice(0, 200)}` : ''}`);
  }
  if (!j || typeof j.text !== 'string') throw new Error('The transcription service sent an answer without text.');
  return j.text.trim();
}

// The key lives in <dir>/voice-key.bin, encrypted with safeStorage's async API (isAsyncEncryptionAvailable / encryptStringAsync /
// decryptStringAsync). If the system cannot encrypt, it is NOT stored (never plain text).
function crearAlmacenClave({ dir, safeStorage, nombre = 'voice-key.bin' }) {
  const archivo = path.join(dir, nombre);
  const seguro = async () => { try { return !!safeStorage && (await safeStorage.isAsyncEncryptionAvailable()) === true; } catch { return false; } };
  return {
    seguro,
    existe: () => fs.existsSync(archivo),
    async guardar(clave) {
      if (typeof clave !== 'string' || !clave.trim() || clave.length > 500 || /[\0\r\n]/.test(clave)) throw new Error('That API key is not valid.');
      if (!(await seguro())) throw new Error('This system has no secure storage for keys (keychain / libsecret), so the key was not saved.');
      const cifrada = await safeStorage.encryptStringAsync(clave.trim());
      fs.mkdirSync(dir, { recursive: true });
      const tmp = archivo + '.tmp-' + process.pid;
      fs.writeFileSync(tmp, cifrada, { mode: 0o600 });
      fs.renameSync(tmp, archivo);
    },
    async leer() {
      if (!fs.existsSync(archivo) || !(await seguro())) return '';
      try { const r = await safeStorage.decryptStringAsync(fs.readFileSync(archivo)); return typeof r === 'string' ? r : (r && r.result) || ''; } catch { return ''; }
    },
    borrar() { try { fs.unlinkSync(archivo); } catch {} },
  };
}

// leerVoz() → current voice settings. transcribir(bytes, mime) → { ok: true, texto } | { ok: false, error }.
// local = { modelo, motor, locale } (voz-local.js); without it the "local" mode answers that it is not available.
function crearVoz({ dir, safeStorage, leerVoz, fetchFn, tmp = os.tmpdir(), env, local = null }) {
  const clave = crearAlmacenClave({ dir, safeStorage });
  async function transcribir(bytes, mime) {
    try {
      const v = limpiarVoz(leerVoz());
      if (v.modo === 'off') return { ok: false, error: 'Voice is off. Turn it on in Settings › Voice.' };
      if (v.modo === 'local') {
        const VL = require('./voz-local');
        // An older install without the `.ok` markers is hashed once here (a second or two) instead of failing.
        if (!local || !(local.modelo.instalado() || (local.modelo.verificar && await local.modelo.verificar()))) return { ok: false, error: 'The voice model is not downloaded yet (Settings › Voice).' };
        if (!String(mime || '').startsWith('audio/x-pcm-f32')) return { ok: false, error: 'The recording could not be read.' };
        const t = await local.motor.transcribir(VL.leerPcm(bytes), VL.idiomaWhisper(v.idioma, typeof local.locale === 'function' ? local.locale() : local.locale));
        return t ? { ok: true, texto: t } : { ok: false, error: 'Nothing was recognised. Try again, a bit closer to the microphone.' };
      }
      const audio = Buffer.from(bytes);
      if (!audio.length) return { ok: false, error: 'The recording is empty.' };
      if (audio.length > MAX_AUDIO) return { ok: false, error: 'The recording is too long.' };
      let t;
      if (v.modo === 'api') t = await transcribirApi({ url: v.url, clave: await clave.leer(), modelo: v.modelo, audio, mime: String(mime || ''), fetchFn });
      else {
        const carpeta = fs.mkdtempSync(path.join(tmp, 'paddock-voice-'));
        const ext = /ogg/.test(mime) ? '.ogg' : /mp4/.test(mime) ? '.m4a' : /wav/.test(mime) ? '.wav' : '.webm';
        const archivo = path.join(carpeta, 'dictation' + ext);
        try { fs.writeFileSync(archivo, audio); t = await transcribirComando(v.comando, archivo, { env: typeof env === 'function' ? env() : env, cwd: carpeta }); }
        finally { try { fs.rmSync(carpeta, { recursive: true, force: true }); } catch {} }
      }
      return t ? { ok: true, texto: t } : { ok: false, error: 'Nothing was recognised. Try again, a bit closer to the microphone.' };
    } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
  }
  return { transcribir, clave };
}

module.exports = { urlSegura, VOZ_DEFECTO, MODOS, MAX_AUDIO, limpiarVoz, armarComando, transcribirComando, transcribirApi, urlTranscripcion, crearAlmacenClave, crearVoz };
