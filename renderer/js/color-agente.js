// Color per agent, the DOM side: one registry for the whole board (Paddock consoles and outside sessions share it, so two
// neighbors never get the same color while there are colors left). The color lives in the CSS variable --ag of the card and of its
// thread; css/32-color-agente.css paints the ball, the edge and the thread with it.
import { h } from './dom.js';
import { crearColores } from './color-agente-core.js';

export const colores = crearColores();
// clave: unique per card ('c7' for a console, 'x<session>' for an outside one). guardado: the color it had before a restart.
export function darColor(c, clave, guardado = '') {
  c.claveColor = clave;
  c.color = (guardado && colores.fijar(clave, guardado)) || colores.de(clave, c.nombre);
  if (c.el) c.el.style.setProperty('--ag', c.color);
  colorCable(c);
  return c.color;
}
export function soltarColor(c) { if (c && c.claveColor) colores.soltar(c.claveColor); }
export function colorCable(c) {
  if (!c.color) return;
  for (const p of [c.cable, c.pulso]) if (p && p.style.getPropertyValue('--ag') !== c.color) p.style.setProperty('--ag', c.color);
}
export const bolaAgente = (color = '') => h('i', { class: 'bola-ag', 'aria-hidden': 'true', style: color ? { '--ag': color } : null });
