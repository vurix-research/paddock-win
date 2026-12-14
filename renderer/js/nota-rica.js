// Rich-text editor of a sticky note: you see bold, lists and task boxes while you type (no ** or - [ ] on screen). The note is still
// saved as markdown (md-core.js domAMd), so the board file, the kanban, the vault export and the reading view do not change.
// Safety: nothing from outside enters as HTML: paste and drop insert plain text only; the reading view draws markdown as text nodes.
import { h } from './dom.js';
import { pintarMd } from './md.js';
import { domAMd, atajoMd, pegadoAMd } from './md-core.js';

const LIMITE = 20000;

// The reading view's DOM, ready to edit: task boxes become a CSS ::before (so typing never lands inside the box).
function contenido(texto) {
  const md = pintarMd(pegadoAMd(texto));
  for (const c of md.querySelectorAll('.md-check')) c.remove();
  return md.childNodes.length ? [...md.childNodes] : [h('p', {}, h('br'))];
}

export function crearEditorNota({ texto = '', placeholder = '', aria = '', alFin }) {
  const el = h('div', { class: 'n-edit n-nota-edit md', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': aria, 'data-placeholder': placeholder, spellcheck: 'false' });
  el.append(...contenido(texto));
  let hecho = false;
  const md = () => domAMd(el).slice(0, LIMITE);
  const vacio = () => el.classList.toggle('vacio', !el.textContent.trim() && !el.querySelector('li, hr'));
  const fin = () => { if (hecho) return; hecho = true; alFin(md()); };

  const bloqueDe = (n) => { while (n && n !== el) { if (n.nodeType === 1 && /^(P|DIV|LI|H[1-6]|BLOCKQUOTE|PRE)$/.test(n.nodeName)) return n; n = n.parentNode; } return null; };
  const cursor = () => { const s = getSelection(); return s.rangeCount && el.contains(s.anchorNode) ? s : null; };
  const lisElegidos = () => { const s = cursor(); if (!s) return []; const r = s.getRangeAt(0); return [...el.querySelectorAll('li')].filter((li) => r.intersectsNode(li)); };
  const comando = (c, v = null) => { document.execCommand(c, false, v); vacio(); };

  // the format bar and Ctrl+B / I / S
  function formatear(que) {
    if (que === 'negrita') return comando('bold');
    if (que === 'cursiva') return comando('italic');
    if (que === 'tachado') return comando('strikeThrough');
    let lis = lisElegidos();
    const enUl = lis.length && lis.every((li) => li.parentNode.nodeName === 'UL');
    if (que === 'vinetas') {
      if (enUl && lis.some((li) => li.classList.contains('md-tarea'))) { for (const li of lis) li.classList.remove('md-tarea', 'hecha'); vacio(); return; }
      return comando('insertUnorderedList');
    }
    if (que === 'tarea') {
      if (enUl && lis.every((li) => li.classList.contains('md-tarea'))) { comando('insertUnorderedList'); return; }   // all tasks → plain text again
      if (!enUl) { comando('insertUnorderedList'); lis = lisElegidos(); }
      for (const li of lis) li.classList.add('md-tarea');
      vacio();
    }
  }

  el.addEventListener('keydown', (e) => {
    e.stopPropagation();
    const k = e.key.toLowerCase();
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); fin(); return; }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && 'bis'.includes(k) && k) { e.preventDefault(); formatear(['negrita', 'cursiva', 'tachado']['bis'.indexOf(k)]); return; }
    if (e.key === 'Tab') {   // Tab indents a list item, Shift+Tab takes it back; outside a list it leaves the note alone
      const b = cursor() && bloqueDe(cursor().anchorNode);
      if (b && b.nodeName === 'LI') {
        e.preventDefault();
        for (const li of lisElegidos().length ? lisElegidos() : [b]) {
          const n = Math.max(0, Math.min(3, Number((/md-n(\d)/.exec(li.className) || [0, 0])[1]) + (e.shiftKey ? -1 : 1)));
          li.classList.remove('md-n1', 'md-n2', 'md-n3'); if (n) li.classList.add('md-n' + n);
        }
      }
      return;
    }
    if (e.key === 'Backspace') {   // Backspace at the start of an item takes the bullet away first (keeps the text)
      const s = cursor(), b = s && s.isCollapsed && bloqueDe(s.anchorNode);
      if (b && b.nodeName === 'LI') {
        const r = document.createRange(); r.selectNodeContents(b); r.setEnd(s.anchorNode, s.anchorOffset);
        if (!r.toString().length && b.classList.contains('md-tarea')) { e.preventDefault(); b.classList.remove('md-tarea', 'hecha'); }
      }
    }
  });

  // typing: a markdown shortcut at the start of a line becomes the real thing; a new item after a ticked task starts unticked
  el.addEventListener('input', (e) => {
    vacio();
    const s = cursor(); if (!s || !s.isCollapsed) return;
    const b = bloqueDe(s.anchorNode);
    if (e.inputType === 'insertParagraph') { if (b && b.nodeName === 'LI') b.classList.remove('hecha'); return; }
    if (e.inputType !== 'insertText' || e.data !== ' ' || !b || b.nodeName === 'PRE') return;
    const r = document.createRange(); r.selectNodeContents(b); r.setEnd(s.anchorNode, s.anchorOffset);
    const antes = r.toString();
    if (!/[  ]$/.test(antes) || antes.length > 6) return;
    const a = atajoMd(antes);
    if (!a || (b.nodeName === 'LI' && a.t !== 'tarea' && a.t !== 'ul') || (/^H\d$/.test(b.nodeName) && a.t === 'h')) return;
    s.removeAllRanges(); s.addRange(r); document.execCommand('delete');
    if (a.t === 'ul' || a.t === 'tarea') {
      if (b.nodeName !== 'LI') document.execCommand('insertUnorderedList');
      if (a.t === 'tarea') { const li = bloqueDe(getSelection().anchorNode); if (li && li.nodeName === 'LI') { li.classList.add('md-tarea'); li.classList.toggle('hecha', a.hecha); } }
    } else if (a.t === 'ol') document.execCommand('insertOrderedList');
    else if (a.t === 'h') document.execCommand('formatBlock', false, 'h' + (a.n + 2));
    else if (a.t === 'quote') document.execCommand('formatBlock', false, 'blockquote');
    vacio();
  });

  // a task box (the ::before at the left of the item) ticks with a click, like in the reading view
  el.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    const li = e.target.closest && e.target.closest('li.md-tarea');
    if (!li || !el.contains(li)) return;
    const x = e.clientX - li.getBoundingClientRect().left;
    if (x >= 0 && x < 20) { e.preventDefault(); li.classList.toggle('hecha'); }
  });

  // never HTML from outside: paste / drop as plain text (markdown in it is kept and drawn when the note closes)
  const pegarTexto = (t) => { if (t) document.execCommand('insertText', false, pegadoAMd(t)); vacio(); };
  el.addEventListener('paste', (e) => { e.preventDefault(); pegarTexto(e.clipboardData && e.clipboardData.getData('text/plain')); });
  el.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); const t = e.dataTransfer && e.dataTransfer.getData('text/plain'); if (t) { el.focus(); pegarTexto(t); } });
  el.addEventListener('beforeinput', (e) => { if (/^insert(FromPaste|FromDrop|ReplacementText)$/.test(e.inputType) && e.dataTransfer) e.preventDefault(); });
  el.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== el) fin(); }, 0));

  function enfocar() {
    el.focus();
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch {}
    const r = document.createRange(); r.selectNodeContents(el); r.collapse(false);   // like Sticky Notes: the cursor at the end
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }
  el.md = md;   // the markdown being typed (tests read it)
  vacio();
  return { el, md, formatear, enfocar, fin };
}
