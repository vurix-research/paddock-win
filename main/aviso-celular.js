// Phone notice: a message to your phone when an agent needs you, fails or ends, while you are away from Paddock.
// OFF by default. Three channels: ntfy (an HTTP POST, no account), a Discord webhook, a Telegram bot.
// What is secret never goes into ajustes.json or the repo: the Discord webhook URL and the Telegram token live in encrypted files
// (the same store the dictation key uses). The ntfy server and topic are plain settings of the user.
// Everything here is pure except crearAvisoCelular, which takes its clock, its fetch and its stores from outside (tests give fakes).

const CANALES = ['ntfy', 'discord', 'telegram'];
const EVENTOS = ['necesita', 'error', 'listo', 'combustible'];
const DEFECTO = {
  activo: false,                       // nothing leaves the computer until this is turned on
  canal: 'ntfy',
  ntfyServidor: 'https://ntfy.sh', ntfyTema: '',
  telegramChat: '',
  eventos: { necesita: true, error: true, listo: false, combustible: false },
  detalle: false,                      // include what the agent asks (its text leaves the computer)
  soloLejos: true, lejosMin: 2,        // only when you have not touched Paddock for this many minutes
  silencio: { activo: true, desde: '23:00', hasta: '08:00' },   // quiet hours: notices wait and arrive as one summary
};
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const TEMA = /^[A-Za-z0-9_-]{1,64}$/;

// An https URL (http only for this computer or the local network, where a self-hosted ntfy may live). → clean origin + path, or ''.
function urlServidor(u) {
  let x; try { x = new URL(String(u || '').trim()); } catch { return ''; }
  if (x.username || x.password || x.search || x.hash) return '';
  const local = /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[a-z0-9-]+\.(lan|local|home|internal))$/i.test(x.hostname);
  if (x.protocol !== 'https:' && !(x.protocol === 'http:' && local)) return '';
  return (x.origin + x.pathname).replace(/\/+$/, '');
}
const webhookDiscord = (u) => (/^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/webhooks\/\d{5,25}\/[A-Za-z0-9._-]{20,200}$/.test(String(u || '').trim()) ? String(u).trim() : '');
const tokenTelegram = (t) => (/^\d{5,15}:[A-Za-z0-9_-]{30,60}$/.test(String(t || '').trim()) ? String(t).trim() : '');
const chatTelegram = (c) => (/^(-?\d{3,20}|@[A-Za-z][A-Za-z0-9_]{3,40})$/.test(String(c || '').trim()) ? String(c).trim() : '');

function limpiar(o) {
  const a = { ...DEFECTO, eventos: { ...DEFECTO.eventos }, silencio: { ...DEFECTO.silencio } };
  if (!o || typeof o !== 'object') return a;
  if (typeof o.activo === 'boolean') a.activo = o.activo;
  if (CANALES.includes(o.canal)) a.canal = o.canal;
  if (typeof o.ntfyServidor === 'string') a.ntfyServidor = urlServidor(o.ntfyServidor) || DEFECTO.ntfyServidor;
  if (typeof o.ntfyTema === 'string') a.ntfyTema = TEMA.test(o.ntfyTema.trim()) ? o.ntfyTema.trim() : '';
  if (typeof o.telegramChat === 'string') a.telegramChat = chatTelegram(o.telegramChat);
  if (o.eventos && typeof o.eventos === 'object') for (const e of EVENTOS) if (typeof o.eventos[e] === 'boolean') a.eventos[e] = o.eventos[e];
  if (typeof o.detalle === 'boolean') a.detalle = o.detalle;
  if (typeof o.soloLejos === 'boolean') a.soloLejos = o.soloLejos;
  if ([1, 2, 5, 10, 30].includes(Number(o.lejosMin))) a.lejosMin = Number(o.lejosMin);
  if (o.silencio && typeof o.silencio === 'object') {
    if (typeof o.silencio.activo === 'boolean') a.silencio.activo = o.silencio.activo;
    if (HORA.test(o.silencio.desde)) a.silencio.desde = o.silencio.desde;
    if (HORA.test(o.silencio.hasta)) a.silencio.hasta = o.silencio.hasta;
  }
  return a;
}

// ---------- quiet hours ----------
const minutos = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
// Is `fecha` (local time) inside the quiet hours? The range may cross midnight (23:00 → 08:00). Same start and end = never.
function enSilencio(silencio, fecha) {
  if (!silencio || !silencio.activo) return false;
  const d = minutos(silencio.desde), h = minutos(silencio.hasta), n = fecha.getHours() * 60 + fecha.getMinutes();
  if (d === h) return false;
  return d < h ? n >= d && n < h : n >= d || n < h;
}

// ---------- the text ----------
const corto = (t, n) => { const s = String(t ?? '').replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
const TITULOS = {
  necesita: (n) => `${n} needs you`, error: (n) => `${n} failed`, listo: (n) => `${n} finished`, combustible: (n) => `${n} is running out of context`,
  prueba: () => 'Paddock test notice',
};
// aviso: { evento, nombre, proyecto, texto } → { evento, titulo, cuerpo }. The text of the agent only goes when `detalle` is on.
function armarTexto(aviso, { detalle = false } = {}) {
  const evento = aviso && (EVENTOS.includes(aviso.evento) || aviso.evento === 'prueba') ? aviso.evento : 'necesita';
  const nombre = corto(aviso && aviso.nombre, 40) || 'An agent', proyecto = corto(aviso && aviso.proyecto, 40);
  const partes = [];
  if (evento === 'prueba') partes.push('If you can read this, notices to your phone work.');
  else {
    if (proyecto) partes.push(proyecto);
    const t = detalle ? corto(aviso.texto, 240) : '';
    if (t) partes.push(t);
    if (!partes.length) partes.push('Open Paddock to see it.');
  }
  return { evento, titulo: TITULOS[evento](nombre), cuerpo: partes.join(' · ') };
}
// Several notices kept during the quiet hours → one message.
function resumen(cola) {
  const n = cola.length;
  if (n === 1) return { evento: cola[0].evento, titulo: cola[0].titulo, cuerpo: cola[0].cuerpo };
  const lineas = cola.slice(-8).map((x) => `• ${x.titulo}`);
  if (n > 8) lineas.unshift(`… and ${n - 8} earlier`);
  return { evento: cola.some((x) => x.evento === 'necesita') ? 'necesita' : cola.some((x) => x.evento === 'error') ? 'error' : 'listo', titulo: `Paddock: ${n} notices while it was quiet`, cuerpo: lineas.join('\n') };
}

// ---------- the request of each channel ----------
const PRIORIDAD_NTFY = { necesita: 4, error: 4, combustible: 3, listo: 3, prueba: 3 };
const TAGS_NTFY = { necesita: ['raised_hand'], error: ['x'], listo: ['white_check_mark'], combustible: ['fuelpump'], prueba: ['checkered_flag'] };
// → { url, opciones: { method, headers, body } }, or throws an Error whose message can be shown (it never holds the secret).
function armarPedido(canal, destino, texto) {
  const json = (url, cuerpo) => ({ url, opciones: { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) } });
  const d = destino || {};
  if (canal === 'ntfy') {
    const servidor = urlServidor(d.servidor), tema = TEMA.test(String(d.tema || '')) ? d.tema : '';
    if (!servidor) throw new Error('The ntfy server must be an https address.');
    if (!tema) throw new Error('Write a ntfy topic first (letters, numbers, - and _).');
    // ntfy "publish as JSON": POST to the root of the server, the topic goes in the body
    return json(servidor, { topic: tema, title: texto.titulo, message: texto.cuerpo, priority: PRIORIDAD_NTFY[texto.evento] || 3, tags: TAGS_NTFY[texto.evento] || [] });
  }
  if (canal === 'discord') {
    const url = webhookDiscord(d.webhook);
    if (!url) throw new Error('Save a Discord webhook URL first.');
    return json(url, { username: 'Paddock', content: corto(`**${texto.titulo}**`, 300) + (texto.cuerpo ? '\n' + String(texto.cuerpo).slice(0, 1500) : ''), allowed_mentions: { parse: [] } });
  }
  if (canal === 'telegram') {
    const token = tokenTelegram(d.token), chat = chatTelegram(d.chat);
    if (!token) throw new Error('Save the token of your Telegram bot first.');
    if (!chat) throw new Error('Write the Telegram chat id first.');
    return json(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: chat, text: `${texto.titulo}\n${texto.cuerpo}`.slice(0, 3500), disable_web_page_preview: true });
  }
  throw new Error('Unknown channel.');
}

// ---------- should this notice go out? ----------
// → 'enviar' | 'guardar' (quiet hours: it waits) | 'no'. `lejosMs` = time since you last touched Paddock.
function decidir({ ajustes, evento, ahora, lejosMs }) {
  const a = ajustes;
  if (!a || !a.activo || !EVENTOS.includes(evento) || !a.eventos[evento]) return 'no';
  if (a.soloLejos && !(lejosMs >= a.lejosMin * 60000)) return 'no';
  return enSilencio(a.silencio, ahora) ? 'guardar' : 'enviar';
}

const REPETIR_MS = 60000;            // the same agent + event again within a minute is the same notice
const TOPE = { n: 20, ms: 10 * 60000 };   // never more than 20 messages in 10 minutes
const COLA_MAX = 40;

// leerAjustes() → the avisoCelular settings; secretos = { discord: almacén, telegram: almacén } (leer() → text);
// lejosMs() → ms since the last activity in the window; fetchFn(url, opciones) → { ok, status }.
function crearAvisoCelular({ leerAjustes, secretos = {}, fetchFn, ahora = () => new Date(), lejosMs = () => Infinity }) {
  const ultimos = new Map(); let envios = [], cola = [];
  async function destino(a) {
    if (a.canal === 'ntfy') return { servidor: a.ntfyServidor, tema: a.ntfyTema };
    if (a.canal === 'discord') return { webhook: secretos.discord ? await secretos.discord.leer() : '' };
    return { token: secretos.telegram ? await secretos.telegram.leer() : '', chat: a.telegramChat };
  }
  async function mandar(a, texto) {
    let p;
    try { p = armarPedido(a.canal, await destino(a), texto); } catch (e) { return { ok: false, error: e.message }; }
    try {
      const r = await fetchFn(p.url, { ...p.opciones, signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined });
      return r && r.ok ? { ok: true } : { ok: false, error: `The ${a.canal} server answered ${r ? r.status : 'nothing'}.` };
    } catch { return { ok: false, error: `Could not reach ${a.canal}. Check the connection.` }; }   // the error text of fetch may hold the URL: it is not passed on
  }
  // Quiet hours are over: what waited goes out as one message.
  async function vaciar() {
    const a = limpiar(leerAjustes());
    if (!cola.length) return { ok: true, n: 0 };
    if (!a.activo) { cola = []; return { ok: true, n: 0 }; }
    if (enSilencio(a.silencio, ahora())) return { ok: true, n: 0, espera: cola.length };
    const lote = cola; cola = [];
    const r = await mandar(a, resumen(lote));
    return { ...r, n: lote.length };
  }
  async function avisar(aviso) {
    const a = limpiar(leerAjustes()), t = ahora(), ms = t.getTime();
    const evento = aviso && aviso.evento;
    const que = decidir({ ajustes: a, evento, ahora: t, lejosMs: lejosMs() });
    if (que === 'no') { if (cola.length) await vaciar(); return { ok: true, enviado: false, motivo: 'no' }; }
    const clave = `${evento}|${aviso.id ?? aviso.nombre}`;
    if (ms - (ultimos.get(clave) || -Infinity) < REPETIR_MS) return { ok: true, enviado: false, motivo: 'repetido' };
    ultimos.set(clave, ms);
    const texto = armarTexto(aviso, a);
    if (que === 'guardar') { cola.push(texto); if (cola.length > COLA_MAX) cola = cola.slice(-COLA_MAX); return { ok: true, enviado: false, motivo: 'silencio', enCola: cola.length }; }
    if (cola.length) await vaciar();
    envios = envios.filter((x) => ms - x < TOPE.ms);
    if (envios.length >= TOPE.n) return { ok: true, enviado: false, motivo: 'tope' };
    envios.push(ms);
    const r = await mandar(a, texto);
    return { ...r, enviado: !!r.ok };
  }
  // The "Send a test" button: goes now, whatever the quiet hours or the away rule say. It still needs a channel that is set up.
  const probar = async () => mandar(limpiar(leerAjustes()), armarTexto({ evento: 'prueba' }));
  return { avisar, probar, vaciar, enCola: () => cola.length };
}

module.exports = { DEFECTO, CANALES, EVENTOS, limpiar, urlServidor, webhookDiscord, tokenTelegram, chatTelegram, enSilencio, armarTexto, resumen, armarPedido, decidir, crearAvisoCelular, REPETIR_MS, TOPE };
