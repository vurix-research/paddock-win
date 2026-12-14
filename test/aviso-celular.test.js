// Phone notice: off by default, the format of each channel (ntfy first), quiet hours, the away rule, and no secret in the settings.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const AC = require('../main/aviso-celular');
const A = require('../main/ajustes');

const d = (h, m = 0) => new Date(2026, 11, 14, h, m, 0);
const encendido = (mas = {}) => AC.limpiar({ activo: true, ntfyTema: 'paddock-abc123', ...mas });

test('everything is OFF by default, and the settings never hold a secret', () => {
  const a = AC.limpiar(null);
  assert.equal(a.activo, false); assert.equal(a.canal, 'ntfy'); assert.equal(a.ntfyTema, ''); assert.equal(a.detalle, false);
  assert.deepEqual(a.silencio, { activo: true, desde: '23:00', hasta: '08:00' });
  assert.deepEqual(a.eventos, { necesita: true, error: true, listo: false, combustible: false });
  assert.equal(A.DEFECTO.avisoCelular.activo, false);
  // a token or a webhook sent as a setting is dropped: only the known keys survive
  const sucio = AC.limpiar({ activo: true, canal: 'discord', webhook: 'https://discord.com/api/webhooks/123456/abcdefghijklmnopqrstuvwxyz', token: '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi', discord: 'x' });
  assert.deepEqual(Object.keys(sucio).sort(), Object.keys(AC.DEFECTO).sort());
  assert.ok(!JSON.stringify(sucio).includes('webhooks') && !JSON.stringify(sucio).includes('ABCDEFG'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-cel-'));
  const g = A.guardarAjustes(dir, { avisoCelular: { activo: true, ntfyTema: 'mi-tema', token: '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi' } });
  assert.equal(g.avisoCelular.activo, true); assert.equal(g.avisoCelular.ntfyTema, 'mi-tema');
  assert.ok(!fs.readFileSync(path.join(dir, 'ajustes.json'), 'utf8').includes('ABCDEFG'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('limpiar: bad values fall back (server must be https, topic has no spaces, hours are HH:MM)', () => {
  const a = AC.limpiar({ canal: 'sms', ntfyServidor: 'http://evil.example.com', ntfyTema: 'has spaces', lejosMin: 3, silencio: { desde: '25:00', hasta: '7:00', activo: false }, eventos: { listo: true, otro: true } });
  assert.equal(a.canal, 'ntfy'); assert.equal(a.ntfyServidor, 'https://ntfy.sh'); assert.equal(a.ntfyTema, ''); assert.equal(a.lejosMin, 2);
  assert.deepEqual(a.silencio, { activo: false, desde: '23:00', hasta: '08:00' });
  assert.deepEqual(a.eventos, { necesita: true, error: true, listo: true, combustible: false });
  assert.equal(AC.urlServidor('https://ntfy.example.com/'), 'https://ntfy.example.com');
  assert.equal(AC.urlServidor('http://192.168.1.20:8080'), 'http://192.168.1.20:8080');
  assert.equal(AC.urlServidor('https://user:pw@ntfy.example.com'), ''); assert.equal(AC.urlServidor('file:///etc/passwd'), '');
});

test('ntfy format: POST to the root of the server, JSON with topic, title, message, priority and tags', () => {
  const texto = AC.armarTexto({ evento: 'necesita', nombre: 'Kira', proyecto: 'web', texto: 'Claude needs your permission to use Bash' }, { detalle: true });
  assert.deepEqual(texto, { evento: 'necesita', titulo: 'Kira needs you', cuerpo: 'web · Claude needs your permission to use Bash' });
  const p = AC.armarPedido('ntfy', { servidor: 'https://ntfy.sh', tema: 'paddock-abc123' }, texto);
  assert.equal(p.url, 'https://ntfy.sh');
  assert.equal(p.opciones.method, 'POST'); assert.equal(p.opciones.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(p.opciones.body), { topic: 'paddock-abc123', title: 'Kira needs you', message: 'web · Claude needs your permission to use Bash', priority: 4, tags: ['raised_hand'] });
  const fin = JSON.parse(AC.armarPedido('ntfy', { servidor: 'https://ntfy.sh', tema: 't' }, AC.armarTexto({ evento: 'listo', nombre: 'Vex' })).opciones.body);
  assert.equal(fin.priority, 3); assert.deepEqual(fin.tags, ['white_check_mark']); assert.equal(fin.title, 'Vex finished'); assert.equal(fin.message, 'Open Paddock to see it.');
  assert.throws(() => AC.armarPedido('ntfy', { servidor: 'https://ntfy.sh', tema: '' }, texto), /topic/);
  assert.throws(() => AC.armarPedido('ntfy', { servidor: 'ftp://x', tema: 't' }, texto), /https/);
});

test('the text: what the agent asks only leaves with "detalle"; control characters and long texts are cut', () => {
  const a = { evento: 'error', nombre: 'Nox\x1b[31m', proyecto: 'api', texto: 'secret detail' };
  assert.deepEqual(AC.armarTexto(a), { evento: 'error', titulo: 'Nox [31m failed', cuerpo: 'api' });
  assert.equal(AC.armarTexto(a, { detalle: true }).cuerpo, 'api · secret detail');
  assert.equal(AC.armarTexto({ evento: 'necesita', nombre: 'K', texto: 'x'.repeat(900) }, { detalle: true }).cuerpo.length, 240);
  assert.equal(AC.armarTexto({ evento: 'combustible', nombre: 'Kira' }).titulo, 'Kira is running out of context');
  assert.equal(AC.armarTexto({ evento: 'raro' }).titulo, 'An agent needs you');
});

test('Discord and Telegram: by webhook / bot token, with no mentions and a validated address', () => {
  const texto = AC.armarTexto({ evento: 'error', nombre: 'Kira', proyecto: 'web' });
  const dc = AC.armarPedido('discord', { webhook: 'https://discord.com/api/webhooks/123456789/abcdefghijklmnopqrstuvwxyz012345' }, texto);
  assert.equal(dc.url, 'https://discord.com/api/webhooks/123456789/abcdefghijklmnopqrstuvwxyz012345');
  assert.deepEqual(JSON.parse(dc.opciones.body), { username: 'Paddock', content: '**Kira failed**\nweb', allowed_mentions: { parse: [] } });
  assert.throws(() => AC.armarPedido('discord', { webhook: 'https://example.com/api/webhooks/1/x' }, texto), /webhook/);
  const tg = AC.armarPedido('telegram', { token: '123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi', chat: '-100123456' }, texto);
  assert.equal(tg.url, 'https://api.telegram.org/bot123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi/sendMessage');
  assert.deepEqual(JSON.parse(tg.opciones.body), { chat_id: '-100123456', text: 'Kira failed\nweb', disable_web_page_preview: true });
  assert.throws(() => AC.armarPedido('telegram', { token: 'nope', chat: '1234' }, texto), /token/);
  assert.throws(() => AC.armarPedido('telegram', { token: '123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi', chat: '' }, texto), /chat/);
});

test('quiet hours: 23:00 → 08:00 crosses midnight; a same-day range works too', () => {
  const s = { activo: true, desde: '23:00', hasta: '08:00' };
  assert.equal(AC.enSilencio(s, d(23, 0)), true); assert.equal(AC.enSilencio(s, d(3)), true); assert.equal(AC.enSilencio(s, d(7, 59)), true);
  assert.equal(AC.enSilencio(s, d(8, 0)), false); assert.equal(AC.enSilencio(s, d(22, 59)), false); assert.equal(AC.enSilencio(s, d(14)), false);
  assert.equal(AC.enSilencio({ ...s, activo: false }, d(3)), false);
  assert.equal(AC.enSilencio({ activo: true, desde: '13:00', hasta: '15:00' }, d(14)), true);
  assert.equal(AC.enSilencio({ activo: true, desde: '13:00', hasta: '15:00' }, d(16)), false);
  assert.equal(AC.enSilencio({ activo: true, desde: '09:00', hasta: '09:00' }, d(9)), false);
});

test('decidir: off = never; only the chosen events; only when away; quiet hours keep it', () => {
  const min = 60000;
  assert.equal(AC.decidir({ ajustes: AC.limpiar(null), evento: 'necesita', ahora: d(14), lejosMs: 99 * min }), 'no');
  const a = encendido();
  assert.equal(AC.decidir({ ajustes: a, evento: 'necesita', ahora: d(14), lejosMs: 5 * min }), 'enviar');
  assert.equal(AC.decidir({ ajustes: a, evento: 'necesita', ahora: d(14), lejosMs: 1 * min }), 'no');           // you are here
  assert.equal(AC.decidir({ ajustes: a, evento: 'listo', ahora: d(14), lejosMs: 5 * min }), 'no');              // not chosen
  assert.equal(AC.decidir({ ajustes: a, evento: 'otro', ahora: d(14), lejosMs: 5 * min }), 'no');
  assert.equal(AC.decidir({ ajustes: a, evento: 'error', ahora: d(2), lejosMs: 5 * min }), 'guardar');
  assert.equal(AC.decidir({ ajustes: encendido({ soloLejos: false }), evento: 'error', ahora: d(14), lejosMs: 0 }), 'enviar');
});

function servicio({ ajustes, hora = d(14), lejos = 10 * 60000, falla = false } = {}) {
  const pedidos = []; const reloj = { t: hora };
  const s = AC.crearAvisoCelular({ leerAjustes: () => ajustes, ahora: () => reloj.t, lejosMs: () => lejos,
    secretos: { discord: { leer: async () => 'https://discord.com/api/webhooks/123456789/abcdefghijklmnopqrstuvwxyz012345' }, telegram: { leer: async () => '' } },
    fetchFn: async (url, o) => { if (falla) throw new Error('boom https://secret'); pedidos.push({ url, cuerpo: JSON.parse(o.body) }); return { ok: true, status: 200 }; } });
  return { s, pedidos, reloj };
}

test('service: off sends nothing; on sends one POST; the same notice within a minute is not repeated', async () => {
  const off = servicio({ ajustes: { activo: false, ntfyTema: 't' } });
  assert.equal((await off.s.avisar({ evento: 'necesita', nombre: 'Kira' })).enviado, false); assert.equal(off.pedidos.length, 0);
  const { s, pedidos, reloj } = servicio({ ajustes: encendido() });
  assert.deepEqual(await s.avisar({ evento: 'necesita', id: 'c1', nombre: 'Kira', proyecto: 'web', texto: 'hidden' }), { ok: true, enviado: true });
  assert.equal(pedidos.length, 1); assert.equal(pedidos[0].url, 'https://ntfy.sh'); assert.equal(pedidos[0].cuerpo.topic, 'paddock-abc123'); assert.equal(pedidos[0].cuerpo.message, 'web');
  assert.equal((await s.avisar({ evento: 'necesita', id: 'c1', nombre: 'Kira' })).motivo, 'repetido');
  reloj.t = new Date(reloj.t.getTime() + AC.REPETIR_MS + 1);
  assert.equal((await s.avisar({ evento: 'necesita', id: 'c1', nombre: 'Kira' })).enviado, true);
  assert.equal(pedidos.length, 2);
});

test('service: quiet hours keep the notices and send ONE summary when they end; a failure never leaks the address', async () => {
  const { s, pedidos, reloj } = servicio({ ajustes: encendido(), hora: d(2) });
  assert.equal((await s.avisar({ evento: 'necesita', id: 1, nombre: 'Kira' })).motivo, 'silencio');
  assert.equal((await s.avisar({ evento: 'error', id: 2, nombre: 'Vex' })).enCola, 2);
  assert.equal(pedidos.length, 0); assert.equal((await s.vaciar()).espera, 2);
  reloj.t = d(8, 1);
  assert.deepEqual(await s.vaciar(), { ok: true, n: 2 });
  assert.equal(pedidos.length, 1); assert.equal(pedidos[0].cuerpo.title, 'Paddock: 2 notices while it was quiet'); assert.equal(pedidos[0].cuerpo.message, '• Kira needs you\n• Vex failed');
  assert.equal(s.enCola(), 0);
  const mal = servicio({ ajustes: encendido(), falla: true });
  const r = await mal.s.avisar({ evento: 'error', nombre: 'Kira' });
  assert.equal(r.ok, false); assert.ok(!/secret|https/.test(r.error));
  // no topic yet: it says what is missing instead of calling anything
  const sinTema = servicio({ ajustes: { activo: true } });
  assert.match((await sinTema.s.probar()).error, /topic/); assert.equal(sinTema.pedidos.length, 0);
});

test('service: the test button goes out even in quiet hours; Discord takes its address from the encrypted store', async () => {
  const { s, pedidos } = servicio({ ajustes: encendido({ canal: 'discord' }), hora: d(3), lejos: 0 });
  assert.deepEqual(await s.probar(), { ok: true });
  assert.match(pedidos[0].url, /^https:\/\/discord\.com\/api\/webhooks\//); assert.match(pedidos[0].cuerpo.content, /Paddock test notice/);
});

test('never more than 20 messages in 10 minutes', async () => {
  const { s, pedidos } = servicio({ ajustes: encendido() });
  for (let i = 0; i < 25; i++) await s.avisar({ evento: 'necesita', id: i, nombre: 'A' + i });
  assert.equal(pedidos.length, AC.TOPE.n);
});
