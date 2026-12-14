// Dictation: hold Space (outside a terminal and outside any text field) or hold the microphone button of the order bar.
// The page records with MediaRecorder; the main process transcribes (local command or the user's own API) and the text
// lands in the order bar WITHOUT being sent: Enter is always the user's.
import { S } from './strings.js';
import { HOLD_MS, MIN_GRABACION_MS, MAX_GRABACION_MS, elegirMime, esperaDictado, mensajeMicrofono } from './voz-core.js';

// Recording (webm/ogg/mp4) → Float32Array, 16 kHz, mono (channels averaged).
async function aPcm16k(bytes) {
  const c = new AudioContext({ sampleRate: 16000 });
  try {
    const b = await c.decodeAudioData(bytes.slice(0));
    const out = new Float32Array(b.length);
    for (let ch = 0; ch < b.numberOfChannels; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < d.length; i++) out[i] += d[i] / b.numberOfChannels; }
    return out;
  } finally { c.close().catch(() => {}); }
}

export function crearVoz({ barra, ajustes, avisar, abrirAjustes }) {
  let fase = 'quieta';          // quieta | pidiendo | grabando | transcribiendo
  let rec = null, flujo = null, trozos = [], t0 = 0, mime = '';
  let ctx = null, analizador = null, raf = 0, tope = 0, holdReloj = 0, soltado = false, origenTecla = false;
  // Where the text goes: null = the order bar; or a card's line { boton, campo, placeholder, alTexto }.
  let destino = null;
  const { pildora, onda, boton } = barra.vozUi;

  const barras = [...onda.children];
  function pintarOnda() {
    const d = new Uint8Array(analizador.fftSize);
    analizador.getByteTimeDomainData(d);
    let pico = 0; for (const v of d) pico = Math.max(pico, Math.abs(v - 128));
    const nivel = Math.min(1, pico / 70);
    barras.forEach((b, i) => { const f = 0.35 + 0.65 * Math.abs(Math.sin(performance.now() / 160 + i * 0.9)); b.style.transform = `scaleY(${(0.2 + (0.12 + nivel) * f * 0.8).toFixed(3)})`; });
    raf = requestAnimationFrame(pintarOnda);
  }
  function ponerFase(f) {
    fase = f;
    if (destino) {
      destino.boton.classList.toggle('grabando', f === 'grabando');
      destino.boton.classList.toggle('transcribiendo', f === 'transcribiendo');
      destino.boton.setAttribute('aria-pressed', String(f === 'grabando'));
      destino.campo.placeholder = f === 'grabando' ? S.voz.grabando : f === 'transcribiendo' ? S.voz.transcribiendo : destino.placeholder;
      if (f === 'quieta') destino = null;
      return;
    }
    pildora.classList.toggle('grabando', f === 'grabando');
    pildora.classList.toggle('transcribiendo', f === 'transcribiendo');
    boton.setAttribute('aria-pressed', String(f === 'grabando'));
    barra.campo.placeholder = f === 'grabando' ? S.voz.grabando : f === 'transcribiendo' ? S.voz.transcribiendo : S.orden.placeholder;
  }
  function soltarRecursos() {
    cancelAnimationFrame(raf); clearTimeout(tope);
    if (flujo) for (const p of flujo.getTracks()) p.stop();
    if (ctx) ctx.close().catch(() => {});
    flujo = null; ctx = null; analizador = null; rec = null;
    for (const b of barras) b.style.transform = '';
  }

  async function empezar() {
    if (fase !== 'quieta') return;
    // Not set up (off, an API with no key, an empty command): a short notice and the Voice tab opens by itself.
    const v = ajustes().voz || {};
    soltado = false; ponerFase('pidiendo');
    let falta = !v.modo || v.modo === 'off' || (v.modo === 'command' && !String(v.comando || '').trim());
    if (!falta && v.modo === 'api') { try { falta = !(await window.paddock.voz.clave()).hay; } catch {} }
    if (!falta && v.modo === 'local') { try { falta = !(await window.paddock.voz.local.estado()).instalado; } catch { falta = true; } }
    if (falta) { ponerFase('quieta'); avisar(S.voz.apagada, '', 6000, { texto: S.voz.abrirAjustes, fn: abrirAjustes }); abrirAjustes(); return; }
    try {
      flujo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) { ponerFase('quieta'); avisar(mensajeMicrofono(e, S.voz), 'mal', 6000); return; }
    if (soltado) { soltarRecursos(); ponerFase('quieta'); return; }   // released before the microphone was ready
    mime = elegirMime((m) => MediaRecorder.isTypeSupported(m));
    try { rec = new MediaRecorder(flujo, mime ? { mimeType: mime } : undefined); } catch { soltarRecursos(); ponerFase('quieta'); avisar(S.voz.errorMicrofono, 'mal', 6000); return; }
    mime = rec.mimeType || mime || 'audio/webm';
    trozos = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) trozos.push(e.data); };
    try {
      ctx = new AudioContext(); analizador = ctx.createAnalyser(); analizador.fftSize = 512;
      ctx.createMediaStreamSource(flujo).connect(analizador); pintarOnda();
    } catch {}
    rec.start(200); t0 = performance.now(); ponerFase('grabando');
    tope = setTimeout(() => parar(), MAX_GRABACION_MS);
  }

  async function parar() {
    soltado = true;
    if (fase !== 'grabando' || !rec) return;
    const d = destino;
    const r = rec, dur = performance.now() - t0;
    await new Promise((ok) => { r.onstop = ok; try { r.stop(); } catch { ok(); } });
    soltarRecursos();
    if (dur < MIN_GRABACION_MS || !trozos.length) { ponerFase('quieta'); avisar(S.voz.muyCorta, 'mal'); return; }
    ponerFase('transcribiendo');
    let res;
    try {
      const bytes = await new Blob(trozos, { type: mime }).arrayBuffer();
      // "On this computer": the page decodes the recording to 16 kHz mono samples, which is what the model reads.
      if ((ajustes().voz || {}).modo === 'local') { const pcm = await aPcm16k(bytes); res = await window.paddock.voz.transcribir(pcm.buffer, 'audio/x-pcm-f32;rate=16000'); }
      else res = await window.paddock.voz.transcribir(bytes, mime);
    } catch (e) { res = { ok: false, error: S.voz.error }; }
    ponerFase('quieta');
    if (!res || !res.ok) { avisar(res && res.error ? res.error : S.voz.error, 'mal', 7000); return; }
    if (d) d.alTexto(res.texto); else barra.ponerTexto(res.texto);
    if (!d) avisar(S.voz.listo, '', 3200);
  }

  // ---- hold Space ----
  const describir = (el) => ({
    editable: !!(el && (el.isContentEditable || el.closest('input, textarea, select'))),
    enXterm: !!(el && el.closest('.xterm')),
    enDialogo: !!(el && el.closest('.velo-dialogo, .dialogo')),
    interactivo: !!(el && el.closest('button, a, summary, [role=button], [role=switch], [role=option]')),
  });
  addEventListener('keydown', (e) => {
    const modo = ajustes().voz && ajustes().voz.modo;
    if (!modo || modo === 'off' || e.defaultPrevented) return;
    if (document.querySelector('.velo-dialogo')) return;
    if (!esperaDictado({ code: e.code, repeat: e.repeat, ctrl: e.ctrlKey, alt: e.altKey, meta: e.metaKey, shift: e.shiftKey }, describir(document.activeElement))) {
      if (e.code === 'Space' && origenTecla) e.preventDefault(); // key repeat while dictating
      return;
    }
    e.preventDefault();
    origenTecla = true; soltado = false;
    clearTimeout(holdReloj); holdReloj = setTimeout(() => { holdReloj = 0; empezar(); }, HOLD_MS);
  });
  addEventListener('keyup', (e) => {
    if (e.code !== 'Space' || !origenTecla) return;
    origenTecla = false;
    if (holdReloj) { clearTimeout(holdReloj); holdReloj = 0; return; } // a tap: nothing happens
    parar();
  });
  addEventListener('blur', () => { origenTecla = false; clearTimeout(holdReloj); holdReloj = 0; if (fase === 'grabando') parar(); });

  // ---- microphone button: hold with the pointer; Enter / Space on the focused button toggles (keyboard users)
  boton.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; e.preventDefault(); try { boton.setPointerCapture(e.pointerId); } catch {} empezar(); });
  boton.addEventListener('pointerup', () => { parar(); boton.blur(); });
  boton.addEventListener('pointercancel', () => parar());
  boton.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault(); e.stopPropagation();
    if (e.repeat) return;
    if (fase === 'grabando') parar(); else empezar();
  });

  // Dictate into a card's line (its microphone button): same recording, the text lands in that line.
  function dictarEn(d) {
    if (fase !== 'quieta' || !d) return;
    destino = d; soltado = false;
    empezar();
  }

  return { empezar, parar, dictarEn, get fase() { return fase; } };
}
