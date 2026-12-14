// Image nodes: drop or paste an image onto the board; draw over it with the pencil (the strokes stay attached);
// menu → "Send to @console…" exports image + marks as a PNG in a temp folder and sends its path to the console.
import { h, NS } from './dom.js';
import { S } from './strings.js';
import { icono } from './iconos.js';
import { crearImagen, colorLapiz, GROSORES } from './nodos-core.js';
import { trazoD } from './dibujo-core.js';

const MAX_LADO = 460, MAX_BYTES = 12 * 1024 * 1024, MAX_EXPORT = 4096;
const cargar = (src) => new Promise((ok, mal) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => mal(new Error('image')); im.src = src; });
const leerArchivo = (f) => new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => mal(new Error('read')); r.readAsDataURL(f); });

export function crearImagenes(ctx) {
  const { consolas, avisar, boton, cabecera, datos, tablero, contenedor, espacioActivo, acento, elegirConsola } = ctx;
  const cache = new Map(); // file → data URL
  const dataUrl = async (archivo) => { if (!cache.has(archivo)) cache.set(archivo, await window.paddock.imagenes.leer(archivo)); return cache.get(archivo); };
  let menu = null;

  const cerrarMenu = () => { if (!menu) return; menu.remove(); menu = null; removeEventListener('pointerdown', fuera, true); };
  const fuera = (e) => { if (menu && !menu.contains(e.target)) cerrarMenu(); };
  function abrirMenu(n, ancla) {
    cerrarMenu();
    const item = (txt, ic, fn) => h('button', { class: 'fila', role: 'menuitem', on: { click: () => { cerrarMenu(); fn(); } } }, icono(ic, 14), h('span', { class: 'txt' }, h('b', {}, txt)));
    menu = h('div', { class: 'flotante menu-cab menu-imagen', role: 'menu', 'aria-label': S.imagen.menu },
      item(S.imagen.mandar, 'enviar', () => mandar(n, ancla)),
      item(S.imagen.quitarMarcas, 'goma', () => quitarMarcas(n)),
      item(S.imagen.borrar, 'basura', () => ctx.borrar(n)));
    document.body.append(menu);
    const r = ancla.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, r.right - menu.offsetWidth)) + 'px';
    menu.style.top = Math.max(8, Math.min(innerHeight - menu.offsetHeight - 8, r.bottom + 6)) + 'px';
    addEventListener('pointerdown', fuera, true);
  }
  function quitarMarcas(n) {
    for (const t of datos.filter((x) => x.tipo === 'trazo' && x.padre === n.id)) { if (t.__el) t.__el.remove(); datos.splice(datos.indexOf(t), 1); ctx.refs.delete(t.id); }
    ctx.guardar();
  }

  function montar(n) {
    const img = h('img', { class: 'i-img', draggable: 'false', alt: S.imagen.nodo });
    dataUrl(n.archivo).then((u) => { img.src = u; }).catch(() => img.classList.add('rota'));
    const trazos = document.createElementNS(NS, 'svg');
    trazos.setAttribute('class', 'i-trazos'); trazos.setAttribute('viewBox', `0 0 ${n.base.w} ${n.base.h}`); trazos.setAttribute('preserveAspectRatio', 'none');
    const el = h('article', { class: 'nodo imagen' }, img, trazos, cabecera(n, boton('menu', S.imagen.menu, (b) => abrirMenu(n, b), 'i-menu')), h('div', { class: 'asa', title: S.nodos.redimensionar }));
    return { el, trazosSvg: trazos };
  }

  // ---------- image + marks as a PNG (full resolution of the picture, capped) ----------
  async function exportar(n) {
    const im = await cargar(await dataUrl(n.archivo));
    const k = Math.min(1, MAX_EXPORT / Math.max(im.naturalWidth, im.naturalHeight));
    const W = Math.round(im.naturalWidth * k), H = Math.round(im.naturalHeight * k);
    const lienzo = document.createElement('canvas'); lienzo.width = W; lienzo.height = H;
    const c = lienzo.getContext('2d');
    c.drawImage(im, 0, 0, W, H);
    c.scale(W / n.base.w, H / n.base.h); c.lineCap = 'round'; c.lineJoin = 'round';
    for (const t of datos) {
      if (t.tipo !== 'trazo' || t.padre !== n.id) continue;
      c.strokeStyle = colorLapiz(t.color, acento()); c.lineWidth = GROSORES[t.grosor] || GROSORES[1];
      c.stroke(new Path2D(trazoD(t.pts)));
    }
    const b64 = lienzo.toDataURL('image/png').split(',')[1];
    return (await window.paddock.imagenes.exportar(b64)).ruta;
  }
  async function mandar(n, ancla, destino = null) {
    const c = destino || await elegirConsola(ancla, S.imagen.mandarTitulo);
    if (!c) return null;
    try {
      avisar(S.imagen.exportando);
      const ruta = await exportar(n);
      const r = consolas.enviar(c, S.imagen.orden(ruta));
      avisar(r === 'rechazada' ? S.nodos.rechazada(c.nombre) : S.imagen.enviada(c.nombre), r === 'rechazada' ? 'mal' : '');
      return ruta;
    } catch (e) { avisar(String(e && e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), 'mal'); return null; }
  }

  // ---------- adding images ----------
  async function agregarDataUrl(url, pos) {
    try {
      const { archivo } = await window.paddock.imagenes.guardar(url);
      cache.set(archivo, url);
      const im = await cargar(url), k = Math.min(1, MAX_LADO / Math.max(im.naturalWidth, im.naturalHeight));
      const w = Math.max(60, Math.round(im.naturalWidth * k)), hh = Math.max(40, Math.round(im.naturalHeight * k));
      const n = ctx.agregar(crearImagen(ctx.nuevoId(), espacioActivo(), pos.x, pos.y - hh / 2 + 16, archivo, w, hh));
      if (n) ctx.seleccionar(n);
      return n;
    } catch (e) { avisar(S.imagen.error + ': ' + String(e && e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), 'mal'); return null; }
  }
  async function agregarArchivos(archivos, pos) {
    const imgs = [...archivos].filter((f) => /^image\/(png|jpeg|webp|gif)$/.test(f.type)).slice(0, 6);
    if (!imgs.length) { avisar(S.imagen.invalida, 'mal'); return []; }
    const out = [];
    for (let i = 0; i < imgs.length; i++) {
      if (imgs[i].size > MAX_BYTES) { avisar(S.imagen.error + ': 12 MB at most', 'mal'); continue; }
      out.push(await agregarDataUrl(await leerArchivo(imgs[i]), { x: pos.x + i * 30, y: pos.y + i * 30 }));
    }
    return out;
  }
  function activar() {
    contenedor.addEventListener('dragover', (e) => { if ([...(e.dataTransfer ? e.dataTransfer.types : [])].includes('Files')) { e.preventDefault(); contenedor.classList.add('soltando-imagen'); } });
    contenedor.addEventListener('dragleave', (e) => { if (e.target === contenedor) contenedor.classList.remove('soltando-imagen'); });
    contenedor.addEventListener('drop', (e) => {
      contenedor.classList.remove('soltando-imagen');
      if (!e.dataTransfer || !e.dataTransfer.files.length) return;
      e.preventDefault(); agregarArchivos(e.dataTransfer.files, tablero.aMundo(e.clientX, e.clientY));
    });
    // paste: only outside inputs and terminals
    addEventListener('paste', (e) => {
      const a = document.activeElement;
      if (a && a.closest('input, textarea, .xterm')) return;
      const archivos = e.clipboardData ? [...e.clipboardData.files].filter((f) => f.type.startsWith('image/')) : [];
      if (!archivos.length) return;
      e.preventDefault(); agregarArchivos(archivos, tablero.centroMundo());
    });
    addEventListener('dragover', (e) => e.preventDefault());   // the window itself never navigates to a dropped file
    addEventListener('drop', (e) => e.preventDefault());
  }
  return { montar, activar, mandar, exportar, agregarDataUrl, agregarArchivos, cerrarMenu, get menuAbierto() { return !!menu; } };
}
