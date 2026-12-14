// What a `paddock` command may do on the board (no DOM). The page gives `tab` (the board); the tests give a fake one.
// Permission rule: a console can only manage the consoles connected to it (c.conectadas); only an orchestrator can create.
//
// tab: { consolas() → [c], equipos() → [{ nombre, miembros: [c] }], enviar(c, texto) → 'enviada'|'en cola'|'rechazada',
//        leer(c, n) → string[], crear({ agente, carpeta, nombre }) → Promise<c>, ahora(), dormir(ms) }
// externas() → [{ nombre, ... }] outside agent cards by short name; enviarExterna(x, texto) → Promise<'enviada'|'rechazada'|'sin paddock-run'>.
// enfocada() → { tipo: 'consola'|'externa', c } | null: the card focused on the board (target of `dictate --send` without @name).
// abrirVista(c, url) → { url, nueva }: a Preview card of a local page, linked to console c (its own one is reused).
// c: { id, nombre, estado, cwd, agente: { id, nombre }, rol, equipo (name), orq, conectadas: Set<id>, mensaje }

import { normalizarUrl, urlArchivo } from './vista-core.js';

export class ErrorLex extends Error {}
const fallo = (m) => { throw new ErrorLex(m); };
const LINEAS_DEFECTO = 60, LINEAS_MAX = 500, ESPERA_DEFECTO = 600;
const GRACIA_ENVIO_MS = 6000; // after a `paddock send`, a Ready state only counts once the console was seen working (or this long passed)

export function crearApi(tab) {
  const marcas = new Map(); // console id → { envio: ms, trabajo: bool }

  const externas = () => (tab.externas ? tab.externas() : []);
  const conectada = (o, c) => !!(o.conectadas && o.conectadas.has(c.id));
  const nombres = (o) => tab.consolas().filter((c) => conectada(o, c)).map((c) => c.nombre);

  // "@name" or "name" → { consola } | { equipo, miembros }
  function resolver(origen, destino) {
    const n = String(destino ?? '').replace(/^@/, '').trim().toLowerCase();
    if (!n) fallo('Say which console: @name');
    const c = tab.consolas().find((x) => x.nombre.toLowerCase() === n);
    if (c) return { consola: c };
    const e = tab.equipos().find((x) => x.nombre.toLowerCase() === n);
    if (e) return { equipo: e, miembros: e.miembros };
    const x = externas().find((y) => y.nombre.toLowerCase() === n);
    if (x) return { externa: x };
    const lista = nombres(origen);
    return fallo(`There is no console or team called @${String(destino).replace(/^@/, '')}.${lista.length ? ` Connected to you: ${lista.map((x) => '@' + x).join(', ')}.` : ' No console is connected to you yet.'}`);
  }
  function exigir(origen, c) {
    if (c.id === origen.id) fallo(`${origen.nombre} cannot manage itself.`);
    if (!conectada(origen, c)) fallo(`Permission denied: ${origen.nombre} is not connected to ${c.nombre}. Press Connect on the header of ${origen.nombre} and pick ${c.nombre}.`);
  }
  const ficha = (c) => ({ nombre: c.nombre, estado: c.estado, agente: c.agente.nombre, carpeta: c.cwd || '', equipo: tab.equipoDe ? tab.equipoDe(c) : (c.equipo || ''), rol: c.rol || '' });

  // `paddock dictate`: comes from outside (a voice assistant), so there is no origin console and no Connect rule: the person
  // speaking owns the board. Without a target the text goes to the order bar; with one it is sent with the safe delivery.
  function dictar({ texto, destino }) {
    const t = String(texto ?? '').trim();
    if (!t) fallo('The text is empty.');
    if (!destino) { tab.dictar(t); return { modo: 'barra' }; }
    const n = String(destino).replace(/^@/, '').trim().toLowerCase();
    const c = tab.consolas().find((x) => x.nombre.toLowerCase() === n);
    const e = !c && tab.equipos().find((x) => x.nombre.toLowerCase() === n);
    const x = !c && !e && externas().find((y) => y.nombre.toLowerCase() === n);
    if (x) return tab.enviarExterna(x, t).then((resultado) => ({ modo: 'enviado', resultados: [{ nombre: x.nombre, resultado }] }));
    if (!c && !e) {
      const l = tab.consolas().map((x) => '@' + x.nombre);
      fallo(`There is no console or team called @${String(destino).replace(/^@/, '')}.${l.length ? ` On the board: ${l.join(', ')}.` : ' The board has no consoles.'}`);
    }
    const objetivo = c ? [c] : e.miembros;
    if (!objetivo.length) fallo(`Team ${e.nombre} has no consoles.`);
    return { modo: 'enviado', resultados: objetivo.map((x) => ({ nombre: x.nombre, resultado: entregar(x, t) })) };
  }

  async function alEnfocado(idOrigen, texto) {
    const t = String(texto ?? '').trim();
    if (!t) fallo('The text is empty.');
    const f = tab.enfocada ? tab.enfocada() : null;
    if (!f || !f.c) fallo('No card is focused on the board. Focus one first, or name it: --send @name');
    const origen = idOrigen ? tab.consolas().find((x) => x.id === idOrigen) : null;
    if (idOrigen && !origen) fallo('This console is not on the board any more.');
    if (f.tipo === 'externa') {
      if (origen && !origen.orq) fallo(`Permission denied: only an orchestrator can send orders to ${f.c.nombre} (it runs outside Paddock).`);
      return { resultados: [{ nombre: f.c.nombre, resultado: await tab.enviarExterna(f.c, t) }] };
    }
    if (origen) exigir(origen, f.c);
    return { resultados: [{ nombre: f.c.nombre, resultado: entregar(f.c, t) }] };
  }

  const comandos = {
    lista(origen) {
      const l = tab.consolas().filter((c) => conectada(origen, c)).map(ficha);
      return l.length ? { consolas: l } : { consolas: [], nota: `No consoles are connected to ${origen.nombre}. Press Connect on its header, or run: paddock create <agent>` };
    },
    enviar(origen, { destino, texto }) {
      const t = String(texto ?? '').trim();
      if (!t) fallo('The text is empty.');
      const r = resolver(origen, destino);
      if (r.externa) {   // an outside agent (started with paddock-run): only orchestrators may drive it
        if (!origen.orq) fallo(`Permission denied: only an orchestrator can send orders to ${r.externa.nombre} (it runs outside Paddock).`);
        return tab.enviarExterna(r.externa, t).then((resultado) => ({ resultados: [{ nombre: r.externa.nombre, resultado }] }));
      }
      if (r.consola) {
        exigir(origen, r.consola);
        return { resultados: [{ nombre: r.consola.nombre, resultado: entregar(r.consola, t) }] };
      }
      const miembros = r.miembros.filter((c) => c.id !== origen.id);
      const ok = miembros.filter((c) => conectada(origen, c));
      if (!ok.length) fallo(`Permission denied: none of the consoles of team ${r.equipo.nombre} is connected to ${origen.nombre}.`);
      return { resultados: miembros.map((c) => ({ nombre: c.nombre, resultado: conectada(origen, c) ? entregar(c, t) : 'sin permiso' })) };
    },
    leer(origen, { destino, lineas }) {
      const r = resolver(origen, destino);
      if (r.externa) fallo(`${r.externa.nombre} runs outside Paddock: it can receive orders but its screen cannot be read.`);
      if (!r.consola) fallo('paddock read needs one console, not a team.');
      exigir(origen, r.consola);
      const n = Math.min(LINEAS_MAX, Math.max(1, Math.floor(Number(lineas)) || LINEAS_DEFECTO));
      return { nombre: r.consola.nombre, estado: r.consola.estado, lineas: tab.leer(r.consola, n) };
    },
    async crear(origen, { agente, carpeta, nombre }) {
      if (!origen.orq) fallo(`${origen.nombre} is not an orchestrator: only orchestrator consoles can create consoles.`);
      const c = await tab.crear({ agente: String(agente ?? ''), carpeta: carpeta || '', nombre: nombre || '', origen }).catch((e) => fallo(String(e && e.message || e)));
      origen.conectadas.add(c.id);
      tab.alConectar && tab.alConectar(origen);
      return { nombre: c.nombre, agente: c.agente.nombre, carpeta: c.cwd, estado: c.estado };
    },
    // `paddock preview <url|file>`: any console may show a local page or .html file next to itself (no Connect needed: it only
    // touches its own preview). The CLI already turned a file path into a file:// URL; the card asks main whether it exists.
    vista(origen, { url }) {
      const u = normalizarUrl(url) || urlArchivo(url);
      if (!u) fallo('A preview only shows pages on this computer: http://localhost, 127.0.0.1 or [::1], or a local .html file.');
      if (!tab.abrirVista) fallo('Previews are not available.');
      return tab.abrirVista(origen, u);
    },
    async esperar(origen, { destino, timeout }) {
      const r = resolver(origen, destino);
      if (r.externa) fallo(`${r.externa.nombre} runs outside Paddock: paddock wait only works on consoles inside Paddock.`);
      if (!r.consola) fallo('paddock wait needs one console, not a team.');
      const c = r.consola; exigir(origen, c);
      const limite = tab.ahora() + Math.min(3600, Math.max(1, Number(timeout) || ESPERA_DEFECTO)) * 1000;
      const m = marcas.get(c.id);
      for (;;) {
        const e = c.estado, ahora = tab.ahora();
        // The console was closed while we waited: its last state would never change, so stop here instead of waiting for the timeout.
        if (!tab.consolas().some((x) => x.id === c.id)) return { nombre: c.nombre, estado: 'detenida' };
        const reciente = m && ahora - m.envio < GRACIA_ENVIO_MS && !m.trabajo; // just sent something: the old "Ready" is stale
        if (e === 'necesita') return { nombre: c.nombre, estado: 'necesita', mensaje: c.mensaje || '' };
        if (e === 'detenida' || e === 'error') return { nombre: c.nombre, estado: e };
        if (e === 'listo' && !reciente) return { nombre: c.nombre, estado: 'listo' };
        if (ahora >= limite) return { nombre: c.nombre, estado: 'timeout', actual: e };
        await tab.dormir(200);
      }
    },
  };

  function entregar(c, texto) {
    const r = tab.enviar(c, texto);
    if (r === 'enviada' || r === 'en cola') marcas.set(c.id, { envio: tab.ahora(), trabajo: false });
    return r;
  }

  return {
    // req = { c: caller console id, cmd, args } → { ok: true, datos } | { ok: false, error }
    async manejar(req) {
      try {
        if (req.cmd === 'dictar') {
          const a = req.args || {};
          // `dictate --send` without a target: only the focused card gets it (never "any console"). From a console, Connect applies.
          if (a.enfocada) return { ok: true, datos: { modo: 'enviado', ...(await alEnfocado(req.c, a.texto)) } };
          // Run from inside a console (it sent its id): `dictate --send` obeys the same rules as `paddock send`, so an agent cannot
          // reach consoles it is not connected to. Without an id (a voice assistant outside the board) the old rule holds.
          if (a.destino && req.c) {
            const origen = tab.consolas().find((x) => x.id === req.c);
            if (!origen) fallo('This console is not on the board any more.');
            return { ok: true, datos: { modo: 'enviado', ...(await comandos.enviar(origen, { destino: a.destino, texto: a.texto })) } };
          }
          return { ok: true, datos: await dictar(a) };
        }
        if (req.cmd === 'tecla') return tab.tecla ? await tab.tecla(req.args || {}) : fallo('Keys are not available.');   // `paddock key …`: from outside, no console id; answers { ok, datos | error }
        const origen = tab.consolas().find((x) => x.id === req.c);
        if (!origen) fallo('This console is not on the board any more.');
        const fn = comandos[req.cmd];
        if (!fn) fallo(`Unknown command "${req.cmd}".`);
        return { ok: true, datos: await fn(origen, req.args || {}) };
      } catch (e) {
        if (e instanceof ErrorLex) return { ok: false, error: e.message };
        return { ok: false, error: `Unexpected error: ${e && e.message || e}` };
      }
    },
    // The page reports every state change so `paddock wait` can tell a stale Ready from a real one.
    observarEstado(id, estado) { const m = marcas.get(id); if (m && estado !== 'listo') m.trabajo = true; },
  };
}

// Last `n` non-empty-tail lines of an xterm-like buffer ({ length, getLine(i) → { translateToString(trim) } }).
export function ultimasLineas(buffer, n) {
  let fin = buffer.length - 1;
  while (fin >= 0 && !buffer.getLine(fin).translateToString(true).trim()) fin--;
  const out = [];
  for (let i = Math.max(0, fin - n + 1); i <= fin; i++) out.push(buffer.getLine(i).translateToString(true));
  return out;
}
