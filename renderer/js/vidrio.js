// Liquid Glass: gives every glass pane of the chrome a lens that bends what is behind it along the rim (see css/31-liquid-glass.css).
// One SVG filter per pane size (feImage with the displacement map + feDisplacementMap), built here and kept in a hidden <svg>;
// the pane gets it through the CSS variable --lente, which the stylesheet puts in front of blur() saturate() in backdrop-filter.
// With no --lente the same rule is a plain blur + saturate: that is the fallback (filter not built, pane too big, lens switched off).
// Low-power mode (html.sin-vidrio, Settings › Look › Glass effect) and "reduce transparency" build nothing at all.
import { NS } from './dom.js';
import { medida, clave, conLente, escala, mapaUri, sobrantes } from './vidrio-core.js';

export const SUPERFICIES = '.orden-pildora, .menciones, .riel, .dock-apps, .pildora, .banner-retomar, .sel-barra, .barra-lapiz, .aviso-foco, .aviso-nuevas, .flotante, .menu-app, .agregar-app, .plan-pop, .uso-tip, #nota-tip, .cajon, .tour-tarjeta, .aviso-barra, .panel, .mapa, .radio, .combustible, .comb-tip, .vidrio';
const MAX_FILTROS = 48;

export function crearVidrio({ raiz = document.body, activo = () => true } = {}) {
  const usos = new Map();        // filter id → panes using it
  const dePanel = new WeakMap(); // pane → filter id
  const vistos = new Set();
  let svg = null, roto = false;
  const menosTransparencia = matchMedia('(prefers-reduced-transparency: reduce)');
  const encendido = () => !roto && activo() && !menosTransparencia.matches;

  function asegurar(w, h) {
    const id = clave(w, h);
    if (usos.has(id)) return id;
    if (!svg) { svg = document.createElementNS(NS, 'svg'); svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.setAttribute('aria-hidden', 'true'); svg.id = 'vidrio-filtros'; svg.style.position = 'absolute'; raiz.append(svg); }
    const f = document.createElementNS(NS, 'filter');
    for (const [k, v] of [['id', id], ['x', '0'], ['y', '0'], ['width', w], ['height', h], ['filterUnits', 'userSpaceOnUse'], ['color-interpolation-filters', 'sRGB']]) f.setAttribute(k, String(v));
    const img = document.createElementNS(NS, 'feImage');
    for (const [k, v] of [['href', mapaUri(w, h)], ['x', '0'], ['y', '0'], ['width', w], ['height', h], ['result', 'm']]) img.setAttribute(k, String(v));
    const d = document.createElementNS(NS, 'feDisplacementMap');
    for (const [k, v] of [['in', 'SourceGraphic'], ['in2', 'm'], ['scale', escala(w, h)], ['xChannelSelector', 'R'], ['yChannelSelector', 'G']]) d.setAttribute(k, String(v));
    f.append(img, d); svg.append(f);
    usos.set(id, 0);
    return id;
  }
  function soltar(el) {
    const id = dePanel.get(el);
    if (!id) return;
    dePanel.delete(el); usos.set(id, (usos.get(id) || 1) - 1);
    el.style.removeProperty('--lente');
  }
  function limpiar() {
    for (const id of sobrantes(usos, MAX_FILTROS)) { usos.delete(id); const f = svg && svg.querySelector('#' + CSS.escape(id)); if (f) f.remove(); }
  }
  function medir(el) {
    try {
      if (!el.isConnected) { soltar(el); vistos.delete(el); ro.unobserve(el); return; }
      const w = medida(el.offsetWidth), h = medida(el.offsetHeight);
      if (!encendido() || !conLente(w, h)) { soltar(el); return; }
      const id = clave(w, h);
      if (dePanel.get(el) === id) return;
      soltar(el);
      asegurar(w, h); usos.set(id, usos.get(id) + 1); dePanel.set(el, id);
      el.style.setProperty('--lente', `url(#${id})`);
      if (usos.size > MAX_FILTROS) limpiar();
    } catch (e) {   // a filter that cannot be built must never break the page: every pane falls back to the plain blur
      roto = true; document.documentElement.classList.add('sin-lente'); for (const x of vistos) soltar(x);
      console.warn('glass: lens off,', e && e.message);
    }
  }
  const ro = new ResizeObserver((es) => { for (const e of es) medir(e.target); });
  function mirar(el) { if (vistos.has(el)) return; vistos.add(el); ro.observe(el); }
  function buscar(n) {
    if (n.nodeType !== 1) return;
    if (n.matches(SUPERFICIES)) mirar(n);
    if (n.firstElementChild) for (const e of n.querySelectorAll(SUPERFICIES)) mirar(e);
  }
  const mo = new MutationObserver((ms) => {
    for (const m of ms) {
      for (const n of m.addedNodes) buscar(n);
      for (const n of m.removedNodes) if (n.nodeType === 1) for (const e of [...vistos]) if (!e.isConnected) { soltar(e); vistos.delete(e); ro.unobserve(e); }
    }
  });
  buscar(raiz);
  mo.observe(raiz, { childList: true, subtree: true });
  const refrescar = () => { for (const e of vistos) medir(e); };
  menosTransparencia.addEventListener('change', refrescar);
  return { refrescar, filtros: () => usos.size, paneles: () => vistos.size, conLente: () => [...vistos].filter((e) => dePanel.has(e)).length, get roto() { return roto; } };
}
