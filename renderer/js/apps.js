// Small right-click menu for an app (dock icon or app block on the board). items: [{ txt, sub, ic, fn }].
let menuAbierto = null;
export function menuApp(x, y, items, { haciaAbajo = false } = {}) {
  if (menuAbierto) menuAbierto();
  const el = h('div', { class: 'flotante menu-cab menu-app', role: 'menu' }, ...items.map((it) => h('button', { class: 'fila', role: 'menuitem', on: { click: () => { cerrar(true); it.fn(); } } },
    it.app ? iconoMenu(it) : icono(it.ic, 14), h('span', { class: 'txt' }, h('b', {}, it.txt), it.sub ? h('small', {}, it.sub) : ''))));
  const fuera = (e) => { if (!el.contains(e.target)) cerrar(); };
  const antes = document.activeElement;   // focus goes back there when the menu closes
  // Esc closes; arrows, Home and End move between the items; Tab closes instead of leaving a stray menu behind.
  const tecla = (e) => {
    const bs = [...el.querySelectorAll('button')], i = bs.indexOf(document.activeElement);
    const ir = (k) => { e.preventDefault(); e.stopPropagation(); bs[(k + bs.length) % bs.length].focus(); };
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(true); }
    else if (e.key === 'ArrowDown') ir(i + 1); else if (e.key === 'ArrowUp') ir(i < 0 ? -1 : i - 1);
    else if (e.key === 'Home') ir(0); else if (e.key === 'End') ir(-1);
    else if (e.key === 'Tab') cerrar(false);
  };
  function cerrar(devolver = false) {
    el.remove(); removeEventListener('pointerdown', fuera, true); removeEventListener('keydown', tecla, true); if (menuAbierto === cerrar) menuAbierto = null;
    if (devolver && antes && antes.isConnected && typeof antes.focus === 'function') antes.focus({ preventScroll: true });
  }
  document.body.append(el);
  el.style.left = Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, x)) + 'px';
  el.style.top = Math.max(8, Math.min(innerHeight - el.offsetHeight - 8, haciaAbajo ? y : y - el.offsetHeight - 6)) + 'px';
  addEventListener('pointerdown', fuera, true); addEventListener('keydown', tecla, true);
  menuAbierto = cerrar;
  const b = el.querySelector('button'); if (b) b.focus();
  return el;
}
// A menu row of an app shows its real icon (the generic one until it arrives, or when it has none).
function iconoMenu(it) {
  const caja = h('span', { class: 'menu-ico-app' }, icono(it.ic, 14));
  window.paddock.apps.icono(it.app).then((u) => { if (typeof u === 'string' && u.startsWith('data:image/')) caja.replaceChildren(h('img', { src: u, alt: '', draggable: 'false' })); }).catch(() => {});
  return caja;
}
// Show an app on the board (on = true) or keep it in the dock; alAjustes gets the saved settings.
export async function ponerEnTablero(id, nombre, on, { avisar = () => {}, alAjustes = () => {} } = {}) {
  const r = await window.paddock.apps.tablero(id, on).catch((e) => ({ ok: false, error: String((e && e.message) || e) }));
  if (!r || !r.ok) { avisar(S.apps.fallo(r && r.error), 'mal'); return false; }
  alAjustes(r.ajustes); avisar(on ? S.apps.enTablero(nombre) : S.apps.enDock(nombre), '', 2500);
  return true;
}

// The apps dock: a small strip of icons at the bottom-left edge of the board, one per app of Settings › App icons.
// Lit = the app is running, dim = it is not; a tiny badge shows its workspace number ("hidden" for a scratchpad). A click brings the app
// to you (the main process moves it out of the scratchpad and focuses it, or opens it and focuses it when it appears). Never maximizes.
import { h } from './dom.js';
import { icono } from './iconos.js';
import { S } from './strings.js';
import { monograma, claseIcono, etiquetaInsignia, tituloIcono, partirDock, conteoVentanas } from './apps-core.js';
import { abrirAgregarApp } from './agregar-app.js';

export function crearDock({ avisar = () => {}, apps = () => [], alAjustes = () => {}, abrirAjustes = () => {} } = {}) {
  const el = h('nav', { class: 'dock-apps', id: 'dock-apps', 'aria-label': S.apps.aria, hidden: true });
  document.body.append(el);
  // Too many icons for the width: the dock scrolls sideways. The mouse wheel scrolls it (its scrollbar is hidden)
  // and a soft edge says there is more on that side.
  const bordes = () => {
    const max = el.scrollWidth - el.clientWidth;
    el.classList.toggle('mas-izq', max > 2 && el.scrollLeft > 2);
    el.classList.toggle('mas-der', max > 2 && el.scrollLeft < max - 2);
  };
  el.addEventListener('wheel', (e) => {
    if (el.scrollWidth <= el.clientWidth + 1 || e.ctrlKey) return;
    const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    el.scrollLeft += e.deltaMode === 1 ? d * 40 : d;
  }, { passive: false });
  el.addEventListener('scroll', bordes, { passive: true });
  new ResizeObserver(bordes).observe(el);
  const icos = new Map();      // app id → data URL | null (null: monogram)
  const fallos = new Map();    // app id → when its icon last came back empty (asked again after 30 s: an app may install its icon later)
  const pedidos = new Set();   // ids being asked for
  const botones = new Map();   // app id → { b, img, mono, ins }
  let lista = [];
  let inicio = null;   // what sits first in the dock, before the icons (the small Now playing player)

  function iconoDe(id) {
    if (icos.get(id) === null && Date.now() - (fallos.get(id) || 0) > 30000) icos.delete(id);
    if (icos.has(id) || pedidos.has(id)) return;
    pedidos.add(id);
    window.paddock.apps.icono(id).then((u) => { const ok = typeof u === 'string' && u.startsWith('data:image/'); icos.set(id, ok ? u : null); if (!ok) fallos.set(id, Date.now()); pedidos.delete(id); pintar(); }).catch(() => { icos.set(id, null); fallos.set(id, Date.now()); pedidos.delete(id); });
  }

  // Click = open the app and give it a live block on the board; the right-click menu's first row only opens it.
  async function clic(x, { tarjeta = true } = {}) {
    const b = botones.get(x.id);
    if (!b || b.yendo) return;
    if (x.tipo === 'proceso') return;                       // the top bar has no window: the tooltip says what it is
    b.yendo = true; b.b.classList.add('yendo');
    if (x.estado === 'closed') avisar(S.apps.abriendo(x.nombre), '', 2500);
    const r = await window.paddock.apps.ir(x.id).catch((e) => ({ ok: false, error: String((e && e.message) || e) }));
    b.yendo = false; b.b.classList.remove('yendo');
    if (!r || !r.ok) { avisar(S.apps.fallo(r && r.error), 'mal'); return; }
    const conf = (apps() || []).find((a) => a.id === x.id);
    if (tarjeta && (x.tipo === 'ventana' || x.auto) && !(conf && conf.bloque)) ponerEnTablero(x.id, x.nombre, true, { avisar, alAjustes });
  }

  // Right-click on an icon: show it on the board as a live block (window apps, the configured ones and the ones found by themselves).
  function menu(x, cx, cy) {
    const conf = (apps() || []).find((a) => a.id === x.id);
    const items = [];
    if (x.tipo !== 'proceso') items.push({ txt: S.apps.soloAbrir, sub: S.apps.soloAbrirSub, ic: 'externa', fn: () => clic(x, { tarjeta: false }) });
    if (x.tipo === 'ventana' || x.auto) {
      const en = !!(conf && conf.bloque);
      items.push(en ? { txt: S.apps.menuNoTablero, sub: S.apps.menuNoTableroSub, ic: 'minimizar', fn: () => ponerEnTablero(x.id, x.nombre, false, { avisar, alAjustes }) }
        : { txt: S.apps.menuTablero, sub: S.apps.menuTableroSub, ic: 'maximizar', fn: () => ponerEnTablero(x.id, x.nombre, true, { avisar, alAjustes }) });
    }
    if (conf) {   // the user's own icons: move and remove right here (automatic ones come and go with their windows)
      const cambiar = (p) => p.then((r) => { if (r && r.ok) alAjustes(r.ajustes); else avisar(S.apps.fallo(r && r.error), 'mal'); }).catch((e) => avisar(S.apps.fallo(String((e && e.message) || e)), 'mal'));
      const conf2 = (apps() || []).filter((a) => a.activa !== false), i = conf2.findIndex((a) => a.id === x.id);
      if (i > 0) items.push({ txt: S.apps.moverIzq, ic: 'anterior', fn: () => cambiar(window.paddock.apps.mover(x.id, -1)) });
      if (i >= 0 && i < conf2.length - 1) items.push({ txt: S.apps.moverDer, ic: 'siguiente', fn: () => cambiar(window.paddock.apps.mover(x.id, 1)) });
      items.push({ txt: S.apps.quitarDock, sub: S.apps.quitarDockSub, ic: 'basura', fn: () => quitar(x) });
    }
    items.push({ txt: S.apps.menuAjustes, ic: 'ajustes', fn: () => abrirAjustes() });
    menuApp(cx, cy, items);
  }

  // Remove an icon (the × on hover or the right-click menu), with "Undo" in the notice for a few seconds.
  // Several removed in a row share one notice: its Undo brings all of them back, each to its place.
  let recientes = [], recientesHasta = 0;
  async function quitar(x) {
    const r = await window.paddock.apps.quitar(x.id).catch((e) => ({ ok: false, error: String((e && e.message) || e) }));
    if (!r || !r.ok) { avisar(S.apps.fallo(r && r.error), 'mal'); return; }
    alAjustes(r.ajustes);
    if (Date.now() > recientesHasta) recientes = [];
    recientes.push({ id: x.id, nombre: x.nombre }); recientesHasta = Date.now() + 6000;
    const grupo = recientes.slice();
    avisar(grupo.length > 1 ? S.apps.quitadas(grupo.length) : S.apps.quitada(x.nombre), '', 6000, { texto: S.apps.deshacer, fn: async () => {
      recientes = []; recientesHasta = 0;
      for (const q of grupo.reverse()) { const d = await window.paddock.apps.deshacerQuitar(q.id).catch(() => null); if (d && d.ok) alAjustes(d.ajustes); }
    } });
  }

  // + at the end of the dock: add any installed app, an own command or a website.
  const mas = h('button', { class: 'dock-mas', type: 'button', title: S.agregarApp.boton, 'aria-label': S.agregarApp.boton,
    on: { click: () => { const r = mas.getBoundingClientRect(); abrirAgregarApp({ x: r.left + r.width / 2, y: r.top, haciaArriba: true, avisar, alAjustes }); } } },
  h('span', { class: 'dock-cara' }, icono('mas', 18)), h('span', { class: 'dock-fila' }));
  function pintar() {
    el.hidden = false;   // never hidden: the + is how the user fills it
    const ids = new Set(lista.map((x) => x.id));
    for (const [id, b] of [...botones]) if (!ids.has(id)) { b.b.remove(); botones.delete(id); }
    const { favoritas, automaticas } = partirDock(lista);
    const orden = inicio ? [inicio] : [];
    const hacer = (x) => {
      let b = botones.get(x.id);
      if (!b) {
        b = { yendo: false };
        b.img = h('img', { class: 'dock-img', alt: '', draggable: 'false', hidden: true });
        b.mono = h('span', { class: 'dock-mono', 'aria-hidden': 'true' }, monograma(x.nombre));
        b.ins = h('i', { class: 'dock-ins', hidden: true });
        b.cnt = h('i', { class: 'dock-n', hidden: true });
        b.punto = h('span', { class: 'dock-punto', 'aria-hidden': 'true' });
        b.nom = h('span', { class: 'dock-nom' });
        // × on hover: the user's own icons only (automatic ones come and go with their windows). A span, not a button: it sits inside one.
        b.x_ = h('span', { class: 'dock-quitar', role: 'button', 'aria-hidden': 'true', on: { pointerdown: (e) => { e.stopPropagation(); e.preventDefault(); }, click: (e) => { e.stopPropagation(); e.preventDefault(); quitar(botones.get(x.id).x); } } }, icono('cerrar', 9));
        b.b = h('button', { class: 'dock-ico', type: 'button', 'data-app': x.id, on: { click: () => clic(botones.get(x.id).x), keydown: (e) => { if (/^(ArrowLeft|ArrowRight|Home|End)$/.test(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) { const t = [...el.querySelectorAll('.dock-ico, .dock-mas')].filter((q) => q.offsetParent), i = t.indexOf(e.currentTarget); const j = e.key === 'Home' ? 0 : e.key === 'End' ? t.length - 1 : i + (e.key === 'ArrowRight' ? 1 : -1); if (t[j]) { e.preventDefault(); e.stopPropagation(); t[j].focus(); } return; } if ((e.key === 'Delete' || e.key === 'Backspace') && !e.ctrlKey && !e.altKey && (apps() || []).some((a) => a.id === x.id)) { e.preventDefault(); e.stopPropagation(); quitar(botones.get(x.id).x); } }, contextmenu: (e) => { e.preventDefault(); menu(botones.get(x.id).x, e.clientX, e.clientY); } } },
          h('span', { class: 'dock-cara' }, b.img, b.mono, b.ins, b.cnt, b.x_), h('span', { class: 'dock-fila' }, b.punto, b.nom));
        botones.set(x.id, b);
      }
      b.x = x;
      const propia = (apps() || []).some((a) => a.id === x.id);
      b.x_.hidden = !propia; b.x_.title = S.apps.quitarX(x.nombre);
      b.b.classList.toggle('on', claseIcono(x) === 'on'); b.b.classList.toggle('off', claseIcono(x) === 'off');
      b.b.classList.toggle('sin-ventana', x.tipo === 'proceso'); b.b.classList.toggle('auto', !!x.auto);
      b.b.dataset.estado = x.estado;
      b.b.title = tituloIcono(x); b.b.setAttribute('aria-label', tituloIcono(x));
      b.nom.textContent = x.nombre;
      const t = etiquetaInsignia(x);
      b.ins.hidden = !t; b.ins.textContent = t; b.ins.title = t ? S.apps.insigniaTitulo(t) : ''; b.ins.classList.toggle('oculta', t === S.apps.insigniaOculta);
      const n = conteoVentanas(x);
      b.cnt.hidden = !n; b.cnt.textContent = n; b.cnt.title = n ? S.apps.conteoTitulo(n) : '';
      iconoDe(x.id);
      const u = icos.get(x.id);
      if (u && b.img.getAttribute('src') !== u) b.img.src = u;
      b.img.hidden = !u; b.mono.hidden = !!u;
      orden.push(b.b);
    };
    favoritas.forEach(hacer);
    automaticas.forEach(hacer);   // no separator (it would dangle at the end of a row when the dock wraps): automatic apps are styled apart (.auto)
    orden.push(mas);
    orden.forEach((n, i) => { if (el.children[i] !== n) el.insertBefore(n, el.children[i] || null); });
    bordes();
  }
  function poner(l) { lista = Array.isArray(l) ? l : []; pintar(); }
  window.paddock.apps.alCambiar(poner);
  pintar();
  window.paddock.apps.lista().then((l) => { if (!lista.length) poner(l); }).catch(() => {});
  function ponerInicio(e) { inicio = e || null; pintar(); }
  return { poner, ponerInicio, el, lista: () => lista, botones: () => [...botones.values()].map((b) => ({ id: b.x.id, estado: b.x.estado, auto: !!b.x.auto, cuenta: b.cnt.hidden ? '' : b.cnt.textContent, insignia: b.ins.hidden ? '' : b.ins.textContent, icono: !b.img.hidden, titulo: b.b.title, clase: b.b.className })), clic: (id) => { const b = botones.get(id); return b ? clic(b.x) : null; } };
}
