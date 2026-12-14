// A real terminal: xterm.js (+ fit, + webgl when possible) connected to a PTY in the main process.
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebglAddon } from '@xterm/addon-webgl';
import { lineasDe } from './cola.js';
import { tomaEnTerminal, vigente } from './atajos.js';

const FUENTE = '"Paddock Mono", "JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace';
// Graphite, calm ANSI colors: readable all day, nothing neon. Background = --consola in css/01-base.css.
export const tema = (acento) => ({
  background: '#101011', foreground: '#E4E4E7', cursor: acento, cursorAccent: '#101011',
  selectionBackground: 'rgba(255, 255, 255, 0.18)', selectionInactiveBackground: 'rgba(255, 255, 255, 0.09)',
  black: '#1E1E21', red: '#F0716F', green: '#9FCB8B', yellow: '#E6C27E', blue: '#86A8DC', magenta: '#C59DDB', cyan: '#7EC4BE', white: '#D2D2D7',
  brightBlack: '#6C6C73', brightRed: '#FF8F8C', brightGreen: '#B9DCA7', brightYellow: '#F2D49D', brightBlue: '#A8C3EA', brightMagenta: '#D9B9EA', brightCyan: '#A2D9D3', brightWhite: '#F4F4F5',
});

// ---------- the board scales consoles with CSS; xterm computes the mouse without scaling ----------
// Before xterm sees a mouse event, clientX/clientY are corrected so it computes the right cell.
let zoomActual = () => 1, arrastre = null;
function corregir(e) {
  const z = zoomActual();
  if (z === 1) return;
  let pantalla = arrastre;
  if (!pantalla) { const x = e.target && e.target.closest ? e.target.closest('.xterm') : null; pantalla = x && x.querySelector('.xterm-screen'); }
  if (!pantalla) return;
  const r = pantalla.getBoundingClientRect(), cx = e.clientX, cy = e.clientY;
  Object.defineProperty(e, 'clientX', { configurable: true, get: () => r.left + (cx - r.left) / z });
  Object.defineProperty(e, 'clientY', { configurable: true, get: () => r.top + (cy - r.top) / z });
}
export function prepararMouse(fnZoom) {
  zoomActual = fnZoom;
  addEventListener('mousedown', (e) => {
    const x = e.target.closest && e.target.closest('.xterm');
    arrastre = x ? x.querySelector('.xterm-screen') : null;
    corregir(e);
  }, true);
  for (const ev of ['mousemove', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel']) addEventListener(ev, corregir, true);
  addEventListener('mouseup', () => { setTimeout(() => { arrastre = null; }, 0); });
}

let webglLibres = 12; // browsers limit WebGL contexts; the cloud uses one

export function crearTerminal(cont, { letra, acento, alEscribir, alTamano, alPegar, alSeleccion = () => {} }) {
  const term = new Terminal({
    fontFamily: FUENTE, fontSize: letra, lineHeight: 1.18, letterSpacing: 0, cursorBlink: true, cursorStyle: 'bar', cursorWidth: 2,
    scrollback: 10000, theme: tema(acento), allowProposedApi: false, macOptionIsMeta: false, rightClickSelectsWord: false,
    drawBoldTextInBrightColors: false, minimumContrastRatio: 1, smoothScrollDuration: 0,
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  term.open(cont);
  let webgl = null;
  if (webglLibres > 0) {
    try {
      webgl = new WebglAddon();
      webgl.onContextLoss(() => { if (webgl) { try { webgl.dispose(); } catch {} webgl = null; webglLibres++; } }); // fall back to DOM rendering; the slot is released once
      term.loadAddon(webgl); webglLibres--;
    } catch { webgl = null; }
  }

  // Desktop terminal shortcuts: Ctrl+Shift+C copies; Ctrl+C with a selection copies (without one, it goes to the program);
  // Ctrl+V / Ctrl+Shift+V paste (xterm's native paste respects "bracketed paste" mode).
  // App shortcuts (Ctrl+T, Ctrl+,) never reach the program.
  term.attachCustomKeyEventHandler((e) => {
    if (e.type !== 'keydown') return true;
    const ctrl = e.ctrlKey && !e.altKey && !e.metaKey, k = e.key.toLowerCase();
    if (ctrl && e.shiftKey && k === 'c') { copiar(); e.preventDefault(); return false; }
    if (ctrl && !e.shiftKey && k === 'c' && term.hasSelection()) { copiar(); term.clearSelection(); e.preventDefault(); return false; }
    if (ctrl && k === 'v') return false;
    // Paddock shortcuts that work inside a terminal (Ctrl+Shift+key, plus Ctrl+T and Ctrl+,) never reach the program; the person can
    // change them (atajos.js). Plain Ctrl+letter stays with readline, vim, etc. unless it is Ctrl+T / Ctrl+,.
    if (tomaEnTerminal(e, vigente())) return false;
    // Fixed keys: Ctrl+Shift+arrows / H J K L / 1…9 move between cards
    if (ctrl && e.shiftKey && (k === 'h' || k === 'j' || k === 'k' || k === 'l' || /^Arrow(Left|Right|Up|Down)$/.test(e.key) || /^Digit[1-9]$/.test(e.code))) return false;
    if (ctrl && e.shiftKey && e.key === 'Escape') return false;   // Ctrl+Shift+Esc gives the keyboard back to the board (plain Esc stays with the program)
    if (ctrl && e.key === 'Tab') return false; // Ctrl+Tab / Ctrl+Shift+Tab switch workspace
    return true;
  });
  // Pasting more than one line: confirmation with a preview (alPegar returns a promise resolving to true/false).
  term.element.addEventListener('paste', (e) => {
    const texto = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
    const n = lineasDe(texto);
    if (!alPegar || n < 2) return;
    e.preventDefault(); e.stopImmediatePropagation();
    alPegar(texto, n).then((ok) => { if (ok) term.paste(texto); term.focus(); });
  }, true);
  function copiar() { const t = term.getSelection(); if (t) window.paddock.portapapeles.escribir(t); }

  term.onData((d) => alEscribir(d));
  term.onBinary((d) => alEscribir(d));
  term.onResize(({ cols, rows }) => alTamano(cols, rows));
  term.onSelectionChange(() => alSeleccion(term.hasSelection() ? term.getSelection() : ''));

  let pendiente = 0;
  function ajustar() {
    cancelAnimationFrame(pendiente);
    pendiente = requestAnimationFrame(() => { if (cont.clientWidth > 20 && cont.clientHeight > 20) { try { fit.fit(); } catch {} } });
  }
  function medir() { try { fit.fit(); } catch {} return { cols: term.cols, rows: term.rows }; }

  return {
    term, ajustar, medir,
    escribir: (d, listo) => term.write(d, listo),
    enfocar: () => term.focus(),
    limpiar: () => term.reset(),
    letra(px) { term.options.fontSize = px; ajustar(); },
    acento(c) { term.options.theme = tema(c); },
    cerrar() { if (webgl) { try { webgl.dispose(); } catch {} webgl = null; webglLibres++; } term.dispose(); },
  };
}
