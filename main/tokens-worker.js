// Worker thread: reads the transcripts away from the main process so a huge file never freezes the app.
const { parentPort, workerData } = require('worker_threads');
const { escanear } = require('./tokens');

escanear(workerData).then((r) => parentPort.postMessage({ ok: true, ...r }), (e) => parentPort.postMessage({ ok: false, error: String(e && e.message || e) }));
