// Loops engine (no DOM, no timers of its own: the page calls tick() every second; the tests drive a fake clock).
// A loop repeats an instruction on one console. Triggers: every N minutes, when the console becomes Ready (idle),
// or when its output matches a text / regex. A round cap is mandatory (default 5, max 50). Optional goal: a shell
// command run after each round; exit code 0 ends the loop ("Goal met"). Alert when it sends too many orders per hour.
export const TOPE_DEFECTO = 5;
export const TOPE_MAX = 50;
export const MAX_HORA_DEFECTO = 20;
export const MINUTOS_MAX = 1440;
const HORA_MS = 3600000;

// Strips ANSI escape sequences from raw terminal output.
export function limpiarAnsi(s) {
  return String(s ?? '').replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '').replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').replace(/\x1b[()][A-Za-z0-9]/g, '').replace(/\x1b[@-Z\\-_=>]/g, '').replace(/\r/g, '');
}

const entero = (v) => { const n = Number(v); return Number.isFinite(n) && Math.floor(n) === n ? n : NaN; };

// Case-insensitive unless the pattern itself has a capital letter.
function crearRegex(d) {
  const patron = String(d.patron ?? '');
  const flags = /[A-Z]/.test(patron) ? '' : 'i';
  return new RegExp(d.regex ? patron : patron.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
}

// raw = what the dialog collected. → { ok, loop } or { ok: false, errores: { campo: mensaje } }
export function validarLoop(raw) {
  const errores = {}, r = raw || {};
  const instruccion = String(r.instruccion ?? '').trim();
  if (!instruccion) errores.instruccion = 'Write the instruction to repeat.';
  else if (instruccion.length > 4000) errores.instruccion = 'The instruction is too long (4000 characters max).';
  const d = r.disparador || {};
  let disparador;
  if (d.tipo === 'idle') disparador = { tipo: 'idle' };
  else if (d.tipo === 'salida') {
    const patron = String(d.patron ?? '');
    if (patron.trim().length < 2) errores.patron = 'Type at least 2 characters to look for.';
    else if (d.regex) { try { crearRegex({ patron, regex: true }); } catch { errores.patron = 'That regular expression is not valid.'; } }
    disparador = { tipo: 'salida', patron, regex: d.regex === true };
  } else {
    const m = entero(d.minutos);
    if (!(m >= 1 && m <= MINUTOS_MAX)) errores.minutos = `Minutes must be a whole number from 1 to ${MINUTOS_MAX}.`;
    disparador = { tipo: 'cada', minutos: m };
  }
  const tope = r.tope === undefined || r.tope === '' ? TOPE_DEFECTO : entero(r.tope);
  if (!(tope >= 1 && tope <= TOPE_MAX)) errores.tope = `The round cap is required: a whole number from 1 to ${TOPE_MAX}.`;
  const maxHora = r.maxHora === undefined || r.maxHora === '' ? MAX_HORA_DEFECTO : entero(r.maxHora);
  if (!(maxHora >= 1 && maxHora <= 1000)) errores.maxHora = 'Orders per hour must be a whole number from 1 to 1000.';
  const objetivo = String(r.objetivo ?? '').trim();
  if (objetivo.length > 1000) errores.objetivo = 'The goal command is too long.';
  if (Object.keys(errores).length) return { ok: false, errores };
  return { ok: true, loop: { instruccion, disparador, tope, objetivo, maxHora, arrancarYa: r.arrancarYa === true } };
}

// Orders per hour a scheduled loop would send if every round ran (null for the other triggers).
export function estimarPorHora(l) {
  return l.disparador && l.disparador.tipo === 'cada' && l.disparador.minutos >= 1 ? Math.round((60 / l.disparador.minutos) * 10) / 10 : null;
}

export function textoDisparador(l) {
  const d = l.disparador;
  if (d.tipo === 'idle') return 'When Ready';
  if (d.tipo === 'salida') return `When output ${d.regex ? 'matches /' + d.patron + '/' : 'contains "' + d.patron + '"'}`;
  return d.minutos === 1 ? 'Every minute' : d.minutos % 60 === 0 ? `Every ${d.minutos / 60} h` : `Every ${d.minutos} min`;
}
export const textoVueltas = (l) => `Lap ${l.vueltas}/${l.tope}`;

// io: { estado(id) → estado | null, enviar(id, texto) → 'enviada' | 'en cola' | 'rechazada', objetivo(id, comando) → Promise<number> }
export function crearMotor({ io, ahora = Date.now, alCambiar = () => {}, alEvento = () => {}, graceMs = 4000, brechaMs = 2000, ecoMs = 1500, maxHistorial = 6 }) {
  const lista = [];
  let sig = 1;

  const activos = () => lista.filter((l) => l.estado !== 'terminado');
  const porId = (id) => lista.find((l) => l.id === id) || null;
  const delConsola = (c) => lista.filter((l) => l.consola === c && l.estado !== 'terminado');

  function nuevo(datos, id) {
    const l = {
      id, consola: datos.consola, instruccion: datos.instruccion, disparador: { ...datos.disparador }, tope: datos.tope,
      objetivo: datos.objetivo || '', maxHora: datos.maxHora || MAX_HORA_DEFECTO, vueltas: datos.vueltas || 0,
      estado: 'activo', motivo: '', fase: 'espera', proxima: 0, enviadoEn: 0, vioTrabajo: false, envios: [], alerta: false,
      buffer: '', ultimoDisparo: -Infinity, pendiente: false, ignorarHasta: 0, creadoEn: ahora(), ultimoObjetivo: null,
    };
    return l;
  }

  function crear(raw) {
    const v = validarLoop(raw);
    if (!v.ok) { const e = new Error(Object.values(v.errores)[0]); e.errores = v.errores; throw e; }
    // one loop per console: a new one replaces the old one
    for (const o of delConsola(raw.consola)) terminar(o, 'detenido', false);
    const l = nuevo({ ...v.loop, consola: raw.consola }, sig++);
    if (l.disparador.tipo === 'cada') l.proxima = ahora() + l.disparador.minutos * 60000;
    if (v.loop.arrancarYa) l.pendiente = true;
    lista.push(l);
    recortar(); alCambiar();
    if (l.pendiente) intentar(l);
    return l;
  }

  function recortar() {
    const fin = lista.filter((l) => l.estado === 'terminado');
    for (const l of fin.slice(0, Math.max(0, fin.length - maxHistorial))) lista.splice(lista.indexOf(l), 1);
  }

  function terminar(l, motivo, avisar = true) {
    if (l.estado === 'terminado') return;
    l.estado = 'terminado'; l.motivo = motivo; l.fin = ahora(); l.pendiente = false; l.fase = 'espera';
    if (avisar) alEvento({ tipo: motivo, loop: l });
    recortar(); alCambiar();
  }
  function pausarPor(l, motivo) {
    if (l.estado !== 'activo') return;
    l.estado = 'pausado'; l.pendiente = false; l.motivoPausa = motivo;
    alEvento({ tipo: 'pausado', loop: l, motivo }); alCambiar();
  }

  // Sends the instruction if the console is Ready. Otherwise the loop stays "pending" and tries again on the next tick/event.
  function intentar(l) {
    if (l.estado !== 'activo' || l.fase !== 'espera') return false;
    const e = io.estado(l.consola);
    if (e === null || e === 'detenida' || e === 'error') { pausarPor(l, e === null ? 'The console is gone' : 'The console stopped'); return false; }
    if (e !== 'listo') { l.pendiente = true; return false; }
    if (ahora() - l.ultimoDisparo < brechaMs) { l.pendiente = true; return false; }
    if (io.enviar(l.consola, l.instruccion) !== 'enviada') { l.pendiente = true; return false; }
    const t = ahora();
    l.pendiente = false; l.vueltas++; l.fase = 'ronda'; l.enviadoEn = t; l.ultimoDisparo = t; l.vioTrabajo = false; l.buffer = ''; l.ignorarHasta = t + ecoMs;
    if (l.disparador.tipo === 'cada') l.proxima = t + l.disparador.minutos * 60000;
    l.envios.push(t); l.envios = l.envios.filter((x) => t - x < HORA_MS);
    if (l.envios.length > l.maxHora) { if (!l.alerta) { l.alerta = true; alEvento({ tipo: 'alerta', loop: l, n: l.envios.length }); } }
    else l.alerta = false;
    alCambiar();
    return true;
  }

  // The console finished the round: check the goal, then the cap.
  function finRonda(l) {
    l.buffer = '';
    const seguir = () => {
      if (l.estado === 'terminado') return;
      if (l.vueltas >= l.tope) return terminar(l, 'tope');
      l.fase = 'espera';
      alCambiar();
      if (l.disparador.tipo === 'idle') { l.pendiente = true; intentar(l); } // the Ready that ended this round is the next trigger
    };
    if (!l.objetivo) return seguir();
    l.fase = 'objetivo'; alCambiar();
    const ronda = l.ronda = (l.ronda || 0) + 1;   // round token: a pause/resume while the goal check runs invalidates its answer
    Promise.resolve().then(() => io.objetivo(l.consola, l.objetivo)).catch(() => -1).then((codigo) => {
      if (l.estado === 'terminado') return;
      l.ultimoObjetivo = codigo;
      if (codigo === 0) return terminar(l, 'objetivo');
      if (l.ronda !== ronda) return;   // paused and resumed meanwhile: resuming already put the loop back in 'espera' (a second seguir() would double-fire)
      if (l.estado === 'pausado') { l.fase = 'espera'; alCambiar(); return; }
      seguir();
    });
  }

  function alEstado(id, nuevoEstado) {
    for (const l of lista) {
      if (l.consola !== id || l.estado !== 'activo') continue;
      if (l.fase === 'ronda') {
        if (nuevoEstado !== 'listo') l.vioTrabajo = true;
        if (nuevoEstado === 'detenida' || nuevoEstado === 'error') { pausarPor(l, 'The console stopped'); continue; }
        if (nuevoEstado === 'listo' && (l.vioTrabajo || ahora() - l.enviadoEn >= graceMs)) finRonda(l);
      } else if (l.fase === 'espera') {
        if (nuevoEstado === 'detenida' || nuevoEstado === 'error') { pausarPor(l, 'The console stopped'); continue; }
        if (nuevoEstado === 'listo' && l.disparador.tipo === 'idle') l.pendiente = true; // a real change to Ready (the page only reports changes)
        if (nuevoEstado === 'listo' && l.pendiente) intentar(l);
      }
    }
  }
  // Fresh terminal output (raw or clean) of console `id`.
  function alDatos(id, texto) {
    for (const l of lista) {
      if (l.consola !== id || l.estado !== 'activo' || l.fase !== 'espera' || l.disparador.tipo !== 'salida' || ahora() < l.ignorarHasta) continue;
      const limpio = limpiarAnsi(texto).split(l.instruccion).join('');   // our own order, echoed by the terminal, does not count
      l.buffer = (l.buffer + limpio).slice(-4000);
      let re; try { re = crearRegex(l.disparador); } catch { continue; }
      if (re.test(l.buffer)) { l.buffer = ''; l.pendiente = true; intentar(l); }
    }
  }
  function tick() {
    const t = ahora();
    for (const l of [...lista]) {
      if (l.estado !== 'activo') continue;
      const e = io.estado(l.consola);
      if (e === null) { pausarPor(l, 'The console is gone'); continue; }
      if (l.fase === 'ronda') {
        if (e === 'detenida' || e === 'error') pausarPor(l, 'The console stopped');
        else if (e === 'listo' && t - l.enviadoEn >= graceMs) finRonda(l);
        continue;
      }
      if (l.fase !== 'espera') continue;
      if (l.disparador.tipo === 'cada' && t >= l.proxima) l.pendiente = true;
      if (l.pendiente) intentar(l);
    }
  }

  function pausar(id, motivo = 'Paused') { const l = porId(id); if (!l || l.estado !== 'activo') return false; l.estado = 'pausado'; l.pendiente = false; l.motivoPausa = motivo; alCambiar(); return true; }
  function reanudar(id) {
    const l = porId(id); if (!l || l.estado !== 'pausado') return false;
    if (l.vueltas >= l.tope) { terminar(l, 'tope'); return false; }
    l.estado = 'activo'; l.fase = 'espera'; l.pendiente = false; l.motivoPausa = '';
    if (l.disparador.tipo === 'cada') l.proxima = ahora() + l.disparador.minutos * 60000;
    l.ronda = (l.ronda || 0) + 1;
    // An idle loop only fires on a change to Ready; if the console is already Ready (resumed or restored paused), that change will not come.
    if (l.disparador.tipo === 'idle' && io.estado(l.consola) === 'listo') { l.pendiente = true; intentar(l); }
    alCambiar(); return true;
  }
  function detener(id) { const l = porId(id); if (!l || l.estado === 'terminado') return false; terminar(l, 'detenido'); return true; }
  function consolaCerrada(id) { for (const l of delConsola(id)) terminar(l, 'consola'); }

  // Saved in tablero.json: active and paused loops. They always come back paused.
  function serializar() {
    return activos().map((l) => ({ id: l.id, consola: l.consola, instruccion: l.instruccion, disparador: { ...l.disparador }, tope: l.tope, objetivo: l.objetivo, maxHora: l.maxHora, vueltas: l.vueltas }));
  }
  function restaurar(datos) {
    for (const d of datos || []) {
      const l = nuevo(d, d.id); l.estado = 'pausado'; l.motivoPausa = 'Paused'; lista.push(l);
      sig = Math.max(sig, d.id + 1);
    }
    alCambiar();
  }
  return { crear, pausar, reanudar, detener, tick, alEstado, alDatos, consolaCerrada, serializar, restaurar, lista: () => lista, activos, porId, delConsola };
}
