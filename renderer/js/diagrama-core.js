// Diagrams, pure logic: a small Mermaid parser (graph / flowchart subset), a layered layout, the hand-drawn "ink" figures,
// the SVG used for PNG export and the .excalidraw (Excalidraw JSON) export. No DOM: the tests import this file.
// A diagram is { dir: 'TD'|'LR'|'BT'|'RL', nodos: [{ id, t, s?, forma, x, y, w, h }], aristas: [{ de, a, t?, n? }] }.

const MAX_NODOS = 120;
const OPEN = [['((', '))', 'circle'], ['([', '])', 'stadium'], ['[(', ')]', 'cylinder'], ['[[', ']]', 'subroutine'], ['{{', '}}', 'hexagon'],
  ['[/', '/]', 'rect'], ['[\\', '\\]', 'rect'], ['(', ')', 'round'], ['[', ']', 'rect'], ['{', '}', 'rhombus'], ['>', ']', 'flag']];
const OP_SIMPLE = /^(?:<)?(?:-{2,}>|-{3,}|={2,}>|={3,}|-\.+->|-\.+-|--[xo])/;
const OP_ROTULO = /^(--|==|-\.)\s+(.+?)\s+(-{2,}>|-{3,}|={2,}>|={3,}|\.+->|\.+-)(?=\s|$|[\w"'(\[{])/;
const ID = /^[\wÀ-￿]+/;
const SALTAR = /^\s*(style|classDef|class|linkStyle|click|direction|accTitle|accDescr|%%)\b/;

const limpiarTexto = (t) => String(t).replace(/<br\s*\/?>/gi, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

// → { dir, nodos: [{ id, t, forma }], aristas: [{ de, a, t }], truncado } or { error }
export function parsearMermaid(fuente) {
  let src = String(fuente || '').replace(/\r\n?/g, '\n');
  const cerca = /```(?:mermaid)?\s*\n([\s\S]*?)```/.exec(src);
  if (cerca) src = cerca[1];
  const lineas = src.split('\n').map((l) => l.replace(/%%.*$/, '')).filter((l) => l.trim());
  let i = 0;
  while (i < lineas.length && /^\s*---\s*$/.test(lineas[i])) { // frontmatter
    i++; while (i < lineas.length && !/^\s*---\s*$/.test(lineas[i])) i++; i++;
  }
  const cab = lineas[i] ? /^\s*(?:graph|flowchart)(?:\s+(TD|TB|LR|RL|BT))?\s*;?\s*$/i.exec(lineas[i]) : null;
  if (!cab) return { error: 'Only Mermaid "graph" and "flowchart" diagrams are supported.' };
  const dir = { TB: 'TD', TD: 'TD', LR: 'LR', RL: 'RL', BT: 'BT' }[(cab[1] || 'TD').toUpperCase()];
  const nodos = new Map(), aristas = [];
  let truncado = false;

  function nodo(id, texto, forma) {
    let n = nodos.get(id);
    if (!n) {
      if (nodos.size >= MAX_NODOS) { truncado = true; return null; }
      n = { id, t: id, forma: 'rect' }; nodos.set(id, n);
    }
    if (texto !== undefined) { n.t = texto; n.forma = forma; }
    return n;
  }

  // One node reference at the cursor: id, optional shape with its label, optional ":::class". → { ids, resto } | null
  function leerNodo(s) {
    const m = ID.exec(s); if (!m) return null;
    let resto = s.slice(m[0].length), texto, forma;
    for (const [ab, ce, f] of OPEN) {
      if (!resto.startsWith(ab)) continue;
      let cuerpo = resto.slice(ab.length), fin = -1;
      if (cuerpo.startsWith('"')) { const q = cuerpo.indexOf('"', 1); if (q > 0) { texto = cuerpo.slice(1, q); fin = cuerpo.indexOf(ce, q); if (fin >= 0) { resto = cuerpo.slice(fin + ce.length); forma = f; } } }
      else { fin = cuerpo.indexOf(ce); if (fin >= 0) { texto = cuerpo.slice(0, fin); resto = cuerpo.slice(fin + ce.length); forma = f; } }
      if (forma) break;
      texto = undefined;
    }
    resto = resto.replace(/^:::[\w-]+/, '');
    return { id: m[0], texto: texto === undefined ? undefined : limpiarTexto(texto), forma, resto };
  }
  function leerGrupo(s) { // A & B & C
    const ids = []; let resto = s.trimStart();
    for (;;) {
      const n = leerNodo(resto); if (!n) return ids.length ? { ids, resto } : null;
      nodo(n.id, n.texto, n.forma); ids.push(n.id); resto = n.resto.trimStart();
      if (resto.startsWith('&')) { resto = resto.slice(1).trimStart(); continue; }
      return { ids, resto };
    }
  }

  for (let k = i + 1; k < lineas.length; k++) {
    for (const parte of lineas[k].split(';')) {
      let s = parte.trim();
      if (!s || SALTAR.test(s) || /^subgraph\b/i.test(s) || /^end$/i.test(s)) continue;
      let izq = leerGrupo(s);
      if (!izq) continue;
      s = izq.resto.trimStart();
      while (s) {
        let m = OP_SIMPLE.exec(s), rotulo = '';
        if (m) { s = s.slice(m[0].length); const r = /^\|([^|]*)\|/.exec(s); if (r) { rotulo = limpiarTexto(r[1].replace(/^"|"$/g, '')); s = s.slice(r[0].length); } }
        else if ((m = OP_ROTULO.exec(s))) { rotulo = limpiarTexto(m[2].replace(/^"|"$/g, '')); s = s.slice(m[0].length); }
        else break;
        const der = leerGrupo(s);
        if (!der) break;
        for (const a of izq.ids) for (const b of der.ids) if (nodos.has(a) && nodos.has(b) && a !== b) aristas.push({ de: a, a: b, ...(rotulo ? { t: rotulo } : {}) });
        izq = der; s = der.resto.trimStart();
      }
    }
  }
  if (!nodos.size) return { error: 'The Mermaid diagram has no nodes.' };
  return { dir, nodos: [...nodos.values()], aristas, truncado };
}

// ---------- layout ----------
const ANCHO_CAR = 7.4;
export function medirNodo(n) {
  const largo = Math.max((n.t || '').length, (n.s || '').length * 0.85);
  const w = Math.round(Math.max(96, Math.min(240, largo * ANCHO_CAR + 34)));
  const h = n.s ? 54 : 44;
  return n.forma === 'circle' ? { w: Math.max(w, 80), h: Math.max(h, 64) } : n.forma === 'rhombus' ? { w: w + 24, h: h + 14 } : { w, h };
}

// Layered layout: rank = longest path (cycles cut), order by the average position of the parents, wide ranks wrap into rows.
// Returns { nodos (with x, y, w, h), base: { w, h } }. Positions start at 0, 0.
export function disponer({ dir = 'TD', nodos, aristas }, { maxFila = 8, hueco = 34, salto = 62 } = {}) {
  const ids = nodos.map((n) => n.id), idx = new Map(ids.map((id, i) => [id, i]));
  const sal = ids.map(() => []), entra = ids.map(() => []);
  for (const e of aristas) { const a = idx.get(e.de), b = idx.get(e.a); if (a !== undefined && b !== undefined && a !== b) { sal[a].push(b); } }
  // cut cycles: DFS, edges that go back to a node on the stack are ignored
  const estado = ids.map(() => 0), ok = ids.map(() => []);
  const dfs = (u) => { estado[u] = 1; for (const v of sal[u]) { if (estado[v] === 1) continue; ok[u].push(v); if (estado[v] === 0) dfs(v); } estado[u] = 2; };
  for (let u = 0; u < ids.length; u++) if (estado[u] === 0) dfs(u);
  ok.forEach((vs, u) => vs.forEach((v) => entra[v].push(u)));
  const rango = ids.map(() => 0), grado = entra.map((x) => x.length), cola = [];
  grado.forEach((g, u) => { if (!g) cola.push(u); });
  for (let q = 0; q < cola.length; q++) { const u = cola[q]; for (const v of ok[u]) { rango[v] = Math.max(rango[v], rango[u] + 1); if (--grado[v] === 0) cola.push(v); } }
  const nr = Math.max(0, ...rango) + 1, capas = Array.from({ length: nr }, () => []);
  ids.forEach((_, u) => capas[rango[u]].push(u));
  // order inside each rank by the average position of the parents (two sweeps)
  const pos = ids.map(() => 0);
  capas.forEach((c) => c.forEach((u, i) => { pos[u] = i; }));
  for (let pase = 0; pase < 2; pase++) {
    for (let r = 1; r < nr; r++) {
      const baric = (u) => (entra[u].length ? entra[u].reduce((s, p) => s + pos[p], 0) / entra[u].length : pos[u]);
      capas[r].sort((a, b) => baric(a) - baric(b) || a - b);
      capas[r].forEach((u, i) => { pos[u] = i; });
    }
  }
  const tam = nodos.map(medirNodo), lr = dir === 'LR' || dir === 'RL';
  // `across` is the size of a box across the flow, `along` the size in the flow direction
  const across = (u) => (lr ? tam[u].h : tam[u].w), along = (u) => (lr ? tam[u].w : tam[u].h);
  const filas = []; // each: { us, ancho (across extent) , alto (along extent) }
  for (let r = 0; r < nr; r++) {
    for (let k = 0; k < capas[r].length; k += maxFila) {
      const us = capas[r].slice(k, k + maxFila);
      filas.push({ us, ancho: us.reduce((s, u) => s + across(u), 0) + hueco * (us.length - 1), alto: Math.max(...us.map(along)) });
    }
  }
  const anchoMax = Math.max(0, ...filas.map((f) => f.ancho));
  const col = ids.map(() => ({ a: 0, b: 0 })); // a = across position, b = along position (box origin)
  let b = 0;
  for (const f of filas) {
    let a = (anchoMax - f.ancho) / 2;
    for (const u of f.us) { col[u] = { a, b: b + (f.alto - along(u)) / 2 }; a += across(u) + hueco; }
    b += f.alto + salto;
  }
  const alongTotal = Math.max(0, b - salto);
  const out = nodos.map((n, u) => {
    const c = col[u];
    const bb = dir === 'BT' || dir === 'RL' ? alongTotal - c.b - along(u) : c.b;
    const x = lr ? bb : c.a, y = lr ? c.a : bb;
    return { ...n, x: Math.round(x), y: Math.round(y), w: tam[u].w, h: tam[u].h };
  });
  return { nodos: out, base: { w: Math.round(lr ? alongTotal : anchoMax), h: Math.round(lr ? anchoMax : alongTotal) } };
}

// Builds the stored diagram from a parsed graph (Mermaid or the repo scan).
export function armarDiagrama(g, opciones) {
  const { nodos, base } = disponer(g, opciones);
  return { grafo: { dir: g.dir || 'TD', nodos: nodos.map((n) => ({ id: n.id, t: n.t, ...(n.s ? { s: n.s } : {}), forma: n.forma || 'rect', x: n.x, y: n.y, w: n.w, h: n.h })), aristas: g.aristas.map((a) => ({ de: a.de, a: a.a, ...(a.t ? { t: a.t } : {}), ...(a.n > 1 ? { n: a.n } : {}) })) }, base };
}

// ---------- geometry shared by the ink drawing and the exports ----------
export const centro = (n) => [n.x + n.w / 2, n.y + n.h / 2];
// Where the line from the center of n toward (px, py) leaves the box of n.
export function salidaDeCaja(n, px, py) {
  const [cx, cy] = centro(n), dx = px - cx, dy = py - cy;
  if (!dx && !dy) return [cx, cy];
  const t = Math.min(dx ? (n.w / 2) / Math.abs(dx) : Infinity, dy ? (n.h / 2) / Math.abs(dy) : Infinity);
  return [cx + dx * t, cy + dy * t];
}
export function segmentoFlecha(grafo, e) {
  const A = grafo.nodos.find((n) => n.id === e.de), B = grafo.nodos.find((n) => n.id === e.a);
  if (!A || !B) return null;
  const [bx, by] = centro(B), [ax, ay] = centro(A);
  const p = salidaDeCaja(A, bx, by), q = salidaDeCaja(B, ax, ay);
  return { p, q, A, B };
}

// ---------- ink: hand-drawn figures ----------
function azar(semilla) { let s = (semilla * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const num = (v) => Math.round(v * 10) / 10;
const semillaDe = (txt) => { let h = 7; for (const c of String(txt)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

function rectTinta(x, y, w, h, r) {
  const j = 1.6, o = () => (r() - 0.5) * 2 * j, rad = Math.min(8, h / 3);
  const P = (px, py) => `${num(px + o())} ${num(py + o())}`;
  // one slightly wobbly lap, rounded corners with quadratic curves
  return `M${P(x + rad, y)}L${P(x + w - rad, y)}Q${P(x + w, y)} ${P(x + w, y + rad)}L${P(x + w, y + h - rad)}Q${P(x + w, y + h)} ${P(x + w - rad, y + h)}L${P(x + rad, y + h)}Q${P(x, y + h)} ${P(x, y + h - rad)}L${P(x, y + rad)}Q${P(x, y)} ${P(x + rad, y - 1)}`;
}
function elipseTinta(x, y, w, h, r) {
  const cx = x + w / 2, cy = y + h / 2, rx = w / 2, ry = h / 2, a0 = r() * 0.4, pasos = 14;
  let d = '';
  for (let i = 0; i <= pasos + 1; i++) {
    const a = a0 + (i / pasos) * Math.PI * 2, k = 1 + (r() - 0.5) * 0.04;
    d += (i ? 'L' : 'M') + `${num(cx + Math.cos(a) * rx * k)} ${num(cy + Math.sin(a) * ry * k)}`;
  }
  return d;
}
function rombo(x, y, w, h, r) { const o = () => (r() - 0.5) * 3; return `M${num(x + w / 2 + o())} ${num(y + o())}L${num(x + w + o())} ${num(y + h / 2 + o())}L${num(x + w / 2 + o())} ${num(y + h + o())}L${num(x + o())} ${num(y + h / 2 + o())}Z`; }

// Figures of a diagram: [{ k: 'path', d, ancho, tenue? } | { k: 'texto', x, y, t, tam, ancla, tenue? }]
export function figurasTinta(grafo) {
  const flechas = [], cajas = [];
  grafo.aristas.forEach((e, i) => {
    const s = segmentoFlecha(grafo, e); if (!s) return;
    const r = azar(semillaDe(e.de + '>' + e.a) + i);
    const [px, py] = s.p, [qx, qy] = s.q, dx = qx - px, dy = qy - py, len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len, curva = (r() - 0.5) * Math.min(18, len * 0.08);
    const mx = (px + qx) / 2 + nx * curva, my = (py + qy) / 2 + ny * curva;
    flechas.push({ k: 'path', d: `M${num(px)} ${num(py)}Q${num(mx)} ${num(my)} ${num(qx)} ${num(qy)}`, ancho: e.n > 4 ? 2 : 1.3, tenue: true });
    // arrowhead: two short strokes at the end
    const ang = Math.atan2(qy - my, qx - mx), c = 9;
    const h1 = ang + Math.PI * 0.84, h2 = ang - Math.PI * 0.84;
    flechas.push({ k: 'path', d: `M${num(qx + Math.cos(h1) * c)} ${num(qy + Math.sin(h1) * c)}L${num(qx)} ${num(qy)}L${num(qx + Math.cos(h2) * c)} ${num(qy + Math.sin(h2) * c)}`, ancho: 1.3, tenue: true });
    if (e.t) flechas.push({ k: 'texto', x: num(mx), y: num(my - 4), t: e.t, tam: 10.5, ancla: 'middle', tenue: true, rotulo: true });
  });
  // boxes go after the arrows and are filled with the background, so a line that crosses a box passes behind its text
  for (const n of grafo.nodos) {
    const r = azar(semillaDe(n.id) + 11);
    const circ = n.forma === 'circle' || n.forma === 'stadium';
    const d = n.forma === 'rhombus' ? rombo(n.x, n.y, n.w, n.h, r) : circ ? elipseTinta(n.x, n.y, n.w, n.h, r) : rectTinta(n.x, n.y, n.w, n.h, r);
    cajas.push({ k: 'path', d, ancho: 1.7, relleno: true });
    if (n.forma === 'subroutine') cajas.push({ k: 'path', d: `M${n.x + 7} ${n.y + 3}v${n.h - 6}M${n.x + n.w - 7} ${n.y + 3}v${n.h - 6}`, ancho: 1.2 });
    const corto = (t, max) => (t.length > max ? t.slice(0, Math.floor(max / 2) - 1) + '…' + t.slice(t.length - Math.floor(max / 2)) : t);
    const max = Math.floor((n.w - 16) / ANCHO_CAR);
    if (n.s) cajas.push({ k: 'texto', x: n.x + n.w / 2, y: n.y + n.h / 2 - 3, t: corto(n.t, max), tam: 13, ancla: 'middle' }, { k: 'texto', x: n.x + n.w / 2, y: n.y + n.h / 2 + 14, t: corto(n.s, Math.floor(max * 1.15)), tam: 10.5, ancla: 'middle', tenue: true });
    else cajas.push({ k: 'texto', x: n.x + n.w / 2, y: n.y + n.h / 2 + 4.5, t: corto(n.t, max), tam: 13, ancla: 'middle' });
  }
  return [...flechas, ...cajas];
}

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Standalone SVG text of a diagram (the PNG export draws this on a canvas).
export function aSvg(grafo, { fondo = '#0C0C0D', tinta = '#ECECEE', tenue = '#A4A4AA', margen = 24, titulo = '' } = {}) {
  const xs = grafo.nodos.flatMap((n) => [n.x, n.x + n.w]), ys = grafo.nodos.flatMap((n) => [n.y, n.y + n.h]);
  const x0 = Math.min(...xs) - margen, y0 = Math.min(...ys) - margen - (titulo ? 30 : 0), W = Math.max(...xs) + margen - x0, H = Math.max(...ys) + margen - y0;
  const fig = figurasTinta(grafo).map((f) => (f.k === 'path'
? `<path d="${f.d}" fill="${f.relleno ? fondo : 'none'}" stroke="${f.tenue ? tenue : tinta}" stroke-width="${f.ancho}" stroke-linecap="round" stroke-linejoin="round"/>`
    : `<text x="${f.x}" y="${f.y}" font-size="${f.tam}" text-anchor="${f.ancla}" fill="${f.tenue ? tenue : tinta}" font-family="Helvetica, Arial, sans-serif">${esc(f.t)}</text>`)).join('');
  const tt = titulo ? `<text x="${x0 + margen}" y="${y0 + 26}" font-size="18" fill="${tinta}" font-family="Helvetica, Arial, sans-serif">${esc(titulo)}</text>` : '';
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(W)}" height="${Math.ceil(H)}" viewBox="${num(x0)} ${num(y0)} ${Math.ceil(W)} ${Math.ceil(H)}"><rect x="${num(x0)}" y="${num(y0)}" width="${Math.ceil(W)}" height="${Math.ceil(H)}" fill="${fondo}"/>${tt}${fig}</svg>`, w: Math.ceil(W), h: Math.ceil(H) };
}

// ---------- Excalidraw export ----------
const comunes = (id, tipo, x, y, w, h, semilla) => ({
  id, type: tipo, x: num(x), y: num(y), width: num(w), height: num(h), angle: 0, strokeColor: '#1e1e1e', backgroundColor: 'transparent', fillStyle: 'solid',
  strokeWidth: 2, strokeStyle: 'solid', roughness: 1, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: semilla, version: 1, versionNonce: semilla + 1,
  isDeleted: false, boundElements: null, updated: 1, link: null, locked: false,
});
const TEXTO_EX = (id, x, y, w, h, t, tam, contenedor, semilla, alin = 'center') => ({
  ...comunes(id, 'text', x, y, w, h, semilla), text: t, fontSize: tam, fontFamily: 1, textAlign: alin, verticalAlign: 'middle', baseline: Math.round(tam * 0.9),
  containerId: contenedor, originalText: t, autoResize: true, lineHeight: 1.25,
});
export function aExcalidraw(grafo, { titulo = '' } = {}) {
  const els = [], ex = (id) => 'paddock-n-' + id;
  const bordes = new Map(grafo.nodos.map((n) => [n.id, []]));
  grafo.nodos.forEach((n, i) => {
    const forma = n.forma === 'circle' || n.forma === 'stadium' ? 'ellipse' : n.forma === 'rhombus' ? 'diamond' : 'rectangle';
    const rect = { ...comunes(ex(n.id), forma, n.x, n.y, n.w, n.h, 1000 + i * 7), roundness: forma === 'rectangle' ? { type: 3 } : forma === 'ellipse' ? null : { type: 2 }, boundElements: [{ type: 'text', id: ex(n.id + '-t') }] };
    els.push(rect);
    const t = n.s ? `${n.t}\n${n.s}` : n.t, tam = 16, lineas = t.split('\n');
    els.push(TEXTO_EX(ex(n.id + '-t'), n.x + 8, n.y + n.h / 2 - (lineas.length * tam * 1.25) / 2, n.w - 16, lineas.length * tam * 1.25, t, tam, ex(n.id), 2000 + i * 7));
  });
  grafo.aristas.forEach((e, i) => {
    const s = segmentoFlecha(grafo, e); if (!s) return;
    const id = `paddock-a-${i}`, [px, py] = s.p, [qx, qy] = s.q;
    const flecha = {
      ...comunes(id, 'arrow', px, py, Math.abs(qx - px), Math.abs(qy - py), 3000 + i * 7), roundness: { type: 2 }, points: [[0, 0], [num(qx - px), num(qy - py)]], lastCommittedPoint: null,
      startBinding: { elementId: ex(e.de), focus: 0, gap: 2 }, endBinding: { elementId: ex(e.a), focus: 0, gap: 2 }, startArrowhead: null, endArrowhead: 'arrow', elbowed: false,
      boundElements: e.t ? [{ type: 'text', id: id + '-t' }] : null,
    };
    els.push(flecha);
    if (e.t) els.push(TEXTO_EX(id + '-t', (px + qx) / 2 - 30, (py + qy) / 2 - 10, 60, 20, e.t, 14, id, 4000 + i * 7));
    bordes.get(e.de).push({ type: 'arrow', id }); bordes.get(e.a).push({ type: 'arrow', id });
  });
  for (const el of els) { const b = el.id.startsWith('paddock-n-') && !el.id.endsWith('-t') ? bordes.get(el.id.slice('paddock-n-'.length)) : null; if (b && b.length) el.boundElements = [...(el.boundElements || []), ...b]; }
  if (titulo) els.unshift(TEXTO_EX('paddock-title', Math.min(...grafo.nodos.map((n) => n.x)), Math.min(...grafo.nodos.map((n) => n.y)) - 50, 400, 28, titulo, 24, null, 5, 'left'));
  return { type: 'excalidraw', version: 2, source: 'https://github.com/vurix-research/paddock-ia-agent', elements: els, appState: { gridSize: null, viewBackgroundColor: '#ffffff' }, files: {} };
}
