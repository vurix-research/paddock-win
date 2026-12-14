// Settings panel (Ctrl+,): Obsidian vault, default folder, terminal font, accent color and agents.
// Each change is saved right away to ajustes.json / agentes.json (main process).
import { h, corta, recortar } from './dom.js';
import { icono, fichaAgente, ICONOS_AGENTE } from './iconos.js';
import { confirmar } from './dialogo.js';
import { S } from './strings.js';
import { monograma, appDesdeForm } from './apps-core.js';

const COLORES_PERFIL = ['#3E63DD', '#30A46C', '#F76B15', '#8E4EC6', '#D6409F', '#FFC53D'];
const ACENTOS = ['#E5484D', '#D6409F', '#F76B15', '#FFC53D', '#30A46C', '#3E63DD', '#8E4EC6'].map((c, i) => [c, S.ajustes.acentos[i]]);

export function crearPanel({ estado, home, alGuardarAjustes, alGuardarAgentes, alGuardarPerfiles = async () => {}, notas }) {
  const cuerpo = h('div', { class: 'panel-cuerpo' });
  // Tabs: one short page per topic instead of one long scroll. The last one used is remembered.
  const PESTANAS = S.ajustes.pestanas.map(([id]) => id);
  let pestana = (() => { try { const p = localStorage.getItem('paddock-ajustes-pestana'); return PESTANAS.includes(p) ? p : 'general'; } catch { return 'general'; } })();
  let avanzado = false;   // the "Advanced" fold of General stays open across redraws
  const tabs = h('div', { class: 'aj-pestanas', role: 'tablist', 'aria-label': S.ajustes.titulo });
  function irA(p, foco = false) {
    if (!PESTANAS.includes(p)) return;
    if (p !== pestana) editando = null;
    pestana = p; try { localStorage.setItem('paddock-ajustes-pestana', p); } catch {}
    armar(); cuerpo.scrollTop = 0;
    if (foco) { const b = tabs.querySelector(`[data-pestana="${p}"]`); if (b) b.focus(); }
  }
  function pintarPestanas() {
    tabs.replaceChildren(...S.ajustes.pestanas.map(([id, t]) => h('button', { class: 'aj-pestana' + (id === pestana ? ' on' : ''), role: 'tab', 'data-pestana': id,
      'aria-selected': String(id === pestana), tabindex: id === pestana ? '0' : '-1', on: { click: () => irA(id) } }, t)));
  }
  tabs.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault(); const i = PESTANAS.indexOf(pestana);
    irA(PESTANAS[(i + (e.key === 'ArrowRight' ? 1 : -1) + PESTANAS.length) % PESTANAS.length], true);
  });
  const guardado = h('span', { class: 'guardado', 'aria-live': 'polite' });
  const el = h('aside', { class: 'panel', role: 'dialog', 'aria-label': S.ajustes.titulo, hidden: true },
    h('header', {}, h('b', {}, S.ajustes.titulo), guardado, h('span', { class: 'hueco' }),
      h('button', { class: 'b-icono', title: S.ajustes.cerrar, 'aria-label': S.ajustes.cerrarAria, on: { click: () => cerrar() } }, icono('cerrar', 15))),
    tabs, cuerpo);
  document.body.append(el);
  let reloj = 0, editando = null;
  let clave = { hay: false, seguro: true }; // voice API key: the page only knows whether one is stored
  let notion = { hay: false, seguro: true, sincronizando: false, ultima: 0, resultado: null, error: '' }; // same for the Notion secret
  const leerNotion = async () => { try { notion = { ...notion, ...(await window.paddock.notion.estado()) }; } catch {} };
  if (window.paddock.notion) window.paddock.notion.alCambiar((e) => { notion = { ...notion, ...e }; if (!el.hidden && !editando) armar(); });

  function avisar() { guardado.textContent = S.ajustes.guardado; guardado.classList.add('ver'); clearTimeout(reloj); reloj = setTimeout(() => guardado.classList.remove('ver'), 1400); }
  async function guardar(cambios) { await alGuardarAjustes(cambios); avisar(); armar(); }
  async function guardarAgentes(lista) { await alGuardarAgentes(lista); avisar(); armar(); }
  async function guardarPerfiles(lista) { await alGuardarPerfiles(lista); avisar(); armar(); }

  const seccion = (titulo, ...hijos) => h('section', {}, titulo ? h('div', { class: 'titulo-sec' }, titulo) : '', ...hijos);
  const intro = (txt) => h('p', { class: 'aj-intro' }, txt);
  const fila = (etiqueta, ayuda, ...control) => h('div', { class: 'aj-fila' }, h('div', { class: 'aj-et' }, h('span', {}, etiqueta), ayuda ? h('small', {}, ayuda) : ''), h('div', { class: 'aj-ctl' }, ...control));
  // Small text field that saves on change or Enter.
  const campoTexto = (valor, fn, placeholder, max) => { const i = h('input', { class: 'mono aj-campo', value: valor, placeholder, maxlength: String(max), spellcheck: 'false', autocomplete: 'off' }); i.addEventListener('change', () => fn(i.value)); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); i.blur(); } }); return i; };
  const boton = (texto, fn, clase = '') => h('button', { class: 'boton chico ' + clase, on: { click: fn } }, texto);
  const ruta = (r, vacio) => h('div', { class: 'ruta' + (r ? '' : ' vacia'), title: r || '' }, icono('carpeta', 13), h('span', {}, r ? recortar(corta(r, home), 30) : vacio));

  const interruptor = (on, fn, etiqueta) => h('button', { class: 'interruptor' + (on ? ' on' : ''), role: 'switch', 'aria-checked': String(!!on), 'aria-label': etiqueta, on: { click: () => fn(!on) } }, h('i'));

  // Wallpaper: pick any image (read here, saved by main like a board image) or remove it.
  function filaFondo(a) {
    const nota = h('small', { class: 'fondo-error', hidden: true });
    const entrada = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true });
    entrada.addEventListener('change', () => {
      const f = entrada.files && entrada.files[0]; entrada.value = ''; if (!f) return;
      const lector = new FileReader();
      lector.onload = async () => {
        try { const { archivo } = await window.paddock.imagenes.guardar(String(lector.result)); await guardar({ fondo: archivo }); }
        catch (e) { nota.textContent = S.ajustes.fondoMal(String(e && e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); nota.hidden = false; }
      };
      lector.readAsDataURL(f);
    });
    return h('div', { class: 'fila-fondo' }, entrada,
      h('button', { class: 'boton chico', type: 'button', on: { click: () => entrada.click() } }, S.ajustes.fondoElegir),
      a.fondo ? h('button', { class: 'boton chico', type: 'button', on: { click: () => guardar({ fondo: '' }) } }, S.ajustes.fondoQuitar) : '', nota);
  }
  function formAgente(ag) {
    const nuevo = !ag;
    const v = ag ? { ...ag, args: ag.args.join(' ') } : { nombre: '', comando: '', args: '', icono: 'prompt', color: '#A69C92' };
    const nombre = h('input', { value: v.nombre, placeholder: 'Aider', maxlength: '40', spellcheck: 'false' });
    const comando = h('input', { class: 'mono', value: v.comando, placeholder: 'aider', maxlength: '512', spellcheck: 'false' });
    const args = h('input', { class: 'mono', value: v.args, placeholder: '--model sonnet', maxlength: '512', spellcheck: 'false' });
    const color = h('input', { type: 'color', value: v.color || '#A69C92', 'aria-label': S.ajustes.color });
    const penv = h('input', { class: 'mono', value: v.perfilEnv || '', placeholder: 'CLAUDE_CONFIG_DIR', maxlength: '41', spellcheck: 'false' });
    let ic = v.icono || '';
    const iconos = h('div', { class: 'iconos' }, ICONOS_AGENTE.map((n) => {
      const b = h('button', { class: 'b-icono' + (n === ic ? ' activo' : ''), title: n, 'aria-label': n, on: { click: () => { ic = n; [...iconos.children].forEach((x) => x.classList.toggle('activo', x === b)); } } }, icono(n, 15));
      return b;
    }));
    const error = h('small', { class: 'error' });
    const ok = async () => {
      if (!nombre.value.trim() || !comando.value.trim()) { error.textContent = S.ajustes.faltaDato; return; }
      const dato = { nombre: nombre.value.trim(), comando: comando.value.trim(), args: args.value.trim(), icono: ic, color: color.value, perfilEnv: penv.value.trim() };
      const lista = estado().agentes.map((a) => ({ id: a.id, nombre: a.nombre, comando: a.comando, args: a.args, icono: a.icono, color: a.color, estado: a.estado, resume: a.resume, perfilEnv: a.perfilEnv }));
      if (nuevo) lista.push(dato); else Object.assign(lista.find((a) => a.id === ag.id), dato);
      editando = null; await guardarAgentes(lista);
    };
    const f = h('div', { class: 'form-agente' },
      h('label', {}, h('span', {}, S.ajustes.nombre), nombre),
      h('label', {}, h('span', {}, S.ajustes.comando), comando),
      h('label', {}, h('span', {}, S.ajustes.args), args),
      h('small', { class: 'ayuda' }, S.ajustes.argsAyuda),
      h('label', {}, h('span', {}, S.ajustes.icono), h('div', { class: 'fila-iconos' }, iconos, color)),
      h('label', {}, h('span', {}, S.perfiles.variable), penv),
      h('small', { class: 'ayuda' }, S.perfiles.variableAyuda),
      error,
      h('div', { class: 'acciones' }, boton(S.ajustes.cancelar, () => { editando = null; armar(); }), boton(nuevo ? S.ajustes.agregar : S.ajustes.guardar, ok, 'prim')));
    f.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); ok(); } });
    setTimeout(() => nombre.focus(), 0);
    return f;
  }

  // true when what the page knew about the key changed (then the Voice section needs redrawing)
  // Voice "On this computer": download state of the local model (main/voz-local.js). pedidoLocal = this window asked for the
  // download, so when it finishes the local mode is turned on by itself.
  let vozLocal = { instalado: false, bajando: false, hechos: 0, total: 0, error: '', idiomaSistema: 'english' }, pedidoLocal = false;
  async function leerLocal() { const antes = JSON.stringify(vozLocal); try { vozLocal = { ...vozLocal, ...(await window.paddock.voz.local.estado()) }; } catch {} return JSON.stringify(vozLocal) !== antes; }
  if (window.paddock.voz && window.paddock.voz.local) window.paddock.voz.local.alCambiar(async (e) => {
    vozLocal = { ...vozLocal, ...e };
    if (pedidoLocal && !e.bajando) { pedidoLocal = false; if (e.instalado) { await alGuardarAjustes({ voz: { ...(estado().ajustes.voz || {}), modo: 'local' } }); avisar(); } }
    if (!el.hidden && pestana === 'voz' && !editando) { const barra = cuerpo.querySelector('.voz-progreso'); if (barra && e.bajando) pintarProgreso(barra); else armar(); }
  });
  const mb = (n) => Math.round(n / 1e6);
  function pintarProgreso(barra) {
    const p = vozLocal.total ? vozLocal.hechos / vozLocal.total : 0;
    barra.querySelector('i').style.transform = `scaleX(${p.toFixed(3)})`;
    barra.setAttribute('aria-valuenow', String(Math.round(p * 100)));
    barra.nextElementSibling.textContent = S.voz.localBajando(mb(vozLocal.hechos), mb(vozLocal.total));
  }
  async function leerClave() { const antes = JSON.stringify(clave); try { clave = await window.paddock.voz.clave(); } catch {} return JSON.stringify(clave) !== antes; }
  // ---- Settings › Voice: Groq in two steps (recommended), a note for people who already dictate with their own app,
  // and "Advanced" (off / local command / any OpenAI-compatible API) folded away.
  const GROQ = Object.freeze({ url: 'https://api.groq.com/openai/v1', modelo: 'whisper-large-v3-turbo' });
  let vozAvanzado = false;
  // Third parties (Groq, the local model, Notion): a ? next to the name opens a short "what is this / what goes where /
  // Paddock is not affiliated" box. Folded by default; each one remembers whether it was left open.
  // t = { titulo, puntos: [], ajeno, links: [[texto, url]] }, extra = more <li> items.
  function ayudaTercero(id, t, extra = []) {
    const clave = 'paddock-ayuda-' + id;
    let ver = false; try { ver = localStorage.getItem(clave) === '1'; } catch {}
    const caja = h('div', { class: 'voz-que', hidden: !ver, 'data-ayuda': id },
      h('b', {}, t.titulo),
      h('ul', {}, ...t.puntos.map((p) => h('li', {}, p)), ...extra),
      h('p', {}, t.ajeno),
      h('div', { class: 'voz-que-links' }, ...t.links.map(([texto, url]) => h('a', { href: url, target: '_blank', rel: 'noopener' }, texto))));
    const b = h('button', { class: 'b-icono b-como' + (ver ? ' on' : ''), type: 'button', title: t.titulo, 'aria-label': t.titulo, 'aria-expanded': String(ver), on: { click: () => {
      ver = !ver; try { localStorage.setItem(clave, ver ? '1' : '0'); } catch {}
      b.classList.toggle('on', ver); b.setAttribute('aria-expanded', String(ver)); caja.hidden = !ver;
    } } }, icono('pregunta', 15));
    return { boton: b, caja };
  }
  // "On this computer": Download (with its size) → progress → on. Language and Remove once it is there.
  function tarjetaLocal(v) {
    const on = v.modo === 'local' && vozLocal.instalado;
    const cuerpoL = [];
    if (vozLocal.bajando) {
      const barra = h('div', { class: 'voz-progreso', role: 'progressbar', 'aria-label': S.voz.localTitulo, 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('i'));
      cuerpoL.push(h('div', { class: 'voz-bajando' }, barra, h('small', { class: 'ayuda' }), boton(S.voz.localCancelar, () => window.paddock.voz.local.cancelar(), 'fantasma')));
      requestAnimationFrame(() => pintarProgreso(barra));
    } else if (!vozLocal.instalado) {
      cuerpoL.push(h('div', { class: 'voz-acciones' }, boton(S.voz.localBajar(mb(vozLocal.total || 251846000)), async () => {
        pedidoLocal = true; vozLocal = { ...vozLocal, ...(await window.paddock.voz.local.bajar()) }; armar();
      }, 'prim'), h('small', { class: 'ayuda' }, S.voz.localRequisitos)));
      if (vozLocal.error) cuerpoL.push(h('small', { class: 'error' }, vozLocal.error));
    } else {
      cuerpoL.push(on
        ? h('div', { class: 'clave-puesta' }, h('span', { class: 'ok' }, icono('check', 13), S.voz.localLista), boton(S.voz.groqQuitar, () => guardar({ voz: { ...v, modo: 'off' } }), 'fantasma'))
        : h('div', { class: 'voz-acciones' }, boton(S.voz.localUsar, () => guardar({ voz: { ...v, modo: 'local' } }), 'prim')));
      const idiomas = h('select', { class: 'aj-campo', 'aria-label': S.voz.localIdioma, on: { change: (e) => guardar({ voz: { ...v, idioma: e.target.value } }) } },
        h('option', { value: '' }, S.voz.localIdiomaSistema(S.voz.idiomas[vozLocal.idiomaSistema] || vozLocal.idiomaSistema)),
        ...Object.entries(S.voz.idiomasCodigo).map(([c, n]) => h('option', { value: c, selected: v.idioma === c || undefined }, n)));
      cuerpoL.push(h('label', { class: 'voz-idioma' }, h('span', {}, S.voz.localIdioma), idiomas), h('small', { class: 'ayuda' }, S.voz.localIdiomaAyuda));
      cuerpoL.push(h('div', { class: 'voz-acciones' }, boton(S.voz.localBorrar(mb(vozLocal.total)), async () => {
        if (!(await confirmar({ titulo: S.voz.localBorrarTitulo, texto: S.voz.localBorrarTexto, si: S.voz.localBorrarSi, peligro: true }))) return;
        vozLocal = { ...vozLocal, ...(await window.paddock.voz.local.borrar()) };
        if (v.modo === 'local') await guardar({ voz: { ...v, modo: 'off' } }); else armar();
      }, 'fantasma')));
    }
    const { boton: bQue, caja: que } = ayudaTercero('local', S.terceros.local,
      vozLocal.carpeta ? [h('li', {}, S.terceros.carpeta, ' ', h('code', { class: 'mono', title: vozLocal.carpeta }, recortar(corta(vozLocal.carpeta, home), 60)))] : []);
    return h('div', { class: 'voz-opcion' + (on ? ' on' : '') },
      h('div', { class: 'voz-cab' }, h('b', {}, S.voz.localTitulo), bQue, h('span', { class: 'voz-insignia suave' }, S.voz.localInsignia)),
      h('p', {}, S.voz.localTexto), que, ...cuerpoL);
  }
  function seccionVoz(a) {
    const v = a.voz || { modo: 'off', comando: '', url: '', modelo: '' };
    const cambiar = (parcial) => guardar({ voz: { ...v, ...parcial } });
    const esGroq = v.modo === 'api' && /(^|\/\/)api\.groq\.com\//.test(v.url || '');
    const listo = (v.modo === 'api' && clave.hay) || (v.modo === 'command' && !!(v.comando || '').trim()) || (v.modo === 'local' && vozLocal.instalado);
    const partes = [];
    if (listo) partes.push(h('div', { class: 'voz-listo', role: 'status' }, icono('check', 14), h('span', {}, S.voz.listoEstado(esGroq ? S.voz.comoGroq : v.modo === 'api' ? S.voz.comoApi : v.modo === 'local' ? S.voz.comoLocal : S.voz.comoComando))));

    // Groq: 1) get the key (opens the browser) 2) paste it → URL, model and mode are set by themselves.
    const kg = h('input', { type: 'password', class: 'mono aj-campo', placeholder: S.voz.clavePlaceholder, 'aria-label': S.voz.clave, autocomplete: 'off', spellcheck: 'false', maxlength: '500', disabled: !clave.seguro });
    const errorG = h('small', { class: 'error' });
    const activarGroq = async () => {
      const k = kg.value.trim(); if (!k) { kg.focus(); return; }
      try {
        await alGuardarAjustes({ voz: { ...v, modo: 'api', url: GROQ.url, modelo: GROQ.modelo } });
        clave = await window.paddock.voz.guardarClave(k); kg.value = ''; avisar();
      } catch { errorG.textContent = S.voz.claveError; return; }
      armar();
    };
    kg.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); activarGroq(); } });
    const cuerpoGroq = esGroq && clave.hay
      ? h('div', { class: 'clave-puesta' }, h('span', { class: 'ok' }, icono('check', 13), S.voz.groqLista),
          boton(S.voz.groqQuitar, async () => { clave = await window.paddock.voz.borrarClave(); await guardar({ voz: { ...v, modo: 'off' } }); }, 'fantasma'))
      : h('ol', { class: 'voz-pasos' },
          h('li', {}, h('a', { class: 'boton chico', href: S.voz.groqUrl, target: '_blank', rel: 'noopener' }, S.voz.groqPaso1, icono('flecha', 12))),
          h('li', {}, h('span', { class: 'voz-paso-et' }, S.voz.groqPaso2), h('div', { class: 'clave-nueva' }, kg, boton(S.voz.groqGuardar, activarGroq, 'prim'))));
    const ayGroq = ayudaTercero('groq', S.terceros.groq);
    partes.push(h('div', { class: 'voz-opcion' + (esGroq && clave.hay ? ' on' : '') },
      h('div', { class: 'voz-cab' }, h('b', {}, S.voz.groqTitulo), ayGroq.boton, h('span', { class: 'voz-insignia' }, S.voz.groqInsignia)),
      h('p', {}, S.voz.groqTexto), ayGroq.caja, cuerpoGroq, errorG,
      clave.seguro ? '' : h('small', { class: 'ayuda' }, S.voz.sinAlmacen)));

    partes.push(tarjetaLocal(v));

    partes.push(h('div', { class: 'voz-opcion' },
      h('div', { class: 'voz-cab' }, h('b', {}, S.voz.otraAppTitulo)),
      h('p', {}, S.voz.otraAppTexto)));

    // Advanced: what was there before (off / local command / any OpenAI-compatible API).
    const segmentos = h('div', { class: 'segmentado', role: 'group', 'aria-label': S.voz.modo }, [['off', S.voz.apagado], ['command', S.voz.comando], ['api', S.voz.api]].map(([m, t]) =>
      h('button', { class: v.modo === m ? 'on' : '', 'aria-pressed': String(v.modo === m), on: { click: () => cambiar({ modo: m }) } }, t)));
    const campo = (clave_, valor, extra = {}) => { const i = h('input', { value: valor, spellcheck: 'false', autocomplete: 'off', maxlength: '1000', ...extra }); i.addEventListener('change', () => cambiar({ [clave_]: i.value.trim() })); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); i.blur(); } }); return i; };
    const av = [fila(S.voz.modo, null, segmentos)];
    if (v.modo === 'command') av.push(h('div', { class: 'form-agente form-voz' },
      h('label', {}, h('span', {}, S.voz.comandoEt), campo('comando', v.comando, { class: 'mono', placeholder: S.voz.comandoPlaceholder, 'aria-label': S.voz.comandoEt })),
      h('small', { class: 'ayuda' }, S.voz.comandoAyuda)));
    if (v.modo === 'api') {
      const k = h('input', { type: 'password', class: 'mono', placeholder: S.voz.clavePlaceholder, 'aria-label': S.voz.clave, autocomplete: 'off', spellcheck: 'false', maxlength: '500', disabled: !clave.seguro });
      const guardarClave = async () => {
        if (!k.value.trim()) return;
        try { clave = await window.paddock.voz.guardarClave(k.value); k.value = ''; avisar(); } catch (e) { clave = { ...clave }; guardado.textContent = S.voz.claveError; guardado.classList.add('ver'); }
        armar();
      };
      k.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); guardarClave(); } });
      av.push(h('div', { class: 'form-agente form-voz' },
        h('label', {}, h('span', {}, S.voz.url), campo('url', v.url, { class: 'mono', placeholder: 'https://api.openai.com/v1', 'aria-label': S.voz.url })),
        h('small', { class: 'ayuda' }, S.voz.urlAyuda),
        h('label', {}, h('span', {}, S.voz.modelo), campo('modelo', v.modelo, { class: 'mono', placeholder: 'whisper-1', 'aria-label': S.voz.modelo })),
        h('label', {}, h('span', {}, S.voz.clave), clave.hay
          ? h('div', { class: 'clave-puesta' }, h('span', { class: 'ok' }, icono('check', 13), S.voz.clavePuesta),
              boton(S.voz.quitarClave, async () => { clave = await window.paddock.voz.borrarClave(); avisar(); armar(); }, 'fantasma'))
          : h('div', { class: 'clave-nueva' }, k, boton(S.voz.guardarClave, guardarClave, 'prim'))),
        h('small', { class: 'ayuda' }, clave.seguro ? S.voz.claveAyuda : S.voz.sinAlmacen)));
    }
    const plegable = h('details', { class: 'aj-avanzado', open: vozAvanzado || undefined },
      h('summary', {}, icono('abajo', 12), h('span', {}, S.voz.avanzado), h('small', {}, S.voz.avanzadoAyuda)),
      h('small', { class: 'ayuda' }, S.voz.ayuda), ...av);
    plegable.addEventListener('toggle', () => { vozAvanzado = plegable.open; });
    partes.push(plegable);
    return seccion('', ...partes);
  }

  // ---- Settings › Second brain: where notes come from (a folder or Notion), what opens them, memory for every new agent.
  function seccionCerebro(a, n) {
    const segmentado = (etiqueta, opciones, actual, fn) => h('div', { class: 'segmentado', role: 'group', 'aria-label': etiqueta },
      opciones.map(([v, t]) => h('button', { class: actual === v ? 'on' : '', 'aria-pressed': String(actual === v), on: { click: () => fn(v) } }, t)));
    const fuente = a.fuenteNotas || 'carpeta';
    const partes = [(() => { const f = fila(S.ajustes.fuente, S.ajustes.fuenteAyuda, segmentado(S.ajustes.fuente, [['carpeta', S.ajustes.fuenteCarpeta], ['notion', S.ajustes.fuenteNotion]], fuente,
      (v) => { if (v !== fuente) guardar({ fuenteNotas: v }); })); f.classList.add('apilada'); return f; })()];
    if (fuente === 'notion') {
      const k = h('input', { type: 'password', class: 'mono aj-campo', placeholder: S.ajustes.notionClavePlaceholder, 'aria-label': S.ajustes.notionClave, autocomplete: 'off', spellcheck: 'false', maxlength: '500', disabled: !notion.seguro });
      const guardarK = async () => {
        if (!k.value.trim()) return;
        try { await window.paddock.notion.guardarClave(k.value); k.value = ''; await leerNotion(); avisar(); window.paddock.notion.sincronizar(); } catch { guardado.textContent = S.voz.claveError; guardado.classList.add('ver'); }
        armar();
      };
      k.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); guardarK(); } });
      const cuando = notion.ultima ? new Date(notion.ultima).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
      const estadoTxt = notion.sincronizando ? S.ajustes.notionSincronizando(...(notion.progreso || [])) : notion.error ? notion.error : notion.resultado ? S.ajustes.notionHecho(notion.resultado, cuando) : n ? S.ajustes.bovedaNotas(n) : S.ajustes.notionNunca;
      const ayNotion = ayudaTercero('notion', S.terceros.notion);
      partes.push(h('div', { class: 'aj-notion' },
        h('div', { class: 'aj-tercero' }, h('small', { class: 'ayuda' }, S.ajustes.notionPasos), ayNotion.boton), ayNotion.caja,
        h('div', { class: 'aj-notion-clave' }, notion.hay
          ? h('div', { class: 'clave-puesta' }, h('span', { class: 'ok' }, icono('check', 13), S.ajustes.notionPuesta),
              boton(S.ajustes.notionQuitar, async () => { await window.paddock.notion.borrarClave(); await leerNotion(); avisar(); armar(); }, 'fantasma'))
          : h('div', { class: 'clave-nueva' }, k, boton(S.ajustes.notionGuardar, guardarK, 'prim'))),
        h('small', { class: 'ayuda' }, notion.seguro ? S.ajustes.notionPrivacidad : S.ajustes.notionSinAlmacen),
        h('div', { class: 'aj-ruta' }, h('small', { class: 'ayuda' + (notion.error ? ' error' : ''), 'data-notion-estado': '' }, estadoTxt),
          notion.hay ? boton(S.ajustes.notionSync, () => { notion = { ...notion, sincronizando: true }; armar(); window.paddock.notion.sincronizar(); }, notion.sincronizando ? 'fantasma' : '') : '')));
    } else {
      partes.push(fila(S.ajustes.boveda, a.boveda ? S.ajustes.bovedaNotas(n) : S.ajustes.bovedaVacia),
        h('div', { class: 'aj-ruta' }, ruta(a.boveda, S.ajustes.sinElegir),
          boton(a.boveda ? S.ajustes.cambiar : S.ajustes.elegir, async () => { const c = await window.paddock.elegirCarpeta(S.obsidian.dialogo); if (c) guardar({ boveda: c, fuenteNotas: 'carpeta' }); }),
          a.boveda ? boton(S.ajustes.quitar, () => guardar({ boveda: '' })) : ''));
    }
    const app = h('select', { 'aria-label': S.ajustes.notasApp, 'data-ajuste': 'notasApp' }, S.ajustes.notasApps.map(([v, t]) => h('option', { value: v, selected: (a.notasApp || 'obsidian') === v }, t)));
    app.addEventListener('change', () => guardar({ notasApp: app.value }));
    partes.push(fila(S.ajustes.notasApp, S.ajustes.notasAppAyuda, app));
    if (a.notasApp === 'comando') partes.push(fila(S.ajustes.notasComando, S.ajustes.notasComandoAyuda, campoTexto(a.notasComando || '', (v) => guardar({ notasComando: v.trim() }), 'logseq {file}', 300)));
    partes.push(fila(S.ajustes.memoriaAuto, S.ajustes.memoriaAutoAyuda, interruptor(a.memoriaAuto, (v) => guardar({ memoriaAuto: v }), S.ajustes.memoriaAuto)));
    return seccion('', ...partes);
  }

  // App icons: the list with an on/off switch and remove, and the add form.
  function seccionApps(a) {
    const apps = a.apps || [];
    const guardarApps = async (lista) => { await guardar({ apps: lista }); };
    const filas = apps.map((x) => h('div', { class: 'agente-fila app-fila' },
      h('span', { class: 'app-mono' }, monograma(x.nombre)),
      h('div', { class: 'txt' }, h('b', {}, x.nombre), h('small', {}, x.tipo === 'proceso' ? S.apps.detalleProceso(x.proceso) : x.tipo === 'navegador' ? S.apps.detalleNavegador(x.titulo) : S.apps.detalleVentana((x.clases || []).join(', ')))),
      x.tipo === 'ventana' ? h('label', { class: 'app-bloque', title: S.apps.bloqueAyuda }, h('small', {}, S.apps.bloque), interruptor(!!x.bloque, (v) => guardarApps(apps.map((y) => (y.id === x.id ? { ...y, bloque: v } : y))), `${S.apps.bloque}: ${x.nombre}`)) : '',
      interruptor(x.activa !== false, (v) => guardarApps(apps.map((y) => (y.id === x.id ? { ...y, activa: v } : y))), `${S.apps.activar}: ${x.nombre}`),
      h('button', { class: 'b-icono', title: S.apps.quitar, 'aria-label': `${S.apps.quitar} ${x.nombre}`, on: { click: () => guardarApps(apps.filter((y) => y.id !== x.id)) } }, icono('basura', 14))));
    let form = '';
    if (editando === 'app') {
      const nombre = h('input', { placeholder: 'Spotify', maxlength: '30', spellcheck: 'false', 'aria-label': S.apps.nombre });
      const tipo = h('select', { 'aria-label': S.apps.tipo }, h('option', { value: 'ventana' }, S.apps.tipoVentana), h('option', { value: 'navegador' }, S.apps.tipoNavegador));
      const texto = h('input', { placeholder: 'spotify', maxlength: '80', spellcheck: 'false', 'aria-label': S.apps.clase });
      const abrir = h('input', { placeholder: 'spotify', maxlength: '300', spellcheck: 'false', 'aria-label': S.apps.comando });
      const lblTexto = h('span', {}, S.apps.clase), lblAbrir = h('span', {}, S.apps.comando);
      const error = h('small', { class: 'error' });
      tipo.addEventListener('change', () => {
        const nav = tipo.value === 'navegador';
        lblTexto.textContent = nav ? S.apps.tituloTexto : S.apps.clase; lblAbrir.textContent = nav ? S.apps.url : S.apps.comando;
        texto.placeholder = nav ? 'Gmail' : 'spotify'; abrir.placeholder = nav ? 'https://mail.google.com' : 'spotify';
      });
      const ok = async () => {
        const r = appDesdeForm({ nombre: nombre.value, tipo: tipo.value, texto: texto.value, abrir: abrir.value }, apps);
        if (r.error) { error.textContent = r.error; return; }
        editando = null; await guardarApps([...apps, r.app]);
      };
      form = h('div', { class: 'form-agente form-perfil' },
        h('label', {}, h('span', {}, S.apps.nombre), nombre), h('label', {}, h('span', {}, S.apps.tipo), tipo),
        h('label', {}, lblTexto, texto), h('label', {}, lblAbrir, abrir), error,
        h('div', { class: 'acciones' }, boton(S.apps.cancelar, () => { editando = null; armar(); }), boton(S.apps.crear, ok, 'prim')));
      form.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); ok(); } });
      setTimeout(() => nombre.focus(), 0);
    } else if (apps.length < 12) form = h('div', { class: 'acciones izq' }, boton(S.apps.agregar, () => { editando = 'app'; armar(); }, 'prim'));
    return h('div', { id: 'aj-apps' }, seccion('', h('small', { class: 'ayuda' }, S.apps.ayuda), h('div', { class: 'agentes-lista' }, filas.length ? filas : h('small', { class: 'ayuda vacio' }, S.apps.vacio)), form));
  }

  function formPerfil() {
    const conPerfiles = estado().agentes.filter((a) => a.perfilEnv);
    if (!conPerfiles.length) return h('small', { class: 'ayuda' }, S.perfiles.sinAgentes);
    const nombre = h('input', { placeholder: 'Work', maxlength: '40', spellcheck: 'false', 'aria-label': S.perfiles.nombre });
    const agente = h('select', { 'aria-label': S.perfiles.agente }, conPerfiles.map((a) => h('option', { value: a.id }, a.nombre)));
    const color = h('input', { type: 'color', value: COLORES_PERFIL[estado().perfiles.length % COLORES_PERFIL.length], 'aria-label': S.perfiles.color });
    const error = h('small', { class: 'error' });
    const ok = async () => {
      if (!nombre.value.trim()) { error.textContent = S.perfiles.faltaNombre; return; }
      editando = null;
      await guardarPerfiles([...estado().perfiles.map((p) => ({ id: p.id, nombre: p.nombre, agente: p.agente, color: p.color })), { nombre: nombre.value.trim(), agente: agente.value, color: color.value }]);
    };
    const f = h('div', { class: 'form-agente form-perfil' },
      h('label', {}, h('span', {}, S.perfiles.nombre), nombre), h('label', {}, h('span', {}, S.perfiles.agente), agente),
      h('label', {}, h('span', {}, S.perfiles.color), h('div', { class: 'fila-iconos' }, color)), error,
      h('div', { class: 'acciones' }, boton(S.perfiles.cancelar, () => { editando = null; armar(); }), boton(S.perfiles.crear, ok, 'prim')));
    f.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); ok(); } });
    setTimeout(() => nombre.focus(), 0);
    return f;
  }

  function armar() {
    const { ajustes: a, agentes } = estado();
    const perfiles = estado().perfiles || [];
    const n = notas();
    const letra = h('span', { class: 'valor' }, `${a.letra} px`);
    const cambiarLetra = (d) => guardar({ letra: Math.min(22, Math.max(9, a.letra + d)) });
    const colorLibre = h('input', { type: 'color', value: a.acento, title: S.ajustes.otroColor, 'aria-label': S.ajustes.otroColor });
    colorLibre.addEventListener('change', () => guardar({ acento: colorLibre.value }));
    const listaAg = agentes.map((ag) => editando === ag.id ? formAgente(ag) : h('div', { class: 'agente-fila' },
      fichaAgente(ag, 22),
      h('span', { class: 'txt' }, h('b', {}, ag.nombre), h('small', { class: 'mono' }, [ag.comando, ...ag.args].join(' '))),
      h('span', { class: 'estado-ag' + (ag.instalado ? ' si' : '') }, ag.instalado ? S.ajustes.instalado : S.selector.noInstalado),
      h('button', { class: 'b-icono', title: S.ajustes.editar, 'aria-label': `${S.ajustes.editar} ${ag.nombre}`, on: { click: () => { editando = ag.id; armar(); } } }, icono('lapiz', 14)),
      h('button', { class: 'b-icono', title: S.ajustes.borrar, 'aria-label': `${S.ajustes.borrar} ${ag.nombre}`, on: { click: async () => {
        if (await confirmar({ titulo: S.ajustes.borrarTitulo(ag.nombre), texto: S.ajustes.borrarTexto, si: S.ajustes.borrar, peligro: true }))
          guardarAgentes(estado().agentes.filter((x) => x.id !== ag.id));
      } } }, icono('basura', 14))));

    const listaPerfiles = perfiles.map((p) => {
      const ag = agentes.find((x) => x.id === p.agente);
      return h('div', { class: 'agente-fila perfil-ajuste' },
        h('span', { class: 'perfil-cab', style: { '--c': p.color } }, h('i'), p.nombre),
        h('span', { class: 'txt' }, h('b', {}, ag ? ag.nombre : p.agente), h('small', { class: 'mono', title: p.ruta }, `…/perfiles/${p.id}`)),
        h('button', { class: 'b-icono', title: S.perfiles.borrar, 'aria-label': `${S.perfiles.borrar} ${p.nombre}`, on: { click: async () => {
          if (await confirmar({ titulo: S.perfiles.borrarTitulo(p.nombre), texto: S.perfiles.borrarTexto, si: S.perfiles.borrar, peligro: true }))
            guardarPerfiles(estado().perfiles.filter((x) => x.id !== p.id));
        } } }, icono('basura', 14)));
    });

    const carpetaDefecto = seccion(S.ajustes.secConsolas,
      fila(S.ajustes.carpetaDefecto, S.ajustes.carpetaDefectoAyuda),
      h('div', { class: 'aj-ruta' }, ruta(a.carpeta, corta(home, home) + ' ' + S.ajustes.carpetaPersonal),
        boton(S.ajustes.elegir, async () => { const c = await window.paddock.elegirCarpeta(S.ajustes.carpetaDialogo); if (c) guardar({ carpeta: c }); }),
        a.carpeta ? boton(S.ajustes.quitar, () => guardar({ carpeta: '' })) : ''),
      (() => { const f = fila(S.ajustes.abrirAgentes, S.ajustes.abrirAgentesAyuda, h('div', { class: 'segmentado', role: 'group', 'aria-label': S.ajustes.abrirAgentes },
        [['fuera', S.ajustes.abrirFuera], ['dentro', S.ajustes.abrirDentro]].map(([v, t]) => h('button', { class: a.abrirAgentes === v ? 'on' : '', 'aria-pressed': String(a.abrirAgentes === v), on: { click: () => guardar({ abrirAgentes: v }) } }, t))));
        f.classList.add('apilada'); return f; })(),
      fila(S.ajustes.letra, S.ajustes.letraAyuda,
        h('div', { class: 'paso' }, h('button', { class: 'b-icono', 'aria-label': S.ajustes.menos, on: { click: () => cambiarLetra(-0.5) } }, icono('menos', 14)), letra,
          h('button', { class: 'b-icono', 'aria-label': S.ajustes.mas, on: { click: () => cambiarLetra(0.5) } }, icono('mas', 14)))));
    const plegable = h('details', { class: 'aj-avanzado', open: avanzado || undefined },
      h('summary', {}, icono('abajo', 12), h('span', {}, S.ajustes.avanzado), h('small', {}, S.ajustes.avanzadoAyuda)),
      fila(S.ajustes.espacioAgentes, S.ajustes.espacioAgentesAyuda, campoTexto(a.espacioAgentes, (v) => guardar({ espacioAgentes: /^[1-9][0-9]{0,2}$/.test(v.trim()) ? v.trim() : 'auto' }), 'auto', 8)),
      fila(S.ajustes.terminal, S.ajustes.terminalAyuda, campoTexto(a.terminal, (v) => guardar({ terminal: v.trim() || 'auto' }), 'auto', 120)),
      (estado().terminales || []).length ? h('div', { class: 'aj-chips', 'data-terminales': '' }, h('small', { class: 'ayuda' }, S.ajustes.terminalesHay),
        ['auto', ...estado().terminales].map((t) => h('button', { class: 'aj-chip' + (a.terminal === t ? ' on' : ''), 'aria-pressed': String(a.terminal === t), on: { click: () => guardar({ terminal: t }) } }, t))) : '',
      fila(S.externas.terminalesEt, S.externas.terminalesAyuda, campoTexto((a.terminalesClases || []).join(', '), (v) => guardar({ terminalesClases: v.split(/[,\s]+/).filter(Boolean) }), 'alacritty, kitty, foot', 400)));
    plegable.addEventListener('toggle', () => { avanzado = plegable.open; });

    const paginas = {
      general: () => [carpetaDefecto,
        seccion(S.ajustes.secInicio,
          fila(S.ajustes.guiaVacia, S.ajustes.guiaVaciaAyuda, interruptor(a.guiaVacia !== false, (v) => guardar({ guiaVacia: v }), S.ajustes.guiaVacia))),
        seccion(S.ajustes.secAvisos,
          fila(S.ajustes.notif, S.ajustes.notifAyuda, interruptor(a.notificaciones, (v) => guardar({ notificaciones: v }), S.ajustes.notif)),
          fila(S.atasco.ajuste, S.atasco.ajusteAyuda, h('div', { class: 'segmentado', role: 'group', 'aria-label': S.atasco.ajuste },
            [0, 5, 10, 20].map((m) => h('button', { class: (a.atasco ?? 10) === m ? 'on' : '', 'aria-pressed': String((a.atasco ?? 10) === m), on: { click: () => guardar({ atasco: m }) } }, m ? S.atasco.minutos(m) : S.atasco.apagado)))),
          fila(S.ajustes.pegado, S.ajustes.pegadoAyuda, interruptor(a.avisarPegado, (v) => guardar({ avisarPegado: v }), S.ajustes.pegado)),
          fila(S.ajustes.avisoPlan, S.ajustes.avisoPlanAyuda, h('select', { class: 'aj-campo', 'aria-label': S.ajustes.avisoPlan, 'data-ajuste': 'avisoPlan', on: { change: (e) => guardar({ avisoPlan: Number(e.target.value) }) } },
            [0, 50, 75, 90].map((n) => h('option', { value: String(n), selected: (a.avisoPlan || 0) === n }, n ? S.ajustes.avisoPlanPct(n) : S.ajustes.avisoPlanNo)))),
          fila(S.ajustes.avisoUsd, S.ajustes.avisoUsdAyuda, campoTexto(a.avisoUsd ? String(a.avisoUsd) : '', (v) => guardar({ avisoUsd: Number(String(v).replace(/[^0-9.]/g, '')) || 0 }), '0', 8))),
        h('section', {}, plegable),
        h('small', { class: 'ayuda aj-independiente' }, S.terceros.independiente)],
      agentes: () => [
        seccion(S.ajustes.secAgentes,
          h('div', { class: 'agentes-lista' }, listaAg),
          editando === 'nuevo' ? formAgente(null) : h('div', { class: 'acciones izq' },
            boton(S.ajustes.agregarAgente, () => { editando = 'nuevo'; armar(); }, 'prim'),
            boton(S.ajustes.restaurar, async () => {
              if (await confirmar({ titulo: S.ajustes.restaurarTitulo, texto: S.ajustes.restaurarTexto, si: S.ajustes.restaurarSi })) {
                await window.paddock.ajustes.restaurarAgentes().then((l) => alGuardarAgentes(null, l)); avisar(); armar();
              }
            }, 'fantasma'))),
        seccion(S.perfiles.seccion,
          h('small', { class: 'ayuda' }, S.perfiles.ayuda),
          h('div', { class: 'agentes-lista' }, listaPerfiles.length ? listaPerfiles : h('small', { class: 'ayuda vacio' }, S.perfiles.vacio)),
          editando === 'perfil' ? formPerfil() : h('div', { class: 'acciones izq' }, boton(S.perfiles.agregar, () => { editando = 'perfil'; armar(); }, 'prim')))],
      notas: () => [seccionCerebro(a, n)],
      apariencia: () => [seccion('',
        fila(S.ajustes.tema, S.ajustes.temaAyuda, h('div', { class: 'segmentado', role: 'group', 'aria-label': S.ajustes.tema },
          [['oscuro', S.ajustes.oscuro], ['claro', S.ajustes.claro]].map(([v, t]) => h('button', { class: (a.tema || 'oscuro') === v ? 'on' : '', 'data-tema': v, 'aria-pressed': String((a.tema || 'oscuro') === v), on: { click: () => guardar({ tema: v }) } }, t)))),
        fila(S.ajustes.vidrio, S.ajustes.vidrioAyuda, interruptor(a.vidrio !== false, (v) => guardar({ vidrio: v }), S.ajustes.vidrio)),
        fila(S.ajustes.fondo, S.ajustes.fondoAyuda, filaFondo(a)),
        fila(S.ajustes.atenuar, S.ajustes.atenuarAyuda, interruptor(a.atenuar !== false, (v) => guardar({ atenuar: v }), S.ajustes.atenuar)),
        fila(S.ajustes.acento, null,
          h('div', { class: 'muestras' }, ACENTOS.map(([c, nom]) => h('button', {
            class: 'muestra' + (c === a.acento ? ' activa' : ''), title: nom, 'aria-label': nom, style: { '--m': c }, on: { click: () => guardar({ acento: c }) },
          })), h('label', { class: 'muestra libre' + (ACENTOS.some(([c]) => c === a.acento) ? '' : ' activa'), title: S.ajustes.otroColor, style: { '--m': a.acento } }, colorLibre))))],
      apps: () => [seccionApps(a)],
      voz: () => [seccionVoz(a)],
    };
    pintarPestanas();
    cuerpo.replaceChildren(intro(S.ajustes.intro[pestana]), ...paginas[pestana]());
  }

  function abrir() { editando = null; armar(); Promise.all([leerClave(), window.paddock.notion ? leerNotion().then(() => true) : false, window.paddock.voz.local ? leerLocal() : false]).then(([cambio, nt, vl]) => { if ((cambio || nt || vl) && !editando && !el.hidden) armar(); }); el.hidden = false; requestAnimationFrame(() => el.classList.add('abierto')); addEventListener('keydown', esc, true); }
  function cerrar() { el.classList.remove('abierto'); removeEventListener('keydown', esc, true); setTimeout(() => { if (!el.classList.contains('abierto')) el.hidden = true; }, 180); }
  const esc = (e) => { if (e.key === 'Escape' && !document.querySelector('.velo-dialogo')) { e.preventDefault(); if (editando) { editando = null; armar(); } else cerrar(); } };
  // From the console picker: Settings open on Agents with the new-agent form (or the form of one agent), scrolled into view.
  function agente(id) {
    if (el.hidden || !el.classList.contains('abierto')) abrir();
    editando = id; pestana = 'agentes'; armar();
    requestAnimationFrame(() => { const f = cuerpo.querySelector('.form-agente:not(.form-voz):not(.form-perfil)'); if (f) f.scrollIntoView({ block: 'center', behavior: 'smooth' }); });
  }
  function abrirEn(p) { if (el.hidden || !el.classList.contains('abierto')) abrir(); irA(p); }
  return { agente, abrirEn, abrir, cerrar, alternar: () => (el.hidden || !el.classList.contains('abierto') ? abrir() : cerrar()), refrescar: () => { if (!el.hidden) armar(); }, get abierto() { return !el.hidden; } };
}
