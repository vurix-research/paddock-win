// Claude Code hook events → console state. Pure functions (tested with node --test).
// States: 'trabajando' | 'necesita' | 'listo' | 'error' | 'detenida'. null = the event does not change the state.
const ID_SESION = /^[A-Za-z0-9_-]{1,100}$/;

const EVENTOS_ESTADO = Object.freeze({
  UserPromptSubmit: 'trabajando',
  PreToolUse: 'trabajando',
  PostToolUse: 'trabajando',   // once a permission is approved the tool runs: leaves "Te necesita"
  Notification: 'necesita',
  Stop: 'listo',
  StopFailure: 'listo',      // turn ended on an API error (no Stop arrives): back to Ready
  Interrupt: 'listo',        // the turn was interrupted (Esc): no Stop arrives
  SessionStart: 'listo',
  SessionEnd: null,
});

// payload = the JSON Claude Code sends to the hook on stdin.
function leerEvento(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const evento = typeof payload.hook_event_name === 'string' ? payload.hook_event_name : '';
  if (!Object.prototype.hasOwnProperty.call(EVENTOS_ESTADO, evento)) return null;
  let estado = EVENTOS_ESTADO[evento];
  const tipo = typeof payload.notification_type === 'string' ? payload.notification_type : '';
  let mensaje = '';
  if (evento === 'Notification') {
    mensaje = typeof payload.message === 'string' ? payload.message.replace(/\s+/g, ' ').trim().slice(0, 300) : '';
    // Notices that ask for nothing: "sigo esperando tu próximo mensaje" (still waiting for your message) = Listo; a successful login changes nothing.
    if (tipo === 'idle_prompt') estado = 'listo';
    else if (tipo === 'auth_success') estado = null;
  }
  // SessionStart also fires after /compact (the turn may still be running): only startup/resume/clear/fork mean Ready.
  if (evento === 'SessionStart' && payload.source !== undefined && !['startup', 'resume', 'clear', 'fork'].includes(payload.source)) estado = null;
  const sessionId = typeof payload.session_id === 'string' && ID_SESION.test(payload.session_id) ? payload.session_id : null;
  return { evento, estado, mensaje, sessionId };
}

// What hook.js sends over the socket: one JSON line { c: console id, p: payload }.
function leerLinea(linea) {
  let m;
  try { m = JSON.parse(linea); } catch { return null; }
  if (!m || typeof m !== 'object') return null;
  const consola = Number(m.c);
  if (!Number.isInteger(consola) || consola < 1 || consola > 1e9) return null;
  const e = leerEvento(m.p);
  return e ? { consola, ...e } : null;
}

module.exports = { EVENTOS_ESTADO, leerEvento, leerLinea, ID_SESION };
