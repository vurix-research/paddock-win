// Simple markdown: headings, **bold**, *italic*, `code`, ~~strike~~, lists, - [ ] tasks, quotes, code blocks, [[wikilinks]] and
// [links](url). Pure: text → a small tree. md.js turns the tree into DOM nodes (text only, never innerHTML).
const INLINE = [
  ['code', /`([^`\n]+)`/],
  ['wiki', /\[\[([^\]\n]+)\]\]/],
  ['link', /\[([^\]\n]+)\]\(([^)\s]+)\)/],
  ['b', /\*\*(.+?)\*\*|__(.+?)__/],
  ['s', /~~(.+?)~~/],
  ['i', /\*([^*\s][^*]*?)\*|(?<![\w])_([^_\s][^_]*?)_(?![\w])/],
];

export function inline(texto) {
  const out = [];
  let resto = String(texto);
  while (resto) {
    let mejor = null;
    for (const [t, re] of INLINE) { const m = re.exec(resto); if (m && (!mejor || m.index < mejor.m.index)) mejor = { t, m }; }
    if (!mejor) { out.push({ t: 'txt', v: resto }); break; }
    const { t, m } = mejor;
    if (m.index) out.push({ t: 'txt', v: resto.slice(0, m.index) });
    const dentro = m[1] !== undefined ? m[1] : m[2];
    if (t === 'code') out.push({ t, v: m[1] });
    else if (t === 'wiki') out.push({ t, v: m[1].split('|').pop() });
    else if (t === 'link') out.push({ t, v: m[1], href: m[2] });
    else out.push({ t, c: inline(dentro) });
    resto = resto.slice(m.index + m[0].length);
  }
  return out;
}

export function bloques(texto) {
  const lineas = String(texto || '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  const vacia = (l) => !l.trim();
  while (i < lineas.length) {
    const l = lineas[i];
    if (vacia(l)) { i++; continue; }
    if (/^```/.test(l)) {
      const cod = []; i++;
      while (i < lineas.length && !/^```/.test(lineas[i])) cod.push(lineas[i++]);
      i++; out.push({ t: 'code', texto: cod.join('\n') }); continue;
    }
    let m = /^(#{1,3})\s+(.*)$/.exec(l);
    if (m) { out.push({ t: 'h', n: m[1].length, c: inline(m[2].trim()) }); i++; continue; }
    if (/^\s*([-*_])\s*(\1\s*){2,}$/.test(l)) { out.push({ t: 'hr' }); i++; continue; }
    if (/^>\s?/.test(l)) {
      const q = [];
      while (i < lineas.length && /^>\s?/.test(lineas[i])) q.push(lineas[i++].replace(/^>\s?/, ''));
      out.push({ t: 'quote', c: inline(q.join(' ')) }); continue;
    }
    if (/^\s*([-*+]|\d+[.)])\s+/.test(l)) {
      const orden = /^\s*\d+[.)]\s+/.test(l), items = [];
      while (i < lineas.length && /^\s*([-*+]|\d+[.)])\s+/.test(lineas[i])) {
        const sangria = /^\s*/.exec(lineas[i])[0].replace(/\t/g, '  ').length, nivel = Math.min(3, Math.floor(sangria / 2));
        let txt = lineas[i++].replace(/^\s*([-*+]|\d+[.)])\s+/, ''), check = null;
        const c = /^\[( |x|X)\]\s+(.*)$/.exec(txt);
        if (c) { check = c[1] !== ' '; txt = c[2]; }
        items.push({ c: inline(txt), check, ...(nivel ? { nivel } : {}) });
      }
      out.push({ t: orden ? 'ol' : 'ul', items }); continue;
    }
    const p = [];
    while (i < lineas.length && !vacia(lineas[i]) && !/^(#{1,3}\s|```|>\s?|\s*([-*+]|\d+[.)])\s+)/.test(lineas[i])) p.push(lineas[i++].trim());
    if (!p.length) { out.push({ t: 'p', c: inline(l) }); i++; } else out.push({ t: 'p', c: inline(p.join(' ')) });
  }
  return out;
}

// Plain text of a tree (used to show short previews and to send a card as one line).
export function textoPlano(arbol) {
  const hijos = (c) => c.map((x) => (x.c ? hijos(x.c) : x.v || '')).join('');
  return arbol.map((b) => (b.c ? hijos(b.c) : b.items ? b.items.map((x) => hijos(x.c)).join(' ') : b.texto || '')).filter(Boolean).join(' ');
}

// ---------- rich text → markdown (the note editor) ----------
// The editor of a note is a contenteditable box; when it closes, its DOM becomes markdown again with this. Works on any tree that has
// nodeType / nodeName / childNodes / textContent / getAttribute (the real DOM, or plain objects in the tests).
const clase = (n) => ` ${(n.getAttribute && n.getAttribute('class')) || ''} `;
const tiene = (n, c) => clase(n).includes(` ${c} `);
const BLOQUES = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'HR']);
const MARCAS = { B: '**', STRONG: '**', I: '*', EM: '*', S: '~~', STRIKE: '~~', DEL: '~~' };
const envolver = (m, t) => { const x = /^(\s*)([\s\S]*?)(\s*)$/.exec(t); return x[2] ? x[1] + m + x[2] + m + x[3] : t; };   // "** milk**" → " **milk**"; empty → nothing

function enLinea(n) {
  if (n.nodeType === 3) return String(n.nodeValue != null ? n.nodeValue : n.textContent).replace(/ /g, ' ').replace(/\n/g, ' ');
  if (n.nodeType !== 1) return '';
  const tag = n.nodeName.toUpperCase();
  if (tag === 'BR') return '\n';
  if (tiene(n, 'md-check')) return '';
  const dentro = () => [...n.childNodes].map(enLinea).join('');
  if (tiene(n, 'md-wiki')) return `[[${n.textContent}]]`;
  if (tiene(n, 'md-link')) return `[${n.textContent}](${n.getAttribute('title') || ''})`;
  if (tag === 'CODE') return n.textContent ? '`' + n.textContent.replace(/`/g, '') + '`' : '';
  if (MARCAS[tag]) return dentro().split('\n').map((l) => envolver(MARCAS[tag], l)).join('\n');
  return dentro();
}

export function domAMd(raiz) {
  const out = [];
  let suelto = [];   // inline nodes sitting straight in a block (text typed into an emptied box)
  const parrafo = (t) => { for (const l of t.split('\n')) if (l.trim()) out.push(l.trim()); };
  const soltar = () => { if (suelto.length) { parrafo(suelto.map(enLinea).join('')); suelto = []; } };
  const lista = (n, nivel) => {
    const items = [];
    let k = 1;
    for (const li of n.childNodes) {
      if (li.nodeType !== 1) continue;
      if (/^(UL|OL)$/i.test(li.nodeName)) { items.push(...lista(li, nivel + 1)); continue; }
      const sub = [...li.childNodes].filter((x) => x.nodeType === 1 && /^(UL|OL)$/i.test(x.nodeName));
      const txt = [...li.childNodes].filter((x) => !sub.includes(x)).map(enLinea).join('').replace(/\s*\n\s*/g, ' ').trim();
      const sub0 = /(?:^|\s)md-n(\d)(?:\s|$)/.exec(clase(li)); const niv = Math.min(3, nivel + (sub0 ? Number(sub0[1]) : 0));
      const marca = n.nodeName.toUpperCase() === 'OL' ? `${k++}. ` : tiene(li, 'md-tarea') ? (tiene(li, 'hecha') ? '- [x] ' : '- [ ] ') : '- ';
      if (txt || tiene(li, 'md-tarea')) items.push('  '.repeat(niv) + marca + txt);
      for (const s of sub) items.push(...lista(s, nivel + 1));
    }
    return items;
  };
  const bloque = (n) => {
    if (n.nodeType !== 1 || !BLOQUES.has(n.nodeName.toUpperCase())) { suelto.push(n); return; }
    soltar();
    const tag = n.nodeName.toUpperCase();
    if (tag === 'UL' || tag === 'OL') { const it = lista(n, 0); if (it.length) out.push(it.join('\n')); }
    else if (/^H[1-6]$/.test(tag)) { const t = enLinea(n).replace(/\s*\n\s*/g, ' ').trim(); if (t) out.push('#'.repeat(Math.min(3, Math.max(1, Number(tag[1]) - 2))) + ' ' + t); }
    else if (tag === 'BLOCKQUOTE') { const t = [...n.childNodes].map(enLinea).join('\n').split('\n').map((l) => l.trim()).filter(Boolean); if (t.length) out.push(t.map((l) => '> ' + l).join('\n')); }
    else if (tag === 'PRE') out.push('```\n' + n.textContent.replace(/\n$/, '') + '\n```');
    else if (tag === 'HR') out.push('---');
    else if ([...n.childNodes].some((x) => x.nodeType === 1 && BLOQUES.has(x.nodeName.toUpperCase()))) { for (const x of n.childNodes) bloque(x); soltar(); }
    else parrafo([...n.childNodes].map(enLinea).join(''));
  };
  for (const n of raiz.childNodes) bloque(n);
  soltar();
  // markdown list lines typed as plain paragraphs stay one list (bullets with bullets, numbers with numbers)
  const tipo = (l) => (/^\s*[-*+]\s/.test(l) ? 'ul' : /^\s*\d+[.)]\s/.test(l) ? 'ol' : '');
  return out.reduce((acc, b, i) => { if (!i) return b; const a = tipo(out[i - 1].split('\n').pop()); return acc + (a && a === tipo(b.split('\n')[0]) ? '\n' : '\n\n') + b; }, '');
}

// Markdown shortcut typed at the start of a line (then a space): "-" a list, "1." a numbered one, "[]" a task, "#" a heading, ">" a quote.
export function atajoMd(antes) {
  const t = String(antes).replace(/ /g, ' ').trim();
  if (/^[-*+]$/.test(t)) return { t: 'ul' };
  if (/^\d+[.)]$/.test(t)) return { t: 'ol' };
  if (/^([-*+]\s*)?\[\s?\]$/.test(t)) return { t: 'tarea', hecha: false };
  if (/^([-*+]\s*)?\[[xX]\]$/.test(t)) return { t: 'tarea', hecha: true };
  if (/^#{1,3}$/.test(t)) return { t: 'h', n: t.length };
  if (t === '>') return { t: 'quote' };
  return null;
}

// Plain text pasted into a note: markdown lines stay together inside lists and quotes, every other line is its own paragraph.
export function pegadoAMd(texto) {
  const lineas = String(texto || '').replace(/\r\n?/g, '\n').split('\n');
  const deLista = (l) => /^\s*([-*+]|\d+[.)])\s+|^>/.test(l);
  let out = '', codigo = false;
  lineas.forEach((l, i) => {
    const valla = /^```/.test(l);
    if (i) out += codigo || (deLista(l) && deLista(lineas[i - 1])) ? '\n' : '\n\n';
    if (valla) codigo = !codigo;
    out += l;
  });
  return out;
}
