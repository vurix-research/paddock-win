// Radio (pure): one list with everything the agents ask or wait for, and what each answer sends. No DOM here.
// A request comes from a Paddock console in "needs you" (the hook message) or from an outside Claude session (its pending permission
// or question, read from the transcript). The answer goes to the same terminal, by the same road the cards already use.

const ESC = '\x1b';
// Agents whose prompts we know: Esc cancels the pending request and leaves them ready for a new message.
const CON_ESC = /^claude/i;
const esPermiso = (t) => /permi|allow|approve|trust|proceed/i.test(String(t || ''));

// consolas: [{ id, nombre, color, proyecto, cwd, agente:{id,nombre}, estado, mensaje, desde, vivo, lineas }]
// externas: [{ id, nombre, color, proyecto, estado, desde, fin, puedeOrdenes, tipo, pedido:{tipo,texto,detalle,espera,preguntas} }]
export function pedidos({ consolas = [], externas = [] } = {}) {
  const r = [];
  for (const c of consolas) {
    if (c.estado !== 'necesita' || c.vivo === false) continue;
    const texto = String(c.mensaje || '').trim();
    r.push({ clave: 'c' + c.id, origen: 'consola', id: c.id, nombre: c.nombre, color: c.color || '', proyecto: c.proyecto || '', agente: (c.agente && c.agente.nombre) || '',
      tipo: !texto || esPermiso(texto) ? 'permiso' : 'pregunta', texto, detalle: '', lineas: c.lineas || [], opciones: [], desde: c.desde || 0, puede: true,
      conEsc: CON_ESC.test((c.agente && c.agente.id) || '') });
  }
  for (const x of externas) {
    if (x.estado !== 'necesita' || x.fin || x.tipo) continue;
    const p = x.pedido || null, q = p && p.tipo === 'pregunta' ? (p.preguntas || []) : [];
    const una = q.length === 1 && q[0].opciones && q[0].opciones.length && q[0].opciones.length <= 9 ? q[0].opciones : [];
    r.push({ clave: 'x' + x.id, origen: 'externa', id: x.id, nombre: x.nombre, color: x.color || '', proyecto: x.proyecto || '', agente: 'Claude Code',
      tipo: p && p.tipo === 'pregunta' ? 'pregunta' : 'permiso',
      texto: p ? (p.tipo === 'pregunta' ? ((q[0] || {}).pregunta || '') : (p.texto || '')) : '',
      detalle: p && p.tipo !== 'pregunta' ? [p.detalle, p.espera].filter((d) => d && d !== p.texto).join('\n') : '',
      lineas: [], opciones: una.map((o, i) => ({ tecla: String(i + 1), texto: o.label || '', nota: o.descripcion || '' })), masPreguntas: Math.max(0, q.length - 1),
      desde: x.desde || 0, puede: !!x.puedeOrdenes, conEsc: true });
  }
  // the one waiting longest goes first; ties keep a stable order
  return r.sort((a, b) => (a.desde || Infinity) - (b.desde || Infinity) || a.clave.localeCompare(b.clave));
}

// What an answer sends. → null (cannot be answered from here) or a list of steps { tipo: 'tecla' | 'texto', dato }.
//   si    = approve: "1" (the first option of a permission prompt).         Only for a permission.
//   no    = reject: Esc.                                                    Only for a permission.
//   opcion = one option of a question, by its number.
//   texto = a written answer. With a known agent the pending request is cancelled first (Esc) and the text goes as a new message:
//           typing into a permission prompt and pressing Enter would accept the highlighted option instead.
export function respuesta(item, accion, valor = '') {
  if (!item || !item.puede) return null;
  if (accion === 'si') return item.tipo === 'permiso' ? [{ tipo: 'tecla', dato: '1' }] : null;
  if (accion === 'no') return item.tipo === 'permiso' ? [{ tipo: 'tecla', dato: ESC }] : null;
  if (accion === 'opcion') { const o = (item.opciones || []).find((x) => x.tecla === String(valor)); return o ? [{ tipo: 'tecla', dato: o.tecla }] : null; }
  if (accion === 'texto') {
    const t = String(valor || '').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').trim();
    if (!t) return null;
    return item.conEsc ? [{ tipo: 'tecla', dato: ESC }, { tipo: 'texto', dato: t }] : [{ tipo: 'texto', dato: t }];
  }
  return null;
}

// Which key does what in the tray, for the request in view. → { accion, valor? } | null
export function teclaRadio(item, tecla) {
  const k = String(tecla || '').toLowerCase();
  if (k === 'j' || k === 'arrowdown') return { accion: 'bajar' };
  if (k === 'k' || k === 'arrowup') return { accion: 'subir' };
  if (k === 'escape') return { accion: 'cerrar' };
  if (!item) return null;
  if (k === 'enter') return { accion: 'abrir' };
  if (k === 'r') return item.puede ? { accion: 'escribir' } : null;
  if (k === 's' || k === 'y') return item.tipo === 'permiso' && item.puede ? { accion: 'si' } : null;
  if (k === 'n') return item.tipo === 'permiso' && item.puede ? { accion: 'no' } : null;
  if (/^[1-9]$/.test(k)) return item.puede && (item.opciones || []).some((o) => o.tecla === k) ? { accion: 'opcion', valor: k } : null;
  return null;
}

// A request already answered stays "sent" (keys do nothing on it) until it changes or leaves; a new request from the same agent is a new one.
export const firma = (i) => `${i.clave}|${i.desde}|${i.tipo}|${i.texto}|${i.detalle}`;
export const ESPERA_ENVIADO_MS = 6000;
export function crearEnviados(ahora = () => Date.now()) {
  const m = new Map();
  return {
    marcar: (i) => { m.set(i.clave, { f: firma(i), t: ahora() }); },
    enviado: (i) => { const e = m.get(i.clave); if (!e) return false; if (e.f !== firma(i) || ahora() - e.t > ESPERA_ENVIADO_MS) { m.delete(i.clave); return false; } return true; },
    limpiar: (claves) => { for (const k of [...m.keys()]) if (!claves.has(k)) m.delete(k); },
  };
}
