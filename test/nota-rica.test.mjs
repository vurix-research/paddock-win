// The rich-text note editor saves markdown: its DOM → markdown (domAMd), the line-start shortcuts and pasted text.
import { test } from 'node:test';
import assert from 'node:assert';
import { domAMd, atajoMd, pegadoAMd, bloques } from '../renderer/js/md-core.js';

// a tiny DOM: e('p', {class}, ...children), strings are text nodes
const t = (v) => ({ nodeType: 3, nodeName: '#text', nodeValue: v, textContent: v, childNodes: [] });
function e(tag, attrs, ...hijos) {
  const childNodes = hijos.map((x) => (typeof x === 'string' ? t(x) : x));
  return { nodeType: 1, nodeName: tag.toUpperCase(), childNodes, getAttribute: (a) => (attrs && attrs[a]) || null, get textContent() { return childNodes.map((c) => c.textContent).join(''); } };
}
const raiz = (...hijos) => e('div', {}, ...hijos);

test('paragraphs, bold, italic, strike and code', () => {
  assert.strictEqual(domAMd(raiz(e('p', {}, 'Buy ', e('b', {}, 'milk'), ' and ', e('i', {}, 'eggs')), e('p', {}, e('s', {}, 'old'), ' ', e('code', {}, 'npm test')))),
    'Buy **milk** and *eggs*\n\n~~old~~ `npm test`');
});
test('spaces move outside the marks and empty marks are dropped', () => {
  assert.strictEqual(domAMd(raiz(e('p', {}, 'Buy', e('b', {}, ' milk '), 'now', e('b', {}, '')))), 'Buy **milk** now');
});
test('a <br> splits a paragraph; empty paragraphs vanish', () => {
  assert.strictEqual(domAMd(raiz(e('p', {}, 'one', e('br'), 'two'), e('p', {}, e('br')), e('p', {}, 'three'))), 'one\n\ntwo\n\nthree');
});
test('lists, numbered lists and tasks (ticked and not)', () => {
  const md = domAMd(raiz(e('ul', {}, e('li', {}, 'a'), e('li', { class: 'md-tarea hecha' }, 'eggs'), e('li', { class: 'md-tarea' }, 'bread')), e('ol', {}, e('li', {}, 'x'), e('li', {}, 'y'))));
  assert.strictEqual(md, '- a\n- [x] eggs\n- [ ] bread\n\n1. x\n2. y');
  const b = bloques(md);
  assert.deepStrictEqual(b.map((x) => x.t), ['ul', 'ol']);
  assert.deepStrictEqual(b[0].items.map((i) => i.check), [null, true, false]);
});
test('nested lists are indented; the reading view checkbox is ignored', () => {
  assert.strictEqual(domAMd(raiz(e('ul', {}, e('li', {}, 'a', e('ul', {}, e('li', {}, 'b'))), e('li', { class: 'md-tarea' }, e('i', { class: 'md-check' }, '✓'), 'c')))), '- a\n  - b\n- [ ] c');
});
test('headings, quotes, code blocks, rules, wiki and links', () => {
  assert.strictEqual(domAMd(raiz(e('h3', {}, 'Plan'), e('h4', {}, 'Sub'), e('blockquote', {}, 'said'), e('pre', {}, e('code', {}, 'a\nb')), e('hr'), e('p', {}, e('span', { class: 'md-wiki' }, 'Home'), ' ', e('span', { class: 'md-link', title: 'https://x.y' }, 'site')))),
    '# Plan\n\n## Sub\n\n> said\n\n```\na\nb\n```\n\n---\n\n[[Home]] [site](https://x.y)');
});
test('text typed straight in the box and wrapper divs', () => {
  assert.strictEqual(domAMd(raiz('loose ', e('b', {}, 'text'), e('div', {}, e('div', {}, 'inner')))), 'loose **text**\n\ninner');
  assert.strictEqual(domAMd(raiz(e('p', {}, ' hi '))), 'hi');
  assert.strictEqual(domAMd(raiz()), '');
});
test('bold across a line break wraps each line', () => {
  assert.strictEqual(domAMd(raiz(e('p', {}, e('b', {}, 'a', e('br'), 'b')))), '**a**\n\n**b**');
});
test('shortcuts at the start of a line', () => {
  assert.deepStrictEqual(atajoMd('- '), { t: 'ul' });
  assert.deepStrictEqual(atajoMd('* '), { t: 'ul' });
  assert.deepStrictEqual(atajoMd('1. '), { t: 'ol' });
  assert.deepStrictEqual(atajoMd('[] '), { t: 'tarea', hecha: false });
  assert.deepStrictEqual(atajoMd('- [ ] '), { t: 'tarea', hecha: false });
  assert.deepStrictEqual(atajoMd('[x] '), { t: 'tarea', hecha: true });
  assert.deepStrictEqual(atajoMd('## '), { t: 'h', n: 2 });
  assert.deepStrictEqual(atajoMd('> '), { t: 'quote' });
  for (const x of ['hi ', '#### ', '-- ', '1 ']) assert.strictEqual(atajoMd(x), null, x);
});
test('pasted text keeps its line breaks and its lists', () => {
  assert.strictEqual(pegadoAMd('one\ntwo\n- a\n- b\nend'), 'one\n\ntwo\n\n- a\n- b\n\nend');
  assert.deepStrictEqual(bloques(pegadoAMd('one\ntwo')).map((b) => b.t), ['p', 'p']);
});
test('code blocks keep their lines together', () => {
  assert.strictEqual(pegadoAMd('a\n```\nx\ny\n```\nb'), 'a\n\n```\nx\ny\n```\n\nb');
});
test('markdown list lines typed as paragraphs stay one list', () => {
  assert.strictEqual(domAMd(raiz(e('p', {}, '- a'), e('p', {}, '- b'), e('p', {}, '1. c'), e('p', {}, 'd'))), '- a\n- b\n\n1. c\n\nd');
});
test('list levels survive a round trip (indent → level → class → indent)', () => {
  const b = bloques('- a\n  - b\n    - [x] c\n- d');
  assert.deepStrictEqual(b[0].items.map((i) => i.nivel || 0), [0, 1, 2, 0]);
  assert.strictEqual(domAMd(raiz(e('ul', {}, e('li', {}, 'a'), e('li', { class: 'md-n1' }, 'b'), e('li', { class: 'md-tarea hecha md-n2' }, 'c'), e('li', {}, 'd')))), '- a\n  - b\n    - [x] c\n- d');
});
