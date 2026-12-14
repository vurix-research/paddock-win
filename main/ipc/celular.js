// IPC: phone notice (main/aviso-celular.js). The page asks for a notice and may store or delete the two secrets; it can never read them back.
const AC = require('../aviso-celular');

function registrar(ctx) {
  const { manejar, celular } = ctx;
  manejar('celular:avisar', (aviso) => {
    if (!aviso || typeof aviso !== 'object' || typeof aviso.evento !== 'string') return { ok: false, enviado: false };
    const t = (x, n) => (typeof x === 'string' ? x.slice(0, n) : '');
    return celular.servicio.avisar({ evento: aviso.evento, id: t(String(aviso.id ?? ''), 80), nombre: t(aviso.nombre, 80), proyecto: t(aviso.proyecto, 80), texto: t(aviso.texto, 600) });
  });
  manejar('celular:probar', () => celular.servicio.probar());
  manejar('celular:estado', async () => ({ seguro: await celular.secretos.discord.seguro(), discord: celular.secretos.discord.existe(), telegram: celular.secretos.telegram.existe(), enCola: celular.servicio.enCola() }));
  manejar('celular:secreto-guardar', async (cual, valor) => {
    if (cual === 'discord') { const v = AC.webhookDiscord(valor); if (!v) throw new Error('That is not a Discord webhook URL.'); await celular.secretos.discord.guardar(v); }
    else if (cual === 'telegram') { const v = AC.tokenTelegram(valor); if (!v) throw new Error('That is not a Telegram bot token.'); await celular.secretos.telegram.guardar(v); }
    else throw new Error('Unknown secret.');
    return { ok: true };
  });
  manejar('celular:secreto-borrar', (cual) => { if (cual === 'discord' || cual === 'telegram') celular.secretos[cual].borrar(); return { ok: true }; });
}

module.exports = { registrar };
