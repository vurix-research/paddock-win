// Draws the tree of md-core.js as DOM nodes. Text only: nothing from a note is ever inserted as HTML.
import { h } from './dom.js';
import { bloques } from './md-core.js';

function pintarInline(c) {
  return c.map((x) => {
    if (x.t === 'txt') return x.v;
    if (x.t === 'b') return h('strong', {}, pintarInline(x.c));
    if (x.t === 'i') return h('em', {}, pintarInline(x.c));
    if (x.t === 's') return h('s', {}, pintarInline(x.c));
    if (x.t === 'code') return h('code', {}, x.v);
    if (x.t === 'wiki') return h('span', { class: 'md-wiki' }, x.v);
    if (x.t === 'link') return h('span', { class: 'md-link', title: x.href }, x.v);
    return '';
  });
}

export function pintarMd(texto, { max = 0 } = {}) {
  const hijos = [];
  let bs = bloques(texto);
  if (max) bs = bs.slice(0, max);
  for (const b of bs) {
    if (b.t === 'h') hijos.push(h('h' + (b.n + 2 > 5 ? 5 : b.n + 2), { class: 'md-h' + b.n }, pintarInline(b.c)));
    else if (b.t === 'p') hijos.push(h('p', {}, pintarInline(b.c)));
    else if (b.t === 'quote') hijos.push(h('blockquote', {}, pintarInline(b.c)));
    else if (b.t === 'code') hijos.push(h('pre', {}, h('code', {}, b.texto)));
    else if (b.t === 'hr') hijos.push(h('hr'));
    else if (b.t === 'ul' || b.t === 'ol') {
      hijos.push(h(b.t, {}, b.items.map((it) => h('li', { class: [it.check === null ? '' : 'md-tarea' + (it.check ? ' hecha' : ''), it.nivel ? 'md-n' + it.nivel : ''].filter(Boolean).join(' ') },
        it.check === null ? '' : h('i', { class: 'md-check' }, it.check ? '✓' : ''), pintarInline(it.c)))));
    }
  }
  return h('div', { class: 'md' }, hijos);
}
