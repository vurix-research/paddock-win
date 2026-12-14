// Utility process for voice "On this computer" (see voz-local.js). It only reads the model folder it is given and never
// goes to the network (allowRemoteModels = false). One message in: { id, carpeta, idioma, pcm: Float32Array 16 kHz mono };
// one message out: { id, texto } or { id, error }.
const path = require('path');

let cargado = null; // { carpeta, asr: Promise<pipeline> }
async function motor(carpeta) {
  if (cargado && cargado.carpeta === carpeta) return cargado.asr;
  const { pipeline, env } = await import('@huggingface/transformers');
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.localModelPath = path.dirname(carpeta) + path.sep;
  const asr = pipeline('automatic-speech-recognition', path.basename(carpeta), { dtype: 'q8' });
  cargado = { carpeta, asr };
  asr.catch(() => { if (cargado && cargado.asr === asr) cargado = null; });
  return asr;
}

let cola = Promise.resolve();
process.parentPort.on('message', (e) => {
  const m = e && e.data;
  if (!m || typeof m.id !== 'number') return;
  cola = cola.then(async () => {
    try {
      if (typeof m.carpeta !== 'string' || !(m.pcm instanceof Float32Array)) throw new Error('Invalid request.');
      const asr = await motor(m.carpeta);
      const r = await asr(m.pcm, { language: String(m.idioma || 'english'), task: 'transcribe', chunk_length_s: m.pcm.length > 30 * 16000 ? 30 : 0 });
      process.parentPort.postMessage({ id: m.id, texto: String(r && r.text || '') });
    } catch (err) {
      process.parentPort.postMessage({ id: m.id, error: String(err && err.message || err) });
    }
  });
});
