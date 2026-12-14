// Memory panel (right rail): global memory and per-project memory, as markdown notes inside the Obsidian vault
// (subfolder "Paddock/Memory" by default) so they also show up in the cloud. NOTHING goes to a console unless the user pushes it
// with "Push to @console…" (the whole text, or just the selection).
import { h, base, corta } from './dom.js';
import { icono } from './iconos.js';
import { S } from './strings.js';

const ESPERA_GUARDAR = 700;
const limpio = (e) => String(e && e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

export function crearMemoria({ consolas, home, carpetaPorDefecto, elegirConsola, avisar, elegirBoveda, ajustes, guardarAjustes, alAbrir = () => {} }) {
  let abierto = false, datos = null, cargando = false;
  const estado = { global: { sucio: false, reloj: 0 }, proyecto: { sucio: false, reloj: 0 } };
  const cuerpo = h('div', { class: 'mapa-cuerpo memoria-cuerpo' });
  // "How memory works" stays folded; the ? next to the title opens it (and the choice is remembered).
  let verComo = false; try { verComo = localStorage.getItem('paddock-memoria-como') === '1'; } catch {}
  const bComo = h('button', { class: 'b-icono b-como' + (verComo ? ' on' : ''), title: S.memoria.comoTitulo, 'aria-label': S.memoria.comoTitulo, 'aria-expanded': String(verComo), on: { click: () => {
    verComo = !verComo; try { localStorage.setItem('paddock-memoria-como', verComo ? '1' : '0'); } catch {}
    bComo.classList.toggle('on', verComo); bComo.setAttribute('aria-expanded', String(verComo));
    const c = cuerpo.querySelector('.mem-como'); if (c) { c.hidden = !verComo; if (verComo) cuerpo.scrollTop = 0; }
  } } }, icono('pregunta', 16));
  const el = h('aside', { class: 'mapa memoria', role: 'dialog', 'aria-label': S.memoria.aria, hidden: true },
    h('header', {}, h('b', {}, S.memoria.titulo), bComo, h('span', { class: 'hueco' }),
      h('button', { class: 'b-icono', title: S.memoria.cerrar, 'aria-label': S.memoria.cerrar, on: { click: () => cerrar() } }, icono('cerrar', 15))),
    cuerpo);
  document.body.append(el);

  // folder of the project memory: the focused console, else the default folder of the space
  const carpetaActual = () => (consolas.enfocada && consolas.enfocada.cwd) || carpetaPorDefecto() || '';
  let carpetaMostrada = '';

  async function cargar() {
    if (cargando) return;
    cargando = true;
    try { datos = await window.paddock.memoria.leer(carpetaActual()); carpetaMostrada = carpetaActual(); } catch (e) { datos = null; avisar(`${S.memoria.error}: ${limpio(e)}`, 'mal'); }
    cargando = false;
    if (abierto) pintar();
  }

  function guardarAhora(ambito) {
    const e = estado[ambito], campo = cuerpo.querySelector(`textarea[data-ambito="${ambito}"]`);
    clearTimeout(e.reloj);
    if (!e.sucio || !campo) return Promise.resolve();
    e.sucio = false;
    const estadoEl = cuerpo.querySelector(`[data-estado-guardado="${ambito}"]`);
    if (estadoEl) { estadoEl.textContent = S.memoria.guardando; estadoEl.classList.add('ver'); }
    return window.paddock.memoria.guardar(ambito, ambito === 'proyecto' ? carpetaMostrada : '', campo.value).then((r) => {
      if (datos && datos[ambito]) { datos[ambito].texto = r.texto; datos[ambito].existe = true; datos[ambito].rel = r.rel; }
      const t = cuerpo.querySelector(`[data-estado-guardado="${ambito}"]`); if (t) { t.textContent = S.memoria.guardado; t.classList.add('ver'); }
    }).catch((err) => { e.sucio = true; avisar(`${S.memoria.error}: ${limpio(err)}`, 'mal'); });
  }
  const guardarTodo = () => Promise.all([guardarAhora('global'), guardarAhora('proyecto')]);

  function seccion(ambito, titulo, ayuda, m) {
    const campo = h('textarea', { class: 'mem-campo', 'data-ambito': ambito, placeholder: S.memoria.placeholder, spellcheck: 'false', rows: '8', 'aria-label': titulo });
    campo.value = m.texto;
    const estadoG = h('small', { class: 'guardado mem-estado', 'data-estado-guardado': ambito });
    campo.addEventListener('input', () => { estado[ambito].sucio = true; estadoG.classList.remove('ver'); clearTimeout(estado[ambito].reloj); estado[ambito].reloj = setTimeout(() => guardarAhora(ambito), ESPERA_GUARDAR); });
    campo.addEventListener('blur', () => guardarAhora(ambito));
    campo.addEventListener('keydown', (e) => e.stopPropagation());
    const seleccion = () => { const s = campo.value.slice(campo.selectionStart, campo.selectionEnd); return s.trim() ? s : ''; };
    const empujar = h('button', { class: 'boton chico', 'data-accion': 'empujar', on: { click: async () => {
      const texto = seleccion() || campo.value;
      if (!texto.trim()) return avisar(S.memoria.vacio, 'mal');
      const c = await elegirConsola(empujar, S.memoria.empujarTitulo);
      if (!c) return;
      const r = consolas.enviar(c, S.memoria.orden(texto));
      avisar(r === 'rechazada' ? S.nodos.rechazada(c.nombre) : S.memoria.enviada(c.nombre), r === 'rechazada' ? 'mal' : '');
    } } }, icono('enviar', 13), S.memoria.empujar);
    const actualizarBoton = () => { empujar.lastChild.textContent = seleccion() ? S.memoria.empujarSeleccion : S.memoria.empujar; };
    for (const ev of ['select', 'keyup', 'mouseup', 'input']) campo.addEventListener(ev, actualizarBoton);
    // the button keeps working with the selection even though the textarea loses focus when it is clicked
    empujar.addEventListener('pointerdown', (e) => e.preventDefault());
    const abrirObs = h('button', { class: 'boton chico fantasma', 'data-accion': 'obsidian', on: { click: async () => { await guardarAhora(ambito); window.paddock.boveda.abrir(datos[ambito].rel).catch((e) => avisar(limpio(e), 'mal')); } } }, icono('nube', 13), S.abrirCon(ajustes().notasApp));
    return h('section', { class: 'mem-seccion', 'data-ambito': ambito },
      h('div', { class: 'titulo-sec' }, titulo), h('p', { class: 'mem-ayuda' }, ayuda), campo,
      h('div', { class: 'mem-acc' }, empujar, abrirObs, h('span', { class: 'hueco' }), estadoG),
      h('code', { class: 'mem-ruta', title: m.rel }, m.rel));
  }

  function pintar() {
    const focoEn = document.activeElement && document.activeElement.closest && document.activeElement.closest('.memoria') ? document.activeElement.getAttribute('data-ambito') : null;
    if (!datos) { cuerpo.replaceChildren(h('p', { class: 'mapa-vacio' }, '…')); return; }
    if (!datos.boveda) {
      cuerpo.replaceChildren(h('div', { class: 'mem-vacio' }, h('div', { class: 'ilustra' }, icono('libro', 28)), h('b', {}, S.memoria.sinBoveda), h('p', {}, S.memoria.sinBovedaTexto),
        h('button', { class: 'boton prim', on: { click: async () => { await elegirBoveda(); await cargar(); } } }, icono('carpeta', 14), S.memoria.elegir)));
      return;
    }
    const subInp = h('input', { class: 'mem-sub', value: datos.sub, placeholder: S.memoria.carpetaPonga, spellcheck: 'false', maxlength: '120', 'aria-label': S.memoria.carpeta });
    const ponerSub = async () => {
      const v = subInp.value.trim();
      if (v === datos.sub) return;
      await guardarTodo();
      const a = await guardarAjustes({ memoriaSub: v });
      if (a.memoriaSub !== v.replace(/\\/g, '/').split('/').map((p) => p.trim()).filter(Boolean).join('/')) avisar(S.memoria.subInvalida, 'mal');
      await cargar();
    };
    subInp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') subInp.blur(); });
    subInp.addEventListener('blur', ponerSub);
    const carpeta = datos.proyecto ? datos.proyecto.carpeta : '';
    const como = h('section', { class: 'mem-como', hidden: !verComo }, h('div', { class: 'titulo-sec' }, icono('cerebro', 13), S.memoria.comoTitulo),
      h('ol', {}, ...S.memoria.como.map((t) => h('li', {}, t))));
    cuerpo.replaceChildren(
      como,
      seccion('global', S.memoria.global, S.memoria.globalAyuda, datos.global),
      carpeta ? seccion('proyecto', `${S.memoria.proyecto} · ${carpeta === home ? S.selector.casa : base(carpeta)}`, S.memoria.proyectoAyuda(corta(carpeta, home)), datos.proyecto)
        : h('section', { class: 'mem-seccion' }, h('div', { class: 'titulo-sec' }, S.memoria.proyecto), h('p', { class: 'mem-ayuda' }, S.memoria.sinProyecto)),
      h('details', { class: 'mem-seccion mem-config' }, h('summary', { class: 'titulo-sec' }, icono('abajo', 12), S.memoria.dondeTitulo), h('p', { class: 'mem-ayuda' }, S.memoria.carpetaAyuda), subInp));
    if (focoEn) { const c = cuerpo.querySelector(`textarea[data-ambito="${focoEn}"]`); if (c) c.focus(); }
  }

  // The focused console changed: if its folder is another one, the project section follows (unsaved text is saved first).
  async function alCambiarFoco() {
    if (!abierto || cargando || carpetaActual() === carpetaMostrada) return;
    await guardarTodo(); await cargar();
  }

  const esc = (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.velo-dialogo, .menu-destino') && !(document.activeElement && document.activeElement.closest('textarea, input'))) { e.preventDefault(); cerrar(); } };
  function abrir() {
    alAbrir(); abierto = true; el.hidden = false; requestAnimationFrame(() => el.classList.add('abierto'));
    document.body.classList.add('memoria-abierta'); addEventListener('keydown', esc, true); pintar(); cargar();
  }
  function cerrar() {
    guardarTodo();
    abierto = false; el.classList.remove('abierto'); document.body.classList.remove('memoria-abierta'); removeEventListener('keydown', esc, true);
    setTimeout(() => { if (!abierto) el.hidden = true; }, 180);
  }
  return { abrir, cerrar, alternar: () => (abierto ? cerrar() : abrir()), alCambiarFoco, cargar, guardarTodo, get abierto() { return abierto; }, get datos() { return datos; } };
}
