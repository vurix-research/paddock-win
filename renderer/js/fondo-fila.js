// Wallpaper picker, shared by Settings > Look and the Customize overlay: pick any image (read here, saved by main like a
// board image) or remove it. `actual()` is the saved file (or ''), `guardar(archivo)` saves it ('' removes it).
import { h } from './dom.js';
import { S } from './strings.js';

export function filaFondo({ actual, guardar, clase = 'fila-fondo' }) {
  const nota = h('small', { class: 'fondo-error', hidden: true });
  const entrada = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true });
  const fila = h('div', { class: clase });
  const pintar = () => fila.replaceChildren(entrada,
    h('button', { class: 'boton chico fondo-elegir', type: 'button', on: { click: () => entrada.click() } }, S.ajustes.fondoElegir),
    actual() ? h('button', { class: 'boton chico fondo-quitar', type: 'button', on: { click: async () => { await guardar(''); pintar(); } } }, S.ajustes.fondoQuitar) : '', nota);
  entrada.addEventListener('change', () => {
    const f = entrada.files && entrada.files[0]; entrada.value = ''; if (!f) return;
    nota.hidden = true;
    const lector = new FileReader();
    lector.onload = async () => {
      try { const { archivo } = await window.paddock.imagenes.guardar(String(lector.result)); await guardar(archivo); pintar(); }
      catch (e) { nota.textContent = S.ajustes.fondoMal(String(e && e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); nota.hidden = false; }
    };
    lector.onerror = () => { nota.textContent = S.ajustes.fondoMal(String(lector.error && lector.error.message || 'read error')); nota.hidden = false; };
    lector.readAsDataURL(f);
  });
  pintar();
  return fila;
}
