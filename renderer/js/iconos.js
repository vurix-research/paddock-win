import { NS } from './dom.js';
// Custom icons: 1.5 stroke on a 24 grid (thicker at small sizes so the optical weight stays even), drawn by hand, no icon packs.

// Each icon: a list of shapes [type, attributes].
const P = (d) => ['path', { d }];
const C = (cx, cy, r) => ['circle', { cx, cy, r }];
const R = (x, y, w, h, rx) => ['rect', { x, y, width: w, height: h, rx }];
const rayos = () => Array.from({ length: 8 }, (_, i) => {
  const a = (i * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a);
  return P(`M${(12 + c * 2.6).toFixed(2)} ${(12 + s * 2.6).toFixed(2)}L${(12 + c * 8.6).toFixed(2)} ${(12 + s * 8.6).toFixed(2)}`);
});

const ICONOS = {
  puntero: [P('M5.5 3.8 18.6 10l-5.9 1.9-2.2 5.8z')],
  nuevaConsola: [R(3, 4.5, 18, 15, 2.5), P('M7 9.5 9.5 12 7 14.5'), P('M16 9.5v5M13.5 12h5')],
  mas: [P('M12 5.5v13M5.5 12h13')],
  negrita: [P('M7.5 5h5.25a3.25 3.25 0 0 1 0 6.5H7.5zM7.5 11.5h6.25a3.75 3.75 0 0 1 0 7.5H7.5z')],
  cursiva: [P('M10.5 5h7M6.5 19h7M14 5l-4 14')],
  tachado: [P('M5 12h14'), P('M16.3 7.6C15.7 6 14.1 5 12 5c-2.5 0-4.2 1.3-4.2 3.1 0 1.2.6 2.1 2 2.7M8 16.3c.6 1.6 2.2 2.7 4.4 2.7 2.6 0 4.3-1.3 4.3-3.2 0-.5-.1-1-.3-1.4')],
  vinetas: [C(5.5, 7, 1), C(5.5, 12, 1), C(5.5, 17, 1), P('M9.5 7h9M9.5 12h9M9.5 17h9')],
  tarea: [R(4.5, 4.5, 15, 15, 3.5), P('M8.6 12.2l2.3 2.3 4.6-4.8')],
  externa: [P('M14 4.5h5.5V10M19.5 4.5 11 13'), P('M17.5 14v3.5a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2H10')],
  microfono: [R(9, 3.5, 6, 11, 3), P('M5.8 11.5a6.2 6.2 0 0 0 12.4 0M12 17.8v2.7')],
  menos: [P('M5.5 12h13')],
  ajustes: [P('M4 7.5h8.5M16.5 7.5H20M4 16.5h3.5M11.5 16.5H20'), C(14.5, 7.5, 2), C(9.5, 16.5, 2)],
  reiniciar: [P('M19.5 12a7.5 7.5 0 1 1-2.2-5.3'), P('M19.5 4.5v4h-4')],
  duplicar: [R(8.5, 8.5, 11.5, 11.5, 2), P('M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5')],
  cerrar: [P('M6.5 6.5l11 11M17.5 6.5l-11 11')],
  carpeta: [P('M3.5 7.5a2 2 0 0 1 2-2h3.7l2 2h7.3a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z')],
  check: [P('M5.5 12.5l4.2 4.2 8.8-9.2')],
  abajo: [P('M7 10l5 5 5-5')],
  derecha: [P('M10 7l5 5-5 5')],
  cerebro: [P('M12 5C12 3.9 11 3.5 10 3.5 8.6 3.5 7.6 4.5 7.5 5.8 6 6 5 7.2 5 8.6c0 .6.2 1.2.5 1.7C4.6 10.9 4 11.9 4 13c0 1.4.9 2.6 2.2 3 .1 1.7 1.4 3 3.1 3 1.5 0 2.7-1 2.7-2.4z'),
    P('M12 5C12 3.9 13 3.5 14 3.5 15.4 3.5 16.4 4.5 16.5 5.8 18 6 19 7.2 19 8.6c0 .6-.2 1.2-.5 1.7C19.4 10.9 20 11.9 20 13c0 1.4-.9 2.6-2.2 3-.1 1.7-1.4 3-3.1 3-1.5 0-2.7-1-2.7-2.4z'),
    P('M9.2 12.4c-1 0-1.9-.5-2.5-1.4M14.8 12.4c1 0 1.9-.5 2.5-1.4')],
  minimizar: [P('M6.5 12h11')],
  maximizar: [R(6.5, 6.5, 11, 11, 1.5)],
  restaurar: [R(6, 8.5, 9.5, 9.5, 1.5), P('M9 6h7.5A1.5 1.5 0 0 1 18 7.5V15')],
  basura: [P('M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.9 12.5h9.2l.9-12.5')],
  pincel: [P('M19.5 4.5l-8.6 8.6'), P('M10.9 13.1c-2.3-.5-4.2 1.2-4.2 3.2 0 1.1-.6 2-1.6 2.6 2.6 1 6.5.4 7.3-2.3.3-1 0-2.7-1.5-3.5z')],
  lapiz: [P('M14.5 5.5l4 4L8.5 19.5h-4v-4z')],
  nube: [C(6.5, 7, 1.6), C(17, 6, 1.6), C(12, 12.5, 1.6), C(6.5, 18, 1.6), C(17.5, 17, 1.6), P('M7.9 7.8l2.7 3.6M15.7 7l-2.6 4M10.6 13.5 7.8 17M13.4 13.5l2.8 2.6')],
  enfocar: [P('M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15')],
  etiqueta: [P('M4.5 5.5h7.2l7.8 7.8a1.5 1.5 0 0 1 0 2.1l-4.1 4.1a1.5 1.5 0 0 1-2.1 0L5.5 11.7V5.5z'), C(8.6, 9, 1.1)],
  mapa: [P('M12 20.5s6-5.3 6-10.2a6 6 0 0 0-12 0c0 4.9 6 10.2 6 10.2z'), C(12, 10.2, 2.2)],
  presets: [R(3.5, 4.5, 7.5, 7, 1.6), R(13, 4.5, 7.5, 4, 1.6), R(13, 10.5, 7.5, 9, 1.6), R(3.5, 13.5, 7.5, 6, 1.6)],
  equipo: [R(3.5, 5, 17, 14, 3), P('M3.5 9.5h6')],
  pulso: [R(3.5, 5, 17, 14, 3), P('M6.5 12.5h2.8l1.7-3.5 2.6 6 1.6-2.5h2.3')],
  menu: [C(6.5, 12, 1.1), C(12, 12, 1.1), C(17.5, 12, 1.1)],
  conectar: [C(6, 12, 2.4), C(18, 6.5, 2.4), C(18, 17.5, 2.4), P('M8.2 11l7.6-3.6M8.2 13l7.6 3.6')],
  flecha: [P('M5 12h13.5M13 6.5l5.5 5.5-5.5 5.5')],
  anterior: [P('M7 6.5v11'), P('M18 6.5l-8 5.5 8 5.5z')],
  siguiente: [P('M17 6.5v11'), P('M6 6.5l8 5.5-8 5.5z')],
  musica: [P('M9 17.5V6l10-2v11.5'), C(6.8, 17.5, 2.2), C(16.8, 15.5, 2.2)],
  pausa: [P('M9 6.5v11M15 6.5v11')],
  play: [P('M8.5 6l9 6-9 6z')],
  parar: [R(7, 7, 10, 10, 1.5)],
  bucle: [P('M5 11.5V10a3 3 0 0 1 3-3h9.5M14.5 4l3 3-3 3'), P('M19 12.5V14a3 3 0 0 1-3 3H6.5M9.5 20l-3-3 3-3')],
  traspaso: [P('M4 12h13M13 7l5 5-5 5'), P('M4 6.5v11')],
  reenviar: [P('M13.5 6.5 20 12l-6.5 5.5V14c-4.5 0-7.5 1.3-9.5 4.5.6-4.8 3.7-8 9.5-8.5z')],
  rama: [C(7, 6, 2), C(7, 18, 2), C(17, 8, 2), P('M7 8v8M17 10c0 4-4 4-8.5 6.4')],
  barras: [P('M5 19.5h14'), R(6, 11, 3, 8, 0.8), R(10.5, 6, 3, 13, 0.8), R(15, 13.5, 3, 5.5, 0.8)],
  persona: [C(12, 8.5, 3.2), P('M5.5 19.5c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5')],
  // Notes, drawing, diagrams, memory
  nota: [P('M5 4.5h14v10.5l-4.5 4.5H5z'), P('M14.5 19.5V15H19'), P('M8.5 9h7M8.5 12.5h4')],
  lista: [P('M4.5 6.5l1.6 1.6 2.9-3.2M4.5 13.2l1.6 1.6 2.9-3.2'), P('M12 7h7.5M12 13.6h7.5'), P('M5 19h.01M12 19.5h5')],
  kanban: [R(3.5, 4.5, 5.2, 15, 1.4), R(9.4, 4.5, 5.2, 10, 1.4), R(15.3, 4.5, 5.2, 12.5, 1.4)],
  titulo: [P('M5 6.5h14M12 6.5V19M9 19h6')],
  goma: [P('M9.2 19.5H19M5 14.2l8.2-8.2a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L11 19.5H8.2z'), P('M8.5 10.7l4.8 4.8')],
  deshacer: [P('M9 6.5 4.5 11 9 15.5'), P('M5 11h9a5 5 0 0 1 0 10h-3')],
  rehacer: [P('M15 6.5 19.5 11 15 15.5'), P('M19 11h-9a5 5 0 0 0 0 10h3')],
  imagen: [R(3.5, 5, 17, 14, 2.2), C(9, 10, 1.6), P('M4 17l5-4.5 3.5 3 3-2.5 4.5 4')],
  apps: [R(4, 4, 7, 7, 2), R(13, 4, 7, 7, 2), R(4, 13, 7, 7, 2), R(13, 13, 7, 7, 2)],
  rendimiento: [P('M3 12.5h3.6l2.4-6 4.2 11.5 2.6-7.5 1.4 2H21')],
  reloj: [C(12, 12, 8.5), P('M12 7.5V12l3 2')],
  globo: [C(12, 12, 8.5), P('M3.5 12h17M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5s1.2-6.1 3.6-8.5z')],
  red: [P('M7 4.5v13M7 17.5l-3-3M7 17.5l3-3M17 19.5v-13M17 6.5l-3 3M17 6.5l3 3')],
  temporizador: [C(12, 13.5, 7), P('M12 13.5V10M9.5 3.5h5M18 7l1.5-1.5')],
  chip: [R(6.5, 6.5, 11, 11, 2), R(9.5, 9.5, 5, 5, 1), P('M9.5 3.5v3M14.5 3.5v3M9.5 17.5v3M14.5 17.5v3M3.5 9.5h3M3.5 14.5h3M17.5 9.5h3M17.5 14.5h3')],
  calendario: [R(4, 5.5, 16, 14.5, 2.5), P('M4 10h16M8.5 3.5v4M15.5 3.5v4')],
  diagrama: [R(3.5, 3.8, 7, 5.4, 1.4), R(13.5, 3.8, 7, 5.4, 1.4), R(8.5, 14.8, 7, 5.4, 1.4), P('M7 9.2v2.6h10V9.2M12 11.8v3')],
  libro: [P('M5 4.5h10.5a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3z'), P('M5 16.5a3 3 0 0 1 3-3h10.5'), P('M9 8h5')],
  descargar: [P('M12 4.5v10M7.5 10.5 12 15l4.5-4.5M5 19.5h14')],
  enviar: [P('M4.5 11.5 19.5 4.5l-4 15-3.5-6z'), P('M12 13.5l3-4')],
  // agents
  chispa: rayos(),
  hexagono: [P('M12 3.2l7.6 4.4v8.8L12 20.8l-7.6-4.4V7.6z'), C(12, 12, 2.6)],
  estrella: [P('M12 3.5c.7 4.4 4.1 7.8 8.5 8.5-4.4.7-7.8 4.1-8.5 8.5-.7-4.4-4.1-7.8-8.5-8.5 4.4-.7 7.8-4.1 8.5-8.5z')],
  prompt: [P('M5.5 8l4 4-4 4M12.5 16.5h6')],
  cubo: [P('M12 3.5l7.5 4.2v8.6L12 20.5l-7.5-4.2V7.7z'), P('M4.5 7.7 12 12l7.5-4.3M12 12v8.5')],
  rayo: [P('M13.5 3.5 5.5 13.5h6l-1 7 8-10h-6z')],
  hoja: [P('M5 19.5C5 11 10 5 19.5 4.5 19 14 13 19 5 19.5z'), P('M5 19.5l7.5-7.5')],
  circulo: [C(12, 12, 7.5), C(12, 12, 2)],
  rombo: [P('M12 3.5 20.5 12 12 20.5 3.5 12z'), P('M12 8.5 15.5 12 12 15.5 8.5 12z')],
  triangulo: [P('M12 4.5 20 19H4z')],
  cuadrado: [R(4.5, 4.5, 15, 15, 0.8), R(9.5, 9.5, 5, 5, 0.4)],
  llaves: [P('M9 4.5c-1.8 0-2.7.9-2.7 2.7v2.3c0 1.5-.8 2.5-2.3 2.5 1.5 0 2.3 1 2.3 2.5v2.3c0 1.8.9 2.7 2.7 2.7'), P('M15 4.5c1.8 0 2.7.9 2.7 2.7v2.3c0 1.5.8 2.5 2.3 2.5-1.5 0-2.3 1-2.3 2.5v2.3c0 1.8-.9 2.7-2.7 2.7')],
  nodos: [C(6, 7, 2), C(18, 7, 2), C(12, 18, 2), P('M8 7h8M7 8.8l4 7.4M17 8.8l-4 7.4')],
  ondas: [P('M3.5 8.5c2.8-2.4 5.7-2.4 8.5 0s5.7 2.4 8.5 0'), P('M3.5 15.5c2.8-2.4 5.7-2.4 8.5 0s5.7 2.4 8.5 0')],
  mira: [C(12, 12, 7), P('M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5')],
  flecha: [P('M5.5 18.5 18.5 5.5'), P('M9 5.5h9.5V15')],
  aspa: [P('M6 6l12 12M18 6 6 18')],
  escalera: [P('M4.5 19.5h5v-5h5v-5h5v-5')],
  luna: [P('M15 4a8.5 8.5 0 1 0 5 12.6A7 7 0 0 1 15 4z')],
  punta: [P('M5 6.5l5.5 5.5L5 17.5'), P('M12.5 6.5 18 12l-5.5 5.5')],
  pregunta: [C(12, 12, 8.5), P('M9.7 9.6a2.4 2.4 0 1 1 3.3 2.2c-.6.3-1 .8-1 1.5v.4'), P('M12 16.6v.1')],
};

// Same optical weight at every size: the line never renders thinner than ~1.1 px (small icons used to look faint).
const grosor = (tam) => Math.max(1.5, Math.round((26.4 / (Number(tam) || 16)) * 100) / 100);

export function icono(nombre, tam = 16, clase = '') {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', tam); svg.setAttribute('height', tam);
  svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', String(grosor(tam)));
  svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round'); svg.setAttribute('aria-hidden', 'true');
  if (clase) svg.setAttribute('class', clase);
  for (const [t, at] of (Object.hasOwn(ICONOS, nombre) ? ICONOS[nombre] : ICONOS.circulo)) {
    const e = document.createElementNS(NS, t);
    for (const [k, v] of Object.entries(at)) e.setAttribute(k, v);
    svg.append(e);
  }
  return svg;
}
export const ICONOS_AGENTE = ['chispa', 'hexagono', 'estrella', 'prompt', 'cubo', 'rayo', 'hoja', 'circulo',
  'rombo', 'triangulo', 'cuadrado', 'llaves', 'nodos', 'ondas', 'mira', 'flecha', 'aspa', 'escalera', 'luna', 'punta'];

// Agent tile: a small square with its icon (or initial) in its color.
export function fichaAgente(ag, tam = 18) {
  const f = document.createElement('span');
  f.className = 'ficha';
  f.style.setProperty('--c', ag && ag.color ? ag.color : '#A69C92');
  f.style.width = f.style.height = tam + 'px';
  if (ag && ag.icono && Object.hasOwn(ICONOS, ag.icono)) f.append(icono(ag.icono, Math.round(tam * 0.72)));
  else { f.textContent = ((ag && ag.nombre) || '?').trim().charAt(0).toUpperCase(); f.classList.add('letra'); }
  return f;
}

// The Paddock mark (approved logo "01 Prompt": the P drawn as the terminal prompt >_). Same path as the brand kit; never redraw it.
export const MARCA_PADDOCK = 'M1.5 1h2.5v14h-2.5zM5.5 1h3.5l5 4.5l-5 4.5h-3.5l5 -4.5zM6.5 12.5h8v2.5h-8z';
export function marcaPaddock(tam = 16) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('width', tam); svg.setAttribute('height', tam); svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('fill', '#EE2B32'); p.setAttribute('fill-rule', 'evenodd'); p.setAttribute('d', MARCA_PADDOCK);
  svg.append(p);
  return svg;
}
