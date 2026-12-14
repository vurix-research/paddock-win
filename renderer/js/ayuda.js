// Shortcuts help panel (the ? key). Tab "Shortcuts": first the shortcuts the person can change (click a key, press the new one;
// Reset per action and "Reset all to default", always there), then the fixed keys and the other tips. The texts live in strings.js.
import { h } from './dom.js';
import { S } from './strings.js';
import * as A from './atajos.js';

export const ATAJOS = S.ayuda.grupos;
// Help rows that the editor above already shows (their keys can change, so the fixed text would lie): left out of "Fixed keys".
export const FILAS_EDITABLES = new Set(['Ctrl T', 'Ctrl Shift A', 'Ctrl Shift T', 'Ctrl W', 'Ctrl Shift F', 'N  ·  Ctrl Shift N', 'Shift F', 'Ctrl Shift P',
  'O  ·  Ctrl Shift O', 'Q', 'D', 'F', 'T', 'A', 'G', 'S', 'Shift T', 'M', 'Ctrl G', '/  ·  Ctrl Shift B', 'Ctrl K  ·  Ctrl Shift E', '0', '+  −', 'Ctrl ,', '?', 'P']);
// "Ctrl Shift W" is drawn as key caps; "Double-click a tab" stays plain text.
const TECLA = /^(Ctrl|Shift|Super|Return|Enter|Tab|Esc|Space|[A-Z0-9,@/?+↑↓←→−]|1…9|\/)$/;
const esTeclas = (g) => g.split(' ').filter(Boolean).every((x) => TECLA.test(x));

// atajos(): what the person changed ({ action: [keys] }); guardar(personal): saves it and returns what was saved.
export function crearAyuda({ alTour = null, atajos = () => ({}), guardar = async (x) => x } = {}) {
  const T = S.atajos;
  let el = null, pestana = 'atajos', captura = null, aviso = null;   // captura: { id, i } (i = index of the key being changed, -1 = a new one)
  const cambiar = (p) => { if (pestana === p) return; pestana = p; const e = el; el = null; if (e) e.remove(); removeEventListener('keydown', tecla, true); abrir(); };
  const cerrar = () => { if (!el) return; captura = null; aviso = null; const e = el; el = null; removeEventListener('keydown', tecla, true); e.classList.add('saliendo'); setTimeout(() => e.remove(), 140); };

  async function guardarYPintar(nuevo, msj = null) {
    const r = await guardar(A.limpiar(nuevo));
    A.fijar(r);
    aviso = msj; captura = null; pintarEditor();
  }
  // While capturing, every key goes here (nothing else in the app sees it). Esc cancels; a lone modifier waits for the rest.
  function capturar(e) {
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape' && !e.ctrlKey && !e.shiftKey && !e.altKey) { captura = null; aviso = null; pintarEditor(); return; }
    const c = A.combo(e);
    if (!c) return;
    const motivo = A.motivoInvalida(c);
    if (motivo) { aviso = { error: true, txt: motivo === 'reservada' ? T.reservada(A.texto(c)) : motivo === 'alt' ? T.alt : T.invalida }; pintarEditor(); return; }
    const personal = atajos(), m = A.mapa(personal), { id, i } = captura;
    const lista = [...m[id]];
    if (i >= 0) lista[i] = c; else lista.push(c);
    const otra = A.usadaPor(c, m, id)[0];
    guardarYPintar(A.asignar(personal, id, [...new Set(lista)].slice(0, A.MAX_POR_ACCION)), otra ? { txt: T.movida(A.texto(c), T.nombres[otra]) } : null);
  }
  const tecla = (e) => {
    if (captura) { capturar(e); return; }
    const c = A.combo(e);
    if (e.key === 'Escape' || (c && A.vigente().ayuda.includes(c) && !(e.target && e.target.closest && e.target.closest('input, textarea')))) { e.preventDefault(); e.stopPropagation(); cerrar(); }
  };

  let editor = null;
  const kbds = (c) => A.teclas(c).map((x) => h('kbd', {}, x));
  function fila(a, m, personal) {
    const lista = m[a.id], cambiada = a.id in personal, n = T.nombres[a.id];
    const enCaptura = captura && captura.id === a.id;
    const chips = lista.map((c, i) => (enCaptura && captura.i === i ? h('span', { class: 'at-captura' }, T.presiona) :
      h('span', { class: 'at-chip' },
        h('button', { class: 'at-tecla', type: 'button', title: T.cambiar(A.texto(c)), 'aria-label': T.cambiar(A.texto(c)), on: { click: () => { captura = { id: a.id, i }; aviso = null; pintarEditor(); } } }, kbds(c)),
        h('button', { class: 'at-quitar', type: 'button', title: T.quitar(A.texto(c)), 'aria-label': T.quitar(A.texto(c)), on: { click: () => guardarYPintar(A.asignar(personal, a.id, lista.filter((_, j) => j !== i))) } }, '×'))));
    if (enCaptura && captura.i < 0) chips.push(h('span', { class: 'at-captura' }, T.presiona));
    if (!lista.length && !enCaptura) chips.push(h('span', { class: 'at-vacio' }, T.sinTecla));
    return h('div', { class: 'at-fila' + (cambiada ? ' cambiada' : ''), 'data-accion': a.id },
      h('span', { class: 'at-nombre' }, h('b', {}, n), T.desc[a.id] ? h('small', {}, T.desc[a.id]) : ''),
      h('span', { class: 'at-teclas' }, ...chips,
        lista.length < A.MAX_POR_ACCION && !enCaptura ? h('button', { class: 'at-mas', type: 'button', title: T.agregar, 'aria-label': T.agregar, on: { click: () => { captura = { id: a.id, i: -1 }; aviso = null; pintarEditor(); } } }, '+') : ''),
      h('button', { class: 'at-reset boton chico', type: 'button', hidden: !cambiada, title: T.restablecerTitulo(n), on: { click: () => guardarYPintar(A.restablecer(personal, a.id)) } }, T.restablecer));
  }
  function pintarEditor() {
    if (!editor) return;
    const personal = A.limpiar(atajos()), m = A.mapa(personal), n = A.cambiadas(personal).length;
    editor.replaceChildren(
      h('div', { class: 'at-cabeza' },
        h('div', {}, h('div', { class: 'titulo-sec' }, T.titulo), h('small', {}, T.ayuda)),
        h('span', { class: 'at-cuenta' }, n ? T.cambiadas(n) : T.todoDefecto),
        h('button', { class: 'boton chico', id: 'at-reset-todo', type: 'button', on: { click: () => guardarYPintar({}, { txt: T.hechoTodo }) } }, T.restablecerTodo)),
      aviso ? h('div', { class: 'at-aviso' + (aviso.error ? ' error' : ''), role: 'status' }, aviso.txt) : '',
      h('div', { class: 'at-grupos' }, ...Object.entries(T.grupos).map(([g, titulo]) => h('section', {}, h('div', { class: 'titulo-sec' }, titulo),
        ...A.ACCIONES.filter((a) => a.grupo === g).map((a) => fila(a, m, personal))))));
  }

  function abrir(p) {
    if (p === 'atajos' || p === 'guia') { if (el && pestana !== p) { cambiar(p); return; } pestana = p; }
    if (el) return;
    editor = pestana === 'atajos' ? h('div', { class: 'at-editor' }) : null;
    el = h('div', { class: 'velo-dialogo', on: { pointerdown: (e) => { if (e.target === el) cerrar(); } } },
      h('div', { class: 'dialogo ayuda', role: 'dialog', 'aria-modal': 'true', 'aria-label': S.ayuda.titulo },
        h('div', { class: 'ayuda-pestanas', role: 'tablist' },
          h('button', { class: 'boton chico' + (pestana === 'atajos' ? ' prim' : ''), role: 'tab', 'aria-selected': String(pestana === 'atajos'), on: { click: () => cambiar('atajos') } }, S.ayuda.pestanaAtajos),
          h('button', { class: 'boton chico' + (pestana === 'guia' ? ' prim' : ''), role: 'tab', 'aria-selected': String(pestana === 'guia'), on: { click: () => cambiar('guia') } }, S.ayuda.pestanaGuia)),
        pestana === 'guia' ? h('div', { class: 'ayuda-grupos ayuda-guia' }, S.ayuda.guia.map(([titulo, filas]) => h('section', {}, h('div', { class: 'titulo-sec' }, titulo),
          filas.map(([n, t]) => h('div', { class: 'guia-fila' }, h('b', {}, n), h('span', {}, t)))))) :
        h('div', {}, editor, h('div', { class: 'titulo-sec at-fijas' }, T.fijas),
          h('div', { class: 'ayuda-grupos' }, ATAJOS.map(([titulo, filas]) => [titulo, filas.filter(([k]) => !FILAS_EDITABLES.has(k))]).filter(([, filas]) => filas.length).map(([titulo, filas]) => h('section', {}, h('div', { class: 'titulo-sec' }, titulo),
            filas.map(([k, t]) => h('div', { class: 'atajo' }, h('span', { class: 'teclas' }, k.split('  ·  ').map((g, i) => [i ? h('em', {}, S.ayuda.o) : '', ...(esTeclas(g) ? g.split(' ').filter(Boolean).map((x) => (x === '/' ? h('em', {}, '/') : h('kbd', {}, x))) : [h('span', { class: 'tecla-txt' }, g)])])), h('span', { class: 'atajo-txt' }, t))))))),
        h('p', { class: 'nota-ayuda' }, S.ayuda.nota),
        h('div', { class: 'acciones' }, alTour ? h('button', { class: 'boton', id: 'b-tour', on: { click: () => { cerrar(); setTimeout(alTour, 180); } } }, S.recorrido.boton) : '', h('button', { class: 'boton prim', on: { click: cerrar } }, S.ayuda.cerrar))));
    pintarEditor();
    document.body.append(el); addEventListener('keydown', tecla, true);
  }
  return { abrir, cerrar, get abierta() { return !!el; } };
}
