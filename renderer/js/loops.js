// Loops (UI side): the "Loop…" dialog, the "Loop 2/5" badge in the console header (pause / stop), and the user-facing
// notices. The engine is in loops-core.js; the page wires it to the board (consolas) and ticks it every second.
import { h, base, corta } from './dom.js';
import { S } from './strings.js';
import { icono } from './iconos.js';
import { crearMotor, validarLoop, estimarPorHora, textoDisparador, TOPE_DEFECTO, TOPE_MAX, MAX_HORA_DEFECTO } from './loops-core.js';

export function crearLoops({ consolas, avisar, notificar, home, alCambiar }) {
  const motor = crearMotor({
    io: {
      estado: (id) => { const c = consolas.porId(id); return c ? c.estado : null; },
      enviar: (id, texto) => { const c = consolas.porId(id); return c ? consolas.enviar(c, texto) : 'rechazada'; },
      objetivo: async (id, comando) => {
        const c = consolas.porId(id);
        if (!c || !c.cwd) return -1;
        return (await window.paddock.objetivo.correr(c.cwd, comando)).codigo;
      },
    },
    alCambiar: () => { pintarInsignias(); alCambiar(); },
    alEvento: (ev) => {
      const c = consolas.porId(ev.loop.consola), n = c ? c.nombre : '?';
      const msg = ev.tipo === 'objetivo' ? S.loops.avisoObjetivo(n)
        : ev.tipo === 'tope' ? S.loops.avisoTope(n, ev.loop.tope)
        : ev.tipo === 'detenido' ? S.loops.avisoDetenido(n)
        : ev.tipo === 'consola' ? S.loops.avisoConsola(n)
        : ev.tipo === 'pausado' ? S.loops.avisoPausado(n, ev.motivo)
        : ev.tipo === 'alerta' ? S.loops.avisoAlerta(n, ev.n, ev.loop.maxHora) : '';
      if (!msg) return;
      avisar(msg, ev.tipo === 'alerta' || ev.tipo === 'pausado' ? 'mal' : '');
      if (ev.tipo !== 'detenido') notificar(S.loops.titulo, msg);
    },
  });

  const loopDe = (c) => motor.delConsola(c.id)[0] || null;
  setInterval(() => motor.tick(), 1000);

  // ---------- header badge ----------
  function estadoTexto(l) { return l.estado === 'pausado' ? S.loops.pausado : l.fase === 'objetivo' ? S.loops.enObjetivo : l.fase === 'ronda' ? S.loops.enRonda : S.loops.activo; }
  function pintarInsignias() {
    for (const c of consolas.lista()) {
      const l = loopDe(c);
      const firma = l ? JSON.stringify([l.id, l.estado, l.vueltas, l.tope, l.fase, l.alerta]) : '';
      if (c.loopFirma === firma) continue;
      c.loopFirma = firma;
      if (c.loopEl) { c.loopEl.remove(); c.loopEl = null; }
      if (!l) continue;
      const pausado = l.estado === 'pausado';
      c.loopEl = h('span', { class: 'insignia-cab loop' + (pausado ? ' pausado' : '') + (l.alerta ? ' alerta' : '') + (l.fase !== 'espera' && !pausado ? ' activa' : ''), title: S.loops.badgeTitulo(`${textoDisparador(l)} · ${l.instruccion.slice(0, 60)}`, estadoTexto(l)) },
        icono('bucle', 12), h('span', { class: 'ib-t' }, pausado ? S.loops.badgePausado(l.vueltas, l.tope) : S.loops.badge(l.vueltas, l.tope)),
        h('button', { class: 'ib-b', title: pausado ? S.loops.reanudar : S.loops.pausar, 'aria-label': pausado ? S.loops.reanudar : S.loops.pausar, on: { click: (e) => { e.stopPropagation(); pausado ? motor.reanudar(l.id) : motor.pausar(l.id); } } }, icono(pausado ? 'play' : 'pausa', 12)),
        h('button', { class: 'ib-b', title: S.loops.detener, 'aria-label': S.loops.detener, on: { click: (e) => { e.stopPropagation(); motor.detener(l.id); } } }, icono('parar', 12)));
      c.insignias.prepend(c.loopEl);
    }
  }

  // ---------- dialog ----------
  let abierto = null;
  function dialogo(c) {
    if (abierto) return;
    const previo = document.activeElement, actual = loopDe(c);
    const campo = (props) => h('input', { class: 'campo-t4', spellcheck: 'false', autocomplete: 'off', ...props });
    const instr = h('textarea', { class: 'campo-t4 area', rows: '3', spellcheck: 'false', placeholder: S.loops.instruccionPh, maxlength: '4000', 'aria-label': S.loops.instruccion });
    const radio = (valor, marcado) => h('input', { type: 'radio', name: 'loop-disp', value: valor, checked: marcado });
    const rCada = radio('cada', true), rIdle = radio('idle', false), rSalida = radio('salida', false);
    const minutos = campo({ type: 'number', min: '1', max: '1440', value: '15', class: 'campo-t4 num', 'aria-label': S.loops.minutos });
    const patron = campo({ placeholder: S.loops.patronPh, 'aria-label': S.loops.salida, maxlength: '300' });
    const regex = h('input', { type: 'checkbox' });
    const tope = campo({ type: 'number', min: '1', max: String(TOPE_MAX), value: String(TOPE_DEFECTO), class: 'campo-t4 num', 'aria-label': S.loops.tope });
    const maxHora = campo({ type: 'number', min: '1', max: '1000', value: String(MAX_HORA_DEFECTO), class: 'campo-t4 num', 'aria-label': S.loops.maxHora });
    const objetivo = campo({ placeholder: S.loops.objetivoPh, 'aria-label': S.loops.objetivo, maxlength: '1000' });
    const ya = h('input', { type: 'checkbox' });
    const ayuda = h('small', { class: 'campo-ayuda' });
    const estima = h('p', { class: 'loop-estima' });
    const error = h('p', { class: 'loop-error', role: 'alert' });
    const fila = (r, ...resto) => h('label', { class: 'loop-opcion' }, r, ...resto);

    const leer = () => ({
      instruccion: instr.value,
      disparador: { tipo: rIdle.checked ? 'idle' : rSalida.checked ? 'salida' : 'cada', minutos: minutos.value, patron: patron.value, regex: regex.checked },
      tope: tope.value, maxHora: maxHora.value, objetivo: objetivo.value, arrancarYa: ya.checked,
    });
    function actualizar() {
      const d = leer().disparador;
      minutos.disabled = d.tipo !== 'cada'; patron.disabled = d.tipo !== 'salida'; regex.disabled = d.tipo !== 'salida';
      ayuda.textContent = d.tipo === 'idle' ? S.loops.idleAyuda : d.tipo === 'salida' ? S.loops.salidaAyuda : '';
      const n = estimarPorHora({ disparador: { tipo: d.tipo, minutos: Number(d.minutos) } }), m = Number(maxHora.value) || MAX_HORA_DEFECTO;
      estima.textContent = n === null ? '' : n > m ? S.loops.estimacionAlta(n, m) : S.loops.estimacion(n);
      estima.classList.toggle('alta', n !== null && n > m);
      objetivoAyuda.textContent = S.loops.objetivoAyuda(c.cwd ? corta(c.cwd, home) : S.loops.sinCarpeta);
    }
    const objetivoAyuda = h('small', { class: 'campo-ayuda' });
    const bNo = h('button', { class: 'boton' }, S.loops.cancelar), bSi = h('button', { class: 'boton prim' }, S.loops.crear);
    const caja = h('div', { class: 'dialogo loop', role: 'dialog', 'aria-modal': 'true', 'aria-label': S.loops.dialogoAria },
      h('b', {}, `${S.loops.titulo} · ${c.nombre}`),
      actual ? h('p', { class: 'loop-aviso' }, S.loops.reemplaza(actual.vueltas, actual.tope)) : '',
      h('label', { class: 'loop-etq' }, S.loops.instruccion), instr,
      h('div', { class: 'loop-etq' }, S.loops.disparador),
      fila(rCada, h('span', {}, S.loops.cada), minutos, h('span', {}, S.loops.minutos)),
      fila(rIdle, h('span', {}, S.loops.idle)),
      fila(rSalida, h('span', {}, S.loops.salida), patron, h('label', { class: 'loop-regex' }, regex, S.loops.regex)),
      ayuda,
      h('div', { class: 'loop-fila2' },
        h('label', { class: 'loop-col' }, h('span', { class: 'loop-etq' }, S.loops.tope), h('span', { class: 'loop-par' }, tope, h('small', {}, S.loops.topeAyuda(TOPE_MAX)))),
        h('label', { class: 'loop-col' }, h('span', { class: 'loop-etq' }, S.loops.maxHora), h('span', { class: 'loop-par' }, maxHora, h('small', {}, S.loops.porHora)))),
      h('label', { class: 'loop-etq' }, S.loops.objetivo), objetivo, objetivoAyuda,
      h('label', { class: 'loop-opcion simple' }, ya, h('span', {}, S.loops.arrancarYa)),
      estima, error,
      h('div', { class: 'acciones' }, bNo, bSi));
    const velo = h('div', { class: 'velo-dialogo' }, caja);
    const fin = (ok) => {
      removeEventListener('keydown', tecla, true); abierto = null;
      velo.classList.add('saliendo'); setTimeout(() => velo.remove(), 140);
      if (previo && previo.focus) previo.focus();
    };
    function enviar() {
      const v = validarLoop(leer());
      if (!v.ok) { error.textContent = Object.values(v.errores)[0]; const k = Object.keys(v.errores)[0]; ({ instruccion: instr, minutos, patron, tope, maxHora, objetivo })[k]?.focus(); return; }
      try { motor.crear({ ...leer(), consola: c.id }); } catch (e) { error.textContent = e.message; return; }
      fin(true);
    }
    const tecla = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fin(false); }
      else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || e.target.tagName === 'INPUT') && e.target.type !== 'checkbox' && e.target.type !== 'radio') { e.preventDefault(); e.stopPropagation(); enviar(); }
    };
    for (const e of [rCada, rIdle, rSalida, minutos, maxHora]) e.addEventListener('input', actualizar);
    patron.addEventListener('focus', () => { if (!rSalida.checked) { rSalida.checked = true; actualizar(); } });
    minutos.addEventListener('focus', () => { if (!rCada.checked) { rCada.checked = true; actualizar(); } });
    for (const e of [instr, minutos, patron, tope, maxHora, objetivo]) e.addEventListener('keydown', (k) => k.stopPropagation());
    bNo.addEventListener('click', () => fin(false)); bSi.addEventListener('click', enviar);
    velo.addEventListener('pointerdown', (e) => { if (e.target === velo) fin(false); });
    addEventListener('keydown', tecla, true);
    abierto = { fin };
    document.body.append(velo); actualizar(); instr.focus();
  }

  return { motor, dialogo, loopDe, pintarInsignias, estadoTexto, get dialogoAbierto() { return !!abierto; } };
}
